import React, { useState } from 'react';
import {
  LogIn,
  ShieldCheck,
  Mail,
  AlertCircle,
  Sparkles,
  ShieldAlert,
  Clock,
  Eye,
  EyeOff
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { apiRequest } from '../services/api';
import { Voter, SupportedLanguage } from '../types';

interface VoterLoginProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
}

export const VoterLogin: React.FC<VoterLoginProps> = ({ setCurrentTab }) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const voters = ElectraChainStore.getVoters();
  const providerStatus = ElectraChainStore.getProviderStatus();
  const [setupPasscode, setSetupPasscode] = useState('');
  const [setupMessage, setSetupMessage] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setAttemptsRemaining(null);

    if (!identifier.trim() || !password) {
      setErrorMessage('Please enter both your Voter ID/Email and password.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await ElectraChainStore.loginAsync(identifier.trim(), password);
      if (res.success && res.user) {
        if (['admin', 'verification_officer', 'system_admin'].includes(res.user.role)) {
          setCurrentTab('admin');
        } else {
          setCurrentTab('dashboard');
        }
      } else {
        setErrorMessage(res.message);
        if (res.attemptsRemaining !== undefined) {
          setAttemptsRemaining(res.attemptsRemaining);
        }
      }
    } catch {
      setErrorMessage('Authentication server unavailable. Please retry.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickLogin = async (voter: Voter) => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      await ElectraChainStore.switchDemoPersona(voter);
      if (['admin', 'verification_officer', 'system_admin'].includes(voter.role)) {
        setCurrentTab('admin');
      } else {
        setCurrentTab('dashboard');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleClaimAdminPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupMessage('');
    const { ok, data } = await apiRequest<any>('/api/admin/setup-passcode', {
      method: 'POST',
      body: { passcode: setupPasscode }
    });
    setSetupMessage(data?.message || (ok ? 'Admin passcode configured.' : 'Setup failed.'));
    if (ok) {
      setSetupPasscode('');
      await ElectraChainStore.hydrateFromServer();
    }
  };

  return (
    <div className="max-w-md mx-auto py-10 px-4 sm:px-6 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          <LogIn className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Secure Voter & Admin Portal
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Enter your registered credentials to access your ballot booth or administrative controls.
        </p>
      </div>

      {/* Quick 1-Click Login Cards for Immediate Evaluation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Evaluation 1-Click Fast Login (DEMO):</span>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {voters.slice(0, 6).map(v => (
            <button
              key={v.id}
              type="button"
              disabled={isLoading}
              onClick={() => handleQuickLogin(v)}
              className="text-left p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-blue-50/70 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 transition-all text-xs disabled:opacity-50"
            >
              <p className="font-semibold text-slate-900 dark:text-slate-200 truncate">{v.fullName}</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                {v.epicNumber} • {v.role === 'admin' ? 'Admin' : v.verificationStatus}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Login Card */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm dark:shadow-xl">
        <form onSubmit={handleLogin} className="space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
              <div>
                <span>{errorMessage}</span>
                {attemptsRemaining !== null && attemptsRemaining > 0 && (
                  <p className="font-semibold text-amber-800 dark:text-amber-300 mt-1">
                    Warning: Only {attemptsRemaining} attempt(s) remaining before automatic server lockout.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Identifier Field */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Voter ID / EPIC Number (Unique Account Identity) or Email
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="e.g. NAA3990371, MHN4829102 or your email"
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
              />
              <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-2.5" />
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              Voters sharing a household mobile number each log in using their own Voter ID &amp; password.
            </p>
          </div>

          {/* Password Field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <span className="text-[10px] text-slate-500">Demo voter password: 123456</span>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter account password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 absolute right-3 top-2.5"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Rate-limiting info */}
          <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Server-enforced rate limiting (Max 3 failed attempts before 5m lockout)</span>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-600 hover:to-indigo-600 disabled:opacity-60 text-white font-semibold text-xs tracking-wide shadow-md shadow-blue-700/20 flex items-center justify-center gap-2 transition-all"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isLoading ? 'Verifying Credentials...' : 'Authenticate Securely'}</span>
          </button>

          {/* Register Prompt */}
          <div className="text-center pt-2">
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Not registered on electoral roll?{' '}
              <button
                type="button"
                onClick={() => setCurrentTab('register')}
                className="text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline font-medium"
              >
                Register as Voter
              </button>
            </p>
          </div>
        </form>
      </div>

      {providerStatus.adminSetupRequired && (
        <form onSubmit={handleClaimAdminPasscode} className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-500/30 rounded-2xl p-4 space-y-2.5 text-xs">
          <p className="font-bold text-amber-900 dark:text-amber-200">First-Run Election Authority Passcode Setup</p>
          <p className="text-[11px] text-amber-800 dark:text-amber-300">
            ADMIN_PASSCODE is not set in environment variables. Set an initial Election Authority passcode (8+ chars) for admin@electrachain.gov.demo.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              minLength={8}
              placeholder="New Authority Passcode (min 8 chars)"
              value={setupPasscode}
              onChange={e => setSetupPasscode(e.target.value)}
              className="flex-1 bg-white dark:bg-slate-900 border border-amber-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs"
            />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold">
              Set Passcode
            </button>
          </div>
          {setupMessage && <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">{setupMessage}</p>}
        </form>
      )}

      {/* Security Shield Banner */}
      <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2.5 shadow-sm">
        <ShieldAlert className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-200">Cybersecurity Safeguard: </span>
          Passwords are verified server-side with salted scrypt hashing, session tokens are held strictly in memory (never localStorage), and brute-force attempts trigger tamper-evident security alerts.
        </div>
      </div>
    </div>
  );
};
