import { apiRequest } from './api';
import { Gender } from '../types';
import { extractFaceDescriptorFromImageFile } from './biometrics';
import { parseAndClassifyVoterCardText } from '../utils/voterIdParser';

export const MAX_VOTER_ID_FILE_BYTES = 5 * 1024 * 1024;
export const SUPPORTED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);

export type DocumentRejectionReason =
  | 'MAX_SIZE_EXCEEDED'
  | 'UNSUPPORTED_FORMAT'
  | 'BLURRY_IMAGE'
  | 'NOT_VOTER_ID';

export interface ImageQualityReport {
  readable: boolean;
  isBlurry: boolean;
  blurScore: number;
  contrastRange: number;
  width: number;
  height: number;
}

export interface ScannedVoterCard {
  normalizedFile: File;
  isValidVoterId: boolean;
  rejectedReason?: DocumentRejectionReason;
  errorMessage?: string;
  qualityReport?: ImageQualityReport;
  ocrStatus: 'completed' | 'not_run' | 'failed';
  epicNumber: string;
  fullName: string;
  dob: string;
  gender: Gender | '';
  state: string;
  district: string;
  constituency: string;
  readableSummary: string;
  source: 'gemini_vision' | 'local_ocr' | 'rejected';
  idPhotoDescriptor?: number[] | null;
}

export async function analyzeImageQuality(file: File): Promise<ImageQualityReport> {
  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const origW = img.width;
        const origH = img.height;
        if (origW < 180 || origH < 110) {
          URL.revokeObjectURL(url);
          resolve({ readable: false, isBlurry: true, blurScore: 0, contrastRange: 0, width: origW, height: origH });
          return;
        }

        const cropW = Math.min(origW, 760);
        const cropH = Math.min(origH, 540);
        const sx = Math.max(0, Math.floor((origW - cropW) / 2));
        const sy = Math.max(0, Math.floor((origH - cropH) / 2));

        const canvas = document.createElement('canvas');
        canvas.width = cropW;
        canvas.height = cropH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve({ readable: true, isBlurry: false, blurScore: 100, contrastRange: 100, width: origW, height: origH });
          return;
        }

        ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
        const data = ctx.getImageData(0, 0, cropW, cropH).data;
        URL.revokeObjectURL(url);

        const gray = new Float32Array(cropW * cropH);
        const hist = new Uint32Array(256);
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          gray[p] = lum;
          hist[Math.min(255, Math.max(0, Math.round(lum)))]++;
        }

        const totalPx = cropW * cropH;
        const p5Target = Math.floor(totalPx * 0.05);
        const p95Target = Math.floor(totalPx * 0.95);
        let acc = 0, p5 = 0, p95 = 255;
        for (let v = 0; v < 256; v++) {
          acc += hist[v];
          if (acc >= p5Target && p5 === 0) p5 = v;
          if (acc >= p95Target) {
            p95 = v;
            break;
          }
        }
        const contrastRange = p95 - p5;

        const gridCols = 8;
        const gridRows = 8;
        const tileVars: number[] = [];
        const tw = Math.floor(cropW / gridCols);
        const th = Math.floor(cropH / gridRows);

        for (let gr = 0; gr < gridRows; gr++) {
          for (let gc = 0; gc < gridCols; gc++) {
            const x0 = Math.max(1, gc * tw);
            const y0 = Math.max(1, gr * th);
            const x1 = Math.min(cropW - 2, (gc + 1) * tw);
            const y1 = Math.min(cropH - 2, (gr + 1) * th);
            let sum = 0, sqSum = 0, cnt = 0;
            for (let y = y0; y < y1; y++) {
              for (let x = x0; x < x1; x++) {
                const c = gray[y * cropW + x];
                const lap =
                  4 * c -
                  gray[y * cropW + (x - 1)] -
                  gray[y * cropW + (x + 1)] -
                  gray[(y - 1) * cropW + x] -
                  gray[(y + 1) * cropW + x];
                sum += lap;
                sqSum += lap * lap;
                cnt++;
              }
            }
            if (cnt > 0) {
              const mean = sum / cnt;
              tileVars.push(Math.max(0, sqSum / cnt - mean * mean));
            }
          }
        }

        tileVars.sort((a, b) => b - a);
        const topCount = Math.max(1, Math.floor(tileVars.length * 0.25));
        const topAvgVar = tileVars.slice(0, topCount).reduce((s, v) => s + v, 0) / topCount;
        const blurScore = Number(topAvgVar.toFixed(1));
        const isBlurry = contrastRange < 28 || blurScore < 14;

        resolve({
          readable: !isBlurry,
          isBlurry,
          blurScore,
          contrastRange,
          width: origW,
          height: origH
        });
      } catch {
        URL.revokeObjectURL(url);
        resolve({ readable: true, isBlurry: false, blurScore: 100, contrastRange: 100, width: 800, height: 600 });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ readable: false, isBlurry: true, blurScore: 0, contrastRange: 0, width: 0, height: 0 });
    };
    img.src = url;
  });
}

async function renderCanvasVariant(
  file: File,
  opts: { maxDim: number; minWidth?: number; filter?: string; mime: 'image/jpeg' | 'image/png'; quality?: number }
): Promise<File> {
  return new Promise<File>(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { width, height } = img;
        if (opts.minWidth && width < opts.minWidth) {
          const up = Math.min(2.2, opts.minWidth / Math.max(width, 1));
          width = Math.round(width * up);
          height = Math.round(height * up);
        }
        if (width > opts.maxDim || height > opts.maxDim) {
          const scale = Math.min(opts.maxDim / width, opts.maxDim / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        if (opts.filter) {
          ctx.filter = opts.filter;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          blob => {
            URL.revokeObjectURL(url);
            if (!blob) {
              resolve(file);
              return;
            }
            const ext = opts.mime === 'image/png' ? 'png' : 'jpg';
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'voter_id';
            resolve(new File([blob], `${baseName}.${ext}`, { type: opts.mime }));
          },
          opts.mime,
          opts.quality ?? 0.94
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export async function normalizeDocumentFile(file: File): Promise<File> {
  // Always draw through <img> -> <canvas> so browser EXIF orientation on phone JPEGs is normalized upright!
  const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const rendered = await renderCanvasVariant(file, {
    maxDim: 1800,
    mime,
    quality: 0.93
  });
  return rendered.size <= MAX_VOTER_ID_FILE_BYTES ? rendered : file;
}

async function scanViaServer(targetFile: File) {
  const formPayload = new FormData();
  formPayload.append('document', targetFile);
  return apiRequest<any>('/api/documents/scan-id', {
    method: 'POST',
    body: formPayload,
    isFormData: true
  });
}

export async function scanVoterIdCard(
  rawFile: File,
  onProgress?: (pct: number) => void
): Promise<ScannedVoterCard> {
  const nameLower = rawFile.name.toLowerCase();
  const isAllowedType =
    SUPPORTED_IMAGE_MIME_TYPES.has(rawFile.type.toLowerCase()) || /\.(jpe?g|png)$/i.test(nameLower);

  if (!isAllowedType) {
    return {
      normalizedFile: rawFile,
      isValidVoterId: false,
      rejectedReason: 'UNSUPPORTED_FORMAT',
      errorMessage: 'Invalid Document! Please upload a supported image format (JPG, JPEG, or PNG).',
      ocrStatus: 'failed',
      epicNumber: '',
      fullName: '',
      dob: '',
      gender: '',
      state: '',
      district: '',
      constituency: '',
      readableSummary: '',
      source: 'rejected'
    };
  }

  if (rawFile.size > MAX_VOTER_ID_FILE_BYTES) {
    return {
      normalizedFile: rawFile,
      isValidVoterId: false,
      rejectedReason: 'MAX_SIZE_EXCEEDED',
      errorMessage: 'Maximum File Size Exceeded! Please upload an image smaller than or equal to 5 MB.',
      ocrStatus: 'failed',
      epicNumber: '',
      fullName: '',
      dob: '',
      gender: '',
      state: '',
      district: '',
      constituency: '',
      readableSummary: '',
      source: 'rejected'
    };
  }

  onProgress?.(12);
  const qualityReport = await analyzeImageQuality(rawFile);
  if (qualityReport.isBlurry || !qualityReport.readable) {
    onProgress?.(100);
    return {
      normalizedFile: rawFile,
      isValidVoterId: false,
      rejectedReason: 'BLURRY_IMAGE',
      errorMessage: 'Blurred Image Detected! Please upload a clear Voter ID card.',
      qualityReport,
      ocrStatus: 'failed',
      epicNumber: '',
      fullName: '',
      dob: '',
      gender: '',
      state: '',
      district: '',
      constituency: '',
      readableSummary: '',
      source: 'rejected'
    };
  }

  onProgress?.(25);
  const normalizedFile = await normalizeDocumentFile(rawFile);
  const idPhotoDescriptor = await extractFaceDescriptorFromImageFile(normalizedFile).catch(() => null);

  let merged: {
    isVoterIdCard: boolean;
    epicNumber: string;
    fullName: string;
    dob: string;
    gender: Gender | '';
    state: string;
    district: string;
    constituency: string;
    source: 'gemini_vision' | 'local_ocr';
    unreadableImage?: boolean;
  } = {
    isVoterIdCard: false,
    epicNumber: '',
    fullName: '',
    dob: '',
    gender: '',
    state: '',
    district: '',
    constituency: '',
    source: 'local_ocr'
  };

  // Pass 1: Upright full-color normalized card scan via Server OCR
  try {
    onProgress?.(45);
    const { ok, data } = await scanViaServer(normalizedFile);
    if (ok && data?.success && data?.extracted && data.extracted.isVoterIdCard !== false) {
      const ex = data.extracted;
      merged = {
        isVoterIdCard: true,
        epicNumber: ex.epicNumber || '',
        fullName: ex.fullName || '',
        dob: ex.dob || '',
        gender: (ex.gender as Gender | '') || '',
        state: ex.state || '',
        district: ex.district || '',
        constituency: ex.constituency || '',
        source: data.ocrEngine === 'gemini_vision' ? 'gemini_vision' : 'local_ocr'
      };
    } else if (data?.unreadableImage) {
      merged.unreadableImage = true;
    }

    // Pass 2: If card hasn't confirmed yet OR any of (epicNumber, fullName, dob, gender) is still empty,
    // send an upscaled crisp grayscale image pass to recover missed dark/pastel card text!
    if (
      merged.source !== 'gemini_vision' &&
      (!merged.isVoterIdCard || !merged.epicNumber || !merged.fullName || !merged.dob || !merged.gender)
    ) {
      onProgress?.(72);
      const enhancedFile = await renderCanvasVariant(rawFile, {
        maxDim: 2000,
        minWidth: 1400,
        filter: 'grayscale(100%) contrast(135%)',
        mime: 'image/png'
      });
      const r2 = await scanViaServer(enhancedFile);
      if (r2.ok && r2.data?.success && r2.data?.extracted && r2.data.extracted.isVoterIdCard !== false) {
        const ex2 = r2.data.extracted;
        merged.isVoterIdCard = true;
        merged.epicNumber = merged.epicNumber || ex2.epicNumber || '';
        merged.fullName = merged.fullName || ex2.fullName || '';
        merged.dob = merged.dob || ex2.dob || '';
        merged.gender = merged.gender || (ex2.gender as Gender | '') || '';
        merged.state = merged.state || ex2.state || '';
        merged.district = merged.district || ex2.district || '';
        merged.constituency = merged.constituency || ex2.constituency || '';
      } else if (r2.data?.unreadableImage && !merged.isVoterIdCard) {
        merged.unreadableImage = true;
      }
    }
  } catch {
    // Fall through cleanly to browser OCR below
  }

  // Pass 3: Client Browser Tesseract fallback if server returned nothing conclusive
  if (!merged.isVoterIdCard) {
    try {
      onProgress?.(85);
      const Tesseract = await import('tesseract.js');
      const res = await Tesseract.recognize(normalizedFile, 'eng');
      const rawText = String(res?.data?.text || '').trim();
      const parsed = parseAndClassifyVoterCardText(rawText);
      if (parsed.isVoterIdCard) {
        merged = {
          isVoterIdCard: true,
          epicNumber: parsed.epicNumber,
          fullName: parsed.fullName,
          dob: parsed.dob,
          gender: parsed.gender,
          state: parsed.state,
          district: parsed.district,
          constituency: parsed.constituency,
          source: 'local_ocr'
        };
      } else if (rawText.length < 15) {
        merged.unreadableImage = true;
      }
    } catch {
      // Ignore browser fallback failure
    }
  }

  onProgress?.(100);

  if (!merged.isVoterIdCard) {
    const softUnreadable = Boolean(merged.unreadableImage) && qualityReport.blurScore < 35;
    return {
      normalizedFile,
      isValidVoterId: false,
      rejectedReason: softUnreadable ? 'BLURRY_IMAGE' : 'NOT_VOTER_ID',
      errorMessage: softUnreadable
        ? 'Blurred Image Detected! Please upload a clear Voter ID card.'
        : 'Invalid Document! Please upload a valid Indian Voter ID card.',
      qualityReport,
      ocrStatus: 'failed',
      epicNumber: '',
      fullName: '',
      dob: '',
      gender: '',
      state: '',
      district: '',
      constituency: '',
      readableSummary: '',
      source: 'rejected'
    };
  }

  const parts: string[] = [];
  if (merged.epicNumber) parts.push(`EPIC: ${merged.epicNumber}`);
  if (merged.fullName) parts.push(`Name: ${merged.fullName}`);
  if (merged.dob) parts.push(`DOB: ${merged.dob}`);
  if (merged.gender) parts.push(`Gender: ${merged.gender}`);
  if (merged.constituency) parts.push(`Constituency: ${merged.constituency}`);

  return {
    normalizedFile,
    isValidVoterId: true,
    qualityReport,
    ocrStatus: 'completed',
    epicNumber: merged.epicNumber,
    fullName: merged.fullName,
    dob: merged.dob,
    gender: merged.gender,
    state: merged.state,
    district: merged.district,
    constituency: merged.constituency,
    readableSummary: parts.length > 0 ? parts.join(' • ') : 'Voter ID Verified Successfully!',
    source: merged.source,
    idPhotoDescriptor
  };
}

