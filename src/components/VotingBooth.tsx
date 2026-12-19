import React, { useState, useEffect, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  Vote,
  ShieldCheck,
  Lock,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Fingerprint,
  Blocks,
  Copy,
  Check,
  Printer,
  Search,
  ShieldAlert,
  Building2,
  Volume2,
  RotateCcw,
  Smartphone,
  Camera,
  KeyRound,
  Download,
  QrCode,
  Mail,
  FlaskConical,
  MapPin,
  Clock
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { apiRequest } from '../services/api';
import { downloadVotingReceiptPdf, generateReceiptQrDataUrl } from '../services/receiptPdf';
import { Voter, SupportedLanguage, VotingReceiptRecord } from '../types';
import { translations } from '../data/translations';
import { playEvmBeep, playClickSound, speakText } from '../services/audio';
import { LiveFaceCapture } from './LiveFaceCapture';

interface VotingBoothProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  selectedCandidateId?: string;
  selectedElectionId?: string;
  language: SupportedLanguage;
}

interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
  constituencyMatch: boolean;
  withinWindow: boolean;
  alreadyVoted: boolean;
  verificationOk: boolean;
  mobileVerified: boolean;
  emailVerified: boolean;
  faceEnrolled: boolean;
  facePassedRecently: boolean;
  isDemoElection: boolean;
  isDemoAccount: boolean;
}

export const VotingBooth: React.FC<VotingBoothProps> = ({
  setCurrentTab,
  currentUser,
  selectedCandidateId: initialCandidateId,
  selectedElectionId: initialElectionId,
  language
}) => {
  const elections = ElectraChainStore.getElections();
  const activeElections = elections.filter(e => e.status === 'active');

  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    initialElectionId || activeElections[0]?.id || elections[0]?.id || 'elec-1'
  );
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>(initialCandidateId ? [initialCandidateId] : []);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isMining, setIsMining] = useState(false);
  const [miningStep, setMiningStep] = useState('');
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Server-enforced Eligibility, Face Verification, and Voting-Time OTP State
  const [eligibility, setEligibility] = useState<EligibilityResult | null>(null);
  const [serverTimeIso, setServerTimeIso] = useState<string>('');
  const [faceVerificationId, setFaceVerificationId] = useState<string | null>(null);
  const [faceVerified, setFaceVerified] = useState<boolean>(false);
  const [faceSimilarityScore, setFaceSimilarityScore] = useState<number | null>(null);

  // Voting-Time Backend System OTP (SMS and/or Email)
  const [otpChannel, setOtpChannel] = useState<'sms' | 'email' | 'both'>('sms');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpMaskedDest, setOtpMaskedDest] = useState('');
  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpSecondsRemaining, setOtpSecondsRemaining] = useState<number>(0);
  const [otpStatusMsg, setOtpStatusMsg] = useState<string | null>(null);
  const [otpErrorMsg, setOtpErrorMsg] = useState<string | null>(null);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [votingAuthToken, setVotingAuthToken] = useState<string | null>(null);

  // Explicit Academic Demo Sandbox toggle (STRICTLY scoped to demo accounts on demo elections)
  const [demoSandboxEnabled, setDemoSandboxEnabled] = useState(false);

  // Confirmed Receipt + QR + Delivery Status
  const [voteReceipt, setVoteReceipt] = useState<VotingReceiptRecord | null>(null);
  const [receiptQrDataUrl, setReceiptQrDataUrl] = useState<string>('');
  const [deliverySummary, setDeliverySummary] = useState<{
    sms?: { delivered: boolean; status: string; failureMessage?: string };
    email?: { delivered: boolean; status: string; failureMessage?: string };
  } | null>(null);
  const [emailingReceipt, setEmailingReceipt] = useState(false);
  const [emailReceiptFeedback, setEmailReceiptFeedback] = useState<string | null>(null);

  const currentElection = elections.find(e => e.id === selectedElectionId) || elections[0];
  const providerStatus = ElectraChainStore.getProviderStatus();

  // Fetch server-enforced eligibility whenever user or election changes
  const fetchEligibility = useCallback(async () => {
    if (!currentUser || !selectedElectionId) {
      setEligibility(null);
      return;
    }
    try {
      const { ok, data } = await apiRequest<any>(`/api/voting/eligibility/${encodeURIComponent(selectedElectionId)}`);
      if (ok && data?.success) {
        setEligibility(data.eligibility);
        setServerTimeIso(data.serverTimeIso || '');
        if (data.eligibility?.facePassedRecently) {
          setFaceVerified(true);
        }
      }
    } catch {
      // ignore transient error
    }
  }, [currentUser?.id, selectedElectionId]);

  useEffect(() => {
    setFaceVerified(false);
    setFaceSimilarityScore(null);
    setFaceVerificationId(null);
    setOtpChallengeId(null);
    setOtpInput('');
    setOtpMaskedDest('');
    setOtpExpiresAt(null);
    setOtpSecondsRemaining(0);
    setOtpStatusMsg(null);
    setOtpErrorMsg(null);
    setVotingAuthToken(null);
    setDemoSandboxEnabled(false);
    setErrorMessage('');
    if (currentUser?.emailVerified && !currentUser?.mobileVerified) {
      setOtpChannel('email');
    } else if (currentUser?.mobileVerified && currentUser?.emailVerified && providerStatus.email.configured && providerStatus.sms.configured) {
      setOtpChannel('both');
    } else if (currentUser?.emailVerified && providerStatus.email.configured && !providerStatus.sms.configured) {
      setOtpChannel('email');
    } else {
      setOtpChannel('sms');
    }
    fetchEligibility();
  }, [fetchEligibility, currentUser?.mobileVerified, currentUser?.emailVerified, providerStatus.email.configured, providerStatus.sms.configured]);

  // Resend cooldown & expiry timers
  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  useEffect(() => {
    if (!otpExpiresAt) {
      setOtpSecondsRemaining(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((otpExpiresAt - Date.now()) / 1000));
      setOtpSecondsRemaining(rem);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [otpExpiresAt]);

  const maskMobileLocal = (m?: string) => {
    const d = String(m || '').replace(/\D/g, '');
    return d.length >= 4 ? `******${d.slice(-4)}` : '******';
  };
  const maskEmailLocal = (e?: string) => {
    const [loc, dom] = String(e || '').split('@');
    if (!dom) return '*****';
    return `${loc.slice(0, 2)}*****@${dom}`;
  };

  const hasVotedInThisElection =
    Boolean(eligibility?.alreadyVoted) ||
    (currentUser ? currentUser.hasVotedElections.includes(selectedElectionId) : false);

  const serverEligible = Boolean(eligibility?.eligible);
  const canUseDemoSandbox = Boolean(
    currentUser?.isDemoAccount && currentElection?.isDemo && serverEligible && !hasVotedInThisElection
  );

  // Ballot selection unlocks once server eligibility passes AND either (Face + Voting OTP verified) OR explicit Demo Sandbox opted in
  const securityGatesCleared = Boolean(votingAuthToken) || (canUseDemoSandbox && demoSandboxEnabled);
  const canInteractWithBallot = serverEligible && !hasVotedInThisElection && securityGatesCleared;

  const handleSendVotingOtp = async (overrideChannel?: 'sms' | 'email' | 'both', overrideFaceId?: string | null) => {
    const activeChannel = overrideChannel || otpChannel;
    setOtpSending(true);
    setOtpErrorMsg(null);
    setOtpStatusMsg(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/voting/otp/send', {
        method: 'POST',
        body: {
          electionId: selectedElectionId,
          faceVerificationId: overrideFaceId !== undefined ? overrideFaceId : faceVerificationId,
          channel: activeChannel
        }
      });

      if (ok && data?.success) {
        setOtpChallengeId(data.challengeId);
        setOtpMaskedDest(data.destinationMasked || '');
        setOtpExpiresAt(data.expiresAt || Date.now() + 5 * 60 * 1000);
        setOtpStatusMsg(data.message);
        setOtpCooldown(data.cooldownSeconds || 30);
      } else {
        if (data?.destinationMasked) setOtpMaskedDest(data.destinationMasked);
        setOtpErrorMsg(data?.message || 'Unable to deliver voting OTP via server SMS/Email provider.');
      }
    } catch {
      setOtpErrorMsg('Network error while requesting system OTP.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyVotingOtp = async () => {
    if (!otpChallengeId || otpInput.trim().length < 6) {
      setOtpErrorMsg('Enter the 6-digit voting OTP received on your verified mobile number.');
      return;
    }

    setOtpVerifying(true);
    setOtpErrorMsg(null);
    try {
      const { ok, data } = await apiRequest<any>('/api/voting/otp/verify', {
        method: 'POST',
        body: {
          electionId: selectedElectionId,
          challengeId: otpChallengeId,
          otp: otpInput.trim()
        }
      });

      if (ok && data?.success && data.votingAuthorizationToken) {
        setVotingAuthToken(data.votingAuthorizationToken);
        setOtpStatusMsg(data.message || 'Voting OTP verified! Confidential ballot unlocked.');
      } else {
        setOtpErrorMsg(data?.message || 'Incorrect or expired voting OTP.');
      }
    } catch {
      setOtpErrorMsg('Network error verifying OTP.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const maxSelections = Math.max(1, currentElection?.maxSelections || 1);
  const approvedCandidates = (currentElection?.candidates || []).filter(
    c => c.approvalStatus === undefined || c.approvalStatus === 'approved'
  );

  const handleSelectCandidate = (candidateId: string) => {
    if (!canInteractWithBallot) return;
    setErrorMessage('');
    if (maxSelections === 1) {
      setSelectedCandidateIds([candidateId]);
      return;
    }
    setSelectedCandidateIds(prev => {
      if (prev.includes(candidateId)) {
        return prev.filter(id => id !== candidateId);
      }
      if (prev.length >= maxSelections) {
        setErrorMessage(`You may select at most ${maxSelections} candidate(s) in this election.`);
        return prev;
      }
      return [...prev, candidateId];
    });
  };

  const handleInitiateVote = () => {
    if (!currentUser) {
      setErrorMessage('Please log in with your Voter ID credentials to access the voting booth.');
      return;
    }
    if (!serverEligible) {
      setErrorMessage(eligibility?.reasons?.[0] || 'You are not eligible to vote in this election.');
      return;
    }
    if (!securityGatesCleared) {
      setErrorMessage('Complete Live Face Verification and Voting-Time Mobile OTP before casting your ballot.');
      return;
    }
    if (selectedCandidateIds.length === 0) {
      setErrorMessage('Please select at least one candidate before proceeding.');
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmAndCast = async () => {
    if (!currentUser || selectedCandidateIds.length === 0) return;
    setShowConfirmModal(false);
    setIsMining(true);
    setErrorMessage('');

    try {
      setMiningStep('Step 1/4: Verifying Server Eligibility, Constituency & Atomic Nullifier Lock...');
      await new Promise(r => setTimeout(r, 350));

      setMiningStep('Step 2/4: Sealing Anonymous Ballot Commitment (Hiding Voter ID & Choice)...');
      await new Promise(r => setTimeout(r, 350));

      setMiningStep('Step 3/4: Mining SHA-256 Merkle Block on ElectraChain Ledger...');
      const { ok, data } = await apiRequest<any>('/api/voting/cast', {
        method: 'POST',
        body: {
          electionId: selectedElectionId,
          candidateId: selectedCandidateIds[0],
          candidateIds: selectedCandidateIds,
          votingAuthorizationToken: votingAuthToken || undefined,
          demoSandboxMode: canUseDemoSandbox && demoSandboxEnabled
        }
      });

      setMiningStep('Step 4/4: Issuing Privacy-Safe Proof-of-Inclusion Receipt...');
      await new Promise(r => setTimeout(r, 250));

      if (!ok || !data?.success) {
        setIsMining(false);
        setErrorMessage(data?.message || 'Ballot submission rejected by server.');
        await ElectraChainStore.hydrateFromServer();
        await fetchEligibility();
        return;
      }

      const confirmedReceipt: VotingReceiptRecord = data.receipt;
      setVoteReceipt(confirmedReceipt);
      setDeliverySummary(data.notifications || null);

      const qrUrl = await generateReceiptQrDataUrl(confirmedReceipt.receiptCode);
      setReceiptQrDataUrl(qrUrl);

      // Hydrate updated blockchain, tallies, and voter's hasVoted state from server
      await ElectraChainStore.hydrateFromServer();
      await fetchEligibility();

      setIsMining(false);

      // Play authentic EVM confirmation beep + spoken announcement + celebratory confetti
      playEvmBeep();
      const spokenSuccess = (translations[language] || translations.en).voteSuccessSpeech;
      speakText(spokenSuccess, language);
      try {
        confetti({ particleCount: 90, spread: 80, origin: { y: 0.6 } });
      } catch {
        // ignore
      }
    } catch {
      setIsMining(false);
      setErrorMessage('Network error while committing ballot to blockchain server.');
    }
  };

  const handleCopyReceipt = () => {
    if (voteReceipt) {
      navigator.clipboard.writeText(voteReceipt.receiptCode);
      setCopiedReceipt(true);
      setTimeout(() => setCopiedReceipt(false), 2000);
    }
  };

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-700 dark:text-amber-400">
          <Vote className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
          Secure Remote Voting Booth
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          Guided multi-factor voting: Constituency & Eligibility Check → Live Face & Blink Liveness → Fresh Voting Mobile OTP → Anonymous Blockchain Ballot.
        </p>
      </div>

      {/* Step Indicator Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        {[
          { step: 1, label: 'Constituency & Roll', done: serverEligible && !hasVotedInThisElection },
          { step: 2, label: 'Face & Blink Liveness', done: faceVerified || (canUseDemoSandbox && demoSandboxEnabled) },
          { step: 3, label: 'Fresh Voting OTP', done: Boolean(votingAuthToken) || (canUseDemoSandbox && demoSandboxEnabled) },
          { step: 4, label: 'Anonymous Ballot', done: Boolean(voteReceipt) }
        ].map(s => (
          <div
            key={s.step}
            className={`p-2.5 rounded-xl border flex items-center gap-2 font-semibold ${
              s.done
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono ${
                s.done ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {s.done ? '✓' : s.step}
            </span>
            <span className="truncate">{s.label}</span>
          </div>
        ))}
      </div>

      {/* Voter Authentication & Server Eligibility Status Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-md dark:shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              !currentUser
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                : serverEligible
                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                  : 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30'
            }`}>
              <Fingerprint className="w-5 h-5" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900 dark:text-white text-sm">
                  {currentUser ? currentUser.fullName : 'Guest Visitor (Not Logged In)'}
                </span>
                {currentUser && (
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                    currentUser.verificationStatus === 'verified'
                      ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-transparent'
                      : 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-transparent'
                  }`}>
                    {currentUser.verificationStatus}
                  </span>
                )}
                {currentUser?.isDemoAccount && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-bold">
                    DEMO VOTER
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                {currentUser
                  ? `EPIC: ${currentUser.epicNumber} • Registered Constituency (Locked): ${currentUser.constituency}`
                  : 'Please log in to verify eligibility and cast your ballot'}
              </p>
            </div>
          </div>

          {!currentUser ? (
            <button
              onClick={() => setCurrentTab('login')}
              className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Login to Vote</span>
            </button>
          ) : (
            <div className="text-right">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${
                hasVotedInThisElection
                  ? 'bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-500/30 text-purple-800 dark:text-purple-300'
                  : serverEligible
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
              }`}>
                {hasVotedInThisElection ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    <span>Ballot Already Recorded</span>
                  </>
                ) : serverEligible ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Server Roll Eligible</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Not Eligible for Selected Election</span>
                  </>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Detailed Server Eligibility Blocking Reasons */}
        {currentUser && eligibility && !eligibility.eligible && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Server Eligibility Guard — Action Blocked:</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
              {eligibility.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Election Selector (with Constituency & Provenance info) */}
      <div className="bg-white dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs shadow-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span className="text-slate-700 dark:text-slate-300 font-semibold">Select Election:</span>
          </div>
          <select
            value={selectedElectionId}
            onChange={e => {
              setSelectedElectionId(e.target.value);
              setSelectedCandidateIds([]);
              setVoteReceipt(null);
              setEmailReceiptFeedback(null);
            }}
            className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white rounded-lg px-3 py-1.5 font-semibold border border-slate-300 dark:border-slate-700 focus:outline-none focus:border-blue-600"
          >
            {(() => {
              const matchingActive = elections.filter(
                e =>
                  e.status === 'active' &&
                  (!currentUser ||
                    (currentUser.constituencyId && e.constituencyId === currentUser.constituencyId) ||
                    currentUser.constituency.toLowerCase() === e.constituency.toLowerCase())
              );
              const others = elections.filter(e => !matchingActive.some(m => m.id === e.id));
              return (
                <>
                  {matchingActive.length > 0 && (
                    <optgroup label="Matching Active Elections">
                      {matchingActive.map(e => (
                        <option key={e.id} value={e.id}>
                          {e.title} [{e.status.toUpperCase()}] {e.isDemo ? '(DEMO)' : '(VERIFIED)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {others.length > 0 && (
                    <optgroup label="Other / Closed / Different Constituency">
                      {others.map(e => (
                        <option key={e.id} value={e.id}>
                          {e.title} [{e.status.toUpperCase()}] {e.isDemo ? '(DEMO)' : '(VERIFIED)'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </>
              );
            })()}
          </select>
        </div>

        {currentElection && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Election Constituency: <strong className="text-slate-900 dark:text-slate-200">{currentElection.constituency}</strong>
            </span>
            <span className="flex items-center gap-1 font-mono">
              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              Source: {currentElection.isDemo ? 'DEMO Academic Seed' : currentElection.sourceReference}
              {serverTimeIso && ` • Server UTC synced`}
            </span>
          </div>
        )}
      </div>

      {/* Step 2 & 3 Security Verification Gates (Shown when eligible & hasn't voted yet) */}
      {currentUser && serverEligible && !hasVotedInThisElection && !voteReceipt && (
        <div className="space-y-4">
          {/* Strictly Scoped Academic Testnet Demo Sandbox Toggle */}
          {canUseDemoSandbox && (
            <div className="p-4 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <FlaskConical className="w-5 h-5 text-indigo-700 dark:text-indigo-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-indigo-950 dark:text-indigo-200">
                    Academic Testnet Demo Sandbox Mode (Demo Persona + Demo Election Only)
                  </p>
                  <p className="text-[11px] text-indigo-800 dark:text-indigo-300">
                    {providerStatus.sms.configured
                      ? 'Live Twilio SMS is configured — you can test the full real Face + SMS OTP pipeline below, or toggle Demo Sandbox for quick evaluator testing.'
                      : 'Twilio SMS credentials are not configured in .env yet. You can still test live webcam Face + Blink Liveness below, or enable Demo Sandbox to test atomic blockchain voting & PDF receipts immediately without real SMS.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDemoSandboxEnabled(!demoSandboxEnabled)}
                className={`px-4 py-2 rounded-xl font-bold text-xs whitespace-nowrap transition-all ${
                  demoSandboxEnabled
                    ? 'bg-indigo-700 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/40 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50'
                }`}
              >
                {demoSandboxEnabled ? '✓ Demo Sandbox Active' : 'Enable Demo Sandbox'}
              </button>
            </div>
          )}

          {/* Real Live Camera Face + Blink Liveness Gate */}
          {!demoSandboxEnabled && (
            <div className="space-y-4">
              {!faceVerified ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      <span>Security Gate 1: Live Face Match & Blink Liveness Check</span>
                    </span>
                    {!currentUser.faceEnrolled && (
                      <button
                        type="button"
                        onClick={() => setCurrentTab('dashboard')}
                        className="text-blue-700 dark:text-blue-400 font-semibold hover:underline"
                      >
                        Enroll Face in Dashboard First →
                      </button>
                    )}
                  </div>
                  <LiveFaceCapture
                    mode="verify"
                    electionId={selectedElectionId}
                    onSuccess={res => {
                      setFaceVerified(true);
                      setFaceSimilarityScore(typeof res.similarityScore === 'number' ? res.similarityScore : null);
                      setFaceVerificationId(res.verificationId || null);
                      void handleSendVotingOtp(otpChannel, res.verificationId || null);
                    }}
                    onManualReviewRequested={async () => {
                      await ElectraChainStore.hydrateFromServer();
                      await fetchEligibility();
                    }}
                    onRefreshStatus={async () => {
                      await ElectraChainStore.hydrateFromServer();
                      await fetchEligibility();
                    }}
                  />
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <div>
                      <p className="font-bold">
                        {currentUser.faceReviewStatus === 'manual_approved' && !faceVerificationId
                          ? 'Security Gate 1 Passed: Officer Manual Identity Verification Approved'
                          : 'Face Verification Successful! Your identity has been verified.'}
                      </p>
                      {faceSimilarityScore !== null && (
                        <p className="text-[11px] font-mono font-bold text-emerald-800 dark:text-emerald-200 mt-0.5">
                          Face Match: {Math.round(faceSimilarityScore * 100)}% – Verified Successfully.
                        </p>
                      )}
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        Proceed to Security Gate 2 to receive and verify your system-generated Voting OTP.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Security Gate 2: Backend-Dispatched Mobile / Email Voting OTP */}
              <div className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 space-y-4 shadow-sm ${
                faceVerified
                  ? 'border-blue-300 dark:border-blue-500/40'
                  : 'border-slate-200 dark:border-slate-800 opacity-60 pointer-events-none'
              }`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Security Gate 2: Automatic System Voting OTP (Mobile SMS &amp;/or Email)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Automatically generated &amp; sent by ElectraChain Voting System server (never laptop owner client). 5-min expiry, max 5 attempts.
                      </p>
                    </div>
                  </div>

                  {votingAuthToken ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                      ✓ Ballot Unlocked
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={otpSending || otpCooldown > 0 || !faceVerified}
                      onClick={() => handleSendVotingOtp()}
                      className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-semibold text-xs"
                    >
                      {otpSending
                        ? 'Sending System OTP...'
                        : otpCooldown > 0
                          ? `Resend in ${otpCooldown}s`
                          : otpChallengeId
                            ? 'Resend System OTP'
                            : 'Send System OTP'}
                    </button>
                  )}
                </div>

                {/* Channel Selection (Mobile SMS, Registered Email, or Both) */}
                {!votingAuthToken && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-semibold text-slate-600 dark:text-slate-400">Delivery Method:</span>
                    {[
                      {
                        id: 'sms' as const,
                        label: `Mobile SMS (${maskMobileLocal(currentUser?.mobile)})`,
                        verified: Boolean(currentUser?.mobileVerified)
                      },
                      {
                        id: 'email' as const,
                        label: `Registered Email (${maskEmailLocal(currentUser?.email)})`,
                        verified: Boolean(currentUser?.emailVerified)
                      },
                      {
                        id: 'both' as const,
                        label: 'Both SMS & Email',
                        verified: Boolean(currentUser?.mobileVerified || currentUser?.emailVerified)
                      }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!opt.verified}
                        onClick={() => setOtpChannel(opt.id)}
                        className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors ${
                          otpChannel === opt.id
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                        } disabled:opacity-45 disabled:cursor-not-allowed`}
                      >
                        {opt.label}{!opt.verified ? ' (Unverified)' : ''}
                      </button>
                    ))}
                    {otpSecondsRemaining > 0 && otpChallengeId && (
                      <span className="ml-auto font-mono text-[11px] text-blue-700 dark:text-blue-400 font-semibold">
                        Expires in {Math.floor(otpSecondsRemaining / 60)}:{String(otpSecondsRemaining % 60).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                )}

                {otpStatusMsg && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 p-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30">
                    {otpStatusMsg} {otpMaskedDest && `(${otpMaskedDest})`}
                  </p>
                )}

                {otpErrorMsg && (
                  <div className="text-xs text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 p-3 rounded-xl border border-rose-200 dark:border-rose-500/30 space-y-2">
                    <p className="font-semibold">{otpErrorMsg}</p>
                    {(!providerStatus.sms.configured || !providerStatus.email.configured) && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-400">
                        Server configuration note: Set TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER for SMS OTP or SMTP_HOST/USER/PASS/FROM for Email OTP in .env. System never uses the laptop owner&apos;s personal email/SMS client or hardcoded codes.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={otpSending || otpCooldown > 0}
                        onClick={() => handleSendVotingOtp()}
                        className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold text-[11px]"
                      >
                        {otpCooldown > 0 ? `Retry in ${otpCooldown}s` : 'Retry System OTP Delivery'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab('about')}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 font-semibold text-[11px]"
                      >
                        Provider Setup / Help
                      </button>
                    </div>
                  </div>
                )}

                {otpChallengeId && !votingAuthToken && (
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="Enter 6-digit SMS OTP"
                      value={otpInput}
                      onChange={e => setOtpInput(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      disabled={otpVerifying || otpInput.length !== 6}
                      onClick={handleVerifyVotingOtp}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs"
                    >
                      {otpVerifying ? 'Verifying...' : 'Verify OTP & Unlock Ballot'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error Alert */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Candidate Selection List (Preserved Iconic EVM Ballot Paper) */}
      {!voteReceipt && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Select Your Candidate{maxSelections > 1 ? `s (Up to ${maxSelections})` : ''}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                {canInteractWithBallot ? `(Tap to select ${maxSelections === 1 ? '1 candidate' : `up to ${maxSelections} candidates`})` : '(Complete verification gates above to unlock ballot)'}
              </span>
            </h2>
            <span className="text-[11px] text-amber-700 dark:text-amber-400 font-mono font-semibold">Ballot Paper #01</span>
          </div>

          {/* Citizen & Accessibility Guidance Bar */}
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-blue-950 dark:text-blue-200">
              <Volume2 className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <span><strong>Audio Assistance for All Citizens:</strong> Click the speaker icon 🔊 next to any candidate to hear their name & symbol read aloud.</span>
            </div>
            <span className="text-[11px] font-mono text-amber-800 dark:text-amber-300 font-semibold">
              EVM Ballot Unit #1
            </span>
          </div>

          <div className="space-y-3">
            {approvedCandidates.map((candidate, index) => {
              const isSelected = selectedCandidateIds.includes(candidate.id);

              return (
                <div
                  key={candidate.id}
                  onClick={() => {
                    playClickSound();
                    handleSelectCandidate(candidate.id);
                  }}
                  className={`p-3 sm:p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 select-none ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-500 dark:border-blue-400 shadow-lg shadow-blue-500/10 ring-2 ring-blue-500 cursor-pointer'
                      : canInteractWithBallot
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 hover:bg-slate-50/70 shadow-sm cursor-pointer'
                        : 'bg-slate-100/80 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800/50 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center font-mono font-bold text-slate-700 dark:text-slate-300 text-sm flex-shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </div>

                    <img
                      src={candidate.avatarUrl}
                      alt={candidate.name}
                      className="w-12 h-12 rounded-xl object-cover border-2 border-slate-200 dark:border-slate-700 flex-shrink-0 shadow-sm"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                          {candidate.name}
                        </h3>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            const dict = translations[language] || translations.en;
                            const voiceText = dict.announceCandidate(
                              index + 1,
                              candidate.name,
                              candidate.party,
                              candidate.symbol
                            );
                            speakText(voiceText, language);
                          }}
                          className="p-1.5 rounded-lg bg-amber-50 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-slate-700 border border-amber-200 dark:border-transparent text-amber-800 dark:text-amber-400 transition-colors flex items-center gap-1 text-[11px]"
                          title="Listen to candidate details in your mother tongue"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline font-sans text-[10px] font-medium">
                            {(translations[language] || translations.en).listenAudio}
                          </span>
                        </button>
                      </div>

                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 truncate">
                        {candidate.party}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        {candidate.manifesto[0]}
                      </p>
                    </div>
                  </div>

                  {/* Symbol, Glowing Red LED & Iconic Blue EVM Button */}
                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <div className="text-right hidden md:block">
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 uppercase font-mono block">Symbol</span>
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{candidate.symbol}</span>
                      </div>
                      <div
                        className="w-12 h-12 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-2xl shadow-inner flex-shrink-0"
                        title={candidate.symbol}
                      >
                        {candidate.symbolIcon}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 px-2">
                      <div
                        className={`w-3.5 h-3.5 rounded-full transition-all duration-300 ${
                          isSelected
                            ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)] animate-pulse'
                            : 'bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700'
                        }`}
                        title={isSelected ? 'Selected candidate indicator LED (ON)' : 'Indicator LED (OFF)'}
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!canInteractWithBallot}
                      onClick={e => {
                        e.stopPropagation();
                        playClickSound();
                        handleSelectCandidate(candidate.id);
                      }}
                      className={`px-4 sm:px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-md active:scale-95 disabled:opacity-50 ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-blue-500/40 ring-2 ring-blue-300 dark:ring-white/50'
                          : 'bg-blue-700 hover:bg-blue-600 text-white shadow-blue-800/25'
                      }`}
                    >
                      <Vote className="w-3.5 h-3.5" />
                      <span>{isSelected ? 'SELECTED ✓' : 'VOTE BLUE'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Submit Vote Action Bar */}
      {!voteReceipt && (
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md dark:shadow-xl">
          <div className="space-y-1 text-center sm:text-left">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">Review & Cast Confidential Ballot</h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {selectedCandidateIds.length > 0
                ? `Selected (${selectedCandidateIds.length}/${maxSelections}): ${selectedCandidateIds.map(id => approvedCandidates.find(c => c.id === id)?.name).filter(Boolean).join(', ')}`
                : 'No candidate selected yet.'}
            </p>
          </div>

          <button
            type="button"
            disabled={!canInteractWithBallot || selectedCandidateIds.length === 0 || isMining}
            onClick={handleInitiateVote}
            className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-blue-700/25 transition-all"
          >
            <Vote className="w-4 h-4 text-amber-300" />
            <span>Cast Confidential Vote</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && currentElection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/85 backdrop-blur-md animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-lg w-full p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 dark:text-white text-lg">Final Vote Submission Confirmation</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">A submitted ballot cannot be edited or withdrawn, subject to the approved election rules.</p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 tracking-wider">Your Confidential Candidate Choice</span>
              <div className="space-y-2.5">
                {selectedCandidateIds.map(cid => {
                  const cand = approvedCandidates.find(c => c.id === cid);
                  return (
                    <div key={cid} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="text-2xl p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                          {cand?.symbolIcon}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white text-base">{cand?.name}</p>
                          <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">{cand?.party}</p>
                        </div>
                      </div>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{cand?.symbol}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300 bg-blue-50 dark:bg-blue-950/40 p-4 rounded-xl border border-blue-200 dark:border-blue-500/20">
              <p className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>Cryptographic Ballot Secrecy & One-Vote Guarantees:</span>
              </p>
              <ul className="space-y-1 list-disc list-inside text-[11px] text-slate-700 dark:text-slate-300">
                <li>Your Voter ID and candidate selection are NEVER written in plaintext to the public blockchain.</li>
                <li>An atomic server nullifier guarantees one vote per voter per election even under concurrent requests.</li>
                <li>You will receive a downloadable PDF receipt & QR code that proves inclusion without revealing your choice.</li>
              </ul>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs"
              >
                Cancel / Change
              </button>
              <button
                type="button"
                onClick={handleConfirmAndCast}
                className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 text-white font-bold text-xs shadow-lg shadow-blue-700/25 flex items-center gap-2"
              >
                <Vote className="w-4 h-4 text-amber-300" />
                <span>Confirm & Seal Anonymous Ballot</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mining Spinner Overlay */}
      {isMining && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-slate-950/90 backdrop-blur-md">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-md w-full p-8 text-center space-y-6 shadow-2xl">
            <div className="relative flex items-center justify-center w-20 h-20 mx-auto">
              <div className="absolute inset-0 rounded-full border-4 border-blue-500/20 animate-ping" />
              <div className="w-16 h-16 rounded-full border-4 border-blue-600 border-t-amber-500 animate-spin flex items-center justify-center" />
              <Blocks className="w-7 h-7 text-blue-700 dark:text-white absolute" />
            </div>

            <div className="space-y-2">
              <h3 className="font-extrabold text-slate-900 dark:text-white text-lg">Sealing Anonymous Ballot</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-mono animate-pulse">
                {miningStep}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Official Cryptographic Vote Verification Receipt + QR + PDF */}
      {voteReceipt && (
        <div className="bg-gradient-to-br from-white via-emerald-50/40 to-blue-50/40 dark:from-slate-900 dark:via-blue-950/40 dark:to-slate-900 border-2 border-emerald-400 dark:border-emerald-500/40 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl dark:shadow-2xl animate-fade-in">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                  Vote Successfully Sealed on Blockchain!
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {voteReceipt.electionTitle} • {voteReceipt.constituency}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {voteReceipt.isDemo && (
                <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                  DEMO LEDGER
                </span>
              )}
              <span className="text-xs font-mono font-bold px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30">
                Mined in Block #{voteReceipt.blockNumber}
              </span>
            </div>
          </div>

          {/* Receipt Certificate + QR Code */}
          <div className="bg-slate-50 dark:bg-slate-950 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 space-y-4 font-mono text-xs">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800/80 pb-3">
              <span className="uppercase text-[10px] tracking-wider">Privacy-Safe Proof-of-Inclusion</span>
              <span>Candidate Choice & Identity Sealed</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div className="md:col-span-2 space-y-3">
                <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shadow-sm">
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block uppercase">Verifiable Receipt Code:</span>
                    <span className="text-base sm:text-xl font-bold text-amber-700 dark:text-amber-400 tracking-wider">
                      {voteReceipt.receiptCode}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyReceipt}
                    className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                    title="Copy Receipt Code"
                  >
                    {copiedReceipt ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] text-slate-500 uppercase">Transaction Hash:</span>
                  <p className="text-[11px] text-blue-700 dark:text-blue-300 break-all bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                    {voteReceipt.txHash}
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] text-slate-500 uppercase">Cryptographic Receipt Hash:</span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 break-all bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                    {voteReceipt.receiptHash}
                  </p>
                </div>
              </div>

              {receiptQrDataUrl && (
                <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
                  <img src={receiptQrDataUrl} alt="Scannable Receipt Verification QR" className="w-32 h-32" />
                  <span className="text-[10px] font-sans font-semibold text-slate-600 mt-1.5 flex items-center gap-1">
                    <QrCode className="w-3 h-3 text-blue-700" />
                    Scan to Verify Proof
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Honest SMS & Email Delivery Status */}
          {deliverySummary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">SMS Confirmation Status:</span>
                <span className={deliverySummary.sms?.delivered ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                  {deliverySummary.sms?.delivered
                    ? 'Sent via Twilio SMS'
                    : deliverySummary.sms?.failureMessage || 'SMS provider not configured'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-800 dark:text-slate-200 block">Email Confirmation Status:</span>
                <span className={deliverySummary.email?.delivered ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                  {deliverySummary.email?.delivered
                    ? `Sent via ${providerStatus.email.provider || 'System Email'}`
                    : deliverySummary.email?.failureMessage || 'Email API / SMTP provider not configured'}
                </span>
              </div>
            </div>
          )}

          {/* Handover to Next Citizen Button for Shared Phones */}
          <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0" />
              <div>
                <p className="font-bold text-slate-900 dark:text-white">Voting on a Family or Friend's Mobile?</p>
                <p className="text-slate-600 dark:text-slate-400 text-[11px]">Tap to immediately invalidate this session so the next citizen can vote in complete secrecy.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await ElectraChainStore.logout();
                setVoteReceipt(null);
                setSelectedCandidateIds([]);
                setCurrentTab('vote');
              }}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Hand Over Phone to Next Voter 🤝</span>
            </button>
          </div>

          {emailReceiptFeedback && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200">
              {emailReceiptFeedback}
            </div>
          )}
          {/* Action Buttons including Official PDF Receipt Download */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadVotingReceiptPdf(voteReceipt)}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Official PDF Receipt</span>
              </button>
              <button
                type="button"
                disabled={emailingReceipt}
                onClick={async () => {
                  setEmailingReceipt(true);
                  setEmailReceiptFeedback(null);
                  try {
                    const { ok, data } = await apiRequest<any>(`/api/receipts/${encodeURIComponent(voteReceipt.receiptCode)}/email`, {
                      method: 'POST'
                    });
                    setEmailReceiptFeedback(data?.message || (ok ? 'Receipt sent to your verified email.' : 'Unable to send receipt email.'));
                  } finally {
                    setEmailingReceipt(false);
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/20 hover:bg-blue-100 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Mail className="w-4 h-4" />
                <span>{emailingReceipt ? 'Sending...' : 'Email Receipt'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentTab('verify-receipt')}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Search className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Verify Receipt</span>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('explorer')}
                className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-blue-700/25 transition-all"
              >
                <Blocks className="w-4 h-4" />
                <span>Inspect Block #{voteReceipt.blockNumber}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
