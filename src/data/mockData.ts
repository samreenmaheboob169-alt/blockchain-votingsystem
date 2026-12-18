import type { Voter, Election, Candidate, Block, SecurityAlert, AuditLog, BallotTransaction } from '../types/index.ts';
import { calculateBlockHash, calculateMerkleRoot, simpleSha256 } from '../services/crypto.ts';

// Fictional test electoral roll registry for identity verification demonstration
export const INITIAL_VOTERS: Voter[] = [
  {
    id: 'voter-1',
    epicNumber: 'IND7849102',
    fullName: 'Rahul Sharma',
    email: 'rahul.sharma@demo-electorate.in',
    mobile: '+91 98765 43210',
    dob: '1996-05-14',
    constituency: 'South Central Parliamentary',
    verificationStatus: 'verified',
    isRegisteredForElection: true,
    hasVotedElections: [], // Eligible and ready to vote
    registeredAt: '2026-01-10T10:30:00Z',
    role: 'voter',
    failedLoginAttempts: 0,
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e' // "123456" for demo
  },
  {
    id: 'voter-2',
    epicNumber: 'IND3910482',
    fullName: 'Priya Patel',
    email: 'priya.patel@demo-electorate.in',
    mobile: '+91 98111 22334',
    dob: '1998-11-20',
    constituency: 'South Central Parliamentary',
    verificationStatus: 'verified',
    isRegisteredForElection: true,
    hasVotedElections: [],
    registeredAt: '2026-02-15T14:20:00Z',
    role: 'voter',
    failedLoginAttempts: 0,
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e'
  },
  {
    id: 'voter-3',
    epicNumber: 'IND9281745',
    fullName: 'Amit Verma (Already Voted Demo)',
    email: 'amit.verma@demo-electorate.in',
    mobile: '+91 97222 33445',
    dob: '1992-03-08',
    constituency: 'South Central Parliamentary',
    verificationStatus: 'verified',
    isRegisteredForElection: true,
    hasVotedElections: ['elec-1'], // Already voted: triggers duplicate vote prevention
    registeredAt: '2026-01-05T09:12:00Z',
    role: 'voter',
    failedLoginAttempts: 0,
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e'
  },
  {
    id: 'voter-4',
    epicNumber: 'IND1049283',
    fullName: 'Ananya Iyer (Pending Verification)',
    email: 'ananya.iyer@demo-electorate.in',
    mobile: '+91 96333 44556',
    dob: '2001-08-25',
    constituency: 'South Central Parliamentary',
    verificationStatus: 'pending', // Unverified demo: triggers voter gate!
    isRegisteredForElection: false,
    hasVotedElections: [],
    registeredAt: '2026-03-01T11:00:00Z',
    role: 'voter',
    failedLoginAttempts: 0,
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e'
  },
  {
    id: 'voter-5',
    epicNumber: 'IND6721094',
    fullName: 'Vikram Singh (Ineligible Age)',
    email: 'vikram.singh@demo-electorate.in',
    mobile: '+91 95444 55667',
    dob: '2010-12-10', // Underage
    constituency: 'South Central Parliamentary',
    verificationStatus: 'ineligible',
    isRegisteredForElection: false,
    hasVotedElections: [],
    registeredAt: '2026-02-28T16:45:00Z',
    role: 'voter',
    failedLoginAttempts: 0,
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e'
  },
  {
    id: 'admin-1',
    epicNumber: 'ADMIN-OFFICER-01',
    fullName: 'Chief Election Commissioner Dr. K. Raman',
    email: 'admin@electrachain.gov.demo',
    mobile: '+91 99000 11223',
    dob: '1975-01-01',
    constituency: 'Central Election Headquarters',
    verificationStatus: 'verified',
    isRegisteredForElection: false,
    hasVotedElections: [],
    registeredAt: '2025-12-01T08:00:00Z',
    role: 'admin',
    failedLoginAttempts: 0,
    passwordHash: 'e10adc3949ba59abbe56e057f20f883e' // "123456" for demo
  }
];

export const INITIAL_CANDIDATES: Candidate[] = [
  {
    id: 'cand-1',
    electionId: 'elec-1',
    name: 'Dr. Aruna Sengupta',
    party: 'Progressive Alliance (PA)',
    symbol: 'Torch of Wisdom',
    symbolIcon: '🔥',
    avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80',
    age: 48,
    education: 'Ph.D. in Public Policy, IIT Delhi alumnus',
    manifesto: [
      '100% Digital Public Service delivery and broadband access in all wards.',
      'Renewable solar microgrid grants for educational institutions.',
      'Transparent open-data municipal spending ledger.',
      'Public healthcare diagnostic centres at every metro hub.'
    ],
    developmentPlans: 'Establish 4 tech-skill incubators, transition 70% of public transit to EV buses within 3 years, and build 15 flood-resilient smart drainage corridors.',
    color: '#3B82F6' // Navy / Blue
  },
  {
    id: 'cand-2',
    electionId: 'elec-1',
    name: 'Rajeshwar "Raj" Singhania',
    party: 'National Democratic Front (NDF)',
    symbol: 'Rising Sun',
    symbolIcon: '🌅',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
    age: 52,
    education: 'M.S. in Civil Engineering & Infrastructure Economics',
    manifesto: [
      'Comprehensive urban highway decongestion and multi-tier flyovers.',
      'Zero tax surcharge on indigenous green startups and agro-tech units.',
      'Universal clean tap water guarantee across 100% of rural sectors.',
      'Cybersecurity & digital defense task force for cooperative banks.'
    ],
    developmentPlans: 'Accelerate the outer ring corridor expansion, allocate 250 crore INR for rural irrigation automation, and modernize state emergency dispatch dispatching.',
    color: '#F59E0B' // Gold / Amber
  },
  {
    id: 'cand-3',
    electionId: 'elec-1',
    name: 'Meenakshi Sundaram',
    party: 'Ecological People’s Movement (EPM)',
    symbol: 'Green Banyan Tree',
    symbolIcon: '🌳',
    avatarUrl: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&auto=format&fit=crop&q=80',
    age: 41,
    education: 'Master of Environmental Science, Former UN Youth Delegate',
    manifesto: [
      'Zero-landfill municipal composting and ban on single-use polymers.',
      'Preservation of urban wetlands and bio-diversity buffer zones.',
      'Subsidized rooftop rainwater harvesting for all multi-family housing.',
      'Decentralized community solar cooperatives with tariff credits.'
    ],
    developmentPlans: 'Rejuvenate 12 historic urban lake ecosystems, plant 500,000 indigenous trees with geo-tagging, and convert old landfill sites into public botanical parks.',
    color: '#10B981' // Emerald
  },
  {
    id: 'cand-4',
    electionId: 'elec-1',
    name: 'Kavita Deshmukh (Independent)',
    party: 'Independent Citizens Coalition',
    symbol: 'Kite of Freedom',
    symbolIcon: '🪁',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
    age: 36,
    education: 'Constitutional Law Advocate & Grassroots RTI Activist',
    manifesto: [
      'Direct democracy citizens’ voting portal on key municipal bylaws.',
      'Mandatory quarterly town halls with live audio-video broadcast.',
      'Expansion of 24/7 women’s safety transit pods and well-lit walkways.',
      'Immediate audit of local government procurement contracts.'
    ],
    developmentPlans: 'Introduce citizen participatory budgeting where 15% of constituency funds are allocated directly via local neighborhood assemblies.',
    color: '#8B5CF6' // Purple
  }
];

export const INITIAL_ELECTIONS: Election[] = [
  {
    id: 'elec-1',
    title: 'National Parliamentary Lok Sabha Demo Election 2026',
    type: 'National',
    description: 'General election demo for the South Central Parliamentary Constituency. Voters elect their Member of Parliament using zero-knowledge identity separation and decentralized ledger confirmation.',
    constituency: 'South Central Parliamentary (Constituency No. 42)',
    startDate: '2026-11-01T08:00:00Z',
    endDate: '2026-11-10T18:00:00Z', // Closes in 4 days from current date (Nov 6)
    status: 'active',
    totalEligibleVoters: 12450,
    totalVotesCast: 8940,
    candidates: INITIAL_CANDIDATES,
    resultsPublished: false
  },
  {
    id: 'elec-2',
    title: 'State Legislative Assembly By-Election 2026',
    type: 'State',
    description: 'Legislative assembly demo election determining constituency representation for regional infrastructure and education budgeting.',
    constituency: 'Metropolitan Sector West (Constituency No. 18)',
    startDate: '2026-11-05T07:00:00Z',
    endDate: '2026-11-15T17:00:00Z',
    status: 'active',
    totalEligibleVoters: 8200,
    totalVotesCast: 4320,
    candidates: INITIAL_CANDIDATES.slice(0, 3),
    resultsPublished: false
  },
  {
    id: 'elec-3',
    title: 'University Student Council Presidential Election 2026',
    type: 'University',
    description: 'Annual campus-wide election for student government president, academic affairs council, and sports board leadership.',
    constituency: 'Campus Central Electoral District',
    startDate: '2026-10-15T09:00:00Z',
    endDate: '2026-10-20T17:00:00Z',
    status: 'closed',
    totalEligibleVoters: 3500,
    totalVotesCast: 2980,
    candidates: [
      {
        id: 'univ-cand-1',
        electionId: 'elec-3',
        name: 'Aakash Nair',
        party: 'Student Action Forum',
        symbol: 'Open Book',
        symbolIcon: '📖',
        avatarUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
        age: 21,
        education: 'B.Tech Computer Science 4th Year',
        manifesto: ['24/7 Library access and digital research grants', 'Subsidized hostel meal quality revamp'],
        developmentPlans: 'Host international hackathons and university incubation fund.',
        color: '#3B82F6'
      },
      {
        id: 'univ-cand-2',
        electionId: 'elec-3',
        name: 'Sneha Kulkarni',
        party: 'Campus Voice United',
        symbol: 'Megaphone',
        symbolIcon: '📢',
        avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80',
        age: 22,
        education: 'B.A. Economics Final Year',
        manifesto: ['Mental wellness counselor on campus', 'Transparent student union fund allocation'],
        developmentPlans: 'Create a student welfare emergency fund and green campus mobility.',
        color: '#10B981'
      }
    ],
    resultsPublished: true
  }
];

// Initial mock transactions recorded on blockchain
const initialTxList1: BallotTransaction[] = [
  {
    txHash: '0x9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b',
    electionId: 'elec-1',
    candidateId: 'cand-1',
    timestamp: 1730910000000,
    blockNumber: 1,
    receiptHash: 'c7b2a9e145f8923019bc019a2e4857d1948301fa382901ce48a9018274019283',
    signature: '0x88f23...ec_validator_sig',
    status: 'confirmed'
  },
  {
    txHash: '0x4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e',
    electionId: 'elec-1',
    candidateId: 'cand-2',
    timestamp: 1730910030000,
    blockNumber: 1,
    receiptHash: '5e3a890b21394857c91028374659102938475610293847561029384756102938',
    signature: '0x91d45...ec_validator_sig',
    status: 'confirmed'
  }
];

const initialTxList2: BallotTransaction[] = [
  {
    txHash: '0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
    electionId: 'elec-1',
    candidateId: 'cand-3',
    timestamp: 1730915000000,
    blockNumber: 2,
    receiptHash: '8f9e1234bc56789a0123456789abcdef0123456789abcdef0123456789abcdef',
    signature: '0x44c12...ec_validator_sig',
    status: 'confirmed'
  },
  {
    txHash: '0x3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d',
    electionId: 'elec-1',
    candidateId: 'cand-1',
    timestamp: 1730915045000,
    blockNumber: 2,
    receiptHash: '3b1274a980c54129380123984012398401293840192834019283401928340192',
    signature: '0x77e99...ec_validator_sig',
    status: 'confirmed'
  }
];

// Pre-calculated Genesis Block
const genesisHash = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
const block1Merkle = calculateMerkleRoot(initialTxList1.map(t => t.txHash));
const block1Hash = calculateBlockHash(1, 1730910100000, genesisHash, block1Merkle, 42109);

const block2Merkle = calculateMerkleRoot(initialTxList2.map(t => t.txHash));
const block2Hash = calculateBlockHash(2, 1730915100000, block1Hash, block2Merkle, 89143);

export const INITIAL_BLOCKS: Block[] = [
  {
    blockNumber: 0,
    timestamp: 1730900000000,
    transactions: [],
    previousHash: '0000000000000000000000000000000000000000000000000000000000000000',
    merkleRoot: '0000000000000000000000000000000000000000000000000000000000000000',
    nonce: 0,
    hash: genesisHash,
    minedBy: '0x0000000000000000000000000000000000000000 (ElectraChain Genesis)',
    difficulty: 2
  },
  {
    blockNumber: 1,
    timestamp: 1730910100000,
    transactions: initialTxList1,
    previousHash: genesisHash,
    merkleRoot: block1Merkle,
    nonce: 42109,
    hash: block1Hash,
    minedBy: '0x71C...ElectionNode-Mumbai-01',
    difficulty: 2
  },
  {
    blockNumber: 2,
    timestamp: 1730915100000,
    transactions: initialTxList2,
    previousHash: block1Hash,
    merkleRoot: block2Merkle,
    nonce: 89143,
    hash: block2Hash,
    minedBy: '0x94B...ElectionNode-Delhi-02',
    difficulty: 2
  }
];

export const INITIAL_ALERTS: SecurityAlert[] = [
  {
    id: 'alert-1',
    timestamp: '2026-11-06T19:42:10Z',
    severity: 'medium',
    type: 'FAILED_LOGINS',
    message: '3 consecutive failed password attempts detected for demo account IND7849102. Temporary 5-minute cooldown initiated.',
    ipAddress: '192.168.1.104',
    resolved: true
  },
  {
    id: 'alert-2',
    timestamp: '2026-11-06T20:15:33Z',
    severity: 'high',
    type: 'DUPLICATE_VOTE_ATTEMPT',
    message: 'Duplicate ballot cast rejected: Voter nullifier "0x8f4c...91" was already spent in Election elec-1. Transaction terminated at consensus stage.',
    ipAddress: '10.0.4.88',
    resolved: true
  },
  {
    id: 'alert-3',
    timestamp: '2026-11-06T21:05:12Z',
    severity: 'low',
    type: 'SUSPICIOUS_IP',
    message: 'Node synchronization check: Latency jitter across validator peer 0x94B within safe threshold (+14ms).',
    ipAddress: '172.16.0.12',
    resolved: true
  }
];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  {
    id: 'audit-1',
    timestamp: '2026-11-06T18:00:00Z',
    action: 'ELECTION_INITIALIZED',
    performedBy: '0xAuthority (Chief Election Commissioner)',
    details: 'Election elec-1 smart contract deployed on local test network. Merkle tree initialized.',
    txHash: '0xdeploy77a90123...mock'
  },
  {
    id: 'audit-2',
    timestamp: '2026-11-06T18:15:00Z',
    action: 'VOTER_ROLL_SEALED',
    performedBy: 'System Integrity Engine',
    details: '12,450 eligible voter public keys hashed and committed to state storage.',
  },
  {
    id: 'audit-3',
    timestamp: '2026-11-06T19:30:00Z',
    action: 'BLOCK_MINED',
    performedBy: 'Validator Node #1 (Mumbai)',
    details: 'Block #1 committed with 2 anonymous ballot transactions. Previous hash verified.',
    txHash: block1Hash
  },
  {
    id: 'audit-4',
    timestamp: '2026-11-06T20:45:00Z',
    action: 'BLOCK_MINED',
    performedBy: 'Validator Node #2 (Delhi)',
    details: 'Block #2 committed with 2 anonymous ballot transactions. Merkle root validated.',
    txHash: block2Hash
  }
];
