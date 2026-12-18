import React, { useState } from 'react';
import { 
  Users, 
  Vote, 
  BookOpen, 
  GraduationCap, 
  Calendar, 
  Award, 
  ChevronDown, 
  ChevronUp, 
  CheckCircle2, 
  Sparkles,
  Building2,
  ArrowRight
} from 'lucide-react';
import { ElectraChainStore } from '../services/store';
import { Candidate, Election, Voter, SupportedLanguage } from '../types';

interface CandidateProfilesProps {
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  onSelectCandidateToVote?: (candidateId: string, electionId: string) => void;
}

export const CandidateProfiles: React.FC<CandidateProfilesProps> = ({ 
  setCurrentTab, 
  currentUser,
  onSelectCandidateToVote 
}) => {
  const elections = ElectraChainStore.getElections();
  const [selectedElectionId, setSelectedElectionId] = useState<string>(elections[0]?.id || 'elec-1');
  const [expandedManifesto, setExpandedManifesto] = useState<Record<string, boolean>>({});

  const currentElection = elections.find(e => e.id === selectedElectionId) || elections[0];

  const toggleManifesto = (candidateId: string) => {
    setExpandedManifesto(prev => ({
      ...prev,
      [candidateId]: !prev[candidateId]
    }));
  };

  const handleVoteForCandidate = (candidateId: string) => {
    if (onSelectCandidateToVote) {
      onSelectCandidateToVote(candidateId, selectedElectionId);
    }
    setCurrentTab('vote');
  };

  return (
    <div className="space-y-8 py-6">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Candidate Manifestos & Profiles
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-semibold">
              Verified Nominees
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Review nominee platforms, developmental roadmaps, academic credentials, and official symbols before casting your confidential ballot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCurrentTab('candidate-history')}
            className="px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-200 hover:bg-blue-100 text-xs font-semibold flex items-center gap-1.5"
          >
            <Award className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>Candidate History &amp; Public Performance</span>
          </button>
          {/* Election Selector Dropdown */}
          <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-xl p-2 text-xs">
          <Building2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span className="text-slate-600 dark:text-slate-400 font-medium">Select Election:</span>
          <select
            value={selectedElectionId}
            onChange={e => setSelectedElectionId(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1 font-semibold focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
          >
            {elections.map(e => (
              <option key={e.id} value={e.id}>{e.title}</option>
            ))}
          </select>
          </div>
        </div>
      </div>

      {/* Election Overview Banner */}
      {currentElection && (
        <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">Constituency</span>
            <p className="font-semibold text-slate-900 dark:text-slate-200">{currentElection.constituency}</p>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">Election Window</span>
            <p className="font-semibold text-slate-900 dark:text-slate-200">
              {new Date(currentElection.startDate).toLocaleDateString()} to {new Date(currentElection.endDate).toLocaleDateString()}
            </p>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">Nominee Slate</span>
            <p className="font-semibold text-amber-700 dark:text-amber-400">{currentElection.candidates.length} Registered Contenders</p>
          </div>
          <div className="space-y-1">
            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">Election Status</span>
            <span className={`inline-block px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase ${
              currentElection.status === 'active'
                ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent'
            }`}>
              {currentElection.status}
            </span>
          </div>
        </div>
      )}

      {/* Candidate Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {currentElection?.candidates.map((candidate) => {
          const isExpanded = !!expandedManifesto[candidate.id];

          return (
            <div
              key={candidate.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700 transition-all p-6 space-y-5 shadow-sm hover:shadow-md dark:shadow-xl flex flex-col justify-between"
            >
              <div className="space-y-4">
                
                {/* Top Profile Header */}
                <div className="flex items-start gap-4">
                  <div className="relative flex-shrink-0">
                    <img
                      src={candidate.avatarUrl}
                      alt={candidate.name}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-slate-200 dark:border-slate-700 shadow-sm"
                    />
                    <div 
                      className="absolute -bottom-1 -right-1 w-7 h-7 rounded-lg bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-sm shadow-sm"
                      title={`Symbol: ${candidate.symbol}`}
                    >
                      {candidate.symbolIcon}
                    </div>
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                        {candidate.name}
                      </h3>
                      <Award className="w-4 h-4 text-blue-700 dark:text-blue-400 flex-shrink-0" />
                    </div>

                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 truncate">
                      {candidate.party}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-mono pt-0.5">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        <span>Age {candidate.age}</span>
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <GraduationCap className="w-3.5 h-3.5 text-slate-500" />
                        <span className="truncate max-w-[170px]">{candidate.education}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Development Vision Box */}
                <div className="bg-slate-50 dark:bg-slate-950/70 rounded-xl p-3.5 border border-slate-200 dark:border-slate-800/80 space-y-1.5 text-xs">
                  <span className="text-[10px] font-mono text-blue-700 dark:text-blue-400 uppercase font-semibold flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>Constituency Development Roadmap:</span>
                  </span>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed text-[11px]">
                    "{candidate.developmentPlans}"
                  </p>
                </div>

                {/* Manifesto Section */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => toggleManifesto(candidate.id)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white p-2.5 rounded-lg bg-slate-100 dark:bg-slate-950 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Key Manifesto Pledges ({candidate.manifesto.length})</span>
                    </span>
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>

                  {isExpanded && (
                    <ul className="p-3 bg-slate-50 dark:bg-slate-950/80 rounded-xl border border-slate-200 dark:border-slate-800/80 space-y-2 text-xs text-slate-700 dark:text-slate-300 animate-fade-in">
                      {candidate.manifesto.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                          <span className="text-[11px] leading-relaxed">{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

              </div>

              {/* Action Button: Vote for Candidate */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="text-[11px] text-slate-500 font-mono">
                  Symbol: <span className="text-slate-800 dark:text-slate-300 font-semibold">{candidate.symbol}</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleVoteForCandidate(candidate.id)}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 shadow-sm shadow-blue-700/20 dark:shadow-blue-600/30 transition-all hover:scale-[1.02]"
                >
                  <Vote className="w-3.5 h-3.5 text-amber-300" />
                  <span>Vote in Booth</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

            </div>
          );
        })}
      </div>

    </div>
  );
};
