import React, { useState } from 'react';
import {
  BarChart3,
  Search,
  CheckCircle2,
  XCircle,
  Send,
  Settings,
  UserPlus,
  Trash2,
  Blocks,
  Calendar
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { Election, NotificationTemplateConfig } from '../types';

export const AdminVotingMonitoringPanel: React.FC<{
  elections: Election[];
  setCurrentTab: (tab: string) => void;
}> = ({ elections, setCurrentTab }) => {
  const [receiptQuery, setReceiptQuery] = useState('');
  const [receiptResult, setReceiptResult] = useState<any>(null);

  const handleCheckReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptQuery.trim()) return;
    const { data } = await apiRequest<any>(`/api/receipts/${encodeURIComponent(receiptQuery.trim())}`);
    setReceiptResult(data);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <span>Aggregate Voting Participation &amp; Operational Monitoring</span>
            </h3>
            <p className="text-xs text-slate-500">
              Monitors election turnout and status without exposing individual voter identities or ballot choices.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCurrentTab('explorer')}
            className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/20 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5"
          >
            <Blocks className="w-3.5 h-3.5" />
            <span>Open Full Block Explorer</span>
          </button>
        </div>

        <div className="space-y-3 text-xs">
          {elections.map(e => {
            const pct = e.totalEligibleVoters > 0 ? ((e.totalVotesCast / e.totalEligibleVoters) * 100).toFixed(1) : '0.0';
            return (
              <div key={e.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{e.title}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {e.constituency} • Status: {e.status.toUpperCase()} • Source: {e.verificationState} {e.isDemo ? '(DEMO)' : ''}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                    {e.totalVotesCast.toLocaleString()} / {e.totalEligibleVoters.toLocaleString()} ({pct}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-blue-600 rounded-full" style={{ width: `${Math.min(100, Number(pct))}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Privacy-safe Admin Receipt Verification Tool */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-sm text-xs">
        <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
          <Search className="w-4 h-4 text-purple-700 dark:text-purple-400" />
          <span>Privacy-Safe Receipt Authenticity Check</span>
        </h3>
        <form onSubmit={handleCheckReceipt} className="flex gap-2">
          <input
            type="text"
            placeholder="Enter Receipt Code (VR-...) or Tx Hash"
            value={receiptQuery}
            onChange={e => setReceiptQuery(e.target.value)}
            className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold">
            Verify Receipt
          </button>
        </form>
        {receiptResult && (
          <div className={`p-3 rounded-xl border ${receiptResult.verified ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 text-emerald-900 dark:text-emerald-200' : 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 text-rose-900 dark:text-rose-200'}`}>
            <p className="font-bold">{receiptResult.verified ? 'Verified on Ledger (Choice & Identity Sealed)' : 'Not Verified'}</p>
            <p className="mt-1">{receiptResult.message}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export const AdminNotificationConfigPanel: React.FC<{
  initialConfig: NotificationTemplateConfig;
  onUpdated: (msg: string) => Promise<void>;
}> = ({ initialConfig, onUpdated }) => {
  const [daysText, setDaysText] = useState((initialConfig.reminderDaysBefore || [7, 1]).join(', '));
  const [smsFooter, setSmsFooter] = useState(initialConfig.smsFooter || 'ElectraChain Secure Voting');
  const [emailSignature, setEmailSignature] = useState(initialConfig.emailSignature || 'ElectraChain Authority');
  const [autoRetry, setAutoRetry] = useState(initialConfig.autoRetryEnabled !== false);
  const [maxRetries, setMaxRetries] = useState(initialConfig.maxRetries || 3);
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const reminderDaysBefore = daysText.split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n) && n > 0);
      const { ok, data } = await apiRequest<any>('/api/admin/notification-config', {
        method: 'PUT',
        body: { reminderDaysBefore, smsFooter, emailSignature, autoRetryEnabled: autoRetry, maxRetries }
      });
      await onUpdated(ok ? 'Notification schedule & templates saved.' : (data?.message || 'Save failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRunQueue = async () => {
    setBusy(true);
    try {
      const { ok, data } = await apiRequest<any>('/api/admin/notifications/process-queue', { method: 'POST' });
      await onUpdated(
        ok
          ? `Queue processed: ${data.retried} retried, ${data.remindersSent} reminder(s) queued, ${data.purgedDocs} expired doc(s) purged.`
          : (data?.message || 'Queue processing failed.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeExpired = async () => {
    setBusy(true);
    try {
      const { ok, data } = await apiRequest<any>('/api/documents/purge-expired', { method: 'POST' });
      await onUpdated(ok ? `Retention purge: ${data.purgedDocs} docs, ${data.purgedTemplates} face templates cleaned.` : 'Purge failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
          <Settings className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span>Reminder Schedule, Templates &amp; Queue Controls</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleRunQueue}
            className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold flex items-center gap-1"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Process Retries &amp; Reminders</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handlePurgeExpired}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Purge Expired Retention</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className="block font-semibold mb-1">Reminder Days Before Start (comma-separated)</label>
          <input
            type="text"
            value={daysText}
            onChange={e => setDaysText(e.target.value)}
            placeholder="7, 1"
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 font-mono"
          />
        </div>
        <div>
          <label className="block font-semibold mb-1">SMS Sender Footer</label>
          <input
            type="text"
            value={smsFooter}
            onChange={e => setSmsFooter(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
          />
        </div>
        <div>
          <label className="block font-semibold mb-1">Email Signature</label>
          <input
            type="text"
            value={emailSignature}
            onChange={e => setEmailSignature(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={autoRetry} onChange={e => setAutoRetry(e.target.checked)} />
            <span>Auto-retry transient provider failures</span>
          </label>
          <label className="flex items-center gap-2">
            <span>Max Retries:</span>
            <input
              type="number"
              min={1}
              max={10}
              value={maxRetries}
              onChange={e => setMaxRetries(Number(e.target.value))}
              className="w-16 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1 font-mono"
            />
          </label>
        </div>
        <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
          Save Notification Policy
        </button>
      </div>
    </form>
  );
};

export const AdminCandidateModal: React.FC<{
  election: Election;
  onClose: () => void;
  onUpdated: (msg: string) => Promise<void>;
}> = ({ election, onClose, onUpdated }) => {
  const [name, setName] = useState('');
  const [party, setParty] = useState('');
  const [symbol, setSymbol] = useState('');
  const [symbolIcon, setSymbolIcon] = useState('🌟');
  const [approvalStatus, setApprovalStatus] = useState<'approved' | 'pending'>('approved');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ok, data } = await apiRequest<any>(`/api/admin/elections/${encodeURIComponent(election.id)}/candidates`, {
      method: 'POST',
      body: { name, party, symbol, symbolIcon, approvalStatus }
    });
    if (ok) {
      setName('');
      setParty('');
      setSymbol('');
      await onUpdated(`Candidate "${name}" added to ${election.title}.`);
    } else {
      await onUpdated(data?.message || 'Failed to add candidate.');
    }
  };

  const handleSetApproval = async (candId: string, nextStatus: 'approved' | 'pending' | 'rejected') => {
    const { ok, data } = await apiRequest<any>(
      `/api/admin/elections/${encodeURIComponent(election.id)}/candidates/${encodeURIComponent(candId)}`,
      { method: 'PATCH', body: { approvalStatus: nextStatus } }
    );
    await onUpdated(ok ? `Candidate status set to ${nextStatus.toUpperCase()}.` : (data?.message || 'Update failed.'));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8 text-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Candidate Management: {election.title}</h3>
            <p className="text-[11px] text-slate-500">Constituency: {election.constituency}</p>
          </div>
          <button type="button" onClick={onClose} className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold">
            Close
          </button>
        </div>

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {election.candidates.map(c => (
            <div key={c.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {c.symbolIcon} {c.name} <span className="font-normal text-slate-500">({c.party})</span>
                </p>
                <p className="text-[10px] font-mono text-slate-500">
                  Symbol: {c.symbol} • Approval: <strong className="uppercase">{c.approvalStatus || 'approved'}</strong>
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetApproval(c.id, 'approved')}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" /> Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleSetApproval(c.id, 'rejected')}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-semibold flex items-center gap-1"
                >
                  <XCircle className="w-3 h-3" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAdd} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
          <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <UserPlus className="w-4 h-4 text-blue-700" /> Add Candidate to Election
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input type="text" required placeholder="Candidate Full Name" value={name} onChange={e => setName(e.target.value)} className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
            <input type="text" required placeholder="Party / Affiliation" value={party} onChange={e => setParty(e.target.value)} className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
            <input type="text" required placeholder="Election Symbol" value={symbol} onChange={e => setSymbol(e.target.value)} className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
            <div className="flex gap-2">
              <input type="text" placeholder="Icon" value={symbolIcon} onChange={e => setSymbolIcon(e.target.value)} className="w-16 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-center" />
              <select value={approvalStatus} onChange={e => setApprovalStatus(e.target.value as any)} className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2">
                <option value="approved">Approved</option>
                <option value="pending">Pending Approval</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold">
              Add Candidate
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const AdminEditScheduleModal: React.FC<{
  election: Election;
  onClose: () => void;
  onUpdated: (msg: string) => Promise<void>;
}> = ({ election, onClose, onUpdated }) => {
  const [startDate, setStartDate] = useState(election.startDate.slice(0, 16));
  const [endDate, setEndDate] = useState(election.endDate.slice(0, 16));
  const [timezone, setTimezone] = useState(election.timezone || 'Asia/Kolkata');
  const [sourceReference, setSourceReference] = useState(election.sourceReference || '');
  const [verificationState, setVerificationState] = useState(election.verificationState || 'demo');
  const [maxSelections, setMaxSelections] = useState(election.maxSelections || 1);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const { ok, data } = await apiRequest<any>(`/api/admin/elections/${encodeURIComponent(election.id)}`, {
      method: 'PUT',
      body: {
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        timezone,
        sourceReference,
        verificationState,
        maxSelections
      }
    });
    if (ok) {
      onClose();
      await onUpdated(`Schedule & provenance updated for "${election.title}".`);
    } else {
      await onUpdated(data?.message || 'Failed to update schedule.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm">
      <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl text-xs">
        <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
          <Calendar className="w-4 h-4 text-blue-700" />
          <span>Update Schedule &amp; Provenance: {election.title}</span>
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Start Date/Time</label>
            <input type="datetime-local" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
          </div>
          <div>
            <label className="block font-semibold mb-1">End Date/Time</label>
            <input type="datetime-local" value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Timezone</label>
            <input type="text" value={timezone} onChange={e => setTimezone(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Max Candidate Selections</label>
            <input type="number" min={1} max={10} value={maxSelections} onChange={e => setMaxSelections(Number(e.target.value))} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
          </div>
        </div>
        <div>
          <label className="block font-semibold mb-1">Verification State</label>
          <select value={verificationState} onChange={e => setVerificationState(e.target.value as any)} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2">
            <option value="demo">DEMO</option>
            <option value="verified">Verified</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="unverified">Unverified</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold mb-1">Official / Admin Source Reference</label>
          <input type="text" value={sourceReference} onChange={e => setSourceReference(e.target.value)} className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">Cancel</button>
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold">Save &amp; Notify Voters</button>
        </div>
      </form>
    </div>
  );
};
