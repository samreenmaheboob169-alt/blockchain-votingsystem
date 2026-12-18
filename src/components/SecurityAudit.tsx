import React from 'react';
import { 
  ShieldAlert, 
  ShieldCheck, 
  Lock, 
  EyeOff, 
  KeyRound, 
  Blocks, 
  AlertTriangle, 
  FileCheck2, 
  Cpu, 
  Server, 
  CheckCircle2, 
  XCircle,
  HelpCircle,
  Sparkles
} from 'lucide-react';

interface SecurityAuditProps {
  setCurrentTab: (tab: string) => void;
}

export const SecurityAudit: React.FC<SecurityAuditProps> = ({ setCurrentTab }) => {
  return (
    <div className="space-y-12 py-6 max-w-5xl mx-auto">
      
      {/* Top Banner */}
      <div className="text-center space-y-3">
        <div className="inline-flex p-3 rounded-2xl bg-blue-50 dark:bg-blue-600/10 border border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
          Cybersecurity & Cryptographic Architecture
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">
          An in-depth analysis of zero-knowledge identity separation, tamper-evident Merkle trees, and real-world democratic constraints.
        </p>
      </div>

      {/* Mandatory Academic Disclaimer Banner */}
      <div className="p-6 rounded-3xl bg-amber-50 dark:bg-amber-500/10 border-2 border-amber-300 dark:border-amber-500/30 text-amber-950 dark:text-amber-200 text-xs sm:text-sm space-y-3 shadow-sm dark:shadow-xl">
        <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-300 font-bold text-base">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <span>Academic Mini Project Disclaimer & Real-World Limitations</span>
        </div>
        <p className="leading-relaxed text-amber-900 dark:text-amber-100/90 text-xs">
          This system is an <strong>academic engineering prototype</strong> created to demonstrate cryptographic principles. 
          It utilizes fictional demo voter registries and a local test blockchain. It is <strong>not connected</strong> to the Election Commission of India or any official government infrastructure.
        </p>
        <p className="leading-relaxed text-amber-900 dark:text-amber-200/90 text-xs">
          <strong>Why Blockchain Alone Does Not Solve Remote National Voting:</strong><br />
          While blockchain provides an immutable audit trail for recorded transactions, real-world public elections face unique socio-technical challenges:
        </p>
        <ul className="list-disc list-inside space-y-1 text-xs text-amber-900/90 dark:text-amber-200/80">
          <li><strong>Coercion Resistance:</strong> In physical polling booths, secret curtains ensure nobody can force or pay a citizen to vote a certain way. Remote online voting cannot guarantee freedom from family or employer coercion in private residences.</li>
          <li><strong>Endpoint Security:</strong> If a voter's smartphone or PC is infected with malware or keyloggers, the voter's screen may show Candidate A while the malware submits a ballot for Candidate B.</li>
          <li><strong>Legal & Regulatory Mandates:</strong> Official sovereign elections require constitutional authorization, physical paper audit trails (such as VVPAT), and certified Hardware Security Modules (HSMs).</li>
        </ul>
      </div>

      {/* Architecture Diagram: Anonymous Separation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 space-y-6 shadow-sm dark:shadow-xl">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
          <span className="text-[10px] font-mono uppercase text-blue-700 dark:text-blue-400 font-bold tracking-wider">Protocol Pipeline</span>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
            Anonymous Voter Separation Architecture
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            How ElectraChain ensures voter identity is never linkable to candidate ballot choices.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
          
          {/* Phase 1 */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold">
              1
            </div>
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">Voter Registry Layer</h4>
            <div className="space-y-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
              <p>• EPIC: <span className="text-slate-900 dark:text-slate-200 font-semibold">IND7849102</span></p>
              <p>• Full Name & DOB verified</p>
              <p>• Biometric check: <span className="text-emerald-700 dark:text-emerald-400 font-semibold">PASSED</span></p>
              <p>• Marked as: <span className="text-purple-700 dark:text-purple-400 font-bold">HAS_VOTED</span></p>
            </div>
            <p className="text-[10px] text-slate-500 font-sans border-t border-slate-200 dark:border-slate-900 pt-2">
              Stores eligibility only. Completely isolated from candidate votes.
            </p>
          </div>

          {/* Phase 2 */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center font-bold">
              2
            </div>
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">Zero-Knowledge Nullifier</h4>
            <div className="space-y-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
              <p>• Formula: <span className="text-amber-700 dark:text-amber-300 font-semibold">SHA256(EPIC + Salt)</span></p>
              <p>• One-way mathematical hash</p>
              <p>• Nullifier spent: <span className="text-rose-700 dark:text-rose-400 font-semibold">PREVENTS DOUBLE VOTE</span></p>
              <p>• Candidate choice: <span className="text-slate-900 dark:text-slate-200 font-semibold">UNKNOWN</span></p>
            </div>
            <p className="text-[10px] text-slate-500 font-sans border-t border-slate-200 dark:border-slate-900 pt-2">
              Prevents duplicate balloting without revealing identity to observers.
            </p>
          </div>

          {/* Phase 3 */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold">
              3
            </div>
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">Decoupled Blockchain Ledger</h4>
            <div className="space-y-1.5 text-slate-600 dark:text-slate-400 text-[11px]">
              <p>• Ballot Tx: <span className="text-blue-700 dark:text-blue-400 font-semibold">0x9a8b...4f</span></p>
              <p>• Candidate: <span className="text-slate-900 dark:text-slate-200 font-semibold">#cand-1 (+1)</span></p>
              <p>• Receipt Hash: <span className="text-purple-700 dark:text-purple-300 font-semibold">VR-C7B2...</span></p>
              <p>• Voter identity: <span className="text-emerald-700 dark:text-emerald-400 font-bold">NOT STORED</span></p>
            </div>
            <p className="text-[10px] text-slate-500 font-sans border-t border-slate-200 dark:border-slate-900 pt-2">
              Public immutable ledger storing anonymized tallies and proof hashes.
            </p>
          </div>

        </div>
      </div>

      {/* Threat Models and Defenses Grid */}
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Threat Vector Mitigation Matrix</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">Detailed security defenses implemented within the prototype.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
              <XCircle className="w-4 h-4" />
              <span>Sybil Attack (Fake Identity Spam)</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-200">Mitigation: </strong> 
              Voter ID / EPIC verification gates registration. Only electors validated against the test electoral roll receive authorized nullifier credentials.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
              <XCircle className="w-4 h-4" />
              <span>Double-Voting (Duplicate Balloting)</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-200">Mitigation: </strong> 
              Smart contract verifies that the voter's nullifier has not been spent. Any second submission attempt is immediately terminated and logs an alert.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
              <XCircle className="w-4 h-4" />
              <span>Ledger Tampering / Alteration</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-200">Mitigation: </strong> 
              SHA-256 Merkle trees link all blocks. Modifying even one bit in past votes causes cascading previousHash and Merkle root mismatches that invalidate the ledger.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-bold text-sm">
              <XCircle className="w-4 h-4" />
              <span>Brute-Force & Credential Stuffing</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="text-slate-900 dark:text-slate-200">Mitigation: </strong> 
              Rate limiting enforces a maximum of 3 failed attempts before a 5-minute cooldown is imposed, while triggering node intrusion alerts.
            </p>
          </div>

        </div>
      </div>

    </div>
  );
};
