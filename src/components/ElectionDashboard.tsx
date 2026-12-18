import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Vote,
  Users,
  BarChart3,
  Clock,
  Calendar,
  MapPin,
  Building2,
  TrendingUp,
  ChevronRight,
  UserCheck,
  FileText,
  Receipt,
  Bell,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Download,
  Eye,
  Upload,
  Camera,
  ShieldCheck,
  Trash2,
  ListChecks,
  Award
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { apiRequest, fetchAuthorizedBlobUrl } from '../services/api';
import { downloadVotingReceiptPdf } from '../services/receiptPdf';
import { scanVoterIdCard } from '../services/cardOcr';
import {
  Voter,
  SupportedLanguage,
  IdentityDocumentRecord,
  VotingReceiptRecord,
  NotificationRecord
} from '../types';
import { LiveFaceCapture } from './LiveFaceCapture';
import { ElectionEligibilitySection } from './ElectionEligibilitySection';

interface ElectionDashboardProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
}

export const ElectionDashboard: React.FC<ElectionDashboardProps> = ({
  setCurrentTab,
  currentUser
}) => {
  const [section, setSection] = useState<'elections' | 'profile' | 'document' | 'receipts' | 'notifications'>('elections');
  const [filter, setFilter] = useState<'all' | 'eligible' | 'active' | 'upcoming' | 'closed'>('all');
  const elections = ElectraChainStore.getElections();
  const providerStatus = ElectraChainStore.getProviderStatus();

  // Voter personal dashboard payload fetched from /api/voter/me/dashboard
  const [myDocs, setMyDocs] = useState<IdentityDocumentRecord[]>([]);
  const [myReceipts, setMyReceipts] = useState<VotingReceiptRecord[]>([]);
  const [myNotifications, setMyNotifications] = useState<NotificationRecord[]>([]);
  const [myConstituencyRec, setMyConstituencyRec] = useState<any>(null);
  const [myElectionStatuses, setMyElectionStatuses] = useState<Array<{ election: any; eligibility: any }>>([]);
  const [receiptEmailFeedback, setReceiptEmailFeedback] = useState<string | null>(null);
  const [prefMessage, setPrefMessage] = useState<string | null>(null);
  const [docPreviewUrl, setDocPreviewUrl] = useState<string | null>(null);
  const [docPreviewMime, setDocPreviewMime] = useState<string>('');
  const [loadingDocPreview, setLoadingDocPreview] = useState(false);

  // Contact verification (real Mobile & Email OTP)
  const [mobileChallengeId, setMobileChallengeId] = useState<string | null>(null);
  const [mobileOtp, setMobileOtp] = useState('');
  const [mobileMsg, setMobileMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [emailChallengeId, setEmailChallengeId] = useState<string | null>(null);
  const [emailOtp, setEmailOtp] = useState('');
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [otpBusy, setOtpBusy] = useState<'mobile' | 'email' | null>(null);

  // Re-upload ID document from dashboard
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<string | null>(null);

  const fetchVoterDashboard = useCallback(async () => {
    if (!currentUser) {
      setMyDocs([]);
      setMyReceipts([]);
      setMyNotifications([]);
      return;
    }
    try {
      const { ok, data } = await apiRequest<any>('/api/voter/me/dashboard');
      if (ok && data?.success) {
        setMyDocs(data.documents || []);
        setMyReceipts(data.receipts || []);
        setMyNotifications(data.notifications || []);
        setMyConstituencyRec(data.constituencyRecord || null);
        setMyElectionStatuses(data.electionStatuses || []);
      }
    } catch {
      // ignore transient error
    }
  }, [currentUser?.id]);

  useEffect(() => {
    fetchVoterDashboard();
  }, [fetchVoterDashboard]);

  // Cleanup private document blob preview URL
  useEffect(() => {
    return () => {
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
    };
  }, [docPreviewUrl]);

  const eligibleElectionIds = new Set(
    myElectionStatuses.filter(s => s.eligibility?.eligible).map(s => s.election.id)
  );
  const filteredElections = elections.filter(e => {
    if (filter === 'all') return true;
    if (filter === 'eligible') return eligibleElectionIds.has(e.id);
    if (filter === 'closed') return e.status === 'closed' || e.status === 'completed';
    if (filter === 'upcoming') return e.status === 'upcoming' || e.status === 'scheduled';
    return e.status === filter;
  });

  const totalEligibleOverall = elections.reduce((acc, e) => acc + e.totalEligibleVoters, 0);
  const totalVotesCastOverall = elections.reduce((acc, e) => acc + e.totalVotesCast, 0);
  const overallTurnout = totalEligibleOverall > 0 ? ((totalVotesCastOverall / totalEligibleOverall) * 100).toFixed(1) : '0';

  // Active election countdown (depends strictly on primitive ISO string to prevent re-render loops)
  const activeElection = elections.find(e => e.status === 'active') || elections[0];
  const [timeLeft, setTimeLeft] = useState<{ d: number; h: number; m: number; s: number }>({ d: 0, h: 0, m: 0, s: 0 });
  const activeElectionEndDate = activeElection?.endDate;

  useEffect(() => {
    if (!activeElectionEndDate) return;

    const updateCountdown = () => {
      const end = new Date(activeElectionEndDate).getTime();
      const diff = Math.max(0, end - Date.now());
      setTimeLeft({
        d: Math.floor(diff / (1000 * 60 * 60 * 24)),
        h: Math.floor((diff / (1000 * 60 * 60)) % 24),
        m: Math.floor((diff / 1000 / 60) % 60),
        s: Math.floor((diff / 1000) % 60)
      });
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [activeElectionEndDate]);

  const handleSendContactOtp = async (channel: 'mobile' | 'email') => {
    setOtpBusy(channel);
    if (channel === 'mobile') setMobileMsg(null);
    else setEmailMsg(null);

    try {
      const { ok, data } = await apiRequest<any>('/api/auth/contact/send-otp', {
        method: 'POST',
        body: { channel }
      });
      if (ok && data?.success) {
        if (channel === 'mobile') {
          setMobileChallengeId(data.challengeId);
          setMobileMsg({ ok: true, text: data.message });
        } else {
          setEmailChallengeId(data.challengeId);
          setEmailMsg({ ok: true, text: data.message });
        }
      } else {
        const msg = { ok: false, text: data?.message || `Failed to send ${channel} verification code.` };
        if (channel === 'mobile') setMobileMsg(msg);
        else setEmailMsg(msg);
      }
      await fetchVoterDashboard();
    } finally {
      setOtpBusy(null);
    }
  };

  const handleVerifyContactOtp = async (channel: 'mobile' | 'email') => {
    const challengeId = channel === 'mobile' ? mobileChallengeId : emailChallengeId;
    const otp = channel === 'mobile' ? mobileOtp : emailOtp;
    if (!challengeId || otp.length !== 6) return;

    setOtpBusy(channel);
    try {
      const { ok, data } = await apiRequest<any>('/api/auth/contact/verify', {
        method: 'POST',
        body: { channel, challengeId, otp }
      });
      if (ok && data?.success) {
        if (channel === 'mobile') {
          setMobileMsg({ ok: true, text: data.message });
          setMobileChallengeId(null);
          setMobileOtp('');
        } else {
          setEmailMsg({ ok: true, text: data.message });
          setEmailChallengeId(null);
          setEmailOtp('');
        }
        if (data.voter) ElectraChainStore.setCurrentUser(data.voter);
        await ElectraChainStore.hydrateFromServer();
        await fetchVoterDashboard();
      } else {
        const msg = { ok: false, text: data?.message || 'Verification failed.' };
        if (channel === 'mobile') setMobileMsg(msg);
        else setEmailMsg(msg);
      }
    } finally {
      setOtpBusy(null);
    }
  };

  const handleInspectPrivateDoc = async (doc: IdentityDocumentRecord) => {
    setLoadingDocPreview(true);
    try {
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl);
      const url = await fetchAuthorizedBlobUrl(`/api/documents/${encodeURIComponent(doc.id)}/content`);
      setDocPreviewUrl(url);
      setDocPreviewMime(doc.mimeType);
    } finally {
      setLoadingDocPreview(false);
    }
  };

  const handleUploadNewDoc = async (file: File | null) => {
    if (!file) return;
    setUploadingDoc(true);
    setUploadFeedback('Reading and uploading Voter ID card...');
    try {
      const scanned = await scanVoterIdCard(file);
      if (!scanned.isValidVoterId) {
        setUploadFeedback(scanned.errorMessage || 'Invalid Document! Please upload a valid Indian Voter ID card.');
        return;
      }

      const fd = new FormData();
      fd.append('document', scanned.normalizedFile);
      fd.append('ocrStatus', scanned.ocrStatus);
      fd.append('ocrExtractedText', scanned.readableSummary);
      fd.append('ocrExtractedEpic', scanned.epicNumber);
      if (scanned.fullName) fd.append('ocrExtractedName', scanned.fullName);
      if (scanned.dob) fd.append('ocrExtractedDob', scanned.dob);
      if (scanned.gender) fd.append('ocrExtractedGender', scanned.gender);
      if (scanned.constituency) fd.append('ocrExtractedConstituency', scanned.constituency);
      if (scanned.idPhotoDescriptor) {
        fd.append('idPhotoDescriptor', JSON.stringify(scanned.idPhotoDescriptor));
      }

      const { ok, data } = await apiRequest<any>('/api/documents/upload', {
        method: 'POST',
        body: fd,
        isFormData: true
      });
      setUploadFeedback(data?.message || (ok ? 'Voter ID card accepted and stored privately.' : 'Upload failed.'));
      if (ok && data?.voter) {
        ElectraChainStore.setCurrentUser(data.voter);
      }
      await ElectraChainStore.hydrateFromServer();
      await fetchVoterDashboard();
    } finally {
      setUploadingDoc(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-8 py-6">
      {/* Dashboard Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Election Tracking & Voter Dashboard
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold">
              Live Monitoring
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time turnout analytics, voter identity/contact verification, private ID documents, PDF receipts, and notification history.
          </p>
        </div>

        {/* Voter Quick Status Pill */}
        {currentUser && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-xl px-4 py-2.5 flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${
              currentUser.verificationStatus === 'verified' ? 'bg-emerald-500 dark:bg-emerald-400 animate-pulse' : 'bg-amber-500 dark:bg-amber-400'
            }`} />
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                {currentUser.fullName} ({currentUser.epicNumber})
              </p>
              <p className="text-[10px] text-slate-600 dark:text-slate-400">
                Status: <span className="uppercase text-amber-700 dark:text-amber-300 font-mono font-semibold">{currentUser.verificationStatus}</span>
                {currentUser.hasVotedElections.length > 0 && ' • Ballot Cast'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Voter Self-Service Navigation Strip (Additive PRD Dashboard Sections) */}
      {currentUser && (
        <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto text-xs">
          {[
            { id: 'elections', label: 'Elections & Turnout', icon: Building2 },
            { id: 'profile', label: 'My Profile, OTP & Face', icon: UserCheck },
            { id: 'document', label: `My Voter ID (${myDocs.length})`, icon: FileText },
            { id: 'receipts', label: `My Receipts (${myReceipts.length})`, icon: Receipt },
            { id: 'notifications', label: `Notifications (${myNotifications.length})`, icon: Bell }
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as any)}
                className={`px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  section === tab.id
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setCurrentTab('candidate-history')}
            className="px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
          >
            <Award className="w-3.5 h-3.5" />
            <span>Candidate History &amp; Public Performance</span>
          </button>
        </div>
      )}

      {/* SECTION 1: Preserved Elections & Turnout Dashboard */}
      {section === 'elections' && (
        <>
          {/* Primary KPI Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Active Elections</span>
                <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white">
                {elections.filter(e => e.status === 'active').length}
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-400">Open for remote digital balloting</p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Registered Eligible Electors</span>
                <Users className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-slate-900 dark:text-white">
                {totalEligibleOverall.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">Across configured constituencies</p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Total Ballots Mined</span>
                <Vote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-amber-700 dark:text-amber-400">
                {totalVotesCastOverall.toLocaleString()}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-300/80">Permanent ledger transactions</p>
            </div>

            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 space-y-2">
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs font-medium">
                <span>Overall Turnout Rate</span>
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {overallTurnout}%
              </p>
              <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden mt-2">
                <div
                  className="bg-emerald-600 dark:bg-emerald-400 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Number(overallTurnout))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Featured Active Election Countdown Banner */}
          {activeElection && (
            <div className="bg-gradient-to-r from-blue-50 via-white to-amber-50 dark:from-blue-950/70 dark:via-slate-900 dark:to-amber-950/40 rounded-2xl border border-blue-200 dark:border-blue-500/25 p-6 shadow-sm dark:shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 font-semibold">
                    Primary Election Window
                  </span>
                  {activeElection.isDemo && (
                    <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold">
                      DEMO
                    </span>
                  )}
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {activeElection.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Constituency: <span className="text-slate-900 dark:text-slate-200 font-medium">{activeElection.constituency}</span> • Closing: {new Date(activeElection.endDate).toLocaleDateString()} ({activeElection.timezone || 'Asia/Kolkata'})
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-center font-mono">
                  <span className="text-[10px] text-slate-600 dark:text-slate-400 uppercase tracking-wider block mb-1">Polls Close In</span>
                  <div className="flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    <span className="text-amber-700 dark:text-amber-400">{timeLeft.d}d</span>
                    <span>:</span>
                    <span>{String(timeLeft.h).padStart(2, '0')}h</span>
                    <span>:</span>
                    <span>{String(timeLeft.m).padStart(2, '0')}m</span>
                    <span>:</span>
                    <span className="text-blue-700 dark:text-blue-400">{String(timeLeft.s).padStart(2, '0')}s</span>
                  </div>
                </div>

                <button
                  onClick={() => setCurrentTab('vote')}
                  className="px-5 py-3 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 text-white font-semibold text-xs shadow-md shadow-blue-700/20 flex items-center gap-2 transition-all"
                >
                  <Vote className="w-4 h-4" />
                  <span>Enter Booth</span>
                </button>
              </div>
            </div>
          )}

          {/* Election Cards Section with Filters & Provenance Badges */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Election Catalog</h2>
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                {(['all', ...(currentUser ? ['eligible'] as const : []), 'active', 'upcoming', 'closed'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1 rounded-lg capitalize font-medium transition-colors ${
                      filter === tab ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {currentUser && myElectionStatuses.length > 0 && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  <span>
                    <strong>My Voting Eligibility Summary:</strong> {eligibleElectionIds.size} eligible active election(s) • {currentUser.hasVotedElections.length} ballot(s) cast
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold">
                    {elections.filter(e => !e.isDemo).length} Verified Public/Admin
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold">
                    {elections.filter(e => e.isDemo).length} DEMO Elections
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredElections.map(election => {
                const turnoutPercent = election.totalEligibleVoters
                  ? ((election.totalVotesCast / election.totalEligibleVoters) * 100).toFixed(1)
                  : '0.0';
                const isUserVoted = currentUser?.hasVotedElections.includes(election.id);
                const matchesConstituency =
                  currentUser &&
                  ((currentUser.constituencyId && election.constituencyId && currentUser.constituencyId === election.constituencyId) ||
                    currentUser.constituency.toLowerCase() === election.constituency.toLowerCase());

                return (
                  <div
                    key={election.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 transition-all p-6 flex flex-col justify-between space-y-5 shadow-sm hover:shadow-md dark:shadow-lg group"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/20 font-semibold uppercase">
                            {election.type}
                          </span>
                          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold uppercase ${
                            election.isDemo
                              ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                          }`}>
                            {election.isDemo ? 'DEMO' : 'Admin-Verified'}
                          </span>
                        </div>
                        <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase ${
                          election.status === 'active'
                            ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                            : election.status === 'upcoming' || election.status === 'scheduled'
                              ? 'bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30'
                              : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}>
                          {election.status}
                        </span>
                      </div>

                      <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors leading-snug">
                        {election.title}
                      </h3>

                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {election.description}
                      </p>

                      <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1.5 truncate">
                            <MapPin className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                            <span className="truncate">{election.constituency}</span>
                          </span>
                          {currentUser && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${
                              matchesConstituency
                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}>
                              {matchesConstituency ? 'Your Constituency' : 'Other District'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          <span>{new Date(election.startDate).toLocaleDateString()} - {new Date(election.endDate).toLocaleDateString()}</span>
                        </div>
                        <p className="text-[10px] text-slate-500 truncate">
                          Source: {election.sourceReference || 'DEMO Seed'}
                        </p>
                      </div>

                      <div className="pt-2 space-y-1.5">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="text-slate-600 dark:text-slate-400">Turnout:</span>
                          <span className="text-amber-700 dark:text-amber-400 font-bold">{turnoutPercent}%</span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-200 dark:border-slate-800">
                          <div
                            className="bg-gradient-to-r from-blue-600 to-amber-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, Number(turnoutPercent))}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                          <span>{election.totalVotesCast.toLocaleString()} votes cast</span>
                          <span>{election.totalEligibleVoters.toLocaleString()} eligible</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                        <span>{election.candidates.length} Candidates</span>
                        <div className="flex -space-x-2">
                          {election.candidates.map(c => (
                            <img
                              key={c.id}
                              src={c.avatarUrl}
                              alt={c.name}
                              className="w-6 h-6 rounded-full border-2 border-white dark:border-slate-900 object-cover"
                            />
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {election.status === 'active' ? (
                          <button
                            onClick={() => setCurrentTab('vote')}
                            className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                              isUserVoted
                                ? 'bg-purple-50 dark:bg-purple-900/40 border border-purple-200 dark:border-purple-500/30 text-purple-700 dark:text-purple-300'
                                : 'bg-blue-700 hover:bg-blue-600 text-white shadow-sm'
                            }`}
                          >
                            <Vote className="w-3.5 h-3.5" />
                            <span>{isUserVoted ? 'Vote Recorded' : 'Cast Ballot'}</span>
                          </button>
                        ) : election.status === 'closed' || election.status === 'completed' ? (
                          <button
                            onClick={() => setCurrentTab('results')}
                            className="flex-1 py-2 px-3 rounded-xl bg-amber-50 dark:bg-amber-500/20 hover:bg-amber-100 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>View Results</span>
                          </button>
                        ) : (
                          <button
                            disabled
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Opens Soon</span>
                          </button>
                        )}

                        <button
                          onClick={() => setCurrentTab('candidates')}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
                          title="Inspect Candidate Manifestos"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <ElectionEligibilitySection
            voter={currentUser}
            elections={elections}
            serverStatuses={myElectionStatuses}
            onSelectElectionToVote={() => setCurrentTab('vote')}
          />
        </>
      )}

      {/* SECTION 2: My Profile, Real Contact Verification (SMS & Email OTP) & Face Enrollment */}
      {section === 'profile' && currentUser && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Demographic & Constituency Card */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>My Electoral Profile & Constituency</span>
              </h3>
              <div className="space-y-2 text-xs font-mono">
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Full Name:</span>
                  <span className="font-sans font-bold text-slate-900 dark:text-white">{currentUser.fullName}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Voter ID / EPIC:</span>
                  <span className="text-blue-700 dark:text-blue-400 font-bold">{currentUser.epicNumber}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Gender:</span>
                  <span className="text-slate-900 dark:text-slate-200">{currentUser.gender || 'Prefer not to say'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Date of Birth:</span>
                  <span className="text-slate-900 dark:text-slate-200">{currentUser.dob}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Constituency:</span>
                  <span className="text-slate-900 dark:text-slate-200 text-right">
                    {currentUser.constituency} {myConstituencyRec?.officialCode ? `(${myConstituencyRec.officialCode})` : ''}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Constituency Verification:</span>
                  <span className={`font-bold uppercase ${currentUser.constituencyVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {currentUser.constituencyVerified ? 'Verified' : 'Pending Verification'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Roll Verification Status:</span>
                  <span className="uppercase font-bold text-amber-700 dark:text-amber-400">{currentUser.verificationStatus}</span>
                </div>
                <div className="pt-2 space-y-1.5 font-sans">
                  <p className="font-bold text-slate-800 dark:text-slate-200">Verification Progress &amp; Next Steps:</p>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <span className={currentUser.mobileVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {currentUser.mobileVerified ? '✓ Mobile Verified' : '○ Verify Mobile OTP'}
                    </span>
                    <span className={currentUser.emailVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {currentUser.emailVerified ? '✓ Email Verified' : '○ Verify Email'}
                    </span>
                    <span className={currentUser.documentStatus === 'approved' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {currentUser.documentStatus === 'approved' ? '✓ Voter ID Approved' : `○ ID Doc: ${currentUser.documentStatus || 'not_submitted'}`}
                    </span>
                    <span className={currentUser.faceEnrolled ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {currentUser.faceEnrolled ? '✓ Face Enrolled' : '○ Enroll Live Face'}
                    </span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 font-sans space-y-1.5">
                  <p className="font-bold text-slate-800 dark:text-slate-200">Notification Preferences:</p>
                  <div className="flex flex-wrap gap-3 text-[11px]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentUser.smsNotificationsEnabled !== false}
                        onChange={async e => {
                          const { ok, data } = await apiRequest<any>('/api/voter/me/preferences', {
                            method: 'PATCH',
                            body: { smsNotificationsEnabled: e.target.checked }
                          });
                          if (ok && data?.voter) {
                            ElectraChainStore.setCurrentUser(data.voter);
                            setPrefMessage('Notification preferences updated.');
                          }
                        }}
                      />
                      <span>SMS Alerts</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={currentUser.emailNotificationsEnabled !== false}
                        onChange={async e => {
                          const { ok, data } = await apiRequest<any>('/api/voter/me/preferences', {
                            method: 'PATCH',
                            body: { emailNotificationsEnabled: e.target.checked }
                          });
                          if (ok && data?.voter) {
                            ElectraChainStore.setCurrentUser(data.voter);
                            setPrefMessage('Notification preferences updated.');
                          }
                        }}
                      />
                      <span>Email Notices &amp; Receipts</span>
                    </label>
                  </div>
                  {prefMessage && <p className="text-[10px] text-emerald-700 dark:text-emerald-400">{prefMessage}</p>}
                </div>
              </div>
            </div>

            {/* Real Mobile & Email Ownership Verification */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>Real Mobile & Email Ownership Verification</span>
              </h3>

              {/* Mobile OTP Block */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{currentUser.mobile}</p>
                      <p className="text-[11px] text-slate-500">
                        Twilio SMS: {providerStatus.sms.configured ? 'Configured' : 'Not Configured on Server'}
                      </p>
                    </div>
                  </div>
                  {currentUser.mobileVerified ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={otpBusy === 'mobile'}
                      onClick={() => handleSendContactOtp('mobile')}
                      className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-[11px]"
                    >
                      {otpBusy === 'mobile' ? 'Sending...' : 'Send SMS OTP'}
                    </button>
                  )}
                </div>

                {mobileMsg && (
                  <p className={`text-[11px] ${mobileMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {mobileMsg.text}
                  </p>
                )}

                {mobileChallengeId && !currentUser.mobileVerified && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="6-digit SMS code"
                      value={mobileOtp}
                      onChange={e => setMobileOtp(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleVerifyContactOtp('mobile')}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold text-xs"
                    >
                      Confirm
                    </button>
                  </div>
                )}
              </div>

              {/* Email OTP Block */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">{currentUser.email}</p>
                      <p className="text-[11px] text-slate-500">
                        {providerStatus.email.provider || 'Email Provider'}: {providerStatus.email.configured ? 'Configured' : 'Not Configured in .env'}
                      </p>
                    </div>
                  </div>
                  {currentUser.emailVerified ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1 flex-shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={otpBusy === 'email'}
                      onClick={() => handleSendContactOtp('email')}
                      className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-[11px] flex-shrink-0"
                    >
                      {otpBusy === 'email' ? 'Sending...' : 'Send Email Code'}
                    </button>
                  )}
                </div>

                {emailMsg && (
                  <p className={`text-[11px] ${emailMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {emailMsg.text}
                  </p>
                )}

                {emailChallengeId && !currentUser.emailVerified && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="6-digit email code"
                      value={emailOtp}
                      onChange={e => setEmailOtp(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleVerifyContactOtp('email')}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold text-xs"
                    >
                      Confirm
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Live Camera Face Reference Enrollment */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Camera className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>Live Face Reference Enrollment (Off-Chain Biometric Security)</span>
              </h3>
              <div className="flex items-center gap-2">
                <span className={`text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                  currentUser.faceEnrolled
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                }`}>
                  {currentUser.faceEnrolled ? '✓ Face Template Enrolled' : 'Not Yet Enrolled'}
                </span>
                {currentUser.faceEnrolled && (
                  <button
                    type="button"
                    onClick={async () => {
                      const { ok, data } = await apiRequest<any>('/api/voter/me/biometrics', { method: 'DELETE' });
                      if (ok && data?.voter) {
                        ElectraChainStore.setCurrentUser(data.voter);
                        await fetchVoterDashboard();
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete Biometric</span>
                  </button>
                )}
              </div>
            </div>
            <LiveFaceCapture
              mode="enroll"
              onSuccess={async () => {
                await ElectraChainStore.hydrateFromServer();
                await fetchVoterDashboard();
              }}
            />
          </div>
        </div>
      )}

      {/* SECTION 3: My Voter ID Document (Private Storage + OCR Discrepancies + Auth-Gated Preview) */}
      {section === 'document' && currentUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <span>My Voter ID Document & OCR Verification</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uploaded identity documents are stored privately off-chain with access controls and 90-day retention.
              </p>
            </div>
            <div>
              <input
                ref={uploadInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/*,application/pdf"
                onChange={e => handleUploadNewDoc(e.target.files?.[0] || null)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingDoc}
                onClick={() => uploadInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingDoc ? 'Scanning & Uploading...' : 'Upload / Replace Voter ID'}</span>
              </button>
            </div>
          </div>

          {uploadFeedback && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200">
              {uploadFeedback}
            </div>
          )}

          {myDocs.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              No Voter ID document uploaded yet. Upload a JPG, PNG, or PDF above for OCR inspection and Verification Officer review.
            </div>
          ) : (
            <div className="space-y-3">
              {myDocs.map(doc => (
                <div key={doc.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{doc.fileName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        Uploaded {new Date(doc.uploadedAt).toLocaleString()} • {(doc.fileSize / 1024).toFixed(1)} KB • OCR: {doc.ocrStatus}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                        doc.reviewStatus === 'approved'
                          ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : doc.reviewStatus === 'rejected' || doc.reviewStatus === 'mismatch_flagged'
                            ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                            : 'bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300'
                      }`}>
                        {doc.reviewStatus}
                      </span>
                      <button
                        type="button"
                        disabled={loadingDocPreview}
                        onClick={() => handleInspectPrivateDoc(doc)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Private File</span>
                      </button>
                    </div>
                  </div>

                  {(doc.ocrExtractedEpic || doc.ocrExtractedName || doc.ocrExtractedDob || doc.ocrExtractedConstituency) && (
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                      OCR Extracted: {doc.ocrExtractedEpic && <>EPIC <strong>{doc.ocrExtractedEpic}</strong> </>}
                      {doc.ocrExtractedName && <>• Name <strong>{doc.ocrExtractedName}</strong> </>}
                      {doc.ocrExtractedDob && <>• DOB <strong>{doc.ocrExtractedDob}</strong> </>}
                      {doc.ocrExtractedConstituency && <>• Constituency <strong>{doc.ocrExtractedConstituency}</strong></>}
                    </p>
                  )}

                  {doc.discrepancies.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 text-[11px]">
                      <p className="font-bold">OCR / Review Notices:</p>
                      <ul className="list-disc pl-4 mt-1 space-y-0.5">
                        {doc.discrepancies.map((d, i) => <li key={i}>{d}</li>)}
                      </ul>
                    </div>
                  )}

                  {doc.reviewReason && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Officer Note: <strong className="text-slate-900 dark:text-slate-200">{doc.reviewReason}</strong>
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {docPreviewUrl && (
            <div className="p-4 rounded-xl bg-slate-900 text-white space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Authorized Private Document Preview (Bearer Token Protected)</span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(docPreviewUrl);
                    setDocPreviewUrl(null);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs"
                >
                  Close Preview
                </button>
              </div>
              {docPreviewMime.startsWith('image/') ? (
                <img src={docPreviewUrl} alt="Private Voter ID" className="max-h-80 rounded-lg mx-auto border border-slate-700" />
              ) : (
                <iframe src={docPreviewUrl} title="Private Voter ID PDF" className="w-full h-80 rounded-lg bg-white" />
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: My Receipts (Official PDF Download + Ledger Verification) */}
      {section === 'receipts' && currentUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
              <Receipt className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>My Privacy-Safe Voting Receipts</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Download official PDF receipts with QR verification codes or email copies to your verified email. Receipts never disclose your candidate choice.
            </p>
          </div>
          {receiptEmailFeedback && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200">
              {receiptEmailFeedback}
            </div>
          )}

          {myReceipts.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              You have not cast any ballots yet. Cast a ballot in the Voting Booth to generate a verifiable PDF receipt.
            </div>
          ) : (
            <div className="space-y-3">
              {myReceipts.map(r => (
                <div key={r.receiptCode} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400 text-sm">{r.receiptCode}</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold uppercase">
                        Block #{r.blockNumber}
                      </span>
                      {r.isDemo && (
                        <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 text-[10px] font-bold">
                          DEMO
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-slate-900 dark:text-white">{r.electionTitle}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {r.constituency} • {new Date(r.issuedAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadVotingReceiptPdf(r)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setReceiptEmailFeedback(null);
                        const { ok, data } = await apiRequest<any>(`/api/receipts/${encodeURIComponent(r.receiptCode)}/email`, {
                          method: 'POST'
                        });
                        setReceiptEmailFeedback(data?.message || (ok ? 'Receipt emailed.' : 'Unable to send receipt email.'));
                      }}
                      className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/20 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 font-semibold flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email Receipt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentTab('verify-receipt')}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
                    >
                      Verify
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 5: Notification History (Honest SMS/Email Delivery Log) */}
      {section === 'notifications' && currentUser && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
              <Bell className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <span>Notification Delivery History (SMS & Email)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every SMS and email trigger is logged honestly with real provider status and redacted OTP codes.
            </p>
          </div>

          {myNotifications.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500">
              No SMS or email notifications recorded for this account yet.
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              {myNotifications.map(n => (
                <div key={n.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 text-[10px] font-bold uppercase">
                        {n.channel}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">{n.triggerType}</span>
                      <span className="text-slate-500 text-[11px]">→ {n.recipientMasked}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{n.summary}</p>
                    {n.failureMessage && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-400 flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{n.failureMessage}</span>
                      </p>
                    )}
                  </div>
                  <div className="text-right font-mono">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      n.status === 'sent' || n.status === 'delivered'
                        ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                    }`}>
                      {n.status}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
