import React from 'react';
import { CheckCircle2, XCircle, ShieldAlert, MapPin, Info, Lock } from 'lucide-react';
import { Election, Voter } from '../types';

export const DIRECT_ELECTION_TYPES = [
  'Lok Sabha Elections (General Elections)',
  'State Legislative Assembly Elections (Vidhan Sabha)',
  'Gram Panchayat Elections',
  'Panchayat Samiti Elections (Taluk / Block Panchayat)',
  'Zila Panchayat Elections (District Panchayat)',
  'Municipal Corporation Elections',
  'Municipal Council Elections',
  'Nagar Panchayat Elections',
  'Legislative Assembly By-Elections',
  'Lok Sabha By-Elections',
  'Municipal By-Elections'
] as const;

export const INDIRECT_CITIZEN_INELIGIBLE_ELECTIONS = [
  {
    name: 'President of India Election',
    electorate: 'Elected MPs (Lok Sabha & Rajya Sabha) and Elected MLAs of States/UTs'
  },
  {
    name: 'Vice President of India Election',
    electorate: 'Members of Lok Sabha and Rajya Sabha'
  },
  {
    name: 'Rajya Sabha Elections',
    electorate: 'Elected Members of State Legislative Assemblies (MLAs)'
  }
] as const;

export const INDIRECT_ELECTION_EXPLANATION =
  'These elections are conducted through indirect electoral processes. Ordinary voters do not directly cast votes in these elections.';

interface ElectionEligibilitySectionProps {
  voter?: Voter | null;
  draftProfile?: {
    dob?: string;
    epicNumber?: string;
    constituency?: string;
    state?: string;
    district?: string;
    constituencyId?: string;
  };
  elections: Election[];
  serverStatuses?: Array<{ election: Election; eligibility: { eligible: boolean; reasons: string[]; constituencyMatch: boolean } }>;
  onSelectElectionToVote?: (electionId: string) => void;
}

function computeAgeFromDob(dob?: string): number | null {
  if (!dob) return null;
  const dt = new Date(dob);
  if (Number.isNaN(dt.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dt.getFullYear();
  const m = now.getMonth() - dt.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dt.getDate())) age--;
  return age;
}

export const ElectionEligibilitySection: React.FC<ElectionEligibilitySectionProps> = ({
  voter,
  draftProfile,
  elections,
  serverStatuses,
  onSelectElectionToVote
}) => {
  const dob = voter?.dob || draftProfile?.dob || '';
  const age = computeAgeFromDob(dob);
  const constituency = voter?.constituency || draftProfile?.constituency || 'Not Selected';
  const state = voter?.state || draftProfile?.state || '';
  const constituencyId = voter?.constituencyId || draftProfile?.constituencyId || '';
  const isVerifiedAccount = voter ? voter.verificationStatus === 'verified' : false;
  const isAgeOk = age === null ? null : age >= 18;

  // Separate active/scheduled direct elections matching voter's constituency vs other constituencies
  const directElections = elections.filter(
    e =>
      e.sourceType !== 'indirect_electoral_college' &&
      e.constituencyId !== 'const-indirect-01' &&
      !/\b(president of india|vice president of india|rajya sabha)\b/i.test(e.title)
  );

  const serverMap = new Map<string, { eligible: boolean; reasons: string[]; constituencyMatch: boolean }>(
    (serverStatuses || []).map(s => [s.election.id, s.eligibility])
  );

  const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();

  return (
    <div className="space-y-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <span>Election Eligibility Management</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Eligibility is evaluated dynamically by 18+ age, Indian EPIC registration, officer verification, and exact constituency / local roll match.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold">
            <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            {constituency}{state ? `, ${state}` : ''}
          </span>
          <span
            className={`px-2.5 py-1 rounded-lg font-bold ${
              isAgeOk === false
                ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                : isAgeOk === true
                  ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
            }`}
          >
            {isAgeOk === false
              ? `Ineligible (Age ${age} < 18)`
              : isAgeOk === true
                ? `Age ${age} (18+ Qualified)`
                : 'Age Pending DOB'}
          </span>
        </div>
      </div>

      {/* Part 1: 11 Direct Election Categories & Applicable Rules */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            Eligible Election Categories (Subject to Constituency & Electoral Roll — {DIRECT_ELECTION_TYPES.length} Types)
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {DIRECT_ELECTION_TYPES.map((typeName, idx) => {
            const isLocalRural = /panchayat/i.test(typeName) && !/nagar panchayat/i.test(typeName);
            const isLocalUrban = /municipal|nagar panchayat/i.test(typeName);
            let badgeText = 'Pending Verification';
            let statusTone = 'amber';
            let reason = `Subject to valid Voter ID verification and inclusion on ${constituency} roll.`;

            if (isAgeOk === false) {
              badgeText = 'Not Eligible';
              statusTone = 'rose';
              reason = `Minimum age requirement is 18+ years (current age: ${age}).`;
            } else if (!voter) {
              badgeText = 'Conditional (Pending Roll)';
              statusTone = 'amber';
              reason = isLocalRural
                ? `Direct ballot only if your verified residence falls within ${constituency} Gram/Block/District Panchayat roll.`
                : isLocalUrban
                  ? `Direct ballot only if your verified ward is registered within the urban municipal roll of ${constituency}.`
                  : `Eligible upon verification on ${constituency}${state ? `, ${state}` : ''} electoral roll.`;
            } else if (!isVerifiedAccount) {
              badgeText = 'Not Eligible Yet';
              statusTone = 'rose';
              reason = `Account status is "${voter.verificationStatus}". Officer verification & approved Voter ID required.`;
            } else {
              badgeText = isLocalRural || isLocalUrban ? 'Roll-Dependent' : 'Eligible on Matched Roll';
              statusTone = 'emerald';
              reason = isLocalRural
                ? `Eligible where rural ward falls on ${constituency} Panchayat electoral roll.`
                : isLocalUrban
                  ? `Eligible where municipal ward falls on ${constituency} Municipal electoral roll.`
                  : `Verified on ${constituency}${state ? `, ${state}` : ''} roll (18+ verified citizen).`;
            }

            return (
              <div
                key={typeName}
                className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                  statusTone === 'emerald'
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30'
                    : statusTone === 'rose'
                      ? 'bg-rose-50/60 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/30'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white leading-snug">
                    {idx + 1}. {typeName}
                  </span>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      statusTone === 'emerald'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : statusTone === 'rose'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                    }`}
                  >
                    {badgeText}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">{reason}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Part 2: Live Election Constituency Match Check */}
      {directElections.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Active &amp; Scheduled Election Roll Checks ({constituency || 'Unassigned'})
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {directElections.map(elec => {
              const serverElig = serverMap.get(elec.id);
              const constMatch = serverElig
                ? serverElig.constituencyMatch
                : Boolean(
                    (constituencyId && elec.constituencyId === constituencyId) ||
                      (constituency && norm(constituency) === norm(elec.constituency))
                  );

              let eligible = false;
              let reasonText = '';
              if (serverElig) {
                eligible = serverElig.eligible;
                reasonText = serverElig.eligible
                  ? `Eligible: Verified on ${elec.constituency} roll.`
                  : serverElig.reasons[0];
              } else if (isAgeOk === false) {
                eligible = false;
                reasonText = `Ineligible: Minimum voting age is 18+ (age ${age}).`;
              } else if (!constMatch) {
                eligible = false;
                reasonText = `Not Eligible: Constituency mismatch (${constituency || 'Draft'} ≠ ${elec.constituency}).`;
              } else if (elec.status !== 'active') {
                eligible = false;
                reasonText = `Not Open: Election status is ${elec.status.toUpperCase()}.`;
              } else if (voter && !isVerifiedAccount) {
                eligible = false;
                reasonText = `Not Eligible Yet: Account status is ${voter.verificationStatus}.`;
              } else if (!voter) {
                eligible = false;
                reasonText = `Constituency matches (${elec.constituency}); complete Voter ID & officer approval to unlock ballot.`;
              } else {
                eligible = true;
                reasonText = `Eligible for ballot in ${elec.constituency}.`;
              }

              return (
                <div
                  key={elec.id}
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                    eligible
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-500/30'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      {eligible ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      )}
                      <span className="font-bold text-slate-900 dark:text-white truncate">{elec.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Constituency: <strong>{elec.constituency}</strong>
                    </p>
                    <p className={`text-[11px] ${eligible ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                      {reasonText}
                    </p>
                  </div>

                  {eligible && onSelectElectionToVote && (
                    <button
                      type="button"
                      onClick={() => onSelectElectionToVote(elec.id)}
                      className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white font-semibold text-[11px] shrink-0"
                    >
                      Vote
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Part 3: Not Directly Eligible Indirect Elections (ONLY 3) */}
      <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 space-y-3">
        <div className="flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-950 dark:text-amber-200">
              Not Directly Eligible Elections — Indirect Electoral Process Only (3)
            </h4>
            <p className="text-[11px] text-amber-900 dark:text-amber-300 mt-0.5 flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{INDIRECT_ELECTION_EXPLANATION}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {INDIRECT_CITIZEN_INELIGIBLE_ELECTIONS.map((item, idx) => (
            <div
              key={item.name}
              className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-500/20 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-white">
                  {idx + 1}. {item.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 text-[10px] font-bold">
                  Not Direct
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Electoral College: {item.electorate}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

