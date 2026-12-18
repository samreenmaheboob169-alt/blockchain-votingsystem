import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Filter,
  Scale,
  MapPin,
  Calendar,
  ExternalLink,
  FileText,
  Landmark,
  Briefcase,
  Award,
  HeartHandshake,
  ListChecks,
  ShieldCheck,
  X,
  ArrowLeft,
  Plus,
  Users
} from 'lucide-react';
import { apiRequest } from '../services/api';
import {
  CandidatePublicHistoryRecord,
  ProjectStatus,
  PromiseCompletionStatus,
  Voter
} from '../types';

interface CandidateHistoryPortalProps {
  currentUser: Voter | null;
  setCurrentTab: (tab: string) => void;
}

const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  Completed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  'In Progress': 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
  Pending: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  Delayed: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
  'Data Not Available': 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
};

const PROMISE_STATUS_STYLES: Record<PromiseCompletionStatus, string> = {
  Completed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  'Partially Completed': 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300',
  'In Progress': 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
  'Not Completed': 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
  'Verification Pending': 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  'Data Not Available': 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
};

function AvatarOrInitials({ name, photoUrl, symbolIcon }: { name: string; photoUrl?: string | null; symbolIcon: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="relative flex-shrink-0">
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={name}
          className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shadow-xs"
        />
      ) : (
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-slate-100 to-blue-50 dark:from-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-extrabold text-lg text-blue-800 dark:text-blue-300 shadow-xs">
          {initials || 'NA'}
        </div>
      )}
      <span
        title="Party Symbol"
        className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-sm shadow-xs"
      >
        {symbolIcon || '🏛️'}
      </span>
    </div>
  );
}

function ProjectCardList({
  items,
  emptyLabel
}: {
  items: CandidatePublicHistoryRecord['developmentProjects'];
  emptyLabel: string;
}) {
  if (items.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2">
        <span>{emptyLabel}</span>
        <span className="px-2 py-0.5 rounded font-mono font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
          Data Not Available
        </span>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {items.map(p => (
        <div
          key={p.id}
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
        >
          <div className="flex items-start justify-between gap-2">
            <h5 className="font-bold text-slate-900 dark:text-white">{p.projectName}</h5>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${PROJECT_STATUS_STYLES[p.status]}`}>
              {p.status}
            </span>
          </div>
          <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">{p.description}</p>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
            <span>Location: <strong className="text-slate-800 dark:text-slate-200">{p.location || 'Data Not Available'}</strong></span>
            <span>Start: <strong className="text-slate-800 dark:text-slate-200">{p.startDate || 'Data Not Available'}</strong></span>
            <span>Completion: <strong className="text-slate-800 dark:text-slate-200">{p.completionDate || 'Data Not Available'}</strong></span>
            <span>Verified: <strong className="text-slate-800 dark:text-slate-200">{p.verificationDate}</strong></span>
          </div>
          <a
            href={p.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400 hover:underline font-medium"
          >
            <span>Source: {p.sourceName}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      ))}
    </div>
  );
}


export const CandidateHistoryPortal: React.FC<CandidateHistoryPortalProps> = ({
  currentUser
}) => {
  const [candidates, setCandidates] = useState<CandidatePublicHistoryRecord[]>([]);
  const [filtersMeta, setFiltersMeta] = useState<{
    states: string[];
    constituencies: string[];
    parties: string[];
    electionTypes: string[];
  }>({ states: [], constituencies: [], parties: [], electionTypes: [] });
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [constituencyFilter, setConstituencyFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState('');
  const [electionTypeFilter, setElectionTypeFilter] = useState('');
  const [recordMode, setRecordMode] = useState<'all' | 'verified_only' | 'demo_only'>('all');
  const [sortOrder, setSortOrder] = useState<'name_asc' | 'name_desc' | 'constituency_asc'>('name_asc');

  const [selectedCandidate, setSelectedCandidate] = useState<CandidatePublicHistoryRecord | null>(null);
  const [showAdminAdd, setShowAdminAdd] = useState(false);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [newCand, setNewCand] = useState({
    name: '',
    partyName: '',
    partySymbol: '',
    state: '',
    constituency: '',
    electionType: 'Lok Sabha Elections (General Elections)',
    educationalQualifications: '',
    politicalExperience: '',
    sourceName: 'Election Commission of India (ECI)',
    sourceUrl: 'https://results.eci.gov.in/'
  });

  const isAdmin = Boolean(currentUser && ['admin', 'system_admin'].includes(currentUser.role));

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (stateFilter) qs.set('state', stateFilter);
      if (constituencyFilter) qs.set('constituency', constituencyFilter);
      if (partyFilter) qs.set('party', partyFilter);
      if (electionTypeFilter) qs.set('electionType', electionTypeFilter);
      if (recordMode !== 'all') qs.set('includeDemo', recordMode);
      qs.set('sort', sortOrder);

      const { ok, data } = await apiRequest<any>(`/api/candidates/history?${qs.toString()}`);
      if (ok && data?.success) {
        setCandidates(data.candidates || []);
        if (data.filters) setFiltersMeta(data.filters);
      }
    } finally {
      setLoading(false);
    }
  }, [query, stateFilter, constituencyFilter, partyFilter, electionTypeFilter, recordMode, sortOrder]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCandidates();
    }, 120);
    return () => clearTimeout(timer);
  }, [fetchCandidates]);

  const handleAdminAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminMsg(null);
    const { ok, data } = await apiRequest<any>('/api/admin/candidate-history', {
      method: 'POST',
      body: newCand
    });
    if (ok && data?.success) {
      setAdminMsg(`Added factual record for "${newCand.name}".`);
      setNewCand({
        name: '',
        partyName: '',
        partySymbol: '',
        state: '',
        constituency: '',
        electionType: 'Lok Sabha Elections (General Elections)',
        educationalQualifications: '',
        politicalExperience: '',
        sourceName: 'Election Commission of India (ECI)',
        sourceUrl: 'https://results.eci.gov.in/'
      });
      setShowAdminAdd(false);
      await fetchCandidates();
    } else {
      setAdminMsg(data?.message || 'Could not add record.');
    }
  };

  if (selectedCandidate) {
    const wins =
      selectedCandidate.previousElectionsWon !== null
        ? selectedCandidate.previousElectionsWon
        : selectedCandidate.electionHistory.filter(h => h.outcome === 'Won').length;
    const losses =
      selectedCandidate.previousElectionsLost !== null
        ? selectedCandidate.previousElectionsLost
        : selectedCandidate.electionHistory.filter(h => h.outcome === 'Lost').length;
    const att = selectedCandidate.attendance;

    return (
      <div className="max-w-5xl mx-auto py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedCandidate(null)}
            className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to All Candidates</span>
          </button>

          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
            Last Verified: <strong>{selectedCandidate.verificationDate}</strong>
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 flex items-center gap-2.5 text-xs text-blue-900 dark:text-blue-200">
          <Scale className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
          <span>
            <strong>Politically Neutral Factual Profile:</strong> Verified official data is cited with source links. Any unverified or unavailable record is explicitly displayed as <strong>Data Not Available</strong>.
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <AvatarOrInitials
              name={selectedCandidate.name}
              photoUrl={selectedCandidate.photoUrl}
              symbolIcon={selectedCandidate.partySymbolIcon}
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  {selectedCandidate.name}
                </h1>
                {selectedCandidate.isDemoData && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase font-mono">
                    Academic Demo Candidate
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">
                {selectedCandidate.partyName} • Symbol: {selectedCandidate.partySymbol} {selectedCandidate.partySymbolIcon}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  {selectedCandidate.constituency}, {selectedCandidate.state}
                </span>
                <span>•</span>
                <span>{selectedCandidate.electionType}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs shrink-0">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="block text-[10px] text-slate-500 uppercase">Verified Contests</span>
              <strong className="font-mono text-sm text-slate-900 dark:text-white">
                {selectedCandidate.electionHistory.length || 'Data Not Available'}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/20">
              <span className="block text-[10px] text-emerald-700 dark:text-emerald-300 uppercase">Won</span>
              <strong className="font-mono text-sm text-emerald-800 dark:text-emerald-200">
                {selectedCandidate.electionHistory.length > 0 ? wins : 'N/A'}
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="block text-[10px] text-slate-500 uppercase">Lost</span>
              <strong className="font-mono text-sm text-slate-800 dark:text-slate-200">
                {selectedCandidate.electionHistory.length > 0 ? losses : 'N/A'}
              </strong>
            </div>
          </div>
        </div>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>1. Personal Information &amp; Affidavit Summary</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {[
              ['Full Name', selectedCandidate.name],
              ['Political Party', `${selectedCandidate.partyName} (${selectedCandidate.partySymbol})`],
              ['State & Constituency', `${selectedCandidate.state} — ${selectedCandidate.constituency}`],
              ['Educational Qualifications', selectedCandidate.educationalQualifications || 'Data Not Available'],
              ['Declared Criminal Cases', selectedCandidate.criminalCasesSummary || 'Data Not Available'],
              ['Declared Total Assets', selectedCandidate.declaredAssets || 'Data Not Available'],
              ['Declared Liabilities', selectedCandidate.declaredLiabilities || 'Data Not Available'],
              ['Previous Contests (Lifetime)', selectedCandidate.previousElectionsContested ?? 'Data Not Available (See Verified Timeline Below)'],
              ['Last Data Verification Date', selectedCandidate.verificationDate]
            ].map(([label, val]) => (
              <div key={String(label)} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="block text-[10px] uppercase tracking-wider text-slate-500 mb-0.5">{label}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{String(val)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-2 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>2. Political Experience</span>
          </h2>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {selectedCandidate.politicalExperience || 'Data Not Available'}
          </p>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>3. Verified Election History Timeline</span>
          </h2>

          {selectedCandidate.electionHistory.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>No official prior election history verified in registry for this candidate.</span>
              <span className="px-2 py-0.5 rounded font-mono font-bold bg-slate-200 dark:bg-slate-800">Data Not Available</span>
            </div>
          ) : (
            <div className="space-y-3 border-l-2 border-blue-200 dark:border-blue-500/30 pl-4 ml-2">
              {selectedCandidate.electionHistory.map(item => (
                <div key={item.id} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2 relative">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-blue-700 text-white font-mono font-bold text-[11px]">
                        {item.electionYear}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">{item.electionType}</span>
                      <span className="text-slate-500">({item.constituency}, {item.state})</span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      item.outcome === 'Won'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : item.outcome === 'Lost'
                          ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                          : 'bg-amber-100 text-amber-800'
                    }`}>
                      {item.outcome}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <span>Party: <strong className="text-slate-800 dark:text-slate-200">{item.partyName}</strong></span>
                    <span>
                      Votes Secured:{' '}
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {item.votesReceived !== null ? item.votesReceived.toLocaleString('en-IN') : 'Data Not Available'}
                      </strong>
                    </span>
                    <span>
                      Winning Margin:{' '}
                      <strong className="font-mono text-slate-900 dark:text-white">
                        {item.marginVotes !== null && item.marginVotes !== undefined ? item.marginVotes.toLocaleString('en-IN') : 'Data Not Available'}
                      </strong>
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300">Opponent Record: {item.opponentDetails || 'Data Not Available'}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                    <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-medium">
                      <span>Source: {item.sourceName}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <span className="text-slate-500 font-mono">Verified {item.verificationDate}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <Landmark className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>4. Development Projects &amp; Completion Status</span>
          </h2>
          <ProjectCardList items={selectedCandidate.developmentProjects} emptyLabel="Verified constituency development project records from official government portals:" />
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <HeartHandshake className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>5. Public Welfare Work</span>
          </h2>
          <ProjectCardList items={selectedCandidate.publicWelfareWork} emptyLabel="Verified public welfare program records from official government portals:" />
        </section>


        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>6. Previous Election Promises &amp; Completion Status</span>
          </h2>
          {selectedCandidate.previousPromises.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>Officially audited previous election promise completion records:</span>
              <span className="px-2 py-0.5 rounded font-mono font-bold bg-slate-200 dark:bg-slate-800">Data Not Available</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {selectedCandidate.previousPromises.map(pr => (
                <div key={pr.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white">[{pr.electionYear}] {pr.promiseText}</p>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${PROMISE_STATUS_STYLES[pr.completionStatus]}`}>
                      {pr.completionStatus}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">{pr.evidenceNote}</p>
                  <a href={pr.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400 hover:underline">
                    <span>Source: {pr.sourceName} ({pr.verificationDate})</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>7. Parliamentary / Assembly Attendance &amp; Participation</span>
          </h2>
          {!att ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
              <span>Lok Sabha / State Assembly attendance &amp; debate records:</span>
              <span className="px-2 py-0.5 rounded font-mono font-bold bg-slate-200 dark:bg-slate-800">Data Not Available</span>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="block text-[10px] text-slate-500">Attendance</span>
                  <strong className="font-mono text-sm text-slate-900 dark:text-white">
                    {att.attendancePercent !== null ? `${att.attendancePercent}%` : 'Data Not Available'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="block text-[10px] text-slate-500">Debates Participated</span>
                  <strong className="font-mono text-sm text-slate-900 dark:text-white">
                    {att.debatesParticipated !== null ? att.debatesParticipated : 'Data Not Available'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="block text-[10px] text-slate-500">Questions Raised</span>
                  <strong className="font-mono text-sm text-slate-900 dark:text-white">
                    {att.questionsRaised !== null ? att.questionsRaised : 'Data Not Available'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="block text-[10px] text-slate-500">Private Member Bills</span>
                  <strong className="font-mono text-sm text-slate-900 dark:text-white">
                    {att.privateMemberBills !== null ? att.privateMemberBills : 'Data Not Available'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="block text-[10px] text-slate-500">Committee Work</span>
                  <strong className="font-mono text-xs text-slate-900 dark:text-white">
                    {att.committeeParticipation || 'Data Not Available'}
                  </strong>
                </div>
              </div>
              {att.note && <p className="text-[11px] text-slate-600 dark:text-slate-400">{att.note}</p>}
              <a href={att.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline font-medium">
                <span>{att.termLabel} — {att.sourceName} (Verified {att.verificationDate})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3 shadow-xs">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>8. Trusted Sources &amp; Verification Links</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {selectedCandidate.sources.map((src, idx) => (
              <a
                key={idx}
                href={src.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 flex items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{src.sourceName}</p>
                  <p className="text-[11px] text-slate-500">{src.recordScope} • Verified {src.lastVerifiedDate}</p>
                </div>
                <ExternalLink className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </a>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 py-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            Candidate History &amp; Public Performance
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Transparent, factual public records from Election Commission of India (ECI), MyNeta, ADR, PRS Legislative Research, and Parliament sources.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowAdminAdd(!showAdminAdd)}
            className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs self-start"
          >
            <Plus className="w-4 h-4" />
            <span>Add Verified Record</span>
          </button>
        )}
      </div>

      <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 flex items-start gap-3 text-xs text-blue-950 dark:text-blue-200">
        <Scale className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold">Strict Political Neutrality &amp; Fact-Only Standard</p>
          <p className="text-[11px] leading-relaxed">
            Candidates are listed neutrally (non-ranked) without endorsements, scores, AI opinions, or recommendations. Academic demo ballot nominees are explicitly tagged, and any missing historical statistics display <strong>Data Not Available</strong>.
          </p>
        </div>
      </div>

      {isAdmin && showAdminAdd && (
        <form
          onSubmit={handleAdminAddCandidate}
          className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 text-xs shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">Add Verified Candidate Record</h3>
            <button type="button" onClick={() => setShowAdminAdd(false)} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input required placeholder="Candidate Name *" value={newCand.name} onChange={e => setNewCand({ ...newCand, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input required placeholder="Party Name *" value={newCand.partyName} onChange={e => setNewCand({ ...newCand, partyName: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input placeholder="Party Symbol" value={newCand.partySymbol} onChange={e => setNewCand({ ...newCand, partySymbol: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input required placeholder="State *" value={newCand.state} onChange={e => setNewCand({ ...newCand, state: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input required placeholder="Constituency *" value={newCand.constituency} onChange={e => setNewCand({ ...newCand, constituency: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input placeholder="Educational Qualifications" value={newCand.educationalQualifications} onChange={e => setNewCand({ ...newCand, educationalQualifications: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input required placeholder="Official Source Name *" value={newCand.sourceName} onChange={e => setNewCand({ ...newCand, sourceName: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input required type="url" placeholder="Official Source URL *" value={newCand.sourceUrl} onChange={e => setNewCand({ ...newCand, sourceUrl: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">
              Save Verified Profile
            </button>
          </div>
        </form>
      )}

      {adminMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200 font-semibold">
          {adminMsg}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-xs text-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search name, state, constituency, or party..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
            />
          </div>

          <select value={stateFilter} onChange={e => setStateFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800">
            <option value="">All States</option>
            {filtersMeta.states.map(s => <option key={s} value={s}>{s}</option>)}
          </select>

          <select value={constituencyFilter} onChange={e => setConstituencyFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800">
            <option value="">All Constituencies</option>
            {filtersMeta.constituencies.map(c => <option key={c} value={c}>{c}</option>)}
          </select>

          <select value={partyFilter} onChange={e => setPartyFilter(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800">
            <option value="">All Parties</option>
            {filtersMeta.parties.map(p => <option key={p} value={p}>{p}</option>)}
          </select>

          <select value={sortOrder} onChange={e => setSortOrder(e.target.value as any)} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800">
            <option value="name_asc">Neutral Sort: Name (A → Z)</option>
            <option value="name_desc">Neutral Sort: Name (Z → A)</option>
            <option value="constituency_asc">Sort: Constituency (A → Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-3.5 h-3.5" />
            {(['all', 'verified_only', 'demo_only'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setRecordMode(mode)}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  recordMode === mode
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {mode === 'all' ? 'All Records' : mode === 'verified_only' ? 'ECI / MyNeta / PRS Verified' : 'Academic Demo Nominees'}
              </button>
            ))}
            {filtersMeta.electionTypes.length > 0 && (
              <select value={electionTypeFilter} onChange={e => setElectionTypeFilter(e.target.value)} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                <option value="">All Election Types</option>
                {filtersMeta.electionTypes.map(et => <option key={et} value={et}>{et}</option>)}
              </select>
            )}
          </div>
          <span>Showing {candidates.length} candidate profile(s)</span>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading verified candidate records...</div>
      ) : candidates.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
          No candidate profiles match the selected search/filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {candidates.map(cand => {
            const wins = cand.electionHistory.filter(h => h.outcome === 'Won').length;
            const losses = cand.electionHistory.filter(h => h.outcome === 'Lost').length;
            const latestVotes = cand.electionHistory[0]?.votesReceived;

            return (
              <div
                key={cand.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500/40 rounded-2xl p-5 shadow-xs flex flex-col justify-between space-y-4 transition-all"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start gap-3.5">
                    <AvatarOrInitials name={cand.name} photoUrl={cand.photoUrl} symbolIcon={cand.partySymbolIcon} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">{cand.name}</h3>
                        {cand.isDemoData && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-mono font-bold">
                            DEMO
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 truncate">
                        {cand.partyName} • {cand.partySymbol}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        <span>{cand.constituency}, {cand.state}</span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-500 block uppercase">Education</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                        {cand.educationalQualifications || 'Data Not Available'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] text-slate-500 block uppercase">Parliament / Assembly Attendance</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono">
                        {cand.attendance?.attendancePercent !== null && cand.attendance?.attendancePercent !== undefined
                          ? `${cand.attendance.attendancePercent}% (${cand.attendance.houseName})`
                          : 'Data Not Available'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] space-y-1">
                    <p className="text-slate-700 dark:text-slate-300 line-clamp-2">
                      <strong>Political Experience:</strong> {cand.politicalExperience || 'Data Not Available'}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400 font-mono pt-1">
                      <span>
                        Verified Results:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {cand.electionHistory.length > 0 ? `${wins} Won / ${losses} Lost` : 'Data Not Available'}
                        </strong>
                      </span>
                      <span>
                        Latest Votes:{' '}
                        <strong className="text-slate-900 dark:text-white">
                          {latestVotes !== null && latestVotes !== undefined ? latestVotes.toLocaleString('en-IN') : 'Data Not Available'}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] text-slate-500 font-mono">Verified {cand.verificationDate}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCandidate(cand)}
                    className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-semibold inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>View Full Profile</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

