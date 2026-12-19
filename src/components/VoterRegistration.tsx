import React, { useState, useRef, useEffect } from 'react';
import {
  UserPlus,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  Phone,
  Calendar,
  MapPin,
  CreditCard,
  Sparkles,
  ArrowRight,
  Upload,
  FileText,
  ScanLine,
  RefreshCw,
  Trash2,
  Users,
  KeyRound
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { apiRequest } from '../services/api';
import { scanVoterIdCard, ScannedVoterCard, MAX_VOTER_ID_FILE_BYTES, SUPPORTED_IMAGE_MIME_TYPES } from '../services/cardOcr';
import { ElectionEligibilitySection } from './ElectionEligibilitySection';
import { Gender, Voter, SupportedLanguage } from '../types';

interface VoterRegistrationProps {
  setCurrentTab: (tab: string) => void;
  language: SupportedLanguage;
}

const VALID_EPIC_REGEX = /^([A-Z]{2,3}\d{7,8}|[A-Z]{2}\/\d{2}\/\d{3}\/\d{6,7})$/;

export const VoterRegistration: React.FC<VoterRegistrationProps> = ({ setCurrentTab }) => {
  const constituencies = ElectraChainStore.getConstituencies();
  const defaultConstituency = constituencies[0];

  const [formData, setFormData] = useState({
    fullName: '',
    epicNumber: '',
    dob: '',
    gender: '' as unknown as Gender,
    email: '',
    mobile: '',
    state: defaultConstituency?.state || 'Maharashtra',
    district: defaultConstituency?.district || 'Mumbai South Central',
    constituencyId: defaultConstituency?.id || 'const-42',
    constituency: defaultConstituency?.name || 'South Central Parliamentary',
    password: '',
    confirmPassword: '',
    consentGiven: false,
    emailNotificationsEnabled: true
  });

  // Pre-registration Email OTP verification state
  const [emailChallengeId, setEmailChallengeId] = useState<string | null>(null);
  const [emailOtpInput, setEmailOtpInput] = useState('');
  const [emailMaskedDest, setEmailMaskedDest] = useState('');
  const [emailOtpExpiresAt, setEmailOtpExpiresAt] = useState<number | null>(null);
  const [emailOtpSecondsRemaining, setEmailOtpSecondsRemaining] = useState(0);
  const [emailOtpCooldown, setEmailOtpCooldown] = useState(0);
  const [emailSendingOtp, setEmailSendingOtp] = useState(false);
  const [emailVerifyingOtp, setEmailVerifyingOtp] = useState(false);
  const [emailOtpMsg, setEmailOtpMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [emailVerifiedForAddress, setEmailVerifiedForAddress] = useState<string>('');

  useEffect(() => {
    if (emailOtpCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmailOtpCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailOtpCooldown]);

  useEffect(() => {
    if (!emailOtpExpiresAt) {
      setEmailOtpSecondsRemaining(0);
      return;
    }
    const tick = () => {
      setEmailOtpSecondsRemaining(Math.max(0, Math.floor((emailOtpExpiresAt - Date.now()) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [emailOtpExpiresAt]);

  // Voter ID Document + Real Tesseract.js OCR state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docVerified, setDocVerified] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<'idle' | 'running' | 'completed' | 'failed'>('idle');
  const [ocrProgress, setOcrProgress] = useState<number>(0);
  const [ocrText, setOcrText] = useState<string>('');
  const [ocrEpic, setOcrEpic] = useState<string>('');
  const [ocrName, setOcrName] = useState<string>('');
  const [scannedCard, setScannedCard] = useState<ScannedVoterCard | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [validationPopup, setValidationPopup] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    message: string;
    voter?: Voter;
    docUploadSummary?: string;
    discrepancies?: string[];
  } | null>(null);

  const calculateAge = (dobString: string): number => {
    if (!dobString) return 0;
    const birth = new Date(dobString);
    if (Number.isNaN(birth.getTime())) return 0;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
  };

  const currentAge = calculateAge(formData.dob);

  const handleConstituencyChange = (constituencyId: string) => {
    const found = constituencies.find(c => c.id === constituencyId);
    if (found) {
      setFormData(prev => ({
        ...prev,
        constituencyId: found.id,
        constituency: found.name,
        state: found.state,
        district: found.district
      }));
    }
  };

  const applyScannedFields = (scanned: ScannedVoterCard, overwriteExisting = false) => {
    setFormData(prev => {
      const next = { ...prev };
      if (scanned.epicNumber && (overwriteExisting || !prev.epicNumber.trim())) {
        next.epicNumber = scanned.epicNumber;
      }
      if (scanned.fullName && (overwriteExisting || !prev.fullName.trim())) {
        next.fullName = scanned.fullName;
      }
      if (scanned.dob && (overwriteExisting || !prev.dob)) {
        next.dob = scanned.dob;
      }
      if (scanned.gender && (overwriteExisting || prev.gender === 'Prefer not to say')) {
        next.gender = scanned.gender;
      }
      if (scanned.state && (overwriteExisting || prev.state === defaultConstituency?.state)) {
        next.state = scanned.state;
      }
      if (scanned.district && (overwriteExisting || prev.district === defaultConstituency?.district)) {
        next.district = scanned.district;
      }
      if (scanned.constituency) {
        const lowerConst = scanned.constituency.toLowerCase();
        const match = constituencies.find(
          c => c.name.toLowerCase().includes(lowerConst) || lowerConst.includes(c.name.toLowerCase())
        );
        if (match) {
          next.constituencyId = match.id;
          next.constituency = match.name;
          next.state = scanned.state || match.state;
          next.district = scanned.district || match.district;
        }
      }
      return next;
    });
    setErrors(prev => {
      const next = { ...prev };
      if (scanned.epicNumber) delete next.epicNumber;
      if (scanned.fullName) delete next.fullName;
      if (scanned.dob) delete next.dob;
      return next;
    });
  };

  const runClientOcr = async (file: File): Promise<ScannedVoterCard> => {
    setOcrStatus('running');
    setOcrProgress(15);
    setOcrError(null);

    const scanned = await scanVoterIdCard(file, pct => setOcrProgress(pct));
    if (!scanned.isValidVoterId) {
      setScannedCard(null);
      setDocVerified(false);
      setDocFile(null);
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
      setDocPreviewUrl(null);
      setOcrStatus('failed');
      setOcrProgress(0);
      setOcrText('');
      setOcrEpic('');
      setOcrName('');
      const rejectMsg = scanned.errorMessage || 'Invalid Document! Please upload a valid Indian Voter ID card.';
      setOcrError(rejectMsg);
      setErrors(prev => ({ ...prev, document: rejectMsg }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return scanned;
    }

    setScannedCard(scanned);
    setDocVerified(true);
    setOcrText(scanned.readableSummary);
    setOcrEpic(scanned.epicNumber);
    setOcrName(scanned.fullName);
    setOcrStatus('completed');
    setOcrProgress(100);
    applyScannedFields(scanned, true);
    return scanned;
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;

    const isSupportedImg =
      SUPPORTED_IMAGE_MIME_TYPES.has(file.type.toLowerCase()) || /\.(jpe?g|png)$/i.test(file.name);
    if (!isSupportedImg) {
      const msg = 'Invalid Document! Please upload a valid Indian Voter ID card image (JPG, JPEG, or PNG).';
      setDocFile(null);
      setDocVerified(false);
      setOcrError(msg);
      setErrors(prev => ({ ...prev, document: msg }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_VOTER_ID_FILE_BYTES) {
      const msg = 'Maximum File Size Exceeded! Please upload an image smaller than or equal to 5 MB.';
      setDocFile(null);
      setDocVerified(false);
      setOcrError(msg);
      setErrors(prev => ({ ...prev, document: msg }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
    const preview = URL.createObjectURL(file);

    setErrors(prev => {
      const next = { ...prev };
      delete next.document;
      return next;
    });
    setDocFile(file);
    setDocVerified(false);
    setDocPreviewUrl(preview);

    const scanned = await runClientOcr(file);
    if (scanned.isValidVoterId) {
      setDocFile(scanned.normalizedFile);
    }
  };

  const handleRemoveFile = () => {
    if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
    setDocFile(null);
    setDocVerified(false);
    setDocPreviewUrl(null);
    setOcrStatus('idle');
    setOcrProgress(0);
    setOcrText('');
    setOcrEpic('');
    setOcrName('');
    setScannedCard(null);
    setOcrError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const scrollToField = (fieldKey: string) => {
    window.setTimeout(() => {
      const el = document.querySelector(`[data-field="${fieldKey}"]`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (typeof (el as any).focus === 'function') {
          (el as any).focus({ preventScroll: true });
        }
      }
    }, 60);
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'This field is required';
    } else if (formData.fullName.trim().length < 3) {
      newErrors.fullName = 'Full legal name must be at least 3 characters.';
    }

    const rawEpic = formData.epicNumber.trim().toUpperCase();
    const cleanEpic = rawEpic.includes('/') ? rawEpic.replace(/\s+/g, '') : rawEpic.replace(/[\s-]+/g, '');
    if (!cleanEpic) {
      newErrors.epicNumber = 'This field is required';
    } else if (!VALID_EPIC_REGEX.test(cleanEpic)) {
      newErrors.epicNumber =
        'Enter 3 letters + 7 digits (e.g., MHN4829102, DLH1940281, IND7849102) or legacy format XX/00/000/000000.';
    }

    if (!formData.dob) {
      newErrors.dob = 'This field is required';
    }

    if (!String(formData.gender || '').trim()) {
      newErrors.gender = 'This field is required';
    }

    if (!formData.state.trim()) {
      newErrors.state = 'This field is required';
    }

    if (!formData.district.trim()) {
      newErrors.district = 'This field is required';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!formData.email.trim()) {
      newErrors.email = 'This field is required';
    } else if (!emailRegex.test(formData.email.trim())) {
      newErrors.email = 'Enter a valid email address.';
    }

    if (!formData.mobile.trim()) {
      newErrors.mobile = 'This field is required';
    } else if (formData.mobile.replace(/\D/g, '').length < 10) {
      newErrors.mobile = 'Enter a valid 10-digit mobile number.';
    }

    if (!formData.password) {
      newErrors.password = 'This field is required';
    } else if (formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters.';
    }

    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'This field is required';
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match.';
    }

    if (!docFile || !docVerified) {
      newErrors.document = 'This field is required — upload and verify a clear Indian Voter ID card (JPG, JPEG, or PNG <= 5 MB).';
    }

    if (!emailVerificationToken || emailVerifiedForAddress !== formData.email.trim().toLowerCase()) {
      newErrors.emailOtp = 'This field is required — please verify your email address with OTP before completing registration.';
    }

    if (!formData.consentGiven) {
      newErrors.consentGiven = 'This field is required — informed identity consent must be checked.';
    }

    setErrors(newErrors);
    const orderedKeys = [
      'fullName', 'epicNumber', 'dob', 'gender', 'state', 'district',
      'email', 'emailOtp', 'mobile', 'password', 'confirmPassword', 'document', 'consentGiven'
    ];
    const firstMissing = orderedKeys.find(k => Boolean(newErrors[k]));
    if (firstMissing) {
      setValidationPopup('Registration Incomplete! Please fill in all mandatory fields before proceeding.');
      scrollToField(firstMissing);
      return false;
    }

    setValidationPopup(null);
    return true;
  };

  const resetEmailVerificationState = () => {
    setEmailChallengeId(null);
    setEmailOtpInput('');
    setEmailMaskedDest('');
    setEmailOtpExpiresAt(null);
    setEmailOtpSecondsRemaining(0);
    setEmailOtpMsg(null);
    setEmailVerificationToken(null);
    setEmailVerifiedForAddress('');
  };

  const handleSendRegistrationEmailOtp = async () => {
    const emailTrimmed = formData.email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailTrimmed)) {
      setErrors(prev => ({ ...prev, email: 'Enter a valid unique email address first.' }));
      setEmailOtpMsg({ ok: false, text: 'Enter a valid unique email address before sending an OTP.' });
      return;
    }

    setEmailSendingOtp(true);
    setEmailOtpMsg(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/register/email-otp/send', {
        method: 'POST',
        body: { email: emailTrimmed }
      });
      if (ok && data?.success) {
        setEmailChallengeId(data.challengeId);
        setEmailMaskedDest(data.destinationMasked || '');
        setEmailOtpExpiresAt(data.expiresAt || Date.now() + 5 * 60 * 1000);
        setEmailOtpCooldown(data.cooldownSeconds || 30);
        setEmailVerificationToken(null);
        setEmailVerifiedForAddress('');
        setEmailOtpMsg({ ok: true, text: data.message });
      } else {
        setEmailOtpMsg({ ok: false, text: data?.message || 'Unable to send verification email.' });
      }
    } catch {
      setEmailOtpMsg({ ok: false, text: 'Network error sending email verification OTP.' });
    } finally {
      setEmailSendingOtp(false);
    }
  };

  const handleVerifyRegistrationEmailOtp = async () => {
    const emailTrimmed = formData.email.trim().toLowerCase();
    if (!emailChallengeId || emailOtpInput.trim().length !== 6) {
      setEmailOtpMsg({ ok: false, text: 'Enter the 6-digit OTP sent to your email address.' });
      return;
    }
    setEmailVerifyingOtp(true);
    setEmailOtpMsg(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/register/email-otp/verify', {
        method: 'POST',
        body: {
          challengeId: emailChallengeId,
          email: emailTrimmed,
          otp: emailOtpInput.trim()
        }
      });
      if (ok && data?.success && data.emailVerificationToken) {
        setEmailVerificationToken(data.emailVerificationToken);
        setEmailVerifiedForAddress(emailTrimmed);
        setEmailOtpMsg({ ok: true, text: data.message || 'Email Verified Successfully!' });
        setErrors(prev => ({ ...prev, emailOtp: '' }));
      } else {
        setEmailOtpMsg({ ok: false, text: data?.message || 'Incorrect or expired OTP. Please try again.' });
      }
    } catch {
      setEmailOtpMsg({ ok: false, text: 'Network error verifying email OTP.' });
    } finally {
      setEmailVerifyingOtp(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: formData.fullName.trim(),
          epicNumber: formData.epicNumber.trim().toUpperCase(),
          dob: formData.dob,
          gender: formData.gender,
          email: formData.email.trim(),
          mobile: formData.mobile.trim(),
          state: formData.state.trim(),
          district: formData.district.trim(),
          constituencyId: formData.constituencyId,
          constituency: formData.constituency,
          password: formData.password,
          consentGiven: formData.consentGiven,
          emailVerificationToken,
          emailNotificationsEnabled: formData.emailNotificationsEnabled
        }
      });

      if (!ok || !data?.success) {
        setResult({
          success: false,
          message: data?.message || 'Registration failed. Please check your inputs.'
        });
        return;
      }

      // Establish in-memory Bearer token session immediately
      let finalVoter: Voter = data.voter;
      ElectraChainStore.setCurrentUser(finalVoter, data.token || null);

      let docUploadSummary: string | undefined;
      let discrepancies: string[] = [];

      // If voter attached a Voter ID document, upload it immediately to private server storage
      if (docFile) {
        const formPayload = new FormData();
        formPayload.append('document', docFile);
        formPayload.append('ocrStatus', ocrStatus === 'idle' ? 'not_run' : ocrStatus);
        formPayload.append('isVoterIdCard', docVerified ? 'true' : 'false');
        formPayload.append('ocrExtractedText', ocrText);
        formPayload.append('ocrExtractedEpic', ocrEpic);
        if (ocrName) formPayload.append('ocrExtractedName', ocrName);
        if (scannedCard?.dob) formPayload.append('ocrExtractedDob', scannedCard.dob);
        if (scannedCard?.gender) formPayload.append('ocrExtractedGender', scannedCard.gender);
        if (scannedCard?.constituency) formPayload.append('ocrExtractedConstituency', scannedCard.constituency);
        if (scannedCard?.idPhotoDescriptor) {
          formPayload.append('idPhotoDescriptor', JSON.stringify(scannedCard.idPhotoDescriptor));
        }

        const uploadRes = await apiRequest<any>('/api/documents/upload', {
          method: 'POST',
          body: formPayload,
          isFormData: true
        });

        if (uploadRes.ok && uploadRes.data?.success) {
          docUploadSummary = uploadRes.data.message;
          discrepancies = uploadRes.data.document?.discrepancies || [];
          if (uploadRes.data.voter) {
            finalVoter = uploadRes.data.voter;
            ElectraChainStore.setCurrentUser(finalVoter);
          }
        } else {
          docUploadSummary = uploadRes.data?.message || 'Document upload could not be completed. You can retry from your dashboard.';
        }
      }

      await ElectraChainStore.hydrateFromServer();

      setResult({
        success: true,
        message: data.message,
        voter: finalVoter,
        docUploadSummary,
        discrepancies
      });
    } catch {
      setResult({
        success: false,
        message: 'Network error while submitting registration. Please ensure the ElectraChain server is running.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick Demo fill buttons for evaluator testing (using valid non-IND prefixes too!)
  const handleAutoFillValid = () => {
    const prefixes = ['MHN', 'DLH', 'KAJ', 'TNC', 'WBK'];
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const randomSuffix = Math.floor(1000000 + Math.random() * 9000000);
    setFormData(prev => ({
      ...prev,
      fullName: 'Vikramaditya Roy',
      epicNumber: `${prefix}${randomSuffix}`,
      dob: '1995-04-18',
      gender: 'Male',
      email: `vikram.roy.${Math.floor(Math.random() * 1000)}@demo-electorate.in`,
      mobile: '+91 98450 12345',
      password: 'demo_password123',
      confirmPassword: 'demo_password123',
      consentGiven: true
    }));
    setErrors({});
  };

  const handleAutoFillUnderage = () => {
    const randomSuffix = Math.floor(1000000 + Math.random() * 9000000);
    setFormData(prev => ({
      ...prev,
      fullName: 'Aarav Gupta (Underage)',
      epicNumber: `KAJ${randomSuffix}`,
      dob: '2012-08-10',
      gender: 'Prefer not to say',
      email: `aarav.gupta.${Math.floor(Math.random() * 1000)}@demo-electorate.in`,
      mobile: '+91 91234 56789',
      password: 'demo_password123',
      confirmPassword: 'demo_password123',
      consentGiven: true
    }));
    setErrors({});
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6">
      {/* Header */}
      <div className="text-center space-y-3 mb-8">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          <UserPlus className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Voter Registration & Identity Onboarding
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Register with your demographic details, Voter ID / EPIC number, constituency, and optional Voter ID document upload for OCR & officer review.
        </p>

        {/* Honest Academic & Verification Notice */}
        <div className="inline-block p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 text-xs text-left max-w-xl">
          <span className="font-bold">Verification Policy:</span> Submitting a valid Voter ID format does{' '}
          <strong>not</strong> automatically verify your identity against the Election Commission of India. New accounts start as{' '}
          <span className="font-mono font-semibold">Pending Verification</span> until Email OTP verification (completed during registration), Voter ID document review, and officer approval are completed.
        </div>
      </div>

      {/* Quick Upload Voter ID Card Banner (Auto-Fills Form) */}
      <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3.5 mb-4 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-2.5 text-emerald-950 dark:text-emerald-200">
          <ScanLine className="w-4 h-4 text-emerald-700 dark:text-emerald-400 flex-shrink-0" />
          <div>
            <span className="font-bold">Have your Voter ID Card ready?</span>{' '}
            <span className="text-emerald-800 dark:text-emerald-300">
              Upload your card directly to automatically fill your EPIC number, name, DOB &amp; details.
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={ocrStatus === 'running'}
          className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white font-semibold flex items-center gap-1.5 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{docFile ? 'Change Voter ID Card' : 'Upload Voter ID Card'}</span>
        </button>
      </div>

      {/* Live Top Extraction & Auto-Fill Feedback */}
      {ocrStatus === 'running' && (
        <div className="mb-4 p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-500/30 space-y-1.5 text-xs">
          <div className="flex items-center justify-between font-semibold text-blue-800 dark:text-blue-300">
            <span>Scanning Voter ID card &amp; auto-filling registration form...</span>
            <span className="font-mono">{ocrProgress}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-blue-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-blue-600 transition-all" style={{ width: `${ocrProgress}%` }} />
          </div>
        </div>
      )}

      {docVerified && scannedCard && (
        <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 text-xs space-y-1">
          <p className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Voter ID Verified Successfully! Extracted fields have been entered automatically below.</span>
          </p>
          <p className="text-[11px] text-emerald-900 dark:text-emerald-200 font-mono">
            {scannedCard.readableSummary}
          </p>
        </div>
      )}

      {ocrError && !docVerified && (
        <div className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs font-semibold text-rose-800 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{ocrError}</span>
        </div>
      )}

      {/* Quick Fill Testing Helper Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 mb-6 flex flex-wrap items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-medium">
          <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>Quick Evaluation Auto-Fill:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoFillValid}
            className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-600/20 hover:bg-blue-100 dark:hover:bg-blue-600/30 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 font-medium transition-colors"
          >
            Fill Eligible Adult (Non-IND EPIC)
          </button>
          <button
            type="button"
            onClick={handleAutoFillUnderage}
            className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-600/20 hover:bg-rose-100 dark:hover:bg-rose-600/30 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 font-medium transition-colors"
          >
            Fill Ineligible Underage (Age 14)
          </button>
        </div>
      </div>

      {/* Registration Form */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-sm dark:shadow-xl">
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between gap-2">
                <span>Full Legal Name *</span>
                {docVerified && (
                  <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${scannedCard?.fullName ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'}`}>
                    {scannedCard?.fullName ? 'Auto-filled from ID' : 'Data Not Available — Enter Manually'}
                  </span>
                )}
              </label>
              <input
                data-field="fullName"
                type="text"
                placeholder="e.g. Vikramaditya Roy"
                value={formData.fullName}
                onChange={e => { setFormData({ ...formData, fullName: e.target.value }); setErrors(prev => ({ ...prev, fullName: '' })); }}
                className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors ${errors.fullName ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
              />
              {errors.fullName && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.fullName}</p>}
            </div>

            {/* Voter ID / EPIC */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Voter ID / EPIC Number *</span>
                {docVerified ? (
                  <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${scannedCard?.epicNumber ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'}`}>
                    {scannedCard?.epicNumber ? 'Auto-filled from ID' : 'Data Not Available — Enter Manually'}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500 font-mono">e.g. MHN4829102 / IND...</span>
                )}
              </label>
              <div className="relative">
                <input
                  data-field="epicNumber"
                  type="text"
                  placeholder="e.g. MHN4829102 or DLH1940281"
                  value={formData.epicNumber}
                  onChange={e => { setFormData({ ...formData, epicNumber: e.target.value.toUpperCase() }); setErrors(prev => ({ ...prev, epicNumber: '' })); }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 font-mono uppercase focus:outline-none transition-colors ${errors.epicNumber ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                />
                <CreditCard className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Unique account identity per voter. Accepts 3 letters + 7 digits (not limited to IND) & legacy XX/00/000/000000.
              </p>
              {errors.epicNumber && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.epicNumber}</p>}
            </div>

            {/* Date of Birth */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Date of Birth *</span>
                {formData.dob && (
                  <span className={`text-[11px] font-mono font-semibold ${currentAge >= 18 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    Age: {currentAge} yrs ({currentAge >= 18 ? '18+ Adult' : 'Underage'})
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  data-field="dob"
                  type="date"
                  value={formData.dob}
                  onChange={e => { setFormData({ ...formData, dob: e.target.value }); setErrors(prev => ({ ...prev, dob: '' })); }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none transition-colors ${errors.dob ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                />
                <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5 pointer-events-none" />
              </div>
              {errors.dob && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.dob}</p>}
            </div>

            {/* Gender (Inclusive, Never Restricts Eligibility) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
                <span>Gender *</span>
                {docVerified ? (
                  <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${scannedCard?.gender ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'}`}>
                    {scannedCard?.gender ? 'Auto-filled from ID' : 'Data Not Available'}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500">Demographic only</span>
                )}
              </label>
              <div className="relative">
                <select
                  data-field="gender"
                  value={formData.gender}
                  onChange={e => { setFormData({ ...formData, gender: e.target.value as Gender }); setErrors(prev => ({ ...prev, gender: '' })); }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none transition-colors ${errors.gender ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                >
                  <option value="">-- Select Gender --</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
                <Users className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5 pointer-events-none" />
              </div>
              {errors.gender && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.gender}</p>}
            </div>

            {/* Electoral Constituency */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Electoral Constituency *
              </label>
              <div className="relative">
                <select
                  value={formData.constituencyId}
                  onChange={e => handleConstituencyChange(e.target.value)}
                  className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
                >
                  {constituencies.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.officialCode}) — {c.district}, {c.state}
                    </option>
                  ))}
                </select>
                <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* State */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                State / Union Territory *
              </label>
              <input
                data-field="state"
                type="text"
                value={formData.state}
                onChange={e => { setFormData({ ...formData, state: e.target.value }); setErrors(prev => ({ ...prev, state: '' })); }}
                className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none transition-colors ${errors.state ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
              />
              {errors.state && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.state}</p>}
            </div>

            {/* District */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                District *
              </label>
              <input
                data-field="district"
                type="text"
                value={formData.district}
                onChange={e => { setFormData({ ...formData, district: e.target.value }); setErrors(prev => ({ ...prev, district: '' })); }}
                className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none transition-colors ${errors.district ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
              />
              {errors.district && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.district}</p>}
            </div>

            {/* Email Address */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address *
              </label>
              <div className="relative">
                <input
                  data-field="email"
                  type="email"
                  placeholder="voter@example.com"
                  value={formData.email}
                  onChange={e => {
                    const val = e.target.value;
                    setFormData({ ...formData, email: val });
                    setErrors(prev => ({ ...prev, email: '', emailOtp: '' }));
                    if (val.trim().toLowerCase() !== emailVerifiedForAddress) {
                      resetEmailVerificationState();
                    }
                  }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors ${errors.email ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                />
                <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.email && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.email}</p>}
            </div>

            {/* Mobile Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Mobile Number *
              </label>
              <div className="relative">
                <input
                  data-field="mobile"
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={formData.mobile}
                  onChange={e => { setFormData({ ...formData, mobile: e.target.value }); setErrors(prev => ({ ...prev, mobile: '' })); }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors ${errors.mobile ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                />
                <Phone className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Shared family/household mobile numbers are allowed — your unique Voter ID identifies your account.
              </p>
              {errors.mobile && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.mobile}</p>}
            </div>

            {/* Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Secure Account Password *
              </label>
              <div className="relative">
                <input
                  data-field="password"
                  type="password"
                  placeholder="Min 6 characters"
                  value={formData.password}
                  onChange={e => { setFormData({ ...formData, password: e.target.value }); setErrors(prev => ({ ...prev, password: '' })); }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors ${errors.password ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                />
                <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.password && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.password}</p>}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm Password *
              </label>
              <div className="relative">
                <input
                  data-field="confirmPassword"
                  type="password"
                  placeholder="Re-enter password"
                  value={formData.confirmPassword}
                  onChange={e => { setFormData({ ...formData, confirmPassword: e.target.value }); setErrors(prev => ({ ...prev, confirmPassword: '' })); }}
                  className={`w-full bg-white dark:bg-slate-950 border rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors ${errors.confirmPassword ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500' : 'border-slate-300 dark:border-slate-800 focus:border-blue-600 dark:focus:border-blue-500'}`}
                />
                <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
              </div>
              {errors.confirmPassword && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{errors.confirmPassword}</p>}
            </div>

            {/* Required Pre-Registration Email OTP Verification */}
            <div
              data-field="emailOtp"
              className={`sm:col-span-2 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border space-y-3 text-xs ${
                errors.emailOtp
                  ? 'border-rose-500 ring-2 ring-rose-500/20'
                  : emailVerificationToken
                    ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-white">
                      Email Address OTP Verification *
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Each voter account requires a unique verified email address. Real OTP sent via backend email provider.
                    </p>
                  </div>
                </div>

                {emailVerificationToken ? (
                  <span className="px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Email Verified Successfully!</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={emailSendingOtp || (Boolean(emailChallengeId) && emailOtpCooldown > 0)}
                    onClick={handleSendRegistrationEmailOtp}
                    className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>
                      {emailSendingOtp
                        ? 'Sending OTP...'
                        : emailChallengeId
                          ? (emailOtpCooldown > 0 ? `Resend OTP (${emailOtpCooldown}s)` : 'Resend OTP')
                          : 'Send Email OTP'}
                    </span>
                  </button>
                )}
              </div>

              {emailOtpMsg && (
                <div className={`p-2.5 rounded-xl border text-[11px] font-medium ${
                  emailOtpMsg.ok
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
                }`}>
                  {emailOtpMsg.text}
                  {emailMaskedDest && emailOtpMsg.ok && !emailVerificationToken && (
                    <span className="ml-1 font-mono font-bold">({emailMaskedDest})</span>
                  )}
                </div>
              )}

              {emailChallengeId && !emailVerificationToken && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                    <span>Enter the 6-digit OTP sent to {emailMaskedDest || formData.email.trim()}</span>
                    {emailOtpExpiresAt && (
                      <span className={emailOtpSecondsRemaining > 0 ? 'text-blue-700 dark:text-blue-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-bold'}>
                        {emailOtpSecondsRemaining > 0
                          ? `Expires in ${Math.floor(emailOtpSecondsRemaining / 60)}:${String(emailOtpSecondsRemaining % 60).padStart(2, '0')}`
                          : 'OTP Expired — Click Resend OTP'}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="Enter 6-digit Email OTP"
                      value={emailOtpInput}
                      onChange={e => setEmailOtpInput(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 font-mono text-sm tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      disabled={emailVerifyingOtp || emailOtpInput.length !== 6 || emailOtpSecondsRemaining === 0}
                      onClick={handleVerifyRegistrationEmailOtp}
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs"
                    >
                      {emailVerifyingOtp ? 'Verifying...' : 'Verify Email OTP'}
                    </button>
                  </div>
                </div>
              )}

              {errors.emailOtp && !emailVerificationToken && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{errors.emailOtp}</p>
              )}
            </div>
          </div>

          {/* Voter ID Document Upload & Real OCR Inspection */}
          <div data-field="document" className={`p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border space-y-3 ${errors.document ? 'border-rose-500 ring-2 ring-rose-500/20' : 'border-slate-200 dark:border-slate-800'}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScanLine className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    Voter ID Document Upload & OCR Extraction (Private Off-Chain Storage)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upload sharp JPG, JPEG, or PNG image (max 5 MB). Validated for clarity &amp; Indian Voter ID authenticity, then stored privately off-chain.
                  </p>
                </div>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
              onChange={e => handleFileSelected(e.target.files?.[0] || null)}
              className="hidden"
            />

            {!docFile ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-5 px-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 bg-white dark:bg-slate-900 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 transition-colors"
              >
                <Upload className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span className="font-semibold">Click to Upload Indian Voter ID Card (JPG, JPEG, or PNG • Max 5 MB)</span>
                <span className="text-[11px] text-slate-400">Non-Voter-ID photos and blurry images are automatically rejected</span>
              </button>
            ) : (
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {docPreviewUrl ? (
                      <img
                        src={docPreviewUrl}
                        alt="Uploaded Voter ID preview"
                        className="w-16 h-12 object-cover rounded-lg border border-slate-200 dark:border-slate-700 flex-shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center text-blue-700 dark:text-blue-400 flex-shrink-0">
                        <FileText className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{docFile.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {(docFile.size / 1024).toFixed(1)} KB • {docFile.type || 'document'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Replace</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveFile}
                      className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20"
                      title="Remove document"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Scan Progress */}
                {ocrStatus === 'running' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-blue-700 dark:text-blue-400 font-medium">
                      <span>Reading Voter ID card details...</span>
                      <span className="font-mono">{ocrProgress}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${ocrProgress}%` }} />
                    </div>
                  </div>
                )}

                {ocrStatus === 'completed' && docVerified && (
                  <div className="p-3 rounded-lg border text-[11px] space-y-2 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Voter ID Verified Successfully!</span>
                      </span>
                      {scannedCard && (scannedCard.epicNumber || scannedCard.fullName || scannedCard.dob) && (
                        <button
                          type="button"
                          onClick={() => applyScannedFields(scannedCard, true)}
                          className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-[10px]"
                        >
                          Fill Form from Card
                        </button>
                      )}
                    </div>
                    {ocrText && (
                      <p className="text-emerald-900/80 dark:text-emerald-200/80 text-[11px]">
                        {ocrText}
                      </p>
                    )}
                    {scannedCard && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[10px] font-mono">
                        <div className="p-1.5 rounded bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-500/20">
                          <span className="text-slate-500 block">Name</span>
                          <strong className="text-slate-900 dark:text-white">{scannedCard.fullName || 'Data Not Available'}</strong>
                        </div>
                        <div className="p-1.5 rounded bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-500/20">
                          <span className="text-slate-500 block">EPIC / Card No</span>
                          <strong className="text-slate-900 dark:text-white">{scannedCard.epicNumber || 'Data Not Available'}</strong>
                        </div>
                        <div className="p-1.5 rounded bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-500/20">
                          <span className="text-slate-500 block">Date of Birth</span>
                          <strong className="text-slate-900 dark:text-white">{scannedCard.dob || 'Data Not Available'}</strong>
                        </div>
                        <div className="p-1.5 rounded bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-500/20">
                          <span className="text-slate-500 block">Gender</span>
                          <strong className="text-slate-900 dark:text-white">{scannedCard.gender || 'Data Not Available'}</strong>
                        </div>
                      </div>
                    )}
                    {ocrEpic &&
                      formData.epicNumber.trim() &&
                      ocrEpic !== formData.epicNumber.trim().toUpperCase().replace(/[\s-]+/g, '') && (
                        <p className="text-amber-800 dark:text-amber-300 font-medium">
                          Note: Entered Voter ID ({formData.epicNumber.toUpperCase()}) differs from card ({ocrEpic}). Click &quot;Fill Form from Card&quot; to update it automatically.
                        </p>
                      )}
                  </div>
                )}

                {ocrError && !docVerified && (
                  <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">{ocrError}</p>
                )}
              </div>
            )}

            {errors.document && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errors.document}</span>
              </div>
            )}
          </div>

          {/* Notification Preferences */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <p className="font-bold text-slate-900 dark:text-white">Notification Preferences (Consent & Opt-In)</p>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={formData.emailNotificationsEnabled}
                  onChange={e => setFormData({ ...formData, emailNotificationsEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>Email Election Notices &amp; PDF Receipts</span>
              </label>
            </div>
          </div>

          {/* Informed Consent Checkbox */}
          <div data-field="consentGiven" className={`p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border ${errors.consentGiven ? 'border-rose-500 ring-2 ring-rose-500/20' : 'border-blue-200 dark:border-blue-500/30'}`}>
            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={formData.consentGiven}
                onChange={e => { setFormData({ ...formData, consentGiven: e.target.checked }); setErrors(prev => ({ ...prev, consentGiven: '' })); }}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                <strong>Informed Identity & Privacy Consent *:</strong> I consent to ElectraChain processing my demographic profile, uploaded Voter ID document (stored privately off-chain with 90-day retention), and live face verification for voter eligibility checks. I understand that my personal details and ballot choice are never published on the blockchain.
              </span>
            </label>
            {errors.consentGiven && <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1.5">{errors.consentGiven}</p>}
          </div>

          {/* Submit Button */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Already enrolled?{' '}
              <button
                type="button"
                onClick={() => setCurrentTab('login')}
                className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline font-medium"
              >
                Log In to Voter Portal
              </button>
            </p>

            <button
              type="submit"
              disabled={isSubmitting || ocrStatus === 'running'}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60 text-white font-semibold text-xs tracking-wide shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 transition-all"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isSubmitting ? 'Submitting to Secure Server...' : 'Submit Voter Registration'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Live Election Eligibility Section */}
      <div className="mt-8">
        <ElectionEligibilitySection
          draftProfile={{
            dob: formData.dob,
            epicNumber: formData.epicNumber,
            constituencyId: formData.constituencyId,
            constituency: formData.constituency,
            state: formData.state,
            district: formData.district
          }}
          elections={ElectraChainStore.getElections()}
        />
      </div>

      {/* Incomplete Mandatory Fields Popup Modal */}
      {validationPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border-2 border-rose-500 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Mandatory Fields Missing</h3>
                <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold mt-0.5">
                  {validationPopup}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setValidationPopup(null)}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs"
            >
              Review Highlighted Fields
            </button>
          </div>
        </div>
      )}

      {/* Result Modal */}
      {result && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              {result.success ? (
                <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6" />
                </div>
              )}
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  {result.success ? 'Registration Recorded' : 'Registration Failed'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  EPIC: {formData.epicNumber.toUpperCase() || 'N/A'}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              {result.message}
            </p>

            {result.docUploadSummary && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                <p className="font-semibold">Voter ID Document Status:</p>
                <p>{result.docUploadSummary}</p>
                {result.discrepancies && result.discrepancies.length > 0 && (
                  <ul className="list-disc pl-4 text-amber-800 dark:text-amber-300 space-y-0.5 pt-1">
                    {result.discrepancies.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {result.voter && (
              <div className="bg-slate-50 dark:bg-slate-950/60 rounded-xl p-3 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Verification Status:</span>
                  <span className="font-bold uppercase text-amber-700 dark:text-amber-400">
                    {result.voter.verificationStatus}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Gender:</span>
                  <span className="text-slate-900 dark:text-slate-200">{result.voter.gender || 'Prefer not to say'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Constituency:</span>
                  <span className="text-slate-900 dark:text-slate-200 truncate max-w-[180px]">{result.voter.constituency}</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResult(null)}
                className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium"
              >
                Close
              </button>
              {result.success && (
                <button
                  type="button"
                  onClick={() => setCurrentTab('dashboard')}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <span>Verify Face & View Eligibility in Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
