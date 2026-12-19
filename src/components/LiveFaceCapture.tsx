import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  Eye,
  ShieldCheck,
  RefreshCw,
  UserCheck,
  HelpCircle
} from 'lucide-react';
import {
  analyzeLiveVideoFrame,
  ensureFaceModelsLoaded,
  extractLiveFaceDescriptorFromVideo,
  FrameAnalysis
} from '../services/biometrics';
import { apiRequest } from '../services/api';
import { ElectraChainStore } from '../services/store';

interface LiveFaceCaptureProps {
  mode: 'enroll' | 'verify';
  electionId?: string;
  onSuccess: (payload: { verificationId?: string; similarityScore?: number }) => void;
  onManualReviewRequested?: () => void;
  onRefreshStatus?: () => Promise<void> | void;
}

export const LiveFaceCapture: React.FC<LiveFaceCaptureProps> = ({
  mode,
  electionId,
  onSuccess,
  onManualReviewRequested,
  onRefreshStatus
}) => {
  const currentUser = ElectraChainStore.getCurrentUser();
  const isManualPending = currentUser?.faceReviewStatus === 'manual_review_requested';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevGrayRef = useRef<Float32Array | null>(null);
  const intervalRef = useRef<number | null>(null);

  // Blink detection rolling baseline
  const baselineEyeRef = useRef<number[]>([]);
  const isEyeClosedRef = useRef<boolean>(false);
  const blinkCountRef = useRef<number>(0);
  const motionSamplesRef = useRef<number[]>([]);
  const latestDescriptorRef = useRef<number[]>([]);
  const analyzingFrameRef = useRef<boolean>(false);
  const eyeClosedFramesRef = useRef<number>(0);
  const minClosedEyeRef = useRef<number>(Infinity);
  const lastBlinkAtRef = useRef<number>(0);
  const autoTriggeredRef = useRef<boolean>(false);

  const [consentChecked, setConsentChecked] = useState(false);
  const [consentHighlight, setConsentHighlight] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [analysis, setAnalysis] = useState<FrameAnalysis | null>(null);
  const [blinkCount, setBlinkCount] = useState(0);
  const [motionScore, setMotionScore] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState<'info' | 'success' | 'error' | 'warning'>('info');
  const [showManualFallback, setShowManualFallback] = useState(isManualPending);
  const [manualReason, setManualReason] = useState('');
  const [manualSubmitted, setManualSubmitted] = useState(isManualPending);
  const [checkingApproval, setCheckingApproval] = useState(false);

  const stopCamera = () => {
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    // Warm up Face Recognition AI models immediately on view load
    void ensureFaceModelsLoaded();
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      const vid = videoRef.current;
      if (vid.srcObject !== streamRef.current) {
        vid.srcObject = streamRef.current;
      }
      vid.play().catch(() => {});
    }
  }, [cameraActive]);

  const resetLivenessCounters = () => {
    baselineEyeRef.current = [];
    isEyeClosedRef.current = false;
    eyeClosedFramesRef.current = 0;
    minClosedEyeRef.current = Infinity;
    lastBlinkAtRef.current = 0;
    blinkCountRef.current = 0;
    motionSamplesRef.current = [];
    latestDescriptorRef.current = [];
    autoTriggeredRef.current = false;
    setBlinkCount(0);
    setMotionScore(0);
  };

  const handleStartCamera = async () => {
    if (!consentChecked) {
      setConsentHighlight(true);
      setStatusType('warning');
      setStatusMessage('Check the "Biometric Processing Consent" box above before starting your camera.');
      window.setTimeout(() => setConsentHighlight(false), 2600);
      return;
    }
    setCameraError('');
    setStatusMessage('');
    resetLivenessCounters();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is not supported on this browser/device. Use the accessible Manual Verification route below.');
      setShowManualFallback(true);
      return;
    }

    stopCamera();
    setStatusType('info');
    setStatusMessage('Loading Neural Face Recognition AI & opening camera...');

    const tryAcquireStream = async (): Promise<MediaStream> => {
      const attempts: MediaStreamConstraints[] = [
        { video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
        { video: true, audio: false }
      ];
      let lastErr: any = null;
      for (const constraints of attempts) {
        try {
          return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err: any) {
          lastErr = err;
          if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
            throw err;
          }
        }
      }
      // Fallback: enumerate all physical video inputs (bypasses IR/Windows Hello camera conflicts)
      if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const videoDevices = devices.filter(d => d.kind === 'videoinput' && d.deviceId);
        for (const dev of videoDevices) {
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: dev.deviceId } },
              audio: false
            });
          } catch (err: any) {
            lastErr = err;
          }
        }
      }
      throw lastErr || new Error('No accessible camera stream');
    };

    try {
      const [modelsOk, stream] = await Promise.all([
        ensureFaceModelsLoaded(),
        tryAcquireStream()
      ]);
      if (!modelsOk) {
        setStatusType('warning');
        setStatusMessage('Face Recognition AI models are loading; retrying automatically...');
      } else {
        setStatusMessage('');
      }
      streamRef.current = stream;
      setCameraActive(true);

      intervalRef.current = window.setInterval(async () => {
        if (!videoRef.current || !canvasRef.current || analyzingFrameRef.current) return;
        analyzingFrameRef.current = true;
        try {
        const result = await analyzeLiveVideoFrame(videoRef.current, canvasRef.current, prevGrayRef);
        setAnalysis(result);

        if (result.faceCount === 1 && result.lightingOk) {
          if (result.descriptor && result.descriptor.length >= 16) {
            latestDescriptorRef.current = result.descriptor;
          }

          // Track natural motion score (anti-spoofing against static photo)
          let avgMotion = 0;
          if (prevGrayRef.current) {
            motionSamplesRef.current.push(result.motionDelta);
            if (motionSamplesRef.current.length > 22) motionSamplesRef.current.shift();
            avgMotion =
              motionSamplesRef.current.reduce((a, b) => a + b, 0) / motionSamplesRef.current.length;
            setMotionScore(avgMotion);
          }

          // Real 68-landmark Eye Aspect Ratio (EAR) blink detection (~0.26-0.36 open, <=0.22 closed)
          const eyeVal = result.eyeOpennessMetric;
          if (eyeVal > 0) {
            baselineEyeRef.current.push(eyeVal);
            if (baselineEyeRef.current.length > 18) baselineEyeRef.current.shift();
            const sorted = [...baselineEyeRef.current].sort((a, b) => a - b);
            const highRef = sorted[Math.floor(sorted.length * 0.80)] || eyeVal;

            if (
              !isEyeClosedRef.current &&
              baselineEyeRef.current.length >= 4 &&
              eyeVal < Math.min(highRef * 0.86, highRef - 0.025)
            ) {
              isEyeClosedRef.current = true;
              eyeClosedFramesRef.current = 1;
              minClosedEyeRef.current = eyeVal;
            } else if (isEyeClosedRef.current) {
              eyeClosedFramesRef.current += 1;
              minClosedEyeRef.current = Math.min(minClosedEyeRef.current, eyeVal);
              const recovered =
                eyeVal >= highRef * 0.91 ||
                (eyeClosedFramesRef.current >= 2 && eyeVal >= minClosedEyeRef.current * 1.10);
              if (recovered) {
                isEyeClosedRef.current = false;
                const nowMs = Date.now();
                if (
                  eyeClosedFramesRef.current >= 1 &&
                  eyeClosedFramesRef.current <= 10 &&
                  nowMs - lastBlinkAtRef.current >= 220
                ) {
                  lastBlinkAtRef.current = nowMs;
                  blinkCountRef.current += 1;
                  setBlinkCount(blinkCountRef.current);
                }
                eyeClosedFramesRef.current = 0;
                minClosedEyeRef.current = Infinity;
              } else if (eyeClosedFramesRef.current > 11) {
                isEyeClosedRef.current = false;
                eyeClosedFramesRef.current = 0;
                minClosedEyeRef.current = Infinity;
                baselineEyeRef.current = [eyeVal];
              }
            }
          }

          // Automatically proceed once 2 blinks + live micro-motion are verified in voting mode
          if (
            mode === 'verify' &&
            blinkCountRef.current >= 2 &&
            avgMotion >= 0.0045 &&
            motionSamplesRef.current.length >= 3 &&
            !autoTriggeredRef.current
          ) {
            autoTriggeredRef.current = true;
            setStatusType('info');
            setStatusMessage('2/2 blinks detected! Extracting 128-dim face embedding and verifying identity...');
            window.setTimeout(() => {
              void submitVerificationCapture(result.faceCount, avgMotion);
            }, 140);
          }
        }
        } finally {
          analyzingFrameRef.current = false;
        }
      }, 125);
    } catch (err: any) {
      setStatusMessage('');
      const name = String(err?.name || '');
      let msg = 'No working camera was detected on this device. Check Windows Privacy Camera permissions or use Manual Verification below.';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        msg = 'Camera permission was denied. Click the camera/lock icon in your browser address bar to allow camera access, then retry (or request Manual Verification below).';
      } else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
        msg = 'Your webcam is currently busy or locked by another browser tab or application (such as Zoom, Camera app, or another tab). Close other camera uses and click Retry, or request Manual Verification below.';
      } else if (name === 'SecurityError' || !window.isSecureContext) {
        msg = 'Camera access requires HTTPS or http://localhost. Open http://localhost:3000 or an HTTPS deployment URL to enable live camera.';
      }
      setCameraError(msg);
      setShowManualFallback(true);
    }
  };

  const submitVerificationCapture = async (detectedFaceCount?: number, measuredMotion?: number) => {
    const fc = detectedFaceCount ?? analysis?.faceCount ?? 0;
    const ms = measuredMotion ?? motionScore;

    if (fc !== 1) {
      setStatusType('error');
      setStatusMessage(analysis?.guidance || 'Ensure exactly one well-lit face is centered in the frame.');
      return;
    }

    if (mode === 'verify' && blinkCountRef.current < 2) {
      setStatusType('warning');
      setStatusMessage(`No two-blink completion yet (${blinkCountRef.current}/2). Please look at the camera and blink your eyes twice.`);
      return;
    }

    setSubmitting(true);
    let activeVector = latestDescriptorRef.current;
    if (videoRef.current) {
      const extracted = await extractLiveFaceDescriptorFromVideo(videoRef.current).catch(() => null);
      if (extracted && extracted.length >= 16) {
        activeVector = extracted;
        latestDescriptorRef.current = extracted;
      }
    }

    if (activeVector.length < 16) {
      setSubmitting(false);
      setStatusType('error');
      setStatusMessage('Could not capture a crisp facial embedding. Keep your face centered and retry.');
      return;
    }

    try {
      if (mode === 'enroll') {
        const { ok, data } = await apiRequest<any>('/api/biometric/enroll', {
          method: 'POST',
          body: {
            consentGiven: true,
            templateVector: activeVector,
            sourceType: 'live_enrollment',
            blinkCount: blinkCountRef.current,
            motionScore: ms
          }
        });
        if (ok && data?.success) {
          stopCamera();
          if (data.voter) {
            ElectraChainStore.setCurrentUser(data.voter);
          }
          setStatusType('success');
          setStatusMessage(data.message || 'Face reference enrolled securely.');
          onSuccess({});
        } else {
          setStatusType('error');
          setStatusMessage(data?.message || 'Face enrollment failed.');
        }
      } else {
        const { ok, data } = await apiRequest<any>('/api/biometric/verify', {
          method: 'POST',
          body: {
            electionId,
            consentGiven: true,
            liveVector: activeVector,
            blinkCount: blinkCountRef.current,
            motionScore: ms,
            faceCount: fc
          }
        });

        if (ok && data?.success) {
          stopCamera();
          const scorePct =
            typeof data.similarityScore === 'number'
              ? Math.round(Number(data.similarityScore) * 100)
              : null;
          setStatusType('success');
          setStatusMessage(
            scorePct !== null
              ? `Face Verification Successful! Your identity has been verified. Face Match: ${scorePct}% – Verified Successfully.`
              : 'Face Verification Successful! Your identity has been verified.'
          );
          onSuccess({
            verificationId: data.verificationId,
            similarityScore: data.similarityScore
          });
        } else {
          setStatusType(data?.outcome === 'manual_review' ? 'warning' : 'error');
          const failPct =
            typeof data?.similarityScore === 'number'
              ? ` (Similarity: ${Math.round(Number(data.similarityScore) * 100)}%)`
              : '';
          setStatusMessage(
            data?.needsReEnroll
              ? data.reason
              : data?.outcome === 'failed'
                ? `Face Mismatch Detected! The captured face does not match the registered Voter ID photograph.${failPct}`
                : data?.reason || data?.message || 'Face verification failed. Please look at the camera and blink twice.'
          );
          if (data?.outcome === 'manual_review' || data?.outcome === 'failed') {
            setShowManualFallback(true);
          }
        }
      }
    } catch {
      setStatusType('error');
      setStatusMessage('Network error communicating with verification server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCapture = async () => {
    if (!analysis || analysis.faceCount !== 1 || !analysis.lightingOk) {
      setStatusType('error');
      setStatusMessage(analysis?.guidance || 'Ensure exactly one well-lit face is centered in the frame.');
      return;
    }
    await submitVerificationCapture(analysis.faceCount, motionScore);
  };

  const handleRequestManualReview = async () => {
    setSubmitting(true);
    try {
      const { ok, data } = await apiRequest<any>('/api/biometric/manual-review', {
        method: 'POST',
        body: {
          electionId,
          reason:
            manualReason.trim() ||
            'Camera unavailable or unable to complete automated face/blink verification; requesting Verification Officer review.'
        }
      });
      if (ok && data?.success) {
        stopCamera();
        if (data.voter) {
          ElectraChainStore.setCurrentUser(data.voter);
        }
        setManualSubmitted(true);
        setShowManualFallback(true);
        setStatusType('warning');
        setStatusMessage(
          data.message ||
            'Manual verification request submitted to Verification Officer. Log in as Election Officer (IND1000001) in Admin Portal -> Face Reviews to approve, then refresh.'
        );
        if (onManualReviewRequested) onManualReviewRequested();
      } else {
        setStatusType('error');
        setStatusMessage(data?.message || 'Could not submit manual review request.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const readyToVerify =
    mode === 'enroll'
      ? Boolean(analysis && analysis.faceCount === 1 && analysis.lightingOk && (blinkCount >= 1 || motionScore >= 0.01))
      : Boolean(analysis && analysis.faceCount === 1 && analysis.lightingOk && blinkCount >= 2);

  const identityStageLabel =
    statusType === 'success'
      ? 'Match successful'
      : statusType === 'warning'
        ? 'Review required'
        : statusType === 'error'
          ? 'Failed'
          : cameraError
            ? 'Camera permission needed'
            : cameraActive
              ? 'Checking liveness'
              : 'Not started';

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">
              {mode === 'enroll'
                ? 'Live Face Enrollment (Protected Biometric Reference)'
                : 'Voting-Time Live Face Match & Blink Liveness Check'}
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {mode === 'enroll'
                ? 'Creates an off-chain protected facial feature reference (90-day retention, never stored on blockchain).'
                : 'Confirms a live person (blink + micro-motion anti-spoofing) matching your enrolled face reference.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-semibold">
            {identityStageLabel}
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            Off-Chain Only
          </span>
        </div>
      </div>

      {mode === 'verify' && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-amber-950 dark:text-amber-200 flex items-center gap-2">
            <Eye className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <span>Please look at the camera and blink your eyes twice for verification.</span>
          </span>
          <span className={`px-2.5 py-0.5 rounded-full font-mono font-bold ${
            blinkCount >= 2
              ? 'bg-emerald-600 text-white'
              : blinkCount === 1
                ? 'bg-blue-600 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
          }`}>
            Blinks: {Math.min(2, blinkCount)}/2
          </span>
        </div>
      )}

      {/* Informed Consent Checkbox */}
      <label className={`flex items-start gap-2.5 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border text-xs text-slate-700 dark:text-slate-300 cursor-pointer transition-all ${
        consentHighlight
          ? 'border-amber-500 ring-2 ring-amber-400/70 bg-amber-50/80 dark:bg-amber-950/40'
          : 'border-blue-200 dark:border-blue-500/20'
      }`}>
        <input
          type="checkbox"
          checked={consentChecked}
          onChange={e => setConsentChecked(e.target.checked)}
          className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
        />
        <span>
          <strong>Biometric Processing Consent:</strong> I consent to live camera capture for identity verification. I understand that biometric templates are kept private off-chain, never placed on the public blockchain, and that an accessible manual verification option is available.
        </span>
      </label>

      {/* Camera Feed Container */}
      <div className="relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 min-h-[250px] flex items-center justify-center">
        {cameraActive ? (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full max-h-[320px] object-cover transform -scale-x-100"
            />
            {/* Oval Face Positioning Guide */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div
                className={`w-44 h-56 rounded-full border-2 border-dashed transition-colors ${
                  analysis?.faceCount === 1 && analysis.lightingOk
                    ? 'border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.4)]'
                    : 'border-amber-400'
                }`}
              />
            </div>

            {/* Live Liveness Telemetry Pill */}
            <div className="absolute bottom-3 left-3 right-3 bg-slate-900/80 text-white rounded-xl px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 backdrop-blur-sm">
              <span className="font-medium">
                {analysis?.guidance || 'Analyzing live camera frame...'}
              </span>
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span className={analysis?.faceCount === 1 ? 'text-emerald-300' : 'text-amber-300'}>
                  Faces: {analysis?.faceCount ?? 0}
                </span>
                <span className={blinkCount >= (mode === 'enroll' ? 1 : 2) ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                  Blinks: {blinkCount}/{mode === 'enroll' ? 1 : 2}
                </span>
                <span className={motionScore >= 0.0045 ? 'text-emerald-300' : 'text-slate-300'}>
                  Motion: {(motionScore * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="text-center p-6 space-y-3">
            <CameraOff className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm">
              Camera remains off until you grant permission. Ensure good front lighting and keep only your face in frame.
            </p>
            <button
              type="button"
              onClick={handleStartCamera}
              className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs inline-flex items-center gap-2 shadow-sm"
            >
              <Camera className="w-4 h-4" />
              <span>Enable Camera & Start Liveness Check</span>
            </button>
          </div>
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Camera Error */}
      {cameraError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{cameraError}</span>
        </div>
      )}

      {/* Status Feedback */}
      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
            statusType === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              : statusType === 'warning'
                ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-300'
                : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
          }`}
        >
          {statusType === 'success' ? (
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          )}
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Controls when camera active */}
      {cameraActive && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={stopCamera}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium"
            >
              Stop Camera
            </button>
            <button
              type="button"
              onClick={resetLivenessCounters}
              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Challenge</span>
            </button>
          </div>

          <button
            type="button"
            disabled={submitting || !readyToVerify}
            onClick={handleSubmitCapture}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs inline-flex items-center gap-2 shadow-sm"
          >
            {mode === 'verify' ? <Eye className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            <span>
              {submitting
                ? 'Verifying on Server...'
                : mode === 'enroll'
                  ? 'Save Protected Face Reference'
                  : blinkCount < 2
                    ? `Blink Twice First (${blinkCount}/2)`
                    : 'Submit Live Face & Liveness Check'}
            </span>
          </button>
        </div>
      )}

      {/* Accessible Manual Verification Route */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
        {!showManualFallback ? (
          <button
            type="button"
            onClick={() => setShowManualFallback(true)}
            className="text-xs text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1.5 font-medium"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>No camera or unable to complete automated face check? Request Manual Verification</span>
          </button>
        ) : (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Accessible Manual Verification Route</span>
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Biometric matching is never infallible and camera access is not available to every citizen. Submit a request for a Verification Officer to review and approve your identity.
            </p>
            <input
              type="text"
              placeholder="Optional note (e.g., no camera on device / lighting / accessibility need)"
              value={manualReason}
              onChange={e => setManualReason(e.target.value)}
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
            {(manualSubmitted || isManualPending) && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 space-y-1.5">
                <p className="font-semibold">
                  ✓ Manual Verification Request Submitted — Pending Officer Approval
                </p>
                <p>
                  To approve now during evaluation: switch to <strong>Election Officer (IND1000001)</strong> in <strong>Admin Portal</strong> → <strong>Face Reviews</strong> tab → click <strong>Approve</strong>, then switch back and click Check Status below.
                </p>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManualFallback(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs"
              >
                Close
              </button>
              {(manualSubmitted || isManualPending) && onRefreshStatus && (
                <button
                  type="button"
                  disabled={checkingApproval}
                  onClick={async () => {
                    setCheckingApproval(true);
                    try {
                      await onRefreshStatus();
                    } finally {
                      setCheckingApproval(false);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingApproval ? 'animate-spin' : ''}`} />
                  <span>{checkingApproval ? 'Checking...' : 'Check Officer Approval Status'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={submitting || manualSubmitted || isManualPending}
                onClick={handleRequestManualReview}
                className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-55 text-white font-semibold text-xs"
              >
                {manualSubmitted || isManualPending ? 'Submitted for Officer Review ✓' : submitting ? 'Submitting...' : 'Submit for Officer Review'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
