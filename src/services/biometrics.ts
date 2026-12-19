/**
 * Real Browser Neural Face Detection, 68-Point Eye Aspect Ratio (EAR) Blink Liveness,
 * Motion Anti-Spoofing, and 128-dim ResNet Face Recognition Embeddings (@vladmandic/face-api).
 */
import * as faceapi from '@vladmandic/face-api';

export interface FrameAnalysis {
  faceCount: number;
  brightness: number;
  lightingOk: boolean;
  eyeOpennessMetric: number;
  motionDelta: number;
  faceBox?: { x: number; y: number; width: number; height: number };
  descriptor?: number[];
  guidance: string;
}

let modelsLoaded = false;
let modelsLoadingPromise: Promise<boolean> | null = null;

/**
 * Loads TinyFaceDetector, FaceLandmark68TinyNet, and FaceRecognitionNet from /models.
 */
export async function ensureFaceModelsLoaded(): Promise<boolean> {
  if (modelsLoaded) return true;
  if (modelsLoadingPromise) return modelsLoadingPromise;

  modelsLoadingPromise = (async () => {
    try {
      const tfAny = (faceapi as any).tf;
      if (tfAny?.setBackend && tfAny?.ready) {
        try {
          await tfAny.setBackend('webgl');
          await tfAny.ready();
          // Verify WebGL shaders actually execute cleanly on this GPU driver; fall back to CPU if not
          if (tfAny.tensor) {
            const probe = tfAny.tensor([1, 2, 3]);
            const out = probe.mul(2).dataSync();
            probe.dispose();
            if (!out || out[0] !== 2) throw new Error('WebGL probe invalid');
          }
        } catch {
          await tfAny.setBackend('cpu');
          await tfAny.ready();
        }
      }
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri('/models'),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri('/models'),
        faceapi.nets.faceRecognitionNet.loadFromUri('/models')
      ]);
      modelsLoaded = true;
      return true;
    } catch {
      modelsLoadingPromise = null;
      return false;
    }
  })();

  return modelsLoadingPromise;
}

function unitNormalize(vec: ArrayLike<number>): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq) || 1;
  const out: number[] = new Array(vec.length);
  for (let i = 0; i < vec.length; i++) {
    out[i] = Number((vec[i] / norm).toFixed(5));
  }
  return out;
}

function distPt(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function eyeAspectRatio(pts: Array<{ x: number; y: number }>): number {
  if (pts.length < 6) return 0;
  const v1 = distPt(pts[1], pts[5]);
  const v2 = distPt(pts[2], pts[4]);
  const h = distPt(pts[0], pts[3]);
  return h > 0.5 ? (v1 + v2) / (2 * h) : 0;
}

export function computeEyeAspectRatioFromLandmarks(landmarks: faceapi.FaceLandmarks68): number {
  const left = eyeAspectRatio(landmarks.getLeftEye());
  const right = eyeAspectRatio(landmarks.getRightEye());
  if (left > 0 && right > 0) return Number(((left + right) / 2).toFixed(4));
  return Number((left || right || 0).toFixed(4));
}

/**
 * Extracts a normalized 128-dim neural face recognition descriptor from an uploaded Voter ID image file.
 */
export async function extractFaceDescriptorFromImageFile(file: File): Promise<number[] | null> {
  if (!file.type.startsWith('image/')) return null;
  const ready = await ensureFaceModelsLoaded();
  if (!ready) return null;

  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      try {
        const maxSide = 768;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        // Upscale tiny card thumbnails slightly so small Voter ID portraits meet TinyFaceDetector minimum input size
        const upScale = Math.max(img.width, img.height) < 360 ? Math.min(2, 480 / Math.max(1, img.width, img.height)) : scale;
        const w = Math.max(120, Math.round(img.width * upScale));
        const h = Math.max(120, Math.round(img.height * upScale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        let detections = await faceapi
          .detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.28 }))
          .withFaceLandmarks(true)
          .withFaceDescriptors();

        if (detections.length === 0) {
          detections = await faceapi
            .detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: 0.18 }))
            .withFaceLandmarks(true)
            .withFaceDescriptors();
        }

        URL.revokeObjectURL(url);
        if (detections.length === 0) {
          resolve(null);
          return;
        }

        // Select the largest prominent face portrait on the ID document
        detections.sort((a, b) => {
          const areaA = a.detection.box.width * a.detection.box.height;
          const areaB = b.detection.box.width * b.detection.box.height;
          return areaB - areaA;
        });

        resolve(unitNormalize(detections[0].descriptor));
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Extracts a fresh 128-dim neural face embedding directly from the live video feed at verification/enrollment time.
 */
export async function extractLiveFaceDescriptorFromVideo(video: HTMLVideoElement): Promise<number[] | null> {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
  const ready = await ensureFaceModelsLoaded();
  if (!ready) return null;

  const scale = Math.min(1, 512 / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.max(160, Math.round(video.videoWidth * scale));
  const h = Math.max(120, Math.round(video.videoHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);

  let det: any = null;
  try {
    det = await faceapi
      .detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.24 }))
      .withFaceLandmarks(true)
      .withFaceDescriptor();
  } catch {
    det = null;
  }

  if (!det?.descriptor) {
    const boostCanvas = document.createElement('canvas');
    boostCanvas.width = w;
    boostCanvas.height = h;
    const bctx = boostCanvas.getContext('2d', { willReadFrequently: true });
    if (bctx) {
      bctx.filter = 'brightness(1.35) contrast(1.15)';
      bctx.drawImage(video, 0, 0, w, h);
      try {
        det = await faceapi
          .detectSingleFace(boostCanvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.18 }))
          .withFaceLandmarks(true)
          .withFaceDescriptor();
      } catch {
        det = null;
      }
    }
  }

  if (!det?.descriptor) return null;
  return unitNormalize(det.descriptor);
}

/**
 * Analyzes each live webcam frame for brightness, frame micro-motion anti-spoofing,
 * single-face presence, and 68-landmark Eye Aspect Ratio (EAR).
 */
export async function analyzeLiveVideoFrame(
  video: HTMLVideoElement,
  workCanvas: HTMLCanvasElement,
  prevGrayRef: { current: Float32Array | null }
): Promise<FrameAnalysis> {
  const w = 240;
  const h = 180;
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.readyState < 2) {
    return {
      faceCount: 0,
      brightness: 0,
      lightingOk: false,
      eyeOpennessMetric: 0,
      motionDelta: 0,
      guidance: 'Initializing camera feed...'
    };
  }

  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Lightweight luminance & motion pass
  const gray = new Float32Array(w * h);
  let brightnessSum = 0;
  let diffSum = 0;
  const prevGray = prevGrayRef.current;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = lum;
    brightnessSum += lum;
    if (prevGray && prevGray.length === gray.length) {
      diffSum += Math.abs(lum - prevGray[p]);
    }
  }
  prevGrayRef.current = gray;

  const brightness = brightnessSum / (w * h);
  const motionDelta = prevGray ? diffSum / (w * h * 255) : 0;
  const lightingOk = brightness >= 14 && brightness <= 246;

  if (!lightingOk) {
    return {
      faceCount: 0,
      brightness,
      lightingOk: false,
      eyeOpennessMetric: 0,
      motionDelta,
      guidance:
        brightness < 14
          ? 'Camera frame is pitch dark or lens covered. Add front light.'
          : 'Image is overexposed. Reduce direct glare.'
    };
  }

  const ready = await ensureFaceModelsLoaded();
  if (!ready) {
    return {
      faceCount: 0,
      brightness,
      lightingOk: true,
      eyeOpennessMetric: 0,
      motionDelta,
      guidance: 'Loading Neural Face Recognition models...'
    };
  }

  let detections: Array<any> = [];
  try {
    if (brightness < 65) {
      ctx.save();
      ctx.filter = 'brightness(1.35) contrast(1.15)';
      ctx.drawImage(video, 0, 0, w, h);
      ctx.restore();
    }
    detections = await faceapi
      .detectAllFaces(workCanvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.24 }))
      .withFaceLandmarks(true);
    if (detections.length === 0) {
      detections = await faceapi
        .detectAllFaces(workCanvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.18 }))
        .withFaceLandmarks(true);
    }
  } catch {
    // Switch cleanly to CPU backend if GPU/WebGL driver fails mid-stream
    try {
      const tfAny = (faceapi as any).tf;
      if (tfAny?.getBackend?.() !== 'cpu' && tfAny?.setBackend) {
        await tfAny.setBackend('cpu');
        await tfAny.ready();
        detections = await faceapi
          .detectAllFaces(workCanvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.22 }))
          .withFaceLandmarks(true);
      }
    } catch {
      detections = [];
    }
  }

  if (detections.length === 0) {
    return {
      faceCount: 0,
      brightness,
      lightingOk: true,
      eyeOpennessMetric: 0,
      motionDelta,
      guidance: 'No face detected. Face the camera clearly inside the oval frame.'
    };
  }

  if (detections.length > 1) {
    return {
      faceCount: detections.length,
      brightness,
      lightingOk: true,
      eyeOpennessMetric: 0,
      motionDelta,
      guidance: 'Multiple faces detected! Ensure only the voter is visible in front of the camera.'
    };
  }

  const primary = detections[0];
  const bb = primary.detection.box;
  const ear = computeEyeAspectRatioFromLandmarks(primary.landmarks);

  return {
    faceCount: 1,
    brightness,
    lightingOk: true,
    eyeOpennessMetric: ear,
    motionDelta,
    faceBox: { x: bb.x, y: bb.y, width: bb.width, height: bb.height },
    guidance: 'Face centered! Blink naturally twice to verify liveness.'
  };
}
