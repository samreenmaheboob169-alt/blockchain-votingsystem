import { GoogleGenAI } from '@google/genai';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  extractEpicFromText,
  extractDobFromText,
  extractGenderFromText,
  parseAndClassifyVoterCardText,
  type ParsedVoterCardText
} from '../src/utils/voterIdParser.ts';

const require = createRequire(import.meta.url);

export interface ExtractedVoterCardData {
  isVoterIdCard: boolean;
  epicNumber: string;
  fullName: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other' | '';
  state: string;
  district: string;
  constituency: string;
  readableSummary: string;
}

export interface ServerOcrResult {
  ok: boolean;
  providerAvailable: boolean;
  ocrEngine?: 'gemini_vision' | 'tesseract_server';
  unreadableImage?: boolean;
  data?: ExtractedVoterCardData;
  errorMessage?: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });
}

export function normalizeExtractedEpic(raw: string): string {
  return extractEpicFromText(raw);
}

function normalizeDob(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  return extractDobFromText(cleaned);
}

function normalizeGender(raw: string): 'Male' | 'Female' | 'Other' | '' {
  const g = extractGenderFromText(raw);
  if (g === 'Male' || g === 'Female' || g === 'Other') return g;
  return '';
}

function buildSummary(d: Partial<ExtractedVoterCardData>): string {
  const parts: string[] = [];
  if (d.epicNumber) parts.push(`EPIC: ${d.epicNumber}`);
  if (d.fullName) parts.push(`Name: ${d.fullName}`);
  if (d.dob) parts.push(`DOB: ${d.dob}`);
  if (d.gender) parts.push(`Gender: ${d.gender}`);
  if (d.constituency) parts.push(`Constituency: ${d.constituency}`);
  return parts.length > 0 ? parts.join(' • ') : 'Voter ID Verified Successfully!';
}

function hasDecodableImageDimensions(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 256) return false;
  if (mimeType === 'image/png') {
    return buffer.length >= 24 && buffer.toString('ascii', 12, 16) === 'IHDR';
  }
  return mimeType === 'image/jpeg' || mimeType === 'image/jpg' || mimeType === 'image/webp';
}

function mergeParsed(base: ParsedVoterCardText, next: ParsedVoterCardText): ParsedVoterCardText {
  return {
    isVoterIdCard: base.isVoterIdCard || next.isVoterIdCard,
    epicNumber: base.epicNumber || next.epicNumber,
    fullName: base.fullName || next.fullName,
    dob: base.dob || next.dob,
    gender: base.gender || next.gender,
    state: base.state || next.state,
    district: base.district || next.district,
    constituency: base.constituency || next.constituency
  };
}

export async function extractVoterIdLocalWithTesseract(params: {
  buffer: Buffer;
  mimeType: string;
}): Promise<ServerOcrResult> {
  if (!hasDecodableImageDimensions(params.buffer, params.mimeType)) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: 'Server vision scan unavailable or image payload could not be decoded.'
    };
  }

  let worker: any = null;
  try {
    const Tesseract = require('tesseract.js');
    worker = await Tesseract.createWorker('eng', 1, { cachePath: path.join(os.tmpdir(), 'electrachain-tess-cache') });

    // Pass 1: Default Auto Segmentation (PSM 3)
    const rAuto = await worker.recognize(params.buffer);
    const textAuto = String(rAuto?.data?.text || '').trim();
    const confAuto = Number(rAuto?.data?.confidence ?? 0);
    let bestText = textAuto;
    let maxConf = confAuto;
    let merged = parseAndClassifyVoterCardText(textAuto);

    // Pass 2 & 3: If Voter ID is borderline or any core field is missing, also scan Single-Block (PSM 6) & Sparse (PSM 11)
    if (
      !merged.isVoterIdCard ||
      !merged.epicNumber ||
      !merged.fullName ||
      !merged.dob ||
      !merged.gender
    ) {
      for (const psmMode of [Tesseract.PSM.SINGLE_BLOCK, Tesseract.PSM.SPARSE_TEXT]) {
        await worker.setParameters({ tessedit_pageseg_mode: psmMode });
        const rExtra = await worker.recognize(params.buffer);
        const extraText = String(rExtra?.data?.text || '').trim();
        const extraConf = Number(rExtra?.data?.confidence ?? 0);
        if (extraText.length > bestText.length) bestText = extraText;
        if (extraConf > maxConf) maxConf = extraConf;
        if (extraText) {
          merged = mergeParsed(merged, parseAndClassifyVoterCardText(extraText));
        }
        if (merged.isVoterIdCard && merged.epicNumber && merged.fullName && merged.dob && merged.gender) {
          break;
        }
      }
      // Also classify combined text across passes in case header was in pass 1 and fields in pass 2
      if (!merged.isVoterIdCard && bestText) {
        merged = mergeParsed(merged, parseAndClassifyVoterCardText(`${textAuto}\n${bestText}`));
      }
    }

    await worker.terminate();
    worker = null;

    if (!bestText || (bestText.length < 15 && maxConf < 15)) {
      return {
        ok: true,
        providerAvailable: false,
        ocrEngine: 'tesseract_server',
        unreadableImage: true,
        data: {
          isVoterIdCard: false,
          epicNumber: '',
          fullName: '',
          dob: '',
          gender: '',
          state: '',
          district: '',
          constituency: '',
          readableSummary: ''
        }
      };
    }

    const gender: 'Male' | 'Female' | 'Other' | '' =
      merged.gender === 'Male' || merged.gender === 'Female' || merged.gender === 'Other' ? merged.gender : '';

    return {
      ok: true,
      providerAvailable: false,
      ocrEngine: 'tesseract_server',
      data: {
        isVoterIdCard: merged.isVoterIdCard,
        epicNumber: merged.epicNumber,
        fullName: merged.fullName,
        dob: merged.dob,
        gender,
        state: merged.state,
        district: merged.district,
        constituency: merged.constituency,
        readableSummary: merged.isVoterIdCard ? buildSummary({ ...merged, gender }) : ''
      }
    };
  } catch (err: any) {
    if (worker) {
      try {
        await worker.terminate();
      } catch {}
    }
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: err?.message || 'Local server OCR could not inspect image.'
    };
  }
}

export async function extractVoterIdWithGemini(params: {
  buffer: Buffer;
  mimeType: string;
}): Promise<ServerOcrResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: 'GEMINI_API_KEY is not configured on the server.'
    };
  }

  const normalizedMime = params.mimeType === 'image/jpg' ? 'image/jpeg' : params.mimeType;
  const isPdf = normalizedMime === 'application/pdf';
  const base64Data = params.buffer.toString('base64');

  const prompt = [
    'Extract all visible voter identity details from this uploaded Voter ID card image or document (including Indian Election Commission EPIC cards in English or regional languages).',
    'Carefully read the EPIC / Voter ID number printed on the card (typically 3 uppercase letters followed by 7 digits like ABC1234567, or legacy format XX/00/000/000000). Ignore any spaces between letters and digits.',
    'CRITICAL: Extract ONLY the Elector / Cardholder own Name into fullName. NEVER put Father\'s Name, Husband\'s Name, Mother\'s Name, Guardian\'s Name, or S/O / W/O / D/O (पिता / पति का नाम) into fullName. If the cardholder own name is unclear or only a relation name is readable, leave fullName empty.',
    'Extract Date of Birth in YYYY-MM-DD format only if exact date is printed (leave empty if only age/year appears), Gender (Male, Female, or Other), and any State, District, or Constituency name visible.',
    'Set isVoterIdCard to false if the image is a random photo, selfie, scenery, Aadhaar card, PAN card, driving licence, passport, or unrelated document.'
  ].join(' ');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: [
        isPdf
          ? { type: 'document', mime_type: 'application/pdf', data: base64Data }
          : { type: 'image', mime_type: normalizedMime, data: base64Data },
        { type: 'text', text: prompt }
      ],
      system_instruction:
        'You are an accurate optical document parser for citizen Voter ID / EPIC cards. Return only clean structured JSON matching the schema.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            isVoterIdCard: { type: 'boolean' },
            epicNumber: { type: 'string' },
            fullName: { type: 'string' },
            dob: { type: 'string' },
            gender: { type: 'string' },
            state: { type: 'string' },
            district: { type: 'string' },
            constituency: { type: 'string' },
            readableSummary: { type: 'string' }
          },
          required: [
            'isVoterIdCard',
            'epicNumber',
            'fullName',
            'dob',
            'gender',
            'state',
            'district',
            'constituency',
            'readableSummary'
          ]
        }
      },
      store: false
    });

    const rawJson = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawJson) as Partial<ExtractedVoterCardData>;

    const epicNumber = normalizeExtractedEpic(parsed.epicNumber || '');
    const fullName = String(parsed.fullName || '').trim();
    const dob = normalizeDob(parsed.dob || '');
    const gender = normalizeGender(parsed.gender || '');
    const state = String(parsed.state || '').trim();
    const district = String(parsed.district || '').trim();
    const constituency = String(parsed.constituency || '').trim();

    return {
      ok: true,
      providerAvailable: true,
      ocrEngine: 'gemini_vision',
      data: {
        isVoterIdCard: Boolean(parsed.isVoterIdCard ?? true),
        epicNumber,
        fullName,
        dob,
        gender,
        state,
        district,
        constituency,
        readableSummary: buildSummary({ epicNumber, fullName, dob, gender, constituency })
      }
    };
  } catch (err: any) {
    return {
      ok: false,
      providerAvailable: true,
      errorMessage: err?.message || 'Unable to scan document with Gemini Vision.'
    };
  }
}

