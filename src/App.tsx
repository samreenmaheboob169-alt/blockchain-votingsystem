import React, { useState, useEffect, Suspense, lazy } from 'react';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { SharedPhoneBar } from './components/SharedPhoneBar';
import { CitizenGuideModal } from './components/CitizenGuideModal';
import { VoiceAssistantBanner } from './components/VoiceAssistantBanner';
import { ElectraChainStore } from './services/store';
import { apiRequest } from './services/api';
import { Voter, SupportedLanguage } from './types';
import { AlertCircle, UserCheck, Loader2, X } from 'lucide-react';

function lazyNamed<TModule extends Record<string, any>, K extends keyof TModule>(
  loader: () => Promise<TModule>,
  exportName: K
): React.LazyExoticComponent<TModule[K]> {
  return lazy(() => loader().then((mod) => ({ default: mod[exportName] })));
}

const VoterRegistration = lazyNamed(() => import('./components/VoterRegistration'), 'VoterRegistration');
const VoterVerification = lazyNamed(() => import('./components/VoterVerification'), 'VoterVerification');
const VoterLogin = lazyNamed(() => import('./components/VoterLogin'), 'VoterLogin');
const ElectionDashboard = lazyNamed(() => import('./components/ElectionDashboard'), 'ElectionDashboard');
const CandidateProfiles = lazyNamed(() => import('./components/CandidateProfiles'), 'CandidateProfiles');
const CandidateHistoryPortal = lazyNamed(() => import('./components/CandidateHistoryPortal'), 'CandidateHistoryPortal');
const VotingBooth = lazyNamed(() => import('./components/VotingBooth'), 'VotingBooth');
const BlockchainExplorer = lazyNamed(() => import('./components/BlockchainExplorer'), 'BlockchainExplorer');
const ReceiptVerifier = lazyNamed(() => import('./components/ReceiptVerifier'), 'ReceiptVerifier');
const AdminDashboard = lazyNamed(() => import('./components/AdminDashboard'), 'AdminDashboard');
const ElectionResults = lazyNamed(() => import('./components/ElectionResults'), 'ElectionResults');
const SecurityAudit = lazyNamed(() => import('./components/SecurityAudit'), 'SecurityAudit');
const AboutHelp = lazyNamed(() => import('./components/AboutHelp'), 'AboutHelp');

const emailVerifyRequestCache = new Map<
  string,
  Promise<{ ok: boolean; status: number; data: { success?: boolean; message?: string } }>
>();

function TabLoadingFallback() {
  return (
    <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-400">
      <Loader2 className="w-7 h-7 animate-spin text-blue-600 dark:text-blue-400" />
      <span className="text-sm font-medium">Loading secure module...</span>
    </div>
  );
}

export default function App() {
  const [currentTab, setCurrentTab] = useState<string>('home');
  const [currentUser, setCurrentUser] = useState<Voter | null>(ElectraChainStore.getCurrentUser());
  const [language, setLanguage] = useState<SupportedLanguage>(ElectraChainStore.getLanguage());
  const [theme, setTheme] = useState<'dark' | 'light'>(ElectraChainStore.getTheme());
  const [isCitizenGuideOpen, setIsCitizenGuideOpen] = useState(false);
  const [selectedCandidateToVote, setSelectedCandidateToVote] = useState<{
    candidateId?: string;
    electionId?: string;
  }>({});
  const [initialReceiptCode, setInitialReceiptCode] = useState<string>('');
  const [emailVerifyBanner, setEmailVerifyBanner] = useState<{
    status: 'verifying' | 'success' | 'error';
    message: string;
  } | null>(null);

  // Hydrate state from real Express + SQLite backend & support QR receipt / email verification links
  useEffect(() => {
    let cancelled = false;
    ElectraChainStore.hydrateFromServer();

    try {
      const params = new URLSearchParams(window.location.search);
      const receiptParam = params.get('verifyReceipt');
      if (receiptParam && receiptParam.trim()) {
        setInitialReceiptCode(receiptParam.trim());
        setCurrentTab('verify-receipt');
      }

      const verifyEmailToken = params.get('verifyEmailToken');
      if (verifyEmailToken && verifyEmailToken.trim()) {
        const token = verifyEmailToken.trim();
        setEmailVerifyBanner({
          status: 'verifying',
          message: 'Verifying your email ownership link...'
        });

        let pending = emailVerifyRequestCache.get(token);
        if (!pending) {
          pending = apiRequest<{ success?: boolean; message?: string }>(
            `/api/auth/contact/verify-email-link?token=${encodeURIComponent(token)}`
          );
          emailVerifyRequestCache.set(token, pending);
        }

        pending
          .then(async (res) => {
            if (cancelled) return;
            if (res.ok && res.data?.success) {
              setEmailVerifyBanner({
                status: 'success',
                message: res.data.message || 'Email address verified successfully via verification link!'
              });
              await ElectraChainStore.hydrateFromServer();
              const cleanUrl = new URL(window.location.href);
              cleanUrl.searchParams.delete('verifyEmailToken');
              window.history.replaceState({}, '', cleanUrl.toString());
            } else {
              setEmailVerifyBanner({
                status: 'error',
                message: res.data?.message || 'Email verification link is invalid or expired.'
              });
            }
          })
          .catch(() => {
            if (!cancelled) {
              setEmailVerifyBanner({
                status: 'error',
                message: 'Could not reach verification server. Please retry from your dashboard.'
              });
            }
          });
      }
    } catch {
      // ignore URL parsing errors
    }

    const unsubscribe = ElectraChainStore.subscribe(() => {
      setCurrentUser(ElectraChainStore.getCurrentUser());
      setLanguage(ElectraChainStore.getLanguage());
      setTheme(ElectraChainStore.getTheme());
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Sync html .dark class with theme state
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleSelectCandidateToVote = (candidateId: string, electionId: string) => {
    setSelectedCandidateToVote({ candidateId, electionId });
    setCurrentTab('vote');
  };

  return (
    <div className="min-h-screen flex flex-col transition-colors duration-300 bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      
      {/* Top Academic Mini Project Banner */}
      <div className="bg-blue-50 dark:bg-gradient-to-r dark:from-blue-900 dark:via-indigo-900 dark:to-slate-900 text-blue-950 dark:text-white text-[11px] py-1.5 px-4 text-center border-b border-blue-200 dark:border-blue-500/30 flex items-center justify-center gap-2">
        <span className="font-bold text-amber-700 dark:text-amber-300">COLLEGE MINI PROJECT:</span>
        <span className="hidden sm:inline font-medium">Blockchain-Based Secure Online Voting & Election Tracking System</span>
        <span className="hidden md:inline text-blue-700 dark:text-blue-300 font-mono">| SHA-256 Merkle Ledger + ZK Nullifiers</span>
      </div>

      {/* Main Navigation Header */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        currentUser={currentUser}
        language={language}
        setLanguage={setLanguage}
        theme={theme}
        setTheme={setTheme}
        onOpenCitizenGuide={() => setIsCitizenGuideOpen(true)}
      />

      {/* Community / Shared Mobile Kiosk Bar */}
      <SharedPhoneBar
        currentUser={currentUser}
        setCurrentTab={setCurrentTab}
        language={language}
      />

      {/* Citizen Audio & Visual Guide Modal */}
      <CitizenGuideModal
        isOpen={isCitizenGuideOpen}
        onClose={() => setIsCitizenGuideOpen(false)}
        language={language}
        onOpenSharedPhoneMode={() => setCurrentTab('vote')}
        onSelectLanguage={(l) => {
          setLanguage(l);
          ElectraChainStore.setLanguage(l);
        }}
      />

      {/* Email Verification Link Status Banner */}
      {emailVerifyBanner && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-sm ${
              emailVerifyBanner.status === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-500/40 dark:text-emerald-200'
                : emailVerifyBanner.status === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/50 dark:border-rose-500/40 dark:text-rose-200'
                  : 'bg-blue-50 border-blue-200 text-blue-900 dark:bg-blue-950/50 dark:border-blue-500/40 dark:text-blue-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {emailVerifyBanner.status === 'success' ? (
                <UserCheck className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : emailVerifyBanner.status === 'error' ? (
                <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 dark:text-rose-400" />
              ) : (
                <Loader2 className="w-5 h-5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
              )}
              <span className="font-medium">{emailVerifyBanner.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {emailVerifyBanner.status === 'success' && (
                <button
                  type="button"
                  onClick={() => setCurrentTab(currentUser ? 'dashboard' : 'login')}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  {currentUser ? 'Open Dashboard' : 'Voter Login'}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss email verification message"
                onClick={() => setEmailVerifyBanner(null)}
                className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        {currentTab === 'home' && (
          <HomePage
            setCurrentTab={setCurrentTab}
            currentUser={currentUser}
            language={language}
            onOpenCitizenGuide={() => setIsCitizenGuideOpen(true)}
          />
        )}

        <Suspense fallback={<TabLoadingFallback />}>
          {currentTab === 'register' && (
            <VoterRegistration
              setCurrentTab={setCurrentTab}
              language={language}
            />
          )}

          {currentTab === 'verify-voter' && (
            <VoterVerification
              setCurrentTab={setCurrentTab}
              language={language}
            />
          )}

          {currentTab === 'login' && (
            <VoterLogin
              setCurrentTab={setCurrentTab}
              currentUser={currentUser}
              language={language}
            />
          )}

          {currentTab === 'dashboard' && (
            <ElectionDashboard
              setCurrentTab={setCurrentTab}
              currentUser={currentUser}
              language={language}
            />
          )}

          {currentTab === 'candidates' && (
            <CandidateProfiles
              setCurrentTab={setCurrentTab}
              currentUser={currentUser}
              onSelectCandidateToVote={handleSelectCandidateToVote}
            />
          )}

          {currentTab === 'candidate-history' && (
            <CandidateHistoryPortal
              currentUser={currentUser}
              setCurrentTab={setCurrentTab}
            />
          )}

          {currentTab === 'vote' && (
            <VotingBooth
              setCurrentTab={setCurrentTab}
              currentUser={currentUser}
              selectedCandidateId={selectedCandidateToVote.candidateId}
              selectedElectionId={selectedCandidateToVote.electionId}
              language={language}
            />
          )}

          {currentTab === 'explorer' && (
            <BlockchainExplorer
              setCurrentTab={setCurrentTab}
            />
          )}

          {currentTab === 'verify-receipt' && (
            <ReceiptVerifier
              setCurrentTab={setCurrentTab}
              initialReceiptCode={initialReceiptCode}
            />
          )}

          {currentTab === 'results' && (
            <ElectionResults
              setCurrentTab={setCurrentTab}
              language={language}
            />
          )}

          {currentTab === 'security' && (
            <SecurityAudit
              setCurrentTab={setCurrentTab}
            />
          )}

          {currentTab === 'admin' && (
            <AdminDashboard
              setCurrentTab={setCurrentTab}
              currentUser={currentUser}
            />
          )}

          {currentTab === 'about' && (
            <AboutHelp />
          )}
        </Suspense>
      </main>

      {/* Floating Mother Tongue Voice Teleprompter & Waveform */}
      <VoiceAssistantBanner />

      {/* Footer with Real-time Node Status */}
      <Footer setCurrentTab={setCurrentTab} />

    </div>
  );
}
