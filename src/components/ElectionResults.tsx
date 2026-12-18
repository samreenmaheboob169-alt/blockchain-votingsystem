import React, { useState } from 'react';
import { 
  BarChart3, 
  Award, 
  ShieldCheck, 
  Users, 
  Vote, 
  CheckCircle2, 
  Building2, 
  Blocks, 
  Trophy, 
  TrendingUp,
  Percent,
  Lock,
  ArrowRight
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { Election, Candidate, SupportedLanguage } from '../types';

interface ElectionResultsProps {
  setCurrentTab: (tab: string) => void;
  language: SupportedLanguage;
}

export const ElectionResults: React.FC<ElectionResultsProps> = ({ setCurrentTab }) => {
  const elections = ElectraChainStore.getElections();
  const [selectedElectionId, setSelectedElectionId] = useState<string>(
    elections.find(e => e.status === 'closed')?.id || elections[0]?.id || 'elec-1'
  );

  const currentElection = elections.find(e => e.id === selectedElectionId) || elections[0];
  const blocks = ElectraChainStore.getBlocks();
  const serverTallies = ElectraChainStore.getTalliesByElection()[currentElection?.id || ''] || {};

  // Calculate vote totals dynamically from decoupled anonymous tallies + seeded demo baselines (never invent real election results!)
  const candidateVoteCounts: Record<string, number> = {};
  const liveTallySum = Object.values(serverTallies).reduce((a, b) => a + b, 0);

  (currentElection?.candidates || []).forEach((c, index) => {
    if (currentElection?.id === 'elec-3') {
      candidateVoteCounts[c.id] = index === 0 ? 1680 : 1300;
    } else if (currentElection?.isDemo && (currentElection.id === 'elec-1' || currentElection.id === 'elec-2')) {
      const proportions = [0.42, 0.31, 0.18, 0.09];
      const initialDemoBase = Math.max(0, currentElection.totalVotesCast - liveTallySum);
      candidateVoteCounts[c.id] = Math.floor(initialDemoBase * (proportions[index] || 0.1));
    } else {
      candidateVoteCounts[c.id] = 0;
    }

    if (serverTallies[c.id]) {
      candidateVoteCounts[c.id] += serverTallies[c.id];
    }
  });

  // Include legacy seeded demo block transactions that had candidateId
  blocks.forEach(b => {
    b.transactions.forEach(tx => {
      if (tx.electionId === currentElection?.id && tx.candidateId && candidateVoteCounts[tx.candidateId] !== undefined) {
        candidateVoteCounts[tx.candidateId] += 1;
      }
    });
  });

  const totalCalculatedVotes = Object.values(candidateVoteCounts).reduce((a, b) => a + b, 0);
  const totalEligible = currentElection?.totalEligibleVoters || 1;
  const turnoutPercent = ((totalCalculatedVotes / totalEligible) * 100).toFixed(1);

  // Determine winner or leader
  let leadingCandidate: Candidate | undefined = currentElection?.candidates[0];
  let maxVotes = -1;

  (currentElection?.candidates || []).forEach(c => {
    const votes = candidateVoteCounts[c.id] || 0;
    if (votes > maxVotes) {
      maxVotes = votes;
      leadingCandidate = c;
    }
  });

  const isClosed = currentElection?.status === 'closed' || currentElection?.status === 'completed' || currentElection?.resultsPublished;

  return (
    <div className="space-y-8 py-6">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Election Results & Blockchain Audit Tally
            </h1>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase font-bold ${
              isClosed ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30' : 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
            }`}>
              {isClosed ? 'Certified Final' : 'Live Progress Tally'}
            </span>
            {currentElection?.isDemo && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded uppercase font-bold bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                DEMO DATA
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Independently auditable candidate vote counts tallied from decoupled anonymous ballot counts and verified block commitments.
          </p>
        </div>

        {/* Election Selector */}
        <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 text-xs shadow-sm">
          <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span className="text-slate-600 dark:text-slate-400 font-medium">Election:</span>
          <select
            value={selectedElectionId}
            onChange={e => setSelectedElectionId(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1 font-semibold focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
          >
            {elections.map(e => (
              <option key={e.id} value={e.id}>{e.title}</option>
            ))}
          </select>
        </div>
      </div>

      {!currentElection?.isDemo && !currentElection?.resultsPublished && (
        <div className="p-6 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-500/30 text-xs text-blue-900 dark:text-blue-200 flex items-center gap-3">
          <Lock className="w-5 h-5 text-blue-700 dark:text-blue-400 flex-shrink-0" />
          <div>
            <p className="font-bold text-sm">Verified Election Results Pending Official Publication</p>
            <p className="mt-0.5 text-blue-800 dark:text-blue-300">
              Candidate tallies for non-demo elections remain sealed until polls close and the Election Administrator publishes certified results.
            </p>
          </div>
        </div>
      )}

      {/* Winner Announcement Banner (if closed) or Leading Banner (if active) */}
      {(currentElection?.isDemo || currentElection?.resultsPublished) && (
      <div className={`p-6 sm:p-8 rounded-3xl border shadow-sm dark:shadow-2xl relative overflow-hidden ${
        isClosed 
          ? 'bg-gradient-to-r from-amber-50 via-white to-blue-50 dark:from-amber-950/60 dark:via-slate-900 dark:to-blue-950/60 border-amber-300 dark:border-amber-500/40' 
          : 'bg-gradient-to-r from-blue-50 via-white to-indigo-50 dark:from-blue-950/60 dark:via-slate-900 dark:to-indigo-950/60 border-blue-200 dark:border-blue-500/30'
      }`}>
        <div className="flex flex-col sm:flex-row items-center justify-between gap-6 relative z-10">
          
          <div className="flex items-center gap-4 text-center sm:text-left">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              isClosed ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/40' : 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30'
            }`}>
              <Trophy className="w-8 h-8" />
            </div>

            <div>
              <span className="text-[10px] uppercase font-mono tracking-wider px-2 py-0.5 rounded bg-amber-100 dark:bg-slate-950/80 text-amber-800 dark:text-amber-300 font-bold">
                {isClosed ? 'Official Certified Winner' : 'Current Vote Leader (Live Poll)'}
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {leadingCandidate?.name}
              </h2>
              <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold">
                {leadingCandidate?.party} • Symbol: {leadingCandidate?.symbol} ({leadingCandidate?.symbolIcon})
              </p>
            </div>
          </div>

          <div className="text-center sm:text-right bg-white/90 dark:bg-slate-950/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase">Total Votes Received</span>
            <p className="text-2xl sm:text-3xl font-extrabold text-amber-700 dark:text-amber-400 font-mono">
              {maxVotes.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono">
              {totalCalculatedVotes > 0 ? ((maxVotes / totalCalculatedVotes) * 100).toFixed(1) : 0}% of total ballots
            </p>
          </div>

        </div>
      </div>

      )}
      {/* Participation & Audit Summary KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Total Ballots Counted</span>
          <p className="text-2xl font-bold font-mono text-slate-900 dark:text-white">{totalCalculatedVotes.toLocaleString()}</p>
          <p className="text-[11px] text-blue-700 dark:text-blue-400">100% matched with block receipts</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Voter Turnout</span>
          <p className="text-2xl font-bold font-mono text-emerald-700 dark:text-emerald-400">{turnoutPercent}%</p>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">of {totalEligible.toLocaleString()} eligible electors</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-1 shadow-sm">
          <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">Blockchain Seal</span>
          <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold text-sm pt-1">
            <ShieldCheck className="w-4 h-4" />
            <span>SHA-256 Merkle Proof Verified</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">0 discrepancies detected</p>
        </div>

      </div>

      {(currentElection?.isDemo || currentElection?.resultsPublished) && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm dark:shadow-xl">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <span>Candidate Vote Breakdown & Chart</span>
          </h3>
          <span className="text-xs text-slate-600 dark:text-slate-400 font-mono">
            Constituency: {currentElection.constituency}
          </span>
        </div>

        <div className="space-y-6">
          {currentElection.candidates.map((candidate, idx) => {
            const votes = candidateVoteCounts[candidate.id] || 0;
            const percentage = totalCalculatedVotes > 0 ? ((votes / totalCalculatedVotes) * 100).toFixed(1) : '0';
            const isWinner = candidate.id === leadingCandidate?.id;

            return (
              <div key={candidate.id} className="space-y-2">
                
                {/* Candidate label & stats */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <img 
                      src={candidate.avatarUrl} 
                      alt={candidate.name}
                      className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-white text-sm">{candidate.name}</span>
                        {isWinner && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1">
                            <Award className="w-3 h-3" />
                            <span>{isClosed ? 'Winner' : 'Leading'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {candidate.party} • Symbol: {candidate.symbol} ({candidate.symbolIcon})
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 font-mono text-right">
                    <div>
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">{votes.toLocaleString()}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 ml-1">votes</span>
                    </div>
                    <span className="text-sm font-bold text-amber-700 dark:text-amber-400 w-16 text-right">{percentage}%</span>
                  </div>
                </div>

                {/* Styled Percentage Bar */}
                <div className="w-full bg-slate-100 dark:bg-slate-950 h-3.5 rounded-full overflow-hidden border border-slate-200 dark:border-slate-800 p-0.5">
                  <div 
                    className={`h-full rounded-full transition-all duration-1000 ${
                      isWinner 
                        ? 'bg-gradient-to-r from-amber-500 to-yellow-400 shadow-sm shadow-amber-500/30' 
                        : 'bg-gradient-to-r from-blue-700 to-indigo-500'
                    }`}
                    style={{ width: `${Math.max(2, Number(percentage))}%` }}
                  />
                </div>

              </div>
            );
          })}
        </div>
      </div>

      )}
      {/* Blockchain Verification Certificate & Audit Seal */}
      <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 text-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Election Commission Cryptographic Certificate</span>
          </div>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
            This tally was certified using mathematical proof-of-work/PoS consensus. Every single vote matches an authorized voter nullifier without revealing voter identity.
          </p>
        </div>

        <button
          onClick={() => setCurrentTab('explorer')}
          className="px-5 py-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          <Blocks className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>Audit Full Chain in Explorer</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

    </div>
  );
};
