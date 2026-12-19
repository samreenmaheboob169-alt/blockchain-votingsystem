// server/app.ts
import "dotenv/config";
import express2 from "express";

// server/db.ts
import fs from "node:fs";
import os from "node:os";
import path2 from "node:path";
import crypto2 from "node:crypto";
import { DatabaseSync } from "node:sqlite";

// src/services/crypto.ts
function simpleSha256(ascii) {
  function rightRotate(value, amount) {
    return value >>> amount | value << 32 - amount;
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let lengthProperty = "length";
  let i, j;
  let result = "";
  const words = [];
  const asciiBitLength = ascii.length * 8;
  let hash = [
    1779033703,
    3144134277,
    1013904242,
    2773480762,
    1359893119,
    2600822924,
    528734635,
    1541459225
  ];
  const k = [
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ];
  let compositeClearHex = "";
  for (let c = 0; c < ascii.length; c++) {
    compositeClearHex += ascii.charCodeAt(c).toString(16).padStart(2, "0");
  }
  words[asciiBitLength >> 5] |= 128 << 24 - asciiBitLength % 32;
  words[(asciiBitLength + 64 >> 9 << 4) + 15] = asciiBitLength;
  for (i = 0; i < words.length; i += 16) {
    const w = words.slice(i, i + 16);
    const oldHash = hash.slice(0);
    for (j = 0; j < 64; j++) {
      const s0 = rightRotate(w[j - 15], 7) ^ rightRotate(w[j - 15], 18) ^ w[j - 15] >>> 3;
      const s1 = rightRotate(w[j - 2], 17) ^ rightRotate(w[j - 2], 19) ^ w[j - 2] >>> 10;
      w[j] = j < 16 ? w[j] || 0 : w[j - 16] + s0 + w[j - 7] + s1 | 0;
      const ch = hash[4] & hash[5] ^ ~hash[4] & hash[6];
      const maj = hash[0] & hash[1] ^ hash[0] & hash[2] ^ hash[1] & hash[2];
      const temp1 = hash[7] + (rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)) + ch + k[j] + w[j] | 0;
      const temp2 = (rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)) + maj | 0;
      hash = [temp1 + temp2 | 0, hash[0], hash[1], hash[2], hash[3] + temp1 | 0, hash[4], hash[5], hash[6]];
    }
    for (j = 0; j < 8; j++) {
      hash[j] = hash[j] + oldHash[j] | 0;
    }
  }
  for (j = 0; j < 8; j++) {
    for (i = 3; i + 1; i--) {
      const b = hash[j] >> i * 8 & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}
function calculateMerkleRoot(txHashes) {
  if (txHashes.length === 0) {
    return "0".repeat(64);
  }
  let currentLevel = [...txHashes];
  while (currentLevel.length > 1) {
    const nextLevel = [];
    for (let i = 0; i < currentLevel.length; i += 2) {
      if (i + 1 < currentLevel.length) {
        nextLevel.push(simpleSha256(currentLevel[i] + currentLevel[i + 1]));
      } else {
        nextLevel.push(simpleSha256(currentLevel[i] + currentLevel[i]));
      }
    }
    currentLevel = nextLevel;
  }
  return currentLevel[0];
}
function calculateBlockHash(blockNumber, timestamp, previousHash, merkleRoot, nonce) {
  const data = `${blockNumber}:${timestamp}:${previousHash}:${merkleRoot}:${nonce}`;
  return simpleSha256(data);
}

// src/data/mockData.ts
var INITIAL_VOTERS = [
  {
    id: "voter-1",
    epicNumber: "IND7849102",
    fullName: "Rahul Sharma",
    email: "rahul.sharma@demo-electorate.in",
    mobile: "+91 98765 43210",
    dob: "1996-05-14",
    constituency: "South Central Parliamentary",
    verificationStatus: "verified",
    isRegisteredForElection: true,
    hasVotedElections: [],
    // Eligible and ready to vote
    registeredAt: "2026-01-10T10:30:00Z",
    role: "voter",
    failedLoginAttempts: 0,
    passwordHash: "e10adc3949ba59abbe56e057f20f883e"
    // "123456" for demo
  },
  {
    id: "voter-2",
    epicNumber: "IND3910482",
    fullName: "Priya Patel",
    email: "priya.patel@demo-electorate.in",
    mobile: "+91 98111 22334",
    dob: "1998-11-20",
    constituency: "South Central Parliamentary",
    verificationStatus: "verified",
    isRegisteredForElection: true,
    hasVotedElections: [],
    registeredAt: "2026-02-15T14:20:00Z",
    role: "voter",
    failedLoginAttempts: 0,
    passwordHash: "e10adc3949ba59abbe56e057f20f883e"
  },
  {
    id: "voter-3",
    epicNumber: "IND9281745",
    fullName: "Amit Verma (Already Voted Demo)",
    email: "amit.verma@demo-electorate.in",
    mobile: "+91 97222 33445",
    dob: "1992-03-08",
    constituency: "South Central Parliamentary",
    verificationStatus: "verified",
    isRegisteredForElection: true,
    hasVotedElections: ["elec-1"],
    // Already voted: triggers duplicate vote prevention
    registeredAt: "2026-01-05T09:12:00Z",
    role: "voter",
    failedLoginAttempts: 0,
    passwordHash: "e10adc3949ba59abbe56e057f20f883e"
  },
  {
    id: "voter-4",
    epicNumber: "IND1049283",
    fullName: "Ananya Iyer (Pending Verification)",
    email: "ananya.iyer@demo-electorate.in",
    mobile: "+91 96333 44556",
    dob: "2001-08-25",
    constituency: "South Central Parliamentary",
    verificationStatus: "pending",
    // Unverified demo: triggers voter gate!
    isRegisteredForElection: false,
    hasVotedElections: [],
    registeredAt: "2026-03-01T11:00:00Z",
    role: "voter",
    failedLoginAttempts: 0,
    passwordHash: "e10adc3949ba59abbe56e057f20f883e"
  },
  {
    id: "voter-5",
    epicNumber: "IND6721094",
    fullName: "Vikram Singh (Ineligible Age)",
    email: "vikram.singh@demo-electorate.in",
    mobile: "+91 95444 55667",
    dob: "2010-12-10",
    // Underage
    constituency: "South Central Parliamentary",
    verificationStatus: "ineligible",
    isRegisteredForElection: false,
    hasVotedElections: [],
    registeredAt: "2026-02-28T16:45:00Z",
    role: "voter",
    failedLoginAttempts: 0,
    passwordHash: "e10adc3949ba59abbe56e057f20f883e"
  },
  {
    id: "admin-1",
    epicNumber: "ADMIN-OFFICER-01",
    fullName: "Chief Election Commissioner Dr. K. Raman",
    email: "admin@electrachain.gov.demo",
    mobile: "+91 99000 11223",
    dob: "1975-01-01",
    constituency: "Central Election Headquarters",
    verificationStatus: "verified",
    isRegisteredForElection: false,
    hasVotedElections: [],
    registeredAt: "2025-12-01T08:00:00Z",
    role: "admin",
    failedLoginAttempts: 0,
    passwordHash: "e10adc3949ba59abbe56e057f20f883e"
    // "123456" for demo
  }
];
var INITIAL_CANDIDATES = [
  {
    id: "cand-1",
    electionId: "elec-1",
    name: "Dr. Aruna Sengupta",
    party: "Progressive Alliance (PA)",
    symbol: "Torch of Wisdom",
    symbolIcon: "\u{1F525}",
    avatarUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80",
    age: 48,
    education: "Ph.D. in Public Policy, IIT Delhi alumnus",
    manifesto: [
      "100% Digital Public Service delivery and broadband access in all wards.",
      "Renewable solar microgrid grants for educational institutions.",
      "Transparent open-data municipal spending ledger.",
      "Public healthcare diagnostic centres at every metro hub."
    ],
    developmentPlans: "Establish 4 tech-skill incubators, transition 70% of public transit to EV buses within 3 years, and build 15 flood-resilient smart drainage corridors.",
    color: "#3B82F6"
    // Navy / Blue
  },
  {
    id: "cand-2",
    electionId: "elec-1",
    name: 'Rajeshwar "Raj" Singhania',
    party: "National Democratic Front (NDF)",
    symbol: "Rising Sun",
    symbolIcon: "\u{1F305}",
    avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80",
    age: 52,
    education: "M.S. in Civil Engineering & Infrastructure Economics",
    manifesto: [
      "Comprehensive urban highway decongestion and multi-tier flyovers.",
      "Zero tax surcharge on indigenous green startups and agro-tech units.",
      "Universal clean tap water guarantee across 100% of rural sectors.",
      "Cybersecurity & digital defense task force for cooperative banks."
    ],
    developmentPlans: "Accelerate the outer ring corridor expansion, allocate 250 crore INR for rural irrigation automation, and modernize state emergency dispatch dispatching.",
    color: "#F59E0B"
    // Gold / Amber
  },
  {
    id: "cand-3",
    electionId: "elec-1",
    name: "Meenakshi Sundaram",
    party: "Ecological People\u2019s Movement (EPM)",
    symbol: "Green Banyan Tree",
    symbolIcon: "\u{1F333}",
    avatarUrl: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&auto=format&fit=crop&q=80",
    age: 41,
    education: "Master of Environmental Science, Former UN Youth Delegate",
    manifesto: [
      "Zero-landfill municipal composting and ban on single-use polymers.",
      "Preservation of urban wetlands and bio-diversity buffer zones.",
      "Subsidized rooftop rainwater harvesting for all multi-family housing.",
      "Decentralized community solar cooperatives with tariff credits."
    ],
    developmentPlans: "Rejuvenate 12 historic urban lake ecosystems, plant 500,000 indigenous trees with geo-tagging, and convert old landfill sites into public botanical parks.",
    color: "#10B981"
    // Emerald
  },
  {
    id: "cand-4",
    electionId: "elec-1",
    name: "Kavita Deshmukh (Independent)",
    party: "Independent Citizens Coalition",
    symbol: "Kite of Freedom",
    symbolIcon: "\u{1FA81}",
    avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80",
    age: 36,
    education: "Constitutional Law Advocate & Grassroots RTI Activist",
    manifesto: [
      "Direct democracy citizens\u2019 voting portal on key municipal bylaws.",
      "Mandatory quarterly town halls with live audio-video broadcast.",
      "Expansion of 24/7 women\u2019s safety transit pods and well-lit walkways.",
      "Immediate audit of local government procurement contracts."
    ],
    developmentPlans: "Introduce citizen participatory budgeting where 15% of constituency funds are allocated directly via local neighborhood assemblies.",
    color: "#8B5CF6"
    // Purple
  }
];
var INITIAL_ELECTIONS = [
  {
    id: "elec-1",
    title: "National Parliamentary Lok Sabha Demo Election 2026",
    type: "National",
    description: "General election demo for the South Central Parliamentary Constituency. Voters elect their Member of Parliament using zero-knowledge identity separation and decentralized ledger confirmation.",
    constituency: "South Central Parliamentary (Constituency No. 42)",
    startDate: "2026-11-01T08:00:00Z",
    endDate: "2026-11-10T18:00:00Z",
    // Closes in 4 days from current date (Nov 6)
    status: "active",
    totalEligibleVoters: 12450,
    totalVotesCast: 8940,
    candidates: INITIAL_CANDIDATES,
    resultsPublished: false
  },
  {
    id: "elec-2",
    title: "State Legislative Assembly By-Election 2026",
    type: "State",
    description: "Legislative assembly demo election determining constituency representation for regional infrastructure and education budgeting.",
    constituency: "Metropolitan Sector West (Constituency No. 18)",
    startDate: "2026-11-05T07:00:00Z",
    endDate: "2026-11-15T17:00:00Z",
    status: "active",
    totalEligibleVoters: 8200,
    totalVotesCast: 4320,
    candidates: INITIAL_CANDIDATES.slice(0, 3),
    resultsPublished: false
  },
  {
    id: "elec-3",
    title: "University Student Council Presidential Election 2026",
    type: "University",
    description: "Annual campus-wide election for student government president, academic affairs council, and sports board leadership.",
    constituency: "Campus Central Electoral District",
    startDate: "2026-10-15T09:00:00Z",
    endDate: "2026-10-20T17:00:00Z",
    status: "closed",
    totalEligibleVoters: 3500,
    totalVotesCast: 2980,
    candidates: [
      {
        id: "univ-cand-1",
        electionId: "elec-3",
        name: "Aakash Nair",
        party: "Student Action Forum",
        symbol: "Open Book",
        symbolIcon: "\u{1F4D6}",
        avatarUrl: "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80",
        age: 21,
        education: "B.Tech Computer Science 4th Year",
        manifesto: ["24/7 Library access and digital research grants", "Subsidized hostel meal quality revamp"],
        developmentPlans: "Host international hackathons and university incubation fund.",
        color: "#3B82F6"
      },
      {
        id: "univ-cand-2",
        electionId: "elec-3",
        name: "Sneha Kulkarni",
        party: "Campus Voice United",
        symbol: "Megaphone",
        symbolIcon: "\u{1F4E2}",
        avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&auto=format&fit=crop&q=80",
        age: 22,
        education: "B.A. Economics Final Year",
        manifesto: ["Mental wellness counselor on campus", "Transparent student union fund allocation"],
        developmentPlans: "Create a student welfare emergency fund and green campus mobility.",
        color: "#10B981"
      }
    ],
    resultsPublished: true
  }
];
var initialTxList1 = [
  {
    txHash: "0x9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b",
    electionId: "elec-1",
    candidateId: "cand-1",
    timestamp: 173091e7,
    blockNumber: 1,
    receiptHash: "c7b2a9e145f8923019bc019a2e4857d1948301fa382901ce48a9018274019283",
    signature: "0x88f23...ec_validator_sig",
    status: "confirmed"
  },
  {
    txHash: "0x4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e",
    electionId: "elec-1",
    candidateId: "cand-2",
    timestamp: 173091003e4,
    blockNumber: 1,
    receiptHash: "5e3a890b21394857c91028374659102938475610293847561029384756102938",
    signature: "0x91d45...ec_validator_sig",
    status: "confirmed"
  }
];
var initialTxList2 = [
  {
    txHash: "0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b",
    electionId: "elec-1",
    candidateId: "cand-3",
    timestamp: 1730915e6,
    blockNumber: 2,
    receiptHash: "8f9e1234bc56789a0123456789abcdef0123456789abcdef0123456789abcdef",
    signature: "0x44c12...ec_validator_sig",
    status: "confirmed"
  },
  {
    txHash: "0x3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d",
    electionId: "elec-1",
    candidateId: "cand-1",
    timestamp: 1730915045e3,
    blockNumber: 2,
    receiptHash: "3b1274a980c54129380123984012398401293840192834019283401928340192",
    signature: "0x77e99...ec_validator_sig",
    status: "confirmed"
  }
];
var genesisHash = "000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f";
var block1Merkle = calculateMerkleRoot(initialTxList1.map((t) => t.txHash));
var block1Hash = calculateBlockHash(1, 17309101e5, genesisHash, block1Merkle, 42109);
var block2Merkle = calculateMerkleRoot(initialTxList2.map((t) => t.txHash));
var block2Hash = calculateBlockHash(2, 17309151e5, block1Hash, block2Merkle, 89143);
var INITIAL_BLOCKS = [
  {
    blockNumber: 0,
    timestamp: 17309e8,
    transactions: [],
    previousHash: "0000000000000000000000000000000000000000000000000000000000000000",
    merkleRoot: "0000000000000000000000000000000000000000000000000000000000000000",
    nonce: 0,
    hash: genesisHash,
    minedBy: "0x0000000000000000000000000000000000000000 (ElectraChain Genesis)",
    difficulty: 2
  },
  {
    blockNumber: 1,
    timestamp: 17309101e5,
    transactions: initialTxList1,
    previousHash: genesisHash,
    merkleRoot: block1Merkle,
    nonce: 42109,
    hash: block1Hash,
    minedBy: "0x71C...ElectionNode-Mumbai-01",
    difficulty: 2
  },
  {
    blockNumber: 2,
    timestamp: 17309151e5,
    transactions: initialTxList2,
    previousHash: block1Hash,
    merkleRoot: block2Merkle,
    nonce: 89143,
    hash: block2Hash,
    minedBy: "0x94B...ElectionNode-Delhi-02",
    difficulty: 2
  }
];
var INITIAL_ALERTS = [
  {
    id: "alert-1",
    timestamp: "2026-11-06T19:42:10Z",
    severity: "medium",
    type: "FAILED_LOGINS",
    message: "3 consecutive failed password attempts detected for demo account IND7849102. Temporary 5-minute cooldown initiated.",
    ipAddress: "192.168.1.104",
    resolved: true
  },
  {
    id: "alert-2",
    timestamp: "2026-11-06T20:15:33Z",
    severity: "high",
    type: "DUPLICATE_VOTE_ATTEMPT",
    message: 'Duplicate ballot cast rejected: Voter nullifier "0x8f4c...91" was already spent in Election elec-1. Transaction terminated at consensus stage.',
    ipAddress: "10.0.4.88",
    resolved: true
  },
  {
    id: "alert-3",
    timestamp: "2026-11-06T21:05:12Z",
    severity: "low",
    type: "SUSPICIOUS_IP",
    message: "Node synchronization check: Latency jitter across validator peer 0x94B within safe threshold (+14ms).",
    ipAddress: "172.16.0.12",
    resolved: true
  }
];
var INITIAL_AUDIT_LOGS = [
  {
    id: "audit-1",
    timestamp: "2026-11-06T18:00:00Z",
    action: "ELECTION_INITIALIZED",
    performedBy: "0xAuthority (Chief Election Commissioner)",
    details: "Election elec-1 smart contract deployed on local test network. Merkle tree initialized.",
    txHash: "0xdeploy77a90123...mock"
  },
  {
    id: "audit-2",
    timestamp: "2026-11-06T18:15:00Z",
    action: "VOTER_ROLL_SEALED",
    performedBy: "System Integrity Engine",
    details: "12,450 eligible voter public keys hashed and committed to state storage."
  },
  {
    id: "audit-3",
    timestamp: "2026-11-06T19:30:00Z",
    action: "BLOCK_MINED",
    performedBy: "Validator Node #1 (Mumbai)",
    details: "Block #1 committed with 2 anonymous ballot transactions. Previous hash verified.",
    txHash: block1Hash
  },
  {
    id: "audit-4",
    timestamp: "2026-11-06T20:45:00Z",
    action: "BLOCK_MINED",
    performedBy: "Validator Node #2 (Delhi)",
    details: "Block #2 committed with 2 anonymous ballot transactions. Merkle root validated.",
    txHash: block2Hash
  }
];

// server/candidateSeed.ts
var VERIFIED_DATE = "2026-12-18";
function seedCandidateHistoryTables(db2) {
  const existingCount = db2.prepare("SELECT COUNT(*) as c FROM candidate_profiles").get();
  if (existingCount.c > 0) return;
  const insertParty = db2.prepare(`
    INSERT OR IGNORE INTO political_parties (id, name, short_name, symbol, symbol_icon, official_website)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const parties = [
    ["party-ncpsp", "Nationalist Congress Party \u2013 Sharadchandra Pawar", "NCP-SP", "Man Blowing Turha", "\u{1F3BA}", "https://results.eci.gov.in/"],
    ["party-inc", "Indian National Congress", "INC", "Hand", "\u270B", "https://www.inc.in/"],
    ["party-bjp", "Bharatiya Janata Party", "BJP", "Lotus", "\u{1FAB7}", "https://www.bjp.org/"],
    ["party-dmk", "Dravida Munnetra Kazhagam", "DMK", "Rising Sun", "\u{1F305}", "https://results.eci.gov.in/"],
    ["party-ncp", "Nationalist Congress Party", "NCP", "Clock", "\u{1F570}\uFE0F", "https://results.eci.gov.in/"],
    ["party-aiadmk", "All India Anna Dravida Munnetra Kazhagam", "AIADMK", "Two Leaves", "\u{1F33F}", "https://results.eci.gov.in/"],
    ["party-demo-pa", "Progressive Alliance (PA)", "PA", "Torch of Wisdom", "\u{1F525}", "https://results.eci.gov.in/"],
    ["party-demo-ndf", "National Democratic Front (NDF)", "NDF", "Rising Sun", "\u{1F305}", "https://results.eci.gov.in/"],
    ["party-demo-epm", "Ecological People\u2019s Movement (EPM)", "EPM", "Green Banyan Tree", "\u{1F333}", "https://results.eci.gov.in/"],
    ["party-demo-saf", "Student Action Forum", "SAF", "Open Book", "\u{1F4D6}", "https://results.eci.gov.in/"],
    ["party-demo-cvu", "Campus Voice United", "CVU", "Megaphone", "\u{1F4E2}", "https://results.eci.gov.in/"]
  ];
  for (const p of parties) insertParty.run(...p);
  const insertProfile = db2.prepare(`
    INSERT OR IGNORE INTO candidate_profiles (
      id, name, photo_url, party_id, party_name, party_symbol, party_symbol_icon,
      state, constituency, election_type, previous_elections_contested, previous_elections_won,
      previous_elections_lost, political_experience, educational_qualifications,
      criminal_cases_summary, declared_assets, declared_liabilities, verification_date, is_demo_data
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertHistory = db2.prepare(`
    INSERT INTO candidate_election_history (
      id, candidate_id, election_year, election_type, constituency, state,
      party_name, votes_received, outcome, opponent_details, margin_votes,
      source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAttendance = db2.prepare(`
    INSERT OR REPLACE INTO candidate_attendance_records (
      candidate_id, house_name, term_label, attendance_percent, debates_participated,
      questions_raised, private_member_bills, committee_participation, note,
      source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertProject = db2.prepare(`
    INSERT INTO candidate_projects (
      id, candidate_id, category, project_name, description, location,
      start_date, completion_date, status, source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPromise = db2.prepare(`
    INSERT INTO candidate_promises (
      id, candidate_id, election_year, promise_text, completion_status,
      evidence_note, source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertSource = db2.prepare(`
    INSERT INTO candidate_sources (id, candidate_id, source_name, source_url, record_scope, last_verified_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertProfile.run(
    "pub-kanimozhi",
    "Kanimozhi Karunanidhi",
    null,
    "party-dmk",
    "Dravida Munnetra Kazhagam (DMK)",
    "Rising Sun",
    "\u{1F305}",
    "Tamil Nadu",
    "Thoothukkudi",
    "Lok Sabha Elections (General Elections)",
    2,
    2,
    0,
    "Member of Parliament (17th & 18th Lok Sabha from Thoothukkudi, 2019\u2013present)",
    "Graduate",
    "2 declared cases (MyNeta 2024 Lok Sabha Affidavit)",
    "Rs 60+ Crore (MyNeta 2024 Affidavit Summary)",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-kanimozhi-2024",
    "pub-kanimozhi",
    "2024",
    "Lok Sabha General Election",
    "Thoothukkudi",
    "Tamil Nadu",
    "DMK",
    540729,
    "Won",
    "Runner-up: R. Sivasamy Velumani (AIADMK \u2014 1,47,991 votes)",
    392738,
    "Election Commission of India / MyNeta 2024",
    "https://www.myneta.info/LokSabha2024/",
    VERIFIED_DATE
  );
  insertHistory.run(
    "hist-kanimozhi-2019",
    "pub-kanimozhi",
    "2019",
    "Lok Sabha General Election",
    "Thoothukkudi",
    "Tamil Nadu",
    "DMK",
    563143,
    "Won",
    "Runner-up: Dr. Tamilisai Soundararajan (BJP \u2014 2,14,497 / 2,15,934 votes)",
    347209,
    "Election Commission of India Statistical Reports",
    "https://www.eci.gov.in/statistical-report/statistical-reports",
    VERIFIED_DATE
  );
  insertAttendance.run(
    "pub-kanimozhi",
    "Lok Sabha",
    "18th Lok Sabha (PRS MPTrack)",
    71,
    30,
    107,
    3,
    "Data Not Available",
    "Attendance and participation figures compiled from PRS Legislative Research MPTrack.",
    "PRS Legislative Research (MPTrack)",
    "https://prsindia.org/mptrack/18-lok-sabha",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-gadkari",
    "Nitin Jairam Gadkari",
    null,
    "party-bjp",
    "Bharatiya Janata Party (BJP)",
    "Lotus",
    "\u{1FAB7}",
    "Maharashtra",
    "Nagpur",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "Member of Parliament (Nagpur, Lok Sabha) & Union Cabinet Minister (verified via ECI/PRS)",
    "Doctorate (LL.B., B.Com.)",
    "10 declared cases (MyNeta 2024 Lok Sabha Affidavit)",
    "Rs 28+ Crore (MyNeta 2024 Affidavit Summary)",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-gadkari-2024",
    "pub-gadkari",
    "2024",
    "Lok Sabha General Election",
    "Nagpur",
    "Maharashtra",
    "BJP",
    655027,
    "Won",
    "Runner-up: Vikas Thakre (INC \u2014 5,17,424 votes)",
    137603,
    "Election Commission of India / MyNeta 2024",
    "https://www.myneta.info/LokSabha2024/",
    VERIFIED_DATE
  );
  insertHistory.run(
    "hist-gadkari-2019",
    "pub-gadkari",
    "2019",
    "Lok Sabha General Election",
    "Nagpur",
    "Maharashtra",
    "BJP",
    660221,
    "Won",
    "Runner-up: Nana Patole (INC \u2014 4,44,212 votes)",
    216009,
    "Election Commission of India Statistical Reports",
    "https://www.eci.gov.in/statistical-report/statistical-reports",
    VERIFIED_DATE
  );
  insertAttendance.run(
    "pub-gadkari",
    "Lok Sabha",
    "18th Lok Sabha (PRS MPTrack)",
    null,
    null,
    null,
    null,
    "Data Not Available",
    "Union Ministers are exempt from parliamentary attendance signing and question tally on PRS MPTrack.",
    "PRS Legislative Research (MPTrack)",
    "https://prsindia.org/mptrack/18-lok-sabha",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-velumani",
    "R. Sivasamy Velumani",
    null,
    "party-aiadmk",
    "All India Anna Dravida Munnetra Kazhagam (AIADMK)",
    "Two Leaves",
    "\u{1F33F}",
    "Tamil Nadu",
    "Thoothukkudi",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-velumani-2024",
    "pub-velumani",
    "2024",
    "Lok Sabha General Election",
    "Thoothukkudi",
    "Tamil Nadu",
    "AIADMK",
    147991,
    "Lost",
    "Winner: Kanimozhi Karunanidhi (DMK \u2014 5,40,729 votes)",
    null,
    "Election Commission of India Results",
    "https://results.eci.gov.in/",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-rajeev",
    "Rajeev Chandrasekhar",
    null,
    "party-bjp",
    "Bharatiya Janata Party (BJP)",
    "Lotus",
    "\u{1FAB7}",
    "Kerala",
    "Thiruvananthapuram",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "2024 Lok Sabha Contender from Thiruvananthapuram (verified ECI result)",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-rajeev-2024",
    "pub-rajeev",
    "2024",
    "Lok Sabha General Election",
    "Thiruvananthapuram",
    "Kerala",
    "BJP",
    342078,
    "Lost",
    "Winner: Shashi Tharoor (INC \u2014 3,58,155 votes)",
    null,
    "Election Commission of India Results",
    "https://results.eci.gov.in/",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-tharoor",
    "Shashi Tharoor",
    null,
    "party-inc",
    "Indian National Congress (INC)",
    "Hand",
    "\u270B",
    "Kerala",
    "Thiruvananthapuram",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "Member of Parliament (Thiruvananthapuram, Lok Sabha; verified 2019 & 2024 terms)",
    "Doctorate (Ph.D.)",
    "12 declared cases (MyNeta 2024 Lok Sabha Affidavit)",
    "Rs 56+ Crore (MyNeta 2024 Affidavit Summary)",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-tharoor-2024",
    "pub-tharoor",
    "2024",
    "Lok Sabha General Election",
    "Thiruvananthapuram",
    "Kerala",
    "INC",
    358155,
    "Won",
    "Runner-up: Rajeev Chandrasekhar (BJP \u2014 3,42,078 votes)",
    16077,
    "Election Commission of India / MyNeta 2024",
    "https://www.myneta.info/LokSabha2024/",
    VERIFIED_DATE
  );
  insertHistory.run(
    "hist-tharoor-2019",
    "pub-tharoor",
    "2019",
    "Lok Sabha General Election",
    "Thiruvananthapuram",
    "Kerala",
    "INC",
    414057,
    "Won",
    "Runner-up: Kummanam Rajasekharan (BJP \u2014 3,16,142 votes)",
    97915,
    "Election Commission of India Statistical Reports",
    "https://www.eci.gov.in/statistical-report/statistical-reports",
    VERIFIED_DATE
  );
  insertAttendance.run(
    "pub-tharoor",
    "Lok Sabha",
    "18th Lok Sabha (PRS MPTrack)",
    89,
    37,
    138,
    6,
    "Data Not Available",
    "Attendance and participation figures compiled from PRS Legislative Research MPTrack.",
    "PRS Legislative Research (MPTrack)",
    "https://prsindia.org/mptrack/18-lok-sabha",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-sunetra",
    "Sunetra Ajitdada Pawar",
    null,
    "party-ncp",
    "Nationalist Congress Party (NCP)",
    "Clock",
    "\u{1F570}\uFE0F",
    "Maharashtra",
    "Baramati",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "2024 Lok Sabha Contender from Baramati (verified ECI result)",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-sunetra-2024",
    "pub-sunetra",
    "2024",
    "Lok Sabha General Election",
    "Baramati",
    "Maharashtra",
    "NCP",
    573979,
    "Lost",
    "Winner: Supriya Sule (NCP-SP \u2014 7,32,312 votes)",
    null,
    "Election Commission of India Results",
    "https://results.eci.gov.in/",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-sule",
    "Supriya Sule",
    null,
    "party-ncpsp",
    "Nationalist Congress Party \u2013 Sharadchandra Pawar (NCP-SP)",
    "Man Blowing Turha",
    "\u{1F3BA}",
    "Maharashtra",
    "Baramati",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "Member of Parliament (Baramati, Lok Sabha; verified 2019 & 2024 terms)",
    "Graduate (B.Sc., Jayhind College, Mumbai University, 1992)",
    "0 declared cases (MyNeta 2024 Lok Sabha Affidavit)",
    "Rs 166+ Crore (MyNeta 2024 Affidavit Summary)",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-sule-2024",
    "pub-sule",
    "2024",
    "Lok Sabha General Election",
    "Baramati",
    "Maharashtra",
    "NCP-SP",
    732312,
    "Won",
    "Runner-up: Sunetra Ajitdada Pawar (NCP \u2014 5,73,979 votes)",
    158333,
    "Election Commission of India / MyNeta 2024",
    "https://www.myneta.info/LokSabha2024/",
    VERIFIED_DATE
  );
  insertHistory.run(
    "hist-sule-2019",
    "pub-sule",
    "2019",
    "Lok Sabha General Election",
    "Baramati",
    "Maharashtra",
    "NCP",
    686714,
    "Won",
    "Runner-up: Kanchan Rahul Kool (BJP \u2014 5,30,940 votes)",
    155774,
    "Election Commission of India Statistical Reports",
    "https://www.eci.gov.in/statistical-report/statistical-reports",
    VERIFIED_DATE
  );
  insertAttendance.run(
    "pub-sule",
    "Lok Sabha",
    "18th Lok Sabha (PRS MPTrack)",
    97,
    null,
    null,
    null,
    "Data Not Available",
    "Attendance percentage from PRS Legislative Research MPTrack. Exact question/debate breakdown not included in snapshot (verify directly on PRS MPTrack).",
    "PRS Legislative Research (MPTrack)",
    "https://prsindia.org/mptrack/18-lok-sabha",
    VERIFIED_DATE
  );
  insertProfile.run(
    "pub-thakre",
    "Vikas Thakre",
    null,
    "party-inc",
    "Indian National Congress (INC)",
    "Hand",
    "\u270B",
    "Maharashtra",
    "Nagpur",
    "Lok Sabha Elections (General Elections)",
    null,
    null,
    null,
    "2024 Lok Sabha Contender from Nagpur (verified ECI result)",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    "Data Not Available",
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    "hist-thakre-2024",
    "pub-thakre",
    "2024",
    "Lok Sabha General Election",
    "Nagpur",
    "Maharashtra",
    "INC",
    517424,
    "Lost",
    "Winner: Nitin Jairam Gadkari (BJP \u2014 6,55,027 votes)",
    null,
    "Election Commission of India Results",
    "https://results.eci.gov.in/",
    VERIFIED_DATE
  );
  const realIds = [
    "pub-kanimozhi",
    "pub-gadkari",
    "pub-velumani",
    "pub-rajeev",
    "pub-tharoor",
    "pub-sunetra",
    "pub-sule",
    "pub-thakre"
  ];
  for (const cid of realIds) {
    insertSource.run(`src-eci-${cid}`, cid, "Election Commission of India (ECI)", "https://results.eci.gov.in/", "Official Election Results", VERIFIED_DATE);
    insertSource.run(`src-myneta-${cid}`, cid, "MyNeta / ADR India", "https://www.myneta.info/LokSabha2024/", "Sworn Affidavits, Education, Assets & Cases", VERIFIED_DATE);
    insertSource.run(`src-prs-${cid}`, cid, "PRS Legislative Research (MPTrack)", "https://prsindia.org/mptrack/18-lok-sabha", "Lok Sabha Attendance & Participation", VERIFIED_DATE);
    insertSource.run(`src-sansad-${cid}`, cid, "Digital Sansad (Parliament of India)", "https://sansad.in/ls", "Official Parliamentary Records", VERIFIED_DATE);
  }
  const demoNominees = [
    {
      id: "cand-1",
      name: "Dr. Aruna Sengupta",
      photoUrl: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80",
      partyId: "party-demo-pa",
      partyName: "Progressive Alliance (PA)",
      symbol: "Torch of Wisdom",
      icon: "\u{1F525}",
      state: "Maharashtra",
      constituency: "South Central Parliamentary",
      electionType: "Lok Sabha Elections (General Elections)",
      education: "Ph.D. in Public Policy, IIT Delhi alumnus",
      proposedPlan: "Establish 4 tech-skill incubators, transition 70% of public transit to EV buses within 3 years, and build 15 flood-resilient smart drainage corridors."
    },
    {
      id: "cand-2",
      name: 'Rajeshwar "Raj" Singhania',
      photoUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80",
      partyId: "party-demo-ndf",
      partyName: "National Democratic Front (NDF)",
      symbol: "Rising Sun",
      icon: "\u{1F305}",
      state: "Maharashtra",
      constituency: "South Central Parliamentary",
      electionType: "Lok Sabha Elections (General Elections)",
      education: "M.S. in Civil Engineering & Infrastructure Economics",
      proposedPlan: "Accelerate the outer ring corridor expansion, allocate 250 crore INR for rural irrigation automation, and modernize state emergency dispatch."
    },
    {
      id: "cand-3",
      name: "Meenakshi Sundaram",
      photoUrl: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&auto=format&fit=crop&q=80",
      partyId: "party-demo-epm",
      partyName: "Ecological People\u2019s Movement (EPM)",
      symbol: "Green Banyan Tree",
      icon: "\u{1F333}",
      state: "Maharashtra",
      constituency: "South Central Parliamentary",
      electionType: "Lok Sabha Elections (General Elections)",
      education: "Master of Environmental Science, Former UN Youth Delegate",
      proposedPlan: "Rejuvenate 12 historic urban lake ecosystems, plant 500,000 indigenous trees with geo-tagging, and convert old landfill sites into botanical parks."
    }
  ];
  for (const d of demoNominees) {
    insertProfile.run(
      d.id,
      d.name,
      d.photoUrl,
      d.partyId,
      d.partyName,
      d.symbol,
      d.icon,
      d.state,
      d.constituency,
      d.electionType,
      null,
      null,
      null,
      "Academic Demo Nominee (simulated candidate on local ballot)",
      d.education,
      "Data Not Available",
      "Data Not Available",
      "Data Not Available",
      VERIFIED_DATE,
      1
    );
    insertProject.run(
      `proj-${d.id}`,
      d.id,
      "development_project",
      "Proposed Constituency Roadmap (Academic Demo)",
      d.proposedPlan,
      d.constituency,
      "Data Not Available",
      "Data Not Available",
      "Data Not Available",
      "ElectraChain Academic Demo Ballot",
      "https://results.eci.gov.in/",
      VERIFIED_DATE
    );
    insertPromise.run(
      `prom-${d.id}`,
      d.id,
      "2026",
      d.proposedPlan,
      "Data Not Available",
      "Academic demonstration manifesto pledge; no prior official completion audit exists.",
      "ElectraChain Academic Demo Ballot",
      "https://results.eci.gov.in/",
      VERIFIED_DATE
    );
    insertSource.run(
      `src-demo-${d.id}`,
      d.id,
      "ElectraChain Academic Demo Ballot Record",
      "https://results.eci.gov.in/",
      "Demo Candidate Manifesto & Academic Prototype Label",
      VERIFIED_DATE
    );
  }
}

// server/security.ts
import crypto from "node:crypto";
import path from "node:path";
var persistedServerKey = null;
var ephemeralFallbackKey = crypto.randomBytes(32).toString("hex");
function configureServerHmacKey(secret) {
  if (secret && secret.trim().length >= 32) {
    persistedServerKey = secret.trim();
  }
}
function getServerHmacKey() {
  return process.env.SESSION_SECRET?.trim() || persistedServerKey || ephemeralFallbackKey;
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  if (!storedHash) return false;
  if (storedHash.startsWith("scrypt:")) {
    const parts = storedHash.split(":");
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hexHash, "hex");
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }
  return false;
}
function generateSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}
function generateSecureOtp() {
  return String(crypto.randomInt(1e5, 1e6));
}
function hashOtp(challengeId, otp) {
  return crypto.createHmac("sha256", getServerHmacKey()).update(`${challengeId}:${otp.trim()}`).digest("hex");
}
function verifyOtpHash(challengeId, otp, expectedHash) {
  const actual = Buffer.from(hashOtp(challengeId, otp), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}
function generateNullifierHash(epicNumber, electionId) {
  const pepper = process.env.NULLIFIER_PEPPER || "ELECTRA_NULLIFIER_PEPPER_2026";
  return sha256Hex(`${epicNumber.trim().toUpperCase()}:${electionId}:${pepper}`);
}
function generateProtectedVoterRef(epicNumber) {
  return sha256Hex(`VOTER_ID_REF:${epicNumber.trim().toUpperCase()}:${getServerHmacKey().slice(0, 16)}`);
}
function calculateMerkleRoot2(txHashes) {
  if (txHashes.length === 0) return "0".repeat(64);
  let level = [...txHashes];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      if (i + 1 < level.length) {
        next.push(sha256Hex(level[i] + level[i + 1]));
      } else {
        next.push(sha256Hex(level[i] + level[i]));
      }
    }
    level = next;
  }
  return level[0];
}
function calculateBlockHash2(blockNumber, timestamp, previousHash, merkleRoot, nonce) {
  return sha256Hex(`${blockNumber}:${timestamp}:${previousHash}:${merkleRoot}:${nonce}`);
}
function generateReceiptCodeFromHash(receiptHash) {
  const c1 = receiptHash.slice(0, 4).toUpperCase();
  const c2 = receiptHash.slice(4, 8).toUpperCase();
  const c3 = receiptHash.slice(8, 12).toUpperCase();
  return `VR-${c1}-${c2}-${c3}`;
}
function validateVoterIdFormat(raw) {
  const upper = raw.trim().toUpperCase();
  if (!upper) {
    return { valid: false, normalized: "", reason: "Voter ID / EPIC number is required." };
  }
  const normalized = upper.includes("/") ? upper.replace(/\s+/g, "") : upper.replace(/[\s-]+/g, "");
  const standardEpic = /^[A-Z]{2,3}\d{7,8}$/;
  const legacyEpic = /^[A-Z]{2}\/\d{2}\/\d{3}\/\d{6,7}$/;
  if (!standardEpic.test(normalized) && !legacyEpic.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: "Voter ID must follow a valid EPIC format (e.g., 3 letters + 7 digits like MHN1234567 / DLH4829102, or legacy XX/00/000/000000)."
    };
  }
  const digits = normalized.replace(/\D/g, "");
  if (/^(\d)\1+$/.test(digits)) {
    return {
      valid: false,
      normalized,
      reason: "Voter ID numeric sequence appears invalid (repeated identical digits)."
    };
  }
  return { valid: true, normalized };
}
function compareOcrNames(registeredName, extractedName) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length >= 2);
  const regTokens = norm(registeredName);
  const extTokens = norm(extractedName);
  if (regTokens.length === 0 || extTokens.length === 0) return true;
  const matched = extTokens.filter((t) => regTokens.some((r) => r === t || r.startsWith(t) || t.startsWith(r)));
  return matched.length >= 1 && matched.length / Math.min(regTokens.length, extTokens.length) >= 0.5;
}
function maskMobile(mobile) {
  const digits = mobile.replace(/\D/g, "");
  if (digits.length < 4) return "******";
  return `******${digits.slice(-4)}`;
}
function maskEmail(email) {
  const [local, domain] = email.split("@");
  if (!domain) return "*****";
  const safeLocal = local.length <= 2 ? `${local[0] || "*"}*****` : `${local.slice(0, 2)}*****`;
  return `${safeLocal}@${domain}`;
}
function calculateAgeYears(dobIso) {
  const parsed = new Date(dobIso);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = /* @__PURE__ */ new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - parsed.getUTCMonth();
  if (monthDiff < 0 || monthDiff === 0 && now.getUTCDate() < parsed.getUTCDate()) {
    age--;
  }
  return age;
}
function validateMagicBytes(buffer, mimeType) {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === "image/jpeg" || mimeType === "image/jpg") {
    return buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  }
  if (mimeType === "image/png") {
    return buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10;
  }
  if (mimeType === "image/webp") {
    return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 4).toString("ascii") === "%PDF";
  }
  return false;
}
function resolveConfinedPath(baseDir, fileName) {
  const resolvedBase = path.resolve(baseDir);
  const safeName = path.basename(fileName);
  const resolvedTarget = path.resolve(resolvedBase, safeName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return resolvedTarget;
}
function sanitizeHeaderFilename(name) {
  return path.basename(name || "document").replace(/[^a-zA-Z0-9._-]/g, "_");
}
function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = Number(a[i]) || 0;
    const vb = Number(b[i]) || 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}
var rateBuckets = /* @__PURE__ */ new Map();
function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1e3));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - timestamps.length) };
}

// server/db.ts
var IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);
var DATA_DIR = IS_SERVERLESS ? path2.join(os.tmpdir(), "electrachain_data") : path2.resolve(process.cwd(), "server_data");
var PRIVATE_DOCS_DIR = process.env.ELECTRACHAIN_DOCS_DIR ? path2.resolve(process.env.ELECTRACHAIN_DOCS_DIR) : path2.resolve(DATA_DIR, "private_docs");
if (!process.env.ELECTRACHAIN_DB_PATH && !process.env.ELECTRACHAIN_DOCS_DIR && !fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(PRIVATE_DOCS_DIR)) {
  fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
}
var DB_PATH = process.env.ELECTRACHAIN_DB_PATH ? path2.resolve(process.env.ELECTRACHAIN_DB_PATH) : path2.join(DATA_DIR, "electrachain.sqlite");
var dbDir = path2.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}
var db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
function ensureColumn(tableName, columnName, columnDef) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
  }
}
function getAppConfigJson(key, fallback) {
  const row = db.prepare("SELECT value FROM app_config WHERE key = ?").get(key);
  if (!row?.value) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}
function setAppConfigJson(key, value) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(value), nowIso);
}
function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS constituencies (
      id TEXT PRIMARY KEY,
      official_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      district TEXT NOT NULL,
      state TEXT NOT NULL,
      source_reference TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'demo',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voters (
      id TEXT PRIMARY KEY,
      epic_number TEXT NOT NULL UNIQUE,
      voter_id_protected_ref TEXT NOT NULL,
      full_name TEXT NOT NULL,
      gender TEXT DEFAULT 'Prefer not to say',
      email TEXT NOT NULL UNIQUE,
      mobile TEXT NOT NULL,
      dob TEXT NOT NULL,
      state TEXT DEFAULT 'Maharashtra',
      district TEXT DEFAULT 'Mumbai South Central',
      constituency_id TEXT DEFAULT 'const-42',
      constituency TEXT NOT NULL,
      constituency_verified INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      is_registered_for_election INTEGER NOT NULL DEFAULT 0,
      has_voted_elections_json TEXT NOT NULL DEFAULT '[]',
      registered_at TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'voter',
      password_hash TEXT NOT NULL,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      mobile_verified INTEGER NOT NULL DEFAULT 0,
      mobile_verified_at TEXT,
      email_verified INTEGER NOT NULL DEFAULT 0,
      email_verified_at TEXT,
      consent_given INTEGER NOT NULL DEFAULT 0,
      consent_timestamp TEXT,
      document_id TEXT,
      document_status TEXT NOT NULL DEFAULT 'not_submitted',
      ocr_extracted_epic TEXT,
      ocr_extracted_name TEXT,
      ocr_discrepancies_json TEXT NOT NULL DEFAULT '[]',
      face_enrolled INTEGER NOT NULL DEFAULT 0,
      face_review_status TEXT NOT NULL DEFAULT 'not_started',
      sms_notifications_enabled INTEGER NOT NULL DEFAULT 1,
      email_notifications_enabled INTEGER NOT NULL DEFAULT 1,
      voting_otp_failed_attempts INTEGER NOT NULL DEFAULT 0,
      voting_otp_locked_until INTEGER,
      id_photo_template_json TEXT,
      is_demo_account INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS identity_documents (
      id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      private_storage_key TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL,
      ocr_status TEXT NOT NULL DEFAULT 'not_run',
      ocr_extracted_text TEXT,
      ocr_extracted_epic TEXT,
      ocr_extracted_name TEXT,
      ocr_extracted_dob TEXT,
      ocr_extracted_gender TEXT,
      ocr_extracted_constituency TEXT,
      discrepancies_json TEXT NOT NULL DEFAULT '[]',
      review_status TEXT NOT NULL DEFAULT 'pending_review',
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_reason TEXT,
      retention_expires_at TEXT NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS face_templates (
      voter_id TEXT PRIMARY KEY,
      consent_given INTEGER NOT NULL DEFAULT 1,
      template_vector_json TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'live_enrollment',
      enrolled_at TEXT NOT NULL,
      retention_expires_at TEXT NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS face_verifications (
      id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      election_id TEXT,
      session_token TEXT,
      purpose TEXT NOT NULL,
      consent_given INTEGER NOT NULL,
      liveness_passed INTEGER NOT NULL,
      blink_count INTEGER NOT NULL DEFAULT 0,
      motion_score REAL NOT NULL DEFAULT 0,
      similarity_score REAL NOT NULL DEFAULT 0,
      threshold REAL NOT NULL DEFAULT 0.72,
      outcome TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      consumed_at INTEGER,
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_decision TEXT DEFAULT 'pending',
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      challenge_id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      election_id TEXT,
      session_token TEXT,
      purpose TEXT NOT NULL,
      channel TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      verify_token TEXT,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      consumed_at INTEGER,
      delivery_status TEXT NOT NULL DEFAULT 'queued',
      provider_message_id TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (voter_id) REFERENCES voters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS elections (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      description TEXT NOT NULL,
      country TEXT DEFAULT 'India',
      state TEXT DEFAULT 'Maharashtra',
      district TEXT DEFAULT 'Mumbai South Central',
      constituency_id TEXT,
      constituency TEXT NOT NULL,
      notification_date TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      status TEXT NOT NULL,
      total_eligible_voters INTEGER NOT NULL DEFAULT 0,
      total_votes_cast INTEGER NOT NULL DEFAULT 0,
      candidates_json TEXT NOT NULL DEFAULT '[]',
      results_published INTEGER NOT NULL DEFAULT 0,
      source_type TEXT NOT NULL DEFAULT 'demo',
      source_reference TEXT NOT NULL DEFAULT 'ElectraChain Academic Demo Seed',
      verification_state TEXT NOT NULL DEFAULT 'demo',
      verification_note TEXT,
      last_synced_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      max_selections INTEGER NOT NULL DEFAULT 1,
      created_by TEXT DEFAULT 'system',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS used_nullifiers (
      election_id TEXT NOT NULL,
      nullifier_hash TEXT NOT NULL,
      spent_at INTEGER NOT NULL,
      PRIMARY KEY (election_id, nullifier_hash)
    );

    CREATE TABLE IF NOT EXISTS anonymous_ballot_tallies (
      election_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      vote_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (election_id, candidate_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      block_number INTEGER PRIMARY KEY,
      timestamp INTEGER NOT NULL,
      previous_hash TEXT NOT NULL,
      merkle_root TEXT NOT NULL,
      nonce INTEGER NOT NULL,
      hash TEXT NOT NULL,
      mined_by TEXT NOT NULL,
      difficulty INTEGER NOT NULL DEFAULT 2
    );

    CREATE TABLE IF NOT EXISTS ballot_transactions (
      tx_hash TEXT PRIMARY KEY,
      block_number INTEGER NOT NULL,
      election_id TEXT NOT NULL,
      candidate_id TEXT,
      ballot_commitment TEXT,
      timestamp INTEGER NOT NULL,
      receipt_hash TEXT NOT NULL,
      signature TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      is_demo INTEGER NOT NULL DEFAULT 1,
      constituency TEXT,
      FOREIGN KEY (block_number) REFERENCES blocks(block_number) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS receipts (
      receipt_code TEXT PRIMARY KEY,
      receipt_hash TEXT NOT NULL UNIQUE,
      voter_id TEXT,
      election_id TEXT NOT NULL,
      election_title TEXT NOT NULL,
      constituency TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      issued_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      voter_id TEXT NOT NULL,
      channel TEXT NOT NULL,
      trigger_type TEXT NOT NULL,
      recipient_masked TEXT NOT NULL,
      subject TEXT,
      summary TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_message_id TEXT,
      status TEXT NOT NULL,
      failure_code TEXT,
      failure_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      retry_payload_json TEXT,
      dedupe_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS security_alerts (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      severity TEXT NOT NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      resolved INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      action TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      details TEXT NOT NULL,
      tx_hash TEXT
    );

    CREATE TABLE IF NOT EXISTS political_parties (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT,
      symbol TEXT NOT NULL,
      symbol_icon TEXT,
      official_website TEXT
    );

    CREATE TABLE IF NOT EXISTS candidate_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      photo_url TEXT,
      party_id TEXT,
      party_name TEXT NOT NULL,
      party_symbol TEXT NOT NULL,
      party_symbol_icon TEXT,
      state TEXT NOT NULL,
      constituency TEXT NOT NULL,
      election_type TEXT NOT NULL,
      previous_elections_contested INTEGER,
      previous_elections_won INTEGER,
      previous_elections_lost INTEGER,
      political_experience TEXT NOT NULL,
      educational_qualifications TEXT NOT NULL,
      criminal_cases_summary TEXT NOT NULL DEFAULT 'Data Not Available',
      declared_assets TEXT NOT NULL DEFAULT 'Data Not Available',
      declared_liabilities TEXT NOT NULL DEFAULT 'Data Not Available',
      verification_date TEXT NOT NULL,
      is_demo_data INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (party_id) REFERENCES political_parties(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS candidate_election_history (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      election_year TEXT NOT NULL,
      election_type TEXT NOT NULL,
      constituency TEXT NOT NULL,
      state TEXT NOT NULL,
      party_name TEXT NOT NULL,
      votes_received INTEGER,
      outcome TEXT NOT NULL,
      opponent_details TEXT NOT NULL DEFAULT 'Data Not Available',
      margin_votes INTEGER,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      verification_date TEXT NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidate_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS candidate_projects (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'development_project',
      project_name TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      start_date TEXT NOT NULL DEFAULT 'Data Not Available',
      completion_date TEXT NOT NULL DEFAULT 'Data Not Available',
      status TEXT NOT NULL DEFAULT 'Data Not Available',
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      verification_date TEXT NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidate_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS candidate_promises (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      election_year TEXT NOT NULL,
      promise_text TEXT NOT NULL,
      completion_status TEXT NOT NULL DEFAULT 'Data Not Available',
      evidence_note TEXT NOT NULL DEFAULT 'Data Not Available',
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      verification_date TEXT NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidate_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS candidate_attendance_records (
      candidate_id TEXT PRIMARY KEY,
      house_name TEXT NOT NULL,
      term_label TEXT NOT NULL,
      attendance_percent REAL,
      debates_participated INTEGER,
      questions_raised INTEGER,
      private_member_bills INTEGER,
      committee_participation TEXT NOT NULL DEFAULT 'Data Not Available',
      note TEXT,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      verification_date TEXT NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidate_profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS candidate_sources (
      id TEXT PRIMARY KEY,
      candidate_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      record_scope TEXT NOT NULL,
      last_verified_date TEXT NOT NULL,
      FOREIGN KEY (candidate_id) REFERENCES candidate_profiles(id) ON DELETE CASCADE
    );
  `);
  ensureColumn("voters", "sms_notifications_enabled", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("voters", "email_notifications_enabled", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn("voters", "voting_otp_failed_attempts", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn("voters", "voting_otp_locked_until", "INTEGER");
  ensureColumn("voters", "id_photo_template_json", "TEXT");
  ensureColumn("identity_documents", "ocr_extracted_dob", "TEXT");
  ensureColumn("identity_documents", "ocr_extracted_gender", "TEXT");
  ensureColumn("identity_documents", "ocr_extracted_constituency", "TEXT");
  ensureColumn("face_verifications", "session_token", "TEXT");
  ensureColumn("face_verifications", "consumed_at", "INTEGER");
  ensureColumn("otp_challenges", "verify_token", "TEXT");
  ensureColumn("elections", "country", "TEXT DEFAULT 'India'");
  ensureColumn("elections", "notification_date", "TEXT");
  ensureColumn("elections", "verification_note", "TEXT");
  ensureColumn("notifications", "retry_payload_json", "TEXT");
  ensureColumn("notifications", "dedupe_key", "TEXT");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL;");
  db.exec("CREATE INDEX IF NOT EXISTS idx_otp_verify_token ON otp_challenges(verify_token) WHERE verify_token IS NOT NULL;");
  let secretRow = db.prepare("SELECT value FROM app_config WHERE key = ?").get("server_hmac_secret");
  if (!secretRow?.value) {
    const generated = crypto2.randomBytes(32).toString("hex");
    db.prepare("INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?)").run(
      "server_hmac_secret",
      generated,
      (/* @__PURE__ */ new Date()).toISOString()
    );
    secretRow = { value: generated };
  }
  if (secretRow?.value) configureServerHmacKey(secretRow.value);
  const notifCfg = db.prepare("SELECT value FROM app_config WHERE key = ?").get("notification_config");
  if (!notifCfg?.value) {
    setAppConfigJson("notification_config", {
      reminderDaysBefore: [7, 1],
      smsFooter: "ElectraChain Secure Voting",
      emailSignature: "ElectraChain Election Verification Authority",
      autoRetryEnabled: true,
      maxRetries: 3
    });
  }
  seedInitialDataIfEmpty();
  ensureExtendedElectionCatalog();
  seedCandidateHistoryTables(db);
  purgeExpiredRetentionData();
}
function purgeExpiredRetentionData() {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const expiredDocs = db.prepare("SELECT id, private_storage_key FROM identity_documents WHERE retention_expires_at <= ?").all(nowIso);
  let purgedDocs = 0;
  for (const doc of expiredDocs) {
    try {
      const confined = resolveConfinedPath(PRIVATE_DOCS_DIR, doc.private_storage_key);
      if (fs.existsSync(confined)) fs.unlinkSync(confined);
    } catch {
    }
    db.prepare("DELETE FROM identity_documents WHERE id = ?").run(doc.id);
    purgedDocs++;
  }
  const resTemplates = db.prepare("DELETE FROM face_templates WHERE retention_expires_at <= ?").run(nowIso);
  const purgedTemplates = Number(resTemplates.changes || 0);
  if (purgedDocs > 0 || purgedTemplates > 0) {
    db.prepare(`
      INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
      VALUES (?, ?, 'RETENTION_PURGE', 'System Privacy Retention Engine', ?, NULL)
    `).run(
      `audit-${crypto2.randomUUID()}`,
      nowIso,
      `Purged ${purgedDocs} expired identity document(s) and ${purgedTemplates} expired biometric template(s) per 90-day retention policy.`
    );
  }
  return { purgedDocs, purgedTemplates };
}
function ensureExtendedElectionCatalog() {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const upsertConst = db.prepare(`
    INSERT OR IGNORE INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  upsertConst.run("const-ballari", "PC-09-BLR", "Ballari Parliamentary", "Ballari", "Karnataka", "DEMO Karnataka Electoral Roll Seed", "demo", nowIso);
  upsertConst.run("const-indirect-01", "IND-COLLEGE-01", "Indirect Electoral College (MLAs / MPs)", "New Delhi", "India", "Constitution of India Indirect Election Process", "demo", nowIso);
  const startActive = new Date(Date.now() - 2 * 24 * 60 * 60 * 1e3).toISOString();
  const endActive = new Date(Date.now() + 14 * 24 * 60 * 60 * 1e3).toISOString();
  const defaultCandidates = (INITIAL_ELECTIONS[0]?.candidates || []).map((c) => ({
    ...c,
    constituencyId: "const-42",
    approvalStatus: "approved"
  }));
  const insertMissingElec = db.prepare(`
    INSERT OR IGNORE INTO elections (
      id, title, type, description, country, state, district, constituency_id, constituency,
      notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
      candidates_json, results_published, source_type, source_reference, verification_state,
      verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const additionalDirectElections = [
    ["elec-vidhan-sabha", "State Legislative Assembly Elections (Vidhan Sabha) 2026", "State Legislative Assembly (Vidhan Sabha)", "Direct citizen election to the State Legislative Assembly for South Central Assembly segment."],
    ["elec-gram-panchayat", "Gram Panchayat Elections 2026", "Gram Panchayat", "Direct grassroots village ward election under the Panchayati Raj system."],
    ["elec-panchayat-samiti", "Panchayat Samiti Elections (Taluk / Block Panchayat) 2026", "Panchayat Samiti", "Direct intermediate tier rural local body election at the block/taluk level."],
    ["elec-zila-panchayat", "Zila Panchayat Elections (District Panchayat) 2026", "Zila Panchayat", "Direct district-level Panchayati Raj representation election."],
    ["elec-municipal-corp", "Municipal Corporation Elections 2026", "Municipal Corporation", "Direct urban municipal corporation ward election for metropolitan civic governance."],
    ["elec-municipal-council", "Municipal Council Elections 2026", "Municipal Council", "Direct urban municipality ward election for town civic council."],
    ["elec-nagar-panchayat", "Nagar Panchayat Elections 2026", "Nagar Panchayat", "Direct transitional urban area local body ward election."],
    ["elec-assembly-bye", "Legislative Assembly By-Elections 2026", "Legislative Assembly By-Election", "Direct by-election to fill a vacant State Legislative Assembly seat."],
    ["elec-lok-sabha-bye", "Lok Sabha By-Elections 2026", "Lok Sabha By-Election", "Direct parliamentary by-election to fill a vacant Lok Sabha seat."],
    ["elec-municipal-bye", "Municipal By-Elections 2026", "Municipal By-Election", "Direct urban local body by-election for a vacant municipal ward."]
  ];
  for (const [id, title, type, desc] of additionalDirectElections) {
    const cands = defaultCandidates.map((c) => ({ ...c, electionId: id }));
    insertMissingElec.run(
      id,
      title,
      type,
      desc,
      "India",
      "Maharashtra",
      "Mumbai South Central",
      "const-42",
      "South Central Parliamentary",
      nowIso,
      startActive,
      endActive,
      "Asia/Kolkata",
      "active",
      5e3,
      0,
      JSON.stringify(cands),
      0,
      "demo",
      "DEMO \u2014 Academic Prototype Direct Election Catalog",
      "demo",
      "Eligible subject to constituency electoral roll match and 18+ age.",
      nowIso,
      1,
      1,
      "admin-1",
      nowIso
    );
  }
  const ballariElections = [
    ["elec-ballari-lok-sabha", "Ballari Lok Sabha Elections (General Elections) 2026", "National", "Direct citizen parliamentary election for Ballari Parliamentary constituency, Karnataka."],
    ["elec-ballari-vidhan-sabha", "Ballari State Legislative Assembly Elections (Vidhan Sabha) 2026", "State Legislative Assembly (Vidhan Sabha)", "Direct election to the Karnataka State Legislative Assembly for Ballari constituency."],
    ["elec-ballari-gram-panchayat", "Ballari Gram Panchayat Elections 2026", "Gram Panchayat", "Direct grassroots village panchayat election for Ballari district cluster."],
    ["elec-ballari-panchayat-samiti", "Ballari Panchayat Samiti Elections (Taluk / Block Panchayat) 2026", "Panchayat Samiti", "Direct intermediate tier rural local body election for Ballari Taluk Panchayat."],
    ["elec-ballari-zila-panchayat", "Ballari Zila Panchayat Elections (District Panchayat) 2026", "Zila Panchayat", "Direct district-level Panchayati Raj representation election for Ballari Zila Panchayat."],
    ["elec-ballari-municipal-corp", "Ballari Municipal Corporation Elections 2026", "Municipal Corporation", "Direct urban ward election for Ballari City Municipal Corporation."],
    ["elec-ballari-municipal-council", "Ballari Municipal Council Elections 2026", "Municipal Council", "Direct urban municipal council ward election in Ballari district."],
    ["elec-ballari-nagar-panchayat", "Ballari Nagar Panchayat Elections 2026", "Nagar Panchayat", "Direct transitional urban local body election in Ballari district."]
  ];
  for (const [id, title, type, desc] of ballariElections) {
    const cands = defaultCandidates.map((c) => ({
      ...c,
      id: `${id}-${c.id}`,
      electionId: id,
      constituencyId: "const-ballari"
    }));
    insertMissingElec.run(
      id,
      title,
      type,
      desc,
      "India",
      "Karnataka",
      "Ballari",
      "const-ballari",
      "Ballari Parliamentary",
      nowIso,
      startActive,
      endActive,
      "Asia/Kolkata",
      "active",
      4200,
      0,
      JSON.stringify(cands),
      0,
      "demo",
      "DEMO \u2014 Ballari Parliamentary Academic Prototype Catalog",
      "demo",
      "Eligible for verified Ballari Parliamentary voters (18+ age and matching constituency roll).",
      nowIso,
      1,
      1,
      "admin-1",
      nowIso
    );
  }
  const indirectElections = [
    ["elec-indirect-president", "President of India Election", "Presidential Electoral College"],
    ["elec-indirect-vp", "Vice President of India Election", "Parliamentary Electoral College"],
    ["elec-indirect-rajya-sabha", "Rajya Sabha Elections", "Council of States (State MLAs)"]
  ];
  for (const [id, title, type] of indirectElections) {
    insertMissingElec.run(
      id,
      title,
      type,
      "These elections are conducted through indirect electoral processes. Ordinary voters do not directly cast votes in these elections.",
      "India",
      "Delhi",
      "New Delhi",
      "const-indirect-01",
      "Indirect Electoral College (MLAs / MPs)",
      nowIso,
      startActive,
      endActive,
      "Asia/Kolkata",
      "upcoming",
      776,
      0,
      "[]",
      0,
      "indirect_electoral_college",
      "Constitution of India \u2014 Indirect Election",
      "demo",
      "Ordinary citizens do not vote directly in indirect elections.",
      nowIso,
      1,
      1,
      "system",
      nowIso
    );
  }
}
function seedInitialDataIfEmpty() {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const constCount = db.prepare("SELECT COUNT(*) as c FROM constituencies").get();
  if (constCount.c === 0) {
    const insertConst = db.prepare(`
      INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const initialConstituencies = [
      ["const-42", "PC-42-DEMO", "South Central Parliamentary", "Mumbai South Central", "Maharashtra", "DEMO Electoral Roll Seed (Academic Prototype)", "demo", nowIso],
      ["const-18", "AC-18-DEMO", "Metropolitan Sector West", "Mumbai Suburban", "Maharashtra", "DEMO Electoral Roll Seed (Academic Prototype)", "demo", nowIso],
      ["const-univ-01", "UNIV-01-DEMO", "Campus Central Electoral District", "Pune", "Maharashtra", "University Academic Demo Registry", "demo", nowIso],
      ["const-north-09", "MC-09-DEMO", "North Suburban District", "Bengaluru North", "Karnataka", "DEMO Electoral Roll Seed (Academic Prototype)", "demo", nowIso],
      ["const-delhi-04", "PC-04-DEMO", "New Delhi Central", "New Delhi", "Delhi", "DEMO Electoral Roll Seed (Academic Prototype)", "demo", nowIso]
    ];
    for (const row of initialConstituencies) {
      insertConst.run(...row);
    }
  }
  const voterCount = db.prepare("SELECT COUNT(*) as c FROM voters").get();
  if (voterCount.c === 0) {
    const demoPassHash = hashPassword("123456");
    const insertVoter = db.prepare(`
      INSERT INTO voters (
        id, epic_number, voter_id_protected_ref, full_name, gender, email, mobile, dob,
        state, district, constituency_id, constituency, constituency_verified,
        verification_status, is_registered_for_election, has_voted_elections_json,
        registered_at, role, password_hash, failed_login_attempts,
        mobile_verified, mobile_verified_at, email_verified, email_verified_at,
        consent_given, consent_timestamp, document_status, face_enrolled, face_review_status, is_demo_account
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const genderMap = {
      "voter-1": "Male",
      "voter-2": "Female",
      "voter-3": "Male",
      "voter-4": "Female",
      "voter-5": "Male",
      "admin-1": "Prefer not to say"
    };
    for (const v of INITIAL_VOTERS) {
      const isVerified = v.verificationStatus === "verified";
      insertVoter.run(
        v.id,
        v.epicNumber,
        generateProtectedVoterRef(v.epicNumber),
        v.fullName,
        genderMap[v.id] || "Prefer not to say",
        v.email,
        v.mobile,
        v.dob,
        "Maharashtra",
        "Mumbai South Central",
        "const-42",
        v.constituency,
        isVerified ? 1 : 0,
        v.verificationStatus,
        v.isRegisteredForElection ? 1 : 0,
        JSON.stringify(v.hasVotedElections || []),
        v.registeredAt,
        v.role,
        demoPassHash,
        0,
        isVerified ? 1 : 0,
        isVerified ? v.registeredAt : null,
        isVerified ? 1 : 0,
        isVerified ? v.registeredAt : null,
        1,
        v.registeredAt,
        isVerified ? "approved" : "pending_review",
        0,
        "not_started",
        1
      );
    }
  }
  const elecCount = db.prepare("SELECT COUNT(*) as c FROM elections").get();
  if (elecCount.c === 0) {
    const insertElec = db.prepare(`
      INSERT INTO elections (
        id, title, type, description, country, state, district, constituency_id, constituency,
        notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
        candidates_json, results_published, source_type, source_reference, verification_state,
        verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const startActive = new Date(Date.now() - 2 * 24 * 60 * 60 * 1e3).toISOString();
    const endActive1 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1e3).toISOString();
    const endActive2 = new Date(Date.now() + 12 * 24 * 60 * 60 * 1e3).toISOString();
    for (const e of INITIAL_ELECTIONS) {
      const constId = e.id === "elec-1" ? "const-42" : e.id === "elec-2" ? "const-18" : "const-univ-01";
      const normalizedConst = e.id === "elec-1" ? "South Central Parliamentary" : e.id === "elec-2" ? "Metropolitan Sector West" : "Campus Central Electoral District";
      const candidates = e.candidates.map((c) => ({
        ...c,
        constituencyId: constId,
        approvalStatus: "approved"
      }));
      const startD = e.status === "active" ? startActive : e.startDate;
      const endD = e.id === "elec-1" ? endActive1 : e.id === "elec-2" ? endActive2 : e.endDate;
      insertElec.run(
        e.id,
        e.title,
        e.type,
        e.description,
        "India",
        "Maharashtra",
        e.id === "elec-3" ? "Pune" : "Mumbai South Central",
        constId,
        normalizedConst,
        nowIso,
        startD,
        endD,
        "Asia/Kolkata",
        e.status,
        e.totalEligibleVoters,
        e.totalVotesCast,
        JSON.stringify(candidates),
        e.resultsPublished ? 1 : 0,
        "demo",
        "DEMO \u2014 Internal Academic Prototype Seed (Not Official ECI Data)",
        "demo",
        "Seeded internal academic demo election.",
        nowIso,
        1,
        1,
        "admin-1",
        nowIso
      );
    }
  }
  const blockCount = db.prepare("SELECT COUNT(*) as c FROM blocks").get();
  if (blockCount.c === 0) {
    const insertBlock = db.prepare(`
      INSERT INTO blocks (block_number, timestamp, previous_hash, merkle_root, nonce, hash, mined_by, difficulty)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertTx = db.prepare(`
      INSERT INTO ballot_transactions (
        tx_hash, block_number, election_id, candidate_id, ballot_commitment,
        timestamp, receipt_hash, signature, status, is_demo, constituency
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertReceipt = db.prepare(`
      INSERT OR IGNORE INTO receipts (
        receipt_code, receipt_hash, voter_id, election_id, election_title,
        constituency, tx_hash, block_number, status, issued_at, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let prevHash = "0000000000000000000000000000000000000000000000000000000000000000";
    for (const b of INITIAL_BLOCKS) {
      const realMerkle = calculateMerkleRoot2(b.transactions.map((tx) => tx.txHash));
      const realPrev = b.blockNumber === 0 ? b.previousHash : prevHash;
      const realHash = calculateBlockHash2(b.blockNumber, b.timestamp, realPrev, realMerkle, b.nonce);
      prevHash = realHash;
      insertBlock.run(
        b.blockNumber,
        b.timestamp,
        realPrev,
        realMerkle,
        b.nonce,
        realHash,
        b.minedBy,
        b.difficulty
      );
      for (const tx of b.transactions) {
        insertTx.run(
          tx.txHash,
          b.blockNumber,
          tx.electionId,
          tx.candidateId || null,
          `0xcommit_${tx.receiptHash.slice(0, 24)}`,
          tx.timestamp,
          tx.receiptHash,
          tx.signature,
          tx.status,
          1,
          "South Central Parliamentary"
        );
        const code = `VR-${tx.receiptHash.slice(0, 4).toUpperCase()}-${tx.receiptHash.slice(4, 8).toUpperCase()}-${tx.receiptHash.slice(8, 12).toUpperCase()}`;
        insertReceipt.run(
          code,
          tx.receiptHash,
          null,
          tx.electionId,
          "National Parliamentary Lok Sabha Demo Election 2026",
          "South Central Parliamentary",
          tx.txHash,
          b.blockNumber,
          tx.status,
          new Date(tx.timestamp).toISOString(),
          1
        );
      }
    }
  }
  const alertCount = db.prepare("SELECT COUNT(*) as c FROM security_alerts").get();
  if (alertCount.c === 0) {
    const insertAlert = db.prepare(`
      INSERT INTO security_alerts (id, timestamp, severity, type, message, ip_address, resolved)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of INITIAL_ALERTS) {
      insertAlert.run(a.id, a.timestamp, a.severity, a.type, a.message, a.ipAddress, a.resolved ? 1 : 0);
    }
  }
  const auditCount = db.prepare("SELECT COUNT(*) as c FROM audit_logs").get();
  if (auditCount.c === 0) {
    const insertLog = db.prepare(`
      INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const l of INITIAL_AUDIT_LOGS) {
      insertLog.run(l.id, l.timestamp, l.action, l.performedBy, l.details, l.txHash || null);
    }
  }
}
function resetAllDemoData() {
  db.exec(`
    DELETE FROM sessions;
    DELETE FROM otp_challenges;
    DELETE FROM face_verifications;
    DELETE FROM face_templates;
    DELETE FROM identity_documents;
    DELETE FROM notifications;
    DELETE FROM receipts;
    DELETE FROM ballot_transactions;
    DELETE FROM blocks;
    DELETE FROM used_nullifiers;
    DELETE FROM anonymous_ballot_tallies;
    DELETE FROM elections;
    DELETE FROM voters;
    DELETE FROM constituencies;
    DELETE FROM security_alerts;
    DELETE FROM candidate_sources;
    DELETE FROM candidate_attendance_records;
    DELETE FROM candidate_promises;
    DELETE FROM candidate_projects;
    DELETE FROM candidate_election_history;
    DELETE FROM candidate_profiles;
    DELETE FROM political_parties;
    DELETE FROM audit_logs;
  `);
  seedInitialDataIfEmpty();
  ensureExtendedElectionCatalog();
  seedCandidateHistoryTables(db);
}

// server/routes.ts
import express from "express";
import crypto10 from "node:crypto";

// server/providers.ts
import nodemailer from "nodemailer";
import crypto3 from "node:crypto";
function normalizeMobileE164(raw) {
  const cleaned = String(raw || "").replace(/[\s()-]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("+")) return cleaned;
  const digits = cleaned.replace(/\D/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}
function escapeHtmlBasic(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function buildHtmlEmailFromText(text) {
  const escaped = escapeHtmlBasic(text).replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#1d4ed8;text-decoration:underline;font-weight:600;">$1</a>'
  );
  return `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#0f172a;max-width:560px;margin:0 auto;padding:16px;border:1px solid #e2e8f0;border-radius:12px;">
    <h2 style="margin:0 0 12px;font-size:16px;color:#1e3a8a;">ElectraChain Voting System</h2>
    <div style="white-space:pre-wrap;font-size:14px;">${escaped}</div>
    <p style="margin:18px 0 0;font-size:11px;color:#64748b;">Automated system security notification from ElectraChain. Never share your OTP.</p>
  </div>`;
}
function resolveEmailProviderConfig() {
  const customFrom = process.env.EMAIL_FROM?.trim() || process.env.SMTP_FROM?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    return {
      configured: true,
      provider: "Resend Email API",
      mode: "resend",
      apiKey: resendKey,
      from: customFrom || "ElectraChain Voting System <onboarding@resend.dev>"
    };
  }
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    const sender = customFrom || process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim();
    if (!sender) {
      return {
        configured: false,
        provider: "Brevo Email API",
        mode: "none",
        missingReason: "BREVO_API_KEY is set, but EMAIL_FROM is missing. Set EMAIL_FROM in .env (your verified sender address)."
      };
    }
    return { configured: true, provider: "Brevo Email API", mode: "brevo", apiKey: brevoKey, from: sender };
  }
  const sendgridKey = process.env.SENDGRID_API_KEY?.trim();
  if (sendgridKey) {
    const sender = customFrom || process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim();
    if (!sender) {
      return {
        configured: false,
        provider: "SendGrid Email API",
        mode: "none",
        missingReason: "SENDGRID_API_KEY is set, but EMAIL_FROM is missing. Set EMAIL_FROM in .env (your verified sender address)."
      };
    }
    return { configured: true, provider: "SendGrid Email API", mode: "sendgrid", apiKey: sendgridKey, from: sender };
  }
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (gmailUser && gmailPass) {
    return {
      configured: true,
      provider: "Gmail SMTP (App Password)",
      mode: "smtp",
      host: "smtp.gmail.com",
      port: 465,
      user: gmailUser,
      pass: gmailPass,
      from: customFrom || gmailUser
    };
  }
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = customFrom || user;
  if (host && user && pass && from) {
    return { configured: true, provider: "SMTP (Nodemailer)", mode: "smtp", host, port, user, pass, from };
  }
  return {
    configured: false,
    provider: "Email API / SMTP",
    mode: "none",
    missingReason: "Real Email provider is not configured. Set RESEND_API_KEY (or BREVO_API_KEY / SENDGRID_API_KEY + EMAIL_FROM, or GMAIL_USER + GMAIL_APP_PASSWORD / SMTP_HOST + SMTP_USER + SMTP_PASS) in .env."
  };
}
function getProviderStatus() {
  const smsConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER
  );
  const emailCfg = resolveEmailProviderConfig();
  const emailConfigured = emailCfg.configured;
  const officialFeedConfigured = Boolean(
    process.env.OFFICIAL_ELECTION_API_URL && process.env.OFFICIAL_ELECTION_API_KEY
  );
  const officialVoterVerifyConfigured = Boolean(
    process.env.OFFICIAL_VOTER_VERIFY_URL && process.env.OFFICIAL_VOTER_VERIFY_API_KEY
  );
  const adminPasscodeConfigured = Boolean(
    process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
  );
  const claimedRow = db.prepare("SELECT value FROM app_config WHERE key = ?").get("admin_passcode_hash");
  return {
    sms: {
      provider: "Twilio SMS API",
      configured: smsConfigured,
      requiredEnvVars: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"]
    },
    email: {
      provider: emailCfg.provider,
      configured: emailConfigured,
      requiredEnvVars: ["RESEND_API_KEY (or BREVO_API_KEY / SENDGRID_API_KEY)", "EMAIL_FROM", "GMAIL_USER + GMAIL_APP_PASSWORD", "or SMTP_HOST, SMTP_USER, SMTP_PASS"]
    },
    officialElectionFeed: {
      configured: officialFeedConfigured,
      requiredEnvVars: ["OFFICIAL_ELECTION_API_URL", "OFFICIAL_ELECTION_API_KEY"]
    },
    officialVoterVerify: {
      configured: officialVoterVerifyConfigured,
      requiredEnvVars: ["OFFICIAL_VOTER_VERIFY_URL", "OFFICIAL_VOTER_VERIFY_API_KEY"]
    },
    adminPasscodeConfigured,
    adminSetupRequired: !adminPasscodeConfigured && !claimedRow?.value,
    serverTimeIso: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function recordOrUpdateNotification(params) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (params.existingNotificationId) {
    db.prepare(`
      UPDATE notifications
      SET status = ?, provider_message_id = COALESCE(?, provider_message_id),
          failure_code = ?, failure_message = ?, retry_count = retry_count + 1,
          retry_payload_json = CASE WHEN ? IN ('sent', 'delivered', 'failed') THEN NULL ELSE retry_payload_json END,
          updated_at = ?
      WHERE id = ?
    `).run(
      params.status,
      params.providerMessageId || null,
      params.failureCode || null,
      params.failureMessage || null,
      params.status,
      nowIso,
      params.existingNotificationId
    );
    return params.existingNotificationId;
  }
  const id = `notif-${crypto3.randomUUID()}`;
  try {
    db.prepare(`
      INSERT INTO notifications (
        id, voter_id, channel, trigger_type, recipient_masked, subject, summary,
        provider, provider_message_id, status, failure_code, failure_message,
        retry_count, retry_payload_json, dedupe_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      id,
      params.voterId,
      params.channel,
      params.triggerType,
      params.recipientMasked,
      params.subject || null,
      params.summary,
      params.provider,
      params.providerMessageId || null,
      params.status,
      params.failureCode || null,
      params.failureMessage || null,
      params.retryPayloadJson || null,
      params.dedupeKey || null,
      nowIso,
      nowIso
    );
  } catch (err) {
    if (String(err?.message || "").includes("UNIQUE")) {
      const existing = params.dedupeKey ? db.prepare("SELECT id FROM notifications WHERE dedupe_key = ?").get(params.dedupeKey) : void 0;
      return existing?.id || id;
    }
    throw err;
  }
  return id;
}
async function sendRealSms(params) {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  const masked = maskMobile(params.toMobile);
  const retryJson = params.allowRetry && params.triggerType !== "voting_otp" && params.triggerType !== "mobile_verification" ? JSON.stringify({ toMobile: params.toMobile, body: params.body, triggerType: params.triggerType, safeSummary: params.safeSummary }) : null;
  if (!sid || !token || !from) {
    const failureMessage = "Real SMS provider is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in environment variables.";
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: "sms",
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: "Twilio SMS API",
      status: "failed",
      failureCode: "PROVIDER_NOT_CONFIGURED",
      failureMessage,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: false,
      provider: "Twilio SMS API",
      notificationId,
      status: "failed",
      failureCode: "PROVIDER_NOT_CONFIGURED",
      failureMessage
    };
  }
  try {
    const normalizedTo = normalizeMobileE164(params.toMobile);
    const authHeader = Buffer.from(`${sid}:${token}`).toString("base64");
    const form = new URLSearchParams({
      To: normalizedTo,
      From: from,
      Body: params.body
    });
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: form.toString(),
        signal: AbortSignal.timeout(1e4)
      }
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.sid) {
      const failureCode = payload.code ? `TWILIO_${payload.code}` : `HTTP_${response.status}`;
      const failureMessage = payload.message || "SMS provider rejected the message.";
      const status = response.status >= 500 && retryJson ? "retry_scheduled" : "failed";
      const notificationId2 = recordOrUpdateNotification({
        existingNotificationId: params.existingNotificationId,
        voterId: params.voterId,
        channel: "sms",
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: "Twilio SMS API",
        status,
        failureCode,
        failureMessage,
        retryPayloadJson: status === "retry_scheduled" ? retryJson : null,
        dedupeKey: params.dedupeKey
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: "Twilio SMS API",
        notificationId: notificationId2,
        status,
        failureCode,
        failureMessage
      };
    }
    const mappedStatus = payload.status === "delivered" ? "delivered" : payload.status === "queued" ? "queued" : "sent";
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: "sms",
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: "Twilio SMS API",
      providerMessageId: payload.sid,
      status: mappedStatus,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: true,
      providerConfigured: true,
      provider: "Twilio SMS API",
      providerMessageId: payload.sid,
      notificationId,
      status: mappedStatus
    };
  } catch (err) {
    const failureMessage = err instanceof Error ? err.message : "Network error reaching SMS provider";
    const status = retryJson ? "retry_scheduled" : "failed";
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: "sms",
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: "Twilio SMS API",
      status,
      failureCode: "NETWORK_ERROR",
      failureMessage,
      retryPayloadJson: retryJson,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: true,
      provider: "Twilio SMS API",
      notificationId,
      status,
      failureCode: "NETWORK_ERROR",
      failureMessage
    };
  }
}
async function sendRealEmail(params) {
  const cfg = resolveEmailProviderConfig();
  const masked = maskEmail(params.toEmail);
  const retryJson = params.allowRetry && params.triggerType !== "email_verification" && params.triggerType !== "voting_otp" ? JSON.stringify({ toEmail: params.toEmail, subject: params.subject, text: params.text, triggerType: params.triggerType, safeSummary: params.safeSummary }) : null;
  if (!cfg.configured || cfg.mode === "none" || !cfg.from) {
    const failureMessage = cfg.missingReason || "Real Email provider is not configured. Set RESEND_API_KEY (or BREVO_API_KEY / SENDGRID_API_KEY + EMAIL_FROM, or SMTP_* credentials) in .env.";
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: "email",
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: cfg.provider,
      status: "failed",
      failureCode: "PROVIDER_NOT_CONFIGURED",
      failureMessage,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: false,
      provider: cfg.provider,
      notificationId,
      status: "failed",
      failureCode: "PROVIDER_NOT_CONFIGURED",
      failureMessage
    };
  }
  const systemFrom = cfg.from.includes("<") ? cfg.from : `ElectraChain Voting System <${cfg.from}>`;
  const htmlBody = params.html || buildHtmlEmailFromText(params.text);
  try {
    let messageId = "";
    if (cfg.mode === "resend" && cfg.apiKey) {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: systemFrom,
          to: [params.toEmail],
          subject: params.subject,
          text: params.text,
          html: htmlBody
        }),
        signal: AbortSignal.timeout(12e3)
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.id) {
        throw new Error(json.message || `Resend API rejected delivery (HTTP ${resp.status})`);
      }
      messageId = json.id;
    } else if (cfg.mode === "brevo" && cfg.apiKey) {
      const pureEmail = cfg.from.match(/<([^>]+)>/)?.[1] || cfg.from;
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": cfg.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          sender: { name: "ElectraChain Voting System", email: pureEmail },
          to: [{ email: params.toEmail }],
          subject: params.subject,
          textContent: params.text,
          htmlContent: htmlBody
        }),
        signal: AbortSignal.timeout(12e3)
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json.message || `Brevo API rejected delivery (HTTP ${resp.status})`);
      }
      messageId = json.messageId || `brevo-${Date.now()}`;
    } else if (cfg.mode === "sendgrid" && cfg.apiKey) {
      const pureEmail = cfg.from.match(/<([^>]+)>/)?.[1] || cfg.from;
      const resp = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.toEmail }] }],
          from: { email: pureEmail, name: "ElectraChain Voting System" },
          subject: params.subject,
          content: [
            { type: "text/plain", value: params.text },
            { type: "text/html", value: htmlBody }
          ]
        }),
        signal: AbortSignal.timeout(12e3)
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        throw new Error(errText || `SendGrid API rejected delivery (HTTP ${resp.status})`);
      }
      messageId = resp.headers.get("x-message-id") || `sg-${Date.now()}`;
    } else {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port || 587,
        secure: (cfg.port || 587) === 465,
        auth: { user: cfg.user, pass: cfg.pass }
      });
      const info = await transporter.sendMail({
        from: systemFrom,
        to: params.toEmail,
        subject: params.subject,
        text: params.text,
        html: htmlBody
      });
      messageId = info.messageId;
    }
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: "email",
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: cfg.provider,
      providerMessageId: messageId,
      status: "sent",
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: true,
      providerConfigured: true,
      provider: cfg.provider,
      providerMessageId: messageId,
      notificationId,
      status: "sent"
    };
  } catch (err) {
    const failureMessage = err instanceof Error ? err.message : "Email delivery failed";
    const status = retryJson ? "retry_scheduled" : "failed";
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: "email",
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: cfg.provider,
      status,
      failureCode: "EMAIL_DELIVERY_ERROR",
      failureMessage,
      retryPayloadJson: retryJson,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: true,
      provider: cfg.provider,
      notificationId,
      status,
      failureCode: "EMAIL_DELIVERY_ERROR",
      failureMessage
    };
  }
}
async function fetchOfficialElectionFeed() {
  const url = process.env.OFFICIAL_ELECTION_API_URL?.trim();
  const apiKey = process.env.OFFICIAL_ELECTION_API_KEY?.trim();
  if (!url || !apiKey) {
    return {
      ok: false,
      configured: false,
      errorMessage: "Official election data feed is not configured. Set OFFICIAL_ELECTION_API_URL and OFFICIAL_ELECTION_API_KEY, or use authorized administrator import/creation."
    };
  }
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(1e4)
    });
    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        errorMessage: `Official election feed returned HTTP ${response.status}. Existing verified records preserved without inventing data.`
      };
    }
    const payload = await response.json().catch(() => null);
    const records = Array.isArray(payload) ? payload : Array.isArray(payload?.elections) ? payload.elections : null;
    if (!records) {
      return {
        ok: false,
        configured: true,
        errorMessage: "Official election feed response did not contain a valid elections array."
      };
    }
    return { ok: true, configured: true, elections: records };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      errorMessage: err instanceof Error ? err.message : "Unable to reach official election data feed."
    };
  }
}
async function verifyVoterAgainstOfficialService(params) {
  const url = process.env.OFFICIAL_VOTER_VERIFY_URL?.trim();
  const apiKey = process.env.OFFICIAL_VOTER_VERIFY_API_KEY?.trim();
  if (!url || !apiKey) {
    return {
      configured: false,
      verified: false,
      pendingManualReview: true,
      reason: "No official electoral verification integration configured. Marked pending for Verification Officer review."
    };
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(8e3)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        configured: true,
        verified: false,
        pendingManualReview: true,
        reason: data?.message || `Official voter verification service returned HTTP ${response.status}; marked pending manual review.`
      };
    }
    return {
      configured: true,
      verified: Boolean(data?.verified),
      pendingManualReview: !data?.verified,
      constituencyCode: data?.constituencyCode,
      reason: data?.reason || (data?.verified ? "Verified by authorized electoral verification service." : "Record could not be confirmed automatically; flagged for officer review.")
    };
  } catch (err) {
    return {
      configured: true,
      verified: false,
      pendingManualReview: true,
      reason: err instanceof Error ? err.message : "Official voter verification service unavailable; marked pending manual review."
    };
  }
}

// server/routes/helpers.ts
import crypto4 from "node:crypto";
function formatVoterRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    epicNumber: row.epic_number,
    fullName: row.full_name,
    gender: row.gender || "Prefer not to say",
    email: row.email,
    mobile: row.mobile,
    dob: row.dob,
    state: row.state || "",
    district: row.district || "",
    constituencyId: row.constituency_id || "",
    constituency: row.constituency,
    constituencyVerified: Boolean(row.constituency_verified),
    verificationStatus: row.verification_status,
    isRegisteredForElection: Boolean(row.is_registered_for_election),
    hasVotedElections: JSON.parse(row.has_voted_elections_json || "[]"),
    registeredAt: row.registered_at,
    role: row.role,
    failedLoginAttempts: Number(row.failed_login_attempts || 0),
    lockedUntil: row.locked_until || void 0,
    mobileVerified: Boolean(row.mobile_verified),
    mobileVerifiedAt: row.mobile_verified_at || void 0,
    emailVerified: Boolean(row.email_verified),
    emailVerifiedAt: row.email_verified_at || void 0,
    consentGiven: Boolean(row.consent_given),
    consentTimestamp: row.consent_timestamp || void 0,
    documentId: row.document_id || void 0,
    documentStatus: row.document_status || "not_submitted",
    ocrExtractedEpic: row.ocr_extracted_epic || void 0,
    ocrExtractedName: row.ocr_extracted_name || void 0,
    ocrDiscrepancies: JSON.parse(row.ocr_discrepancies_json || "[]"),
    faceEnrolled: Boolean(row.face_enrolled),
    faceReviewStatus: row.face_review_status || "not_started",
    smsNotificationsEnabled: row.sms_notifications_enabled === void 0 ? true : Boolean(row.sms_notifications_enabled),
    emailNotificationsEnabled: row.email_notifications_enabled === void 0 ? true : Boolean(row.email_notifications_enabled),
    isDemoAccount: Boolean(row.is_demo_account)
  };
}
function formatElectionRow(row) {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    description: row.description,
    country: row.country || "India",
    state: row.state,
    district: row.district,
    constituencyId: row.constituency_id,
    constituency: row.constituency,
    notificationDate: row.notification_date || void 0,
    startDate: row.start_date,
    endDate: row.end_date,
    timezone: row.timezone || "Asia/Kolkata",
    status: row.status,
    totalEligibleVoters: Number(row.total_eligible_voters || 0),
    totalVotesCast: Number(row.total_votes_cast || 0),
    candidates: JSON.parse(row.candidates_json || "[]"),
    resultsPublished: Boolean(row.results_published),
    sourceType: row.source_type || "demo",
    sourceReference: row.source_reference || "DEMO",
    verificationState: row.verification_state || "demo",
    verificationNote: row.verification_note || void 0,
    lastSyncedAt: row.last_synced_at,
    isDemo: Boolean(row.is_demo),
    maxSelections: Number(row.max_selections || 1),
    createdBy: row.created_by,
    updatedAt: row.updated_at
  };
}
function getBlocksWithTransactions() {
  const blockRows = db.prepare("SELECT * FROM blocks ORDER BY block_number ASC").all();
  const txStmt = db.prepare("SELECT * FROM ballot_transactions WHERE block_number = ? ORDER BY timestamp ASC");
  return blockRows.map((b) => {
    const txs = txStmt.all(b.block_number).map((t) => ({
      txHash: t.tx_hash,
      electionId: t.election_id,
      ...t.candidate_id ? { candidateId: t.candidate_id } : {},
      ballotCommitment: t.ballot_commitment || void 0,
      timestamp: Number(t.timestamp),
      blockNumber: Number(t.block_number),
      receiptHash: t.receipt_hash,
      signature: t.signature,
      status: t.status,
      isDemo: Boolean(t.is_demo),
      constituency: t.constituency || void 0
    }));
    return {
      blockNumber: Number(b.block_number),
      timestamp: Number(b.timestamp),
      transactions: txs,
      previousHash: b.previous_hash,
      merkleRoot: b.merkle_root,
      nonce: Number(b.nonce),
      hash: b.hash,
      minedBy: b.mined_by,
      difficulty: Number(b.difficulty)
    };
  });
}
function checkBlockchainIntegrity() {
  const blocks = getBlocksWithTransactions();
  for (let i = 1; i < blocks.length; i++) {
    const prev = blocks[i - 1];
    const curr = blocks[i];
    if (curr.previousHash !== prev.hash) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} previousHash mismatch! Expected "${prev.hash.slice(0, 12)}...", got "${curr.previousHash.slice(0, 12)}..."`
      };
    }
    const calculatedMerkle = calculateMerkleRoot2(curr.transactions.map((t) => t.txHash));
    if (curr.merkleRoot !== calculatedMerkle) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} Merkle root mismatch! Transactions were modified.`
      };
    }
    const calculatedHash = calculateBlockHash2(
      curr.blockNumber,
      curr.timestamp,
      curr.previousHash,
      curr.merkleRoot,
      curr.nonce
    );
    if (curr.hash !== calculatedHash) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} hash mismatch! Calculated hash does not match stored block header.`
      };
    }
  }
  return { isValid: true, tamperedBlockIndex: null, errorReason: null };
}
function addAuditLog(action, performedBy, details, txHash) {
  db.prepare(`
    INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(`audit-${crypto4.randomUUID()}`, (/* @__PURE__ */ new Date()).toISOString(), action, performedBy, details, txHash || null);
}
function addSecurityAlert(severity, type, message, ipAddress) {
  db.prepare(`
    INSERT INTO security_alerts (id, timestamp, severity, type, message, ip_address, resolved)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run(`alert-${crypto4.randomUUID()}`, (/* @__PURE__ */ new Date()).toISOString(), severity, type, message, ipAddress);
}
function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) return fwd.split(",")[0].trim();
  return req.socket.remoteAddress || "127.0.0.1";
}
function getAppBaseUrl(req) {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== "MY_APP_URL") {
    return configured.replace(/\/+$/, "");
  }
  const proto = req.protocol || "http";
  const host = req.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}
function attachOptionalAuth(req, _res, next) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const session = db.prepare("SELECT * FROM sessions WHERE token = ? AND expires_at > ?").get(token, Date.now());
      if (session) {
        const voter = db.prepare("SELECT * FROM voters WHERE id = ?").get(session.voter_id);
        if (voter) {
          req.auth = {
            token,
            voterId: voter.id,
            role: voter.role,
            voter
          };
        }
      }
    }
  }
  next();
}
function requireAuth(req, res, next) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: "Authentication required. Please log in." });
    return;
  }
  next();
}
function requireOfficerOrAdmin(req, res, next) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }
  const allowed = ["admin", "verification_officer", "system_admin"];
  if (!allowed.includes(req.auth.role)) {
    res.status(403).json({ success: false, message: "Role-based access denied: Election Officer or Admin role required." });
    return;
  }
  next();
}
function requireElectionOrSysAdmin(req, res, next) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }
  if (!["admin", "system_admin"].includes(req.auth.role)) {
    res.status(403).json({ success: false, message: "Role-based access denied: Election Administrator or System Administrator role required." });
    return;
  }
  next();
}
function normalizeConstituencyName(name) {
  return String(name || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "").trim();
}
function evaluateEligibility(voter, election, sessionToken) {
  const reasons = [];
  const now = Date.now();
  const startMs = new Date(election.start_date).getTime();
  const isIndirect = election.source_type === "indirect_electoral_college" || election.constituency_id === "const-indirect-01" || /\b(president of india|vice president of india|rajya sabha)\b/i.test(String(election.title || ""));
  if (isIndirect) {
    reasons.push("These elections are conducted through indirect electoral processes. Ordinary voters do not directly cast votes in these elections.");
  }
  const endMs = new Date(election.end_date).getTime();
  const verificationOk = voter.verification_status === "verified" && Boolean(voter.is_registered_for_election);
  if (!verificationOk) {
    reasons.push(`Account verification status is "${voter.verification_status}". Officer verification is required before voting.`);
  }
  if (!voter.constituency_verified && !voter.is_demo_account) {
    reasons.push("Constituency assignment is pending verification by an authorized officer or roll service.");
  }
  const isElectionVerified = election.verification_state === "verified" || Boolean(election.is_demo) && election.verification_state === "demo";
  if (!isElectionVerified) {
    reasons.push("Election record is unverified or pending official verification.");
  }
  const statusActive = election.status === "active";
  if (!statusActive) {
    reasons.push(`Election status is "${election.status}" (voting requires "active" status).`);
  }
  const withinWindow = !Number.isNaN(startMs) && !Number.isNaN(endMs) && now >= startMs && now <= endMs;
  if (!withinWindow) {
    reasons.push("Current server time is outside the configured election voting window.");
  }
  const constituencyMatch = voter.constituency_id && election.constituency_id && voter.constituency_id === election.constituency_id || normalizeConstituencyName(voter.constituency || "") === normalizeConstituencyName(election.constituency || "");
  if (!constituencyMatch) {
    reasons.push(
      `Constituency mismatch: Your registered constituency (${voter.constituency}) does not match this election (${election.constituency}).`
    );
  }
  const nullifier = generateNullifierHash(voter.epic_number, election.id);
  const spent = db.prepare("SELECT 1 FROM used_nullifiers WHERE election_id = ? AND nullifier_hash = ?").get(election.id, nullifier);
  const votedList = JSON.parse(voter.has_voted_elections_json || "[]");
  const alreadyVoted = Boolean(spent) || votedList.includes(election.id);
  if (alreadyVoted) {
    reasons.push("Duplicate ballot blocked: A ballot has already been accepted for your nullifier in this election.");
  }
  const latestFace = db.prepare(
    `SELECT * FROM face_verifications
       WHERE voter_id = ? AND (election_id = ? OR purpose = 'manual_review_request') AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
  ).get(voter.id, election.id);
  const sessionMatches = !sessionToken || !latestFace?.session_token || latestFace.session_token === sessionToken;
  const latestManualApproved = voter.face_review_status === "manual_approved" ? db.prepare(
    `SELECT id FROM face_verifications
             WHERE voter_id = ? AND review_decision = 'approved' AND consumed_at IS NULL
               AND (election_id = ? OR election_id IS NULL OR purpose IN ('manual_review_request', 'enrollment'))
             ORDER BY reviewed_at DESC, created_at DESC LIMIT 1`
  ).get(voter.id, election.id) : void 0;
  const facePassedRecently = Boolean(
    latestFace && sessionMatches && latestFace.outcome === "passed" && Date.now() - new Date(latestFace.created_at).getTime() < 15 * 60 * 1e3
  ) || Boolean(latestManualApproved);
  return {
    eligible: reasons.length === 0,
    reasons,
    constituencyMatch,
    withinWindow,
    alreadyVoted,
    verificationOk,
    mobileVerified: Boolean(voter.mobile_verified),
    emailVerified: Boolean(voter.email_verified),
    faceEnrolled: Boolean(voter.face_enrolled),
    facePassedRecently,
    isDemoElection: Boolean(election.is_demo),
    isDemoAccount: Boolean(voter.is_demo_account)
  };
}

// server/routes/documentRoutes.ts
import crypto5 from "node:crypto";
import fs2 from "node:fs";
import path4 from "node:path";
import multer from "multer";

// server/ocr.ts
import { GoogleGenAI } from "@google/genai";
import os2 from "node:os";
import path3 from "node:path";
import { createRequire } from "node:module";

// src/utils/voterIdParser.ts
var INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Puducherry",
  "Chandigarh"
];
var MONTHS = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12"
};
function fixOcrDigitLookalikes(rawTail) {
  return rawTail.replace(/[OoQq]/g, "0").replace(/[Il|]/g, "1").replace(/[Ss]/g, "5").replace(/[Zz]/g, "2").replace(/B/g, "8");
}
function extractEpicFromText(raw) {
  const upper = String(raw || "").toUpperCase();
  if (!upper) return "";
  const slashMatch = upper.match(/[A-Z]{2}\s*\/\s*\d{2}\s*\/\s*\d{3}\s*\/\s*\d{6,7}/);
  if (slashMatch) {
    return slashMatch[0].replace(/\s+/g, "");
  }
  const splitDigitsMatch = upper.matchAll(/\b([A-Z]{2,3})[\s\-:/]*(\d{3,4})\s*(\d{3,4})\b/g);
  for (const m of splitDigitsMatch) {
    const digits = `${m[2]}${m[3]}`;
    if (digits.length >= 7 && digits.length <= 8 && !/^(\d)\1+$/.test(digits)) {
      return `${m[1]}${digits}`;
    }
  }
  const fuzzyTokens = upper.matchAll(/\b([A-Z]{3})[\s\-]*([A-Z0-9|]{7})\b/g);
  for (const m of fuzzyTokens) {
    const digitCount = (m[2].match(/\d/g) || []).length;
    if (digitCount < 4) continue;
    const repaired = fixOcrDigitLookalikes(m[2]);
    if (/^\d{7}$/.test(repaired) && !/^(\d)\1+$/.test(repaired)) {
      return `${m[1]}${repaired}`;
    }
  }
  return "";
}
function parseDateToken(snippet) {
  const clean = String(snippet || "");
  const ymd = clean.match(/\b(19\d{2}|20[0-2]\d)\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\b/);
  if (ymd) {
    const y = Number(ymd[1]), m = Number(ymd[2]), d = Number(ymd[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const dmy = clean.match(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(19\d{2}|20[0-2]\d)\b/);
  if (dmy) {
    const day = Number(dmy[1]), month = Number(dmy[2]), year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const named = clean.match(/\b(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s\-,]+(19\d{2}|20[0-2]\d)\b/);
  if (named) {
    const day = Number(named[1]);
    const month = MONTHS[named[2].toLowerCase()];
    const year = Number(named[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${month}-${String(day).padStart(2, "0")}`;
    }
  }
  return "";
}
function extractDobFromText(raw) {
  const lines = String(raw || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const skipLine = (line) => /age\s*as\s*on|\bas\s*on\b|download|issue|printed/i.test(line);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (skipLine(line)) continue;
    if (/date\s*of\s*birth|\bdob\b|birth/i.test(line)) {
      const sameLine = parseDateToken(line);
      if (sameLine) return sameLine;
      if (lines[i + 1] && !skipLine(lines[i + 1])) {
        const nextLine = parseDateToken(lines[i + 1]);
        if (nextLine) return nextLine;
      }
    }
  }
  const maxAllowedYear = (/* @__PURE__ */ new Date()).getUTCFullYear() - 10;
  for (const line of lines) {
    if (skipLine(line)) continue;
    const parsed = parseDateToken(line);
    if (parsed && Number(parsed.slice(0, 4)) <= maxAllowedYear) {
      return parsed;
    }
  }
  return "";
}
var RELATION_KEYWORD_RE = /(?:\b(?:father|fath[eo]r|fatner|husband|husb[ae]nd|mother|moth[eo]r|guardian|relation)['’]?s?\b|\b(?:s\s*\/\s*o|w\s*\/\s*o|d\s*\/\s*o|c\s*\/\s*o)\b|\b(?:son|wife|daughter|care)\s+of\b|पिता|पति|माता)/i;
function cleanExtractedNameCandidate(candidate) {
  return String(candidate || "").replace(/\s+(?:Father|Fath[eo]r|Husband|Husb[ae]nd|Mother|Guardian|Relation|S\s*\/\s*O|W\s*\/\s*O|D\s*\/\s*O|C\s*\/\s*O|Son\s+of|Wife\s+of|Daughter\s+of|Age|Gender|Sex|DOB|Date\s+of\s+Birth|Male|Female).*$/i, "").replace(/[^A-Za-z\s.'-]/g, " ").replace(/\s+/g, " ").trim();
}
function extractNameFromText(raw) {
  const lines = String(raw || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const relationNames = /* @__PURE__ */ new Set();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (RELATION_KEYWORD_RE.test(line)) {
      const relAfterLabel = line.replace(/^.*?(?:father|fath[eo]r|fatner|husband|husb[ae]nd|mother|moth[eo]r|guardian|relation)['’]?s?(?:\s*n[aeo]r?me)?\s*[:\-;.]*\s*/i, "");
      const relClean = cleanExtractedNameCandidate(relAfterLabel);
      if (relClean.length >= 3 && !/\belector\b/i.test(line)) {
        relationNames.add(relClean.toLowerCase());
      }
      if (/[:\-;.]?\s*$/.test(line) && lines[i + 1]) {
        const nextRelClean = cleanExtractedNameCandidate(lines[i + 1]);
        if (nextRelClean.length >= 3) relationNames.add(nextRelClean.toLowerCase());
      }
    }
  }
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (RELATION_KEYWORD_RE.test(line)) {
      const relIdx = line.search(RELATION_KEYWORD_RE);
      const beforeRel = relIdx > 0 ? line.slice(0, relIdx).trim() : "";
      if (/(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|Full\s*N[ae]me|\bN[aeo]r?me)/i.test(beforeRel)) {
        line = beforeRel;
      } else {
        continue;
      }
    }
    if (i > 0 && RELATION_KEYWORD_RE.test(lines[i - 1]) && !/(?:N[aeo]r?me|Elector|Voter)/i.test(line)) {
      continue;
    }
    const colonMatch = line.match(
      /(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|Full\s*N[ae]me|\bN[aeo]r?me)\s*[:\-;.]+\s*([A-Za-z][A-Za-z\s.'-]{2,48})/i
    );
    if (colonMatch && colonMatch[1]) {
      const cleaned = cleanExtractedNameCandidate(colonMatch[1]);
      if (cleaned.length >= 3 && !relationNames.has(cleaned.toLowerCase())) return cleaned;
    }
    const spaceMatch = line.match(
      /(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|\/\s*N[aeo]r?me)\s+([A-Za-z][A-Za-z\s.'-]{2,48})/i
    ) || line.match(/\bName\s{2,}([A-Za-z][A-Za-z\s.'-]{2,48})/i) || line.match(/\bName\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){1,3})/);
    if (spaceMatch && spaceMatch[1]) {
      const cleaned = cleanExtractedNameCandidate(spaceMatch[1]);
      if (cleaned.length >= 3 && !relationNames.has(cleaned.toLowerCase())) return cleaned;
    }
    if (/(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|\/\s*N[aeo]r?me|\bName)\s*[:\-;.]?\s*$/i.test(line) && lines[i + 1]) {
      if (!RELATION_KEYWORD_RE.test(lines[i + 1])) {
        const nextCand = cleanExtractedNameCandidate(lines[i + 1]);
        if (nextCand.length >= 3 && !relationNames.has(nextCand.toLowerCase()) && !/^(?:male|female|dob|date|gender|sex|father|husband|mother|epic)$/i.test(nextCand)) {
          return nextCand;
        }
      }
    }
  }
  return "";
}
function extractGenderFromText(raw) {
  const lines = String(raw || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const text = lines.join("\n");
  const lower = text.toLowerCase();
  if (/\bthird\s*gender\b|\btransgender\b/.test(lower)) return "Other";
  if (/\bfema[l1i]e\b|(?:sex|gender)\s*[:\-;\/]\s*f\b|\bmahila\b/i.test(text)) return "Female";
  if (/\bma[l1i]e\b|(?:sex|gender)\s*[:\-;\/]\s*m\b|\bpurush\b/i.test(text)) return "Male";
  for (let i = 0; i < lines.length - 1; i++) {
    if (/\b(?:gender|sex)\b/i.test(lines[i])) {
      const next = lines[i + 1].trim().toLowerCase();
      if (/^f(?:ema[l1i]e)?\b/.test(next)) return "Female";
      if (/^m(?:a[l1i]e)?\b/.test(next)) return "Male";
      if (/^other|^third/.test(next)) return "Other";
    }
  }
  return "";
}
function extractConstituencyOrState(raw) {
  let state = "";
  let district = "";
  let constituency = "";
  const text = String(raw || "");
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const cMatch = line.match(/(?:Assembly|Parliamentary)?\s*Constituency(?:\s*No\.?\s*(?:and|&)?\s*Name)?\s*[:\-]\s*(.+)/i);
    if (cMatch && cMatch[1] && !constituency) {
      constituency = cMatch[1].trim().replace(/^\d+\s*[-\s]+/, "").slice(0, 80);
    }
    const sMatch = line.match(/\bState\s*[:\-]\s*([A-Za-z\s]{2,40})/i);
    if (sMatch && sMatch[1] && !state) {
      state = sMatch[1].replace(/\s+(?:Download|Date|District|Pin|Constituency|Assembly|EPIC).*$/i, "").trim();
    }
    const dMatch = line.match(/\bDistrict\s*[:\-]\s*([A-Za-z\s]{2,40})/i);
    if (dMatch && dMatch[1] && !district) {
      district = dMatch[1].replace(/\s+(?:Download|Date|State|Pin|Constituency|Assembly|EPIC).*$/i, "").trim();
    }
  }
  if (!state) {
    const lowerText = text.toLowerCase();
    const foundState = INDIAN_STATES.find((st) => new RegExp(`\\b${st.toLowerCase()}\\b`).test(lowerText));
    if (foundState) state = foundState;
  }
  return { state, district, constituency };
}
function parseAndClassifyVoterCardText(rawText) {
  const text = String(rawText || "").trim();
  const lower = text.toLowerCase();
  const epicNumber = extractEpicFromText(text);
  const fullName = extractNameFromText(text);
  const dob = extractDobFromText(text);
  const gender = extractGenderFromText(text);
  const loc = extractConstituencyOrState(text);
  const hasOfficialEciHeader = /election\s*commission|elector'?s?\s*photo\s*identity|elector\s*photo\s*identity|photo\s*identity\s*card|electoral\s*registration|\be-?epic\b|nvsp|voters\.eci|निर्वाचन\s*आयोग|मतदाता\s*पहचान/i.test(
    lower
  );
  const hasGenericIdentityCard = /\bidentity\s*card\b/i.test(lower);
  const voterFieldSignals = [
    Boolean(fullName) || /elector'?s?\s*n[ae]me|\bn[aeo]r?me\s*[:\-]/i.test(lower),
    /father'?s?\s*name|husband'?s?\s*name|mother'?s?\s*name/i.test(lower),
    Boolean(dob) || /date\s*of\s*birth|\bdob\b|\bage\s*as\s*on|\bage\s*[:\-]/i.test(lower),
    Boolean(gender) || /\bgender\b|\bsex\b|\bmale\b|\bfemale\b/i.test(lower),
    Boolean(loc.constituency) || /assembly\s*constituency|parliamentary\s*constituency|constituency\s*[:\-]|polling\s*station|part\s*no|download\s*date/i.test(lower)
  ].filter(Boolean).length;
  const hasConflictingNonVoterDoc = /unique\s*identification|\baadhaar\b|\buidai\b|mera\s*aadhaar|\bvid\s*:|income\s*tax|permanent\s*account\s*number|\bpan\s*card\b|driving\s*licen[cs]e|transport\s*department|republic\s*of\s*india.*passport|student\s*id|school\s*id|university\s*id|employee\s*id|tax\s*invoice|bank\s*statement|boarding\s*pass|ocr\s*extraction|private\s*off-chain\s*storage|click\s*to\s*upload/i.test(
    lower
  );
  let isVoterIdCard = false;
  if (hasConflictingNonVoterDoc && !hasOfficialEciHeader) {
    isVoterIdCard = false;
  } else if (hasOfficialEciHeader && (Boolean(epicNumber) || voterFieldSignals >= 2)) {
    isVoterIdCard = true;
  } else if (Boolean(epicNumber) && (voterFieldSignals >= 1 || hasGenericIdentityCard)) {
    isVoterIdCard = true;
  } else if (hasGenericIdentityCard && voterFieldSignals >= 2 && !hasConflictingNonVoterDoc) {
    isVoterIdCard = true;
  }
  return {
    isVoterIdCard,
    epicNumber,
    fullName,
    dob,
    gender,
    state: loc.state,
    district: loc.district,
    constituency: loc.constituency
  };
}

// server/ocr.ts
var require2 = createRequire(import.meta.url);
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
function normalizeExtractedEpic(raw) {
  return extractEpicFromText(raw);
}
function normalizeDob(raw) {
  const cleaned = String(raw || "").trim();
  if (!cleaned) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  return extractDobFromText(cleaned);
}
function normalizeGender(raw) {
  const g = extractGenderFromText(raw);
  if (g === "Male" || g === "Female" || g === "Other") return g;
  return "";
}
function buildSummary(d) {
  const parts = [];
  if (d.epicNumber) parts.push(`EPIC: ${d.epicNumber}`);
  if (d.fullName) parts.push(`Name: ${d.fullName}`);
  if (d.dob) parts.push(`DOB: ${d.dob}`);
  if (d.gender) parts.push(`Gender: ${d.gender}`);
  if (d.constituency) parts.push(`Constituency: ${d.constituency}`);
  return parts.length > 0 ? parts.join(" \u2022 ") : "Voter ID Verified Successfully!";
}
function hasDecodableImageDimensions(buffer, mimeType) {
  if (buffer.length < 256) return false;
  if (mimeType === "image/png") {
    return buffer.length >= 24 && buffer.toString("ascii", 12, 16) === "IHDR";
  }
  return mimeType === "image/jpeg" || mimeType === "image/jpg" || mimeType === "image/webp";
}
function mergeParsed(base, next) {
  return {
    isVoterIdCard: base.isVoterIdCard || next.isVoterIdCard,
    epicNumber: base.epicNumber || next.epicNumber,
    fullName: base.fullName || next.fullName,
    dob: base.dob || next.dob,
    gender: base.gender || next.gender,
    state: base.state || next.state,
    district: base.district || next.district,
    constituency: base.constituency || next.constituency
  };
}
async function extractVoterIdLocalWithTesseract(params) {
  if (!hasDecodableImageDimensions(params.buffer, params.mimeType)) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: "Server vision scan unavailable or image payload could not be decoded."
    };
  }
  let worker = null;
  try {
    const Tesseract = require2("tesseract.js");
    worker = await Tesseract.createWorker("eng", 1, { cachePath: path3.join(os2.tmpdir(), "electrachain-tess-cache") });
    const rAuto = await worker.recognize(params.buffer);
    const textAuto = String(rAuto?.data?.text || "").trim();
    const confAuto = Number(rAuto?.data?.confidence ?? 0);
    let bestText = textAuto;
    let maxConf = confAuto;
    let merged = parseAndClassifyVoterCardText(textAuto);
    if (!merged.isVoterIdCard || !merged.epicNumber || !merged.fullName || !merged.dob || !merged.gender) {
      for (const psmMode of [Tesseract.PSM.SINGLE_BLOCK, Tesseract.PSM.SPARSE_TEXT]) {
        await worker.setParameters({ tessedit_pageseg_mode: psmMode });
        const rExtra = await worker.recognize(params.buffer);
        const extraText = String(rExtra?.data?.text || "").trim();
        const extraConf = Number(rExtra?.data?.confidence ?? 0);
        if (extraText.length > bestText.length) bestText = extraText;
        if (extraConf > maxConf) maxConf = extraConf;
        if (extraText) {
          merged = mergeParsed(merged, parseAndClassifyVoterCardText(extraText));
        }
        if (merged.isVoterIdCard && merged.epicNumber && merged.fullName && merged.dob && merged.gender) {
          break;
        }
      }
      if (!merged.isVoterIdCard && bestText) {
        merged = mergeParsed(merged, parseAndClassifyVoterCardText(`${textAuto}
${bestText}`));
      }
    }
    await worker.terminate();
    worker = null;
    if (!bestText || bestText.length < 15 && maxConf < 15) {
      return {
        ok: true,
        providerAvailable: false,
        ocrEngine: "tesseract_server",
        unreadableImage: true,
        data: {
          isVoterIdCard: false,
          epicNumber: "",
          fullName: "",
          dob: "",
          gender: "",
          state: "",
          district: "",
          constituency: "",
          readableSummary: ""
        }
      };
    }
    const gender = merged.gender === "Male" || merged.gender === "Female" || merged.gender === "Other" ? merged.gender : "";
    return {
      ok: true,
      providerAvailable: false,
      ocrEngine: "tesseract_server",
      data: {
        isVoterIdCard: merged.isVoterIdCard,
        epicNumber: merged.epicNumber,
        fullName: merged.fullName,
        dob: merged.dob,
        gender,
        state: merged.state,
        district: merged.district,
        constituency: merged.constituency,
        readableSummary: merged.isVoterIdCard ? buildSummary({ ...merged, gender }) : ""
      }
    };
  } catch (err) {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
      }
    }
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: err?.message || "Local server OCR could not inspect image."
    };
  }
}
async function extractVoterIdWithGemini(params) {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      providerAvailable: false,
      errorMessage: "GEMINI_API_KEY is not configured on the server."
    };
  }
  const normalizedMime = params.mimeType === "image/jpg" ? "image/jpeg" : params.mimeType;
  const isPdf = normalizedMime === "application/pdf";
  const base64Data = params.buffer.toString("base64");
  const prompt = [
    "Extract all visible voter identity details from this uploaded Voter ID card image or document (including Indian Election Commission EPIC cards in English or regional languages).",
    "Carefully read the EPIC / Voter ID number printed on the card (typically 3 uppercase letters followed by 7 digits like ABC1234567, or legacy format XX/00/000/000000). Ignore any spaces between letters and digits.",
    "CRITICAL: Extract ONLY the Elector / Cardholder own Name into fullName. NEVER put Father's Name, Husband's Name, Mother's Name, Guardian's Name, or S/O / W/O / D/O (\u092A\u093F\u0924\u093E / \u092A\u0924\u093F \u0915\u093E \u0928\u093E\u092E) into fullName. If the cardholder own name is unclear or only a relation name is readable, leave fullName empty.",
    "Extract Date of Birth in YYYY-MM-DD format only if exact date is printed (leave empty if only age/year appears), Gender (Male, Female, or Other), and any State, District, or Constituency name visible.",
    "Set isVoterIdCard to false if the image is a random photo, selfie, scenery, Aadhaar card, PAN card, driving licence, passport, or unrelated document."
  ].join(" ");
  try {
    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: [
        isPdf ? { type: "document", mime_type: "application/pdf", data: base64Data } : { type: "image", mime_type: normalizedMime, data: base64Data },
        { type: "text", text: prompt }
      ],
      system_instruction: "You are an accurate optical document parser for citizen Voter ID / EPIC cards. Return only clean structured JSON matching the schema.",
      generation_config: { thinking_level: "low" },
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            isVoterIdCard: { type: "boolean" },
            epicNumber: { type: "string" },
            fullName: { type: "string" },
            dob: { type: "string" },
            gender: { type: "string" },
            state: { type: "string" },
            district: { type: "string" },
            constituency: { type: "string" },
            readableSummary: { type: "string" }
          },
          required: [
            "isVoterIdCard",
            "epicNumber",
            "fullName",
            "dob",
            "gender",
            "state",
            "district",
            "constituency",
            "readableSummary"
          ]
        }
      },
      store: false
    });
    const rawJson = interaction.output_text?.trim() || "{}";
    const parsed = JSON.parse(rawJson);
    const epicNumber = normalizeExtractedEpic(parsed.epicNumber || "");
    const fullName = String(parsed.fullName || "").trim();
    const dob = normalizeDob(parsed.dob || "");
    const gender = normalizeGender(parsed.gender || "");
    const state = String(parsed.state || "").trim();
    const district = String(parsed.district || "").trim();
    const constituency = String(parsed.constituency || "").trim();
    return {
      ok: true,
      providerAvailable: true,
      ocrEngine: "gemini_vision",
      data: {
        isVoterIdCard: Boolean(parsed.isVoterIdCard ?? true),
        epicNumber,
        fullName,
        dob,
        gender,
        state,
        district,
        constituency,
        readableSummary: buildSummary({ epicNumber, fullName, dob, gender, constituency })
      }
    };
  } catch (err) {
    return {
      ok: false,
      providerAvailable: true,
      errorMessage: err?.message || "Unable to scan document with Gemini Vision."
    };
  }
}

// server/routes/documentRoutes.ts
var upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Unsupported file type. Allowed formats: JPG, JPEG, PNG, WEBP, PDF."));
    }
  }
});
function registerDocumentRoutes(router) {
  router.post("/documents/scan-id", (req, res) => {
    const rl = checkRateLimit(`scan-id:${getClientIp(req)}`, 30, 10 * 60 * 1e3);
    if (!rl.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many scan attempts. Please wait ${rl.retryAfterSec}s.`
      });
      return;
    }
    upload.single("document")(req, res, async (uploadErr) => {
      if (uploadErr) {
        const msg = uploadErr.code === "LIMIT_FILE_SIZE" ? "Maximum File Size Exceeded! Please upload an image smaller than or equal to 5 MB." : uploadErr.message || "File upload failed.";
        res.status(400).json({ success: false, message: msg });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: "No document file uploaded." });
        return;
      }
      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          message: "Unsupported or corrupted file content. Please upload a valid JPG, PNG, WEBP, or PDF."
        });
        return;
      }
      let ocrResult = await extractVoterIdWithGemini({
        buffer: file.buffer,
        mimeType: file.mimetype
      });
      if (!ocrResult.ok && !ocrResult.providerAvailable) {
        ocrResult = await extractVoterIdLocalWithTesseract({
          buffer: file.buffer,
          mimeType: file.mimetype
        });
      }
      if (!ocrResult.ok || !ocrResult.data) {
        res.json({
          success: false,
          providerAvailable: ocrResult.providerAvailable,
          message: ocrResult.errorMessage || "Server vision scan unavailable; falling back to local scan."
        });
        return;
      }
      if (ocrResult.data.isVoterIdCard === false) {
        res.status(400).json({
          success: false,
          notVoterId: true,
          unreadableImage: Boolean(ocrResult.unreadableImage),
          providerAvailable: ocrResult.providerAvailable,
          message: "Invalid Document! Please upload a valid Indian Voter ID card."
        });
        return;
      }
      res.json({
        success: true,
        providerAvailable: ocrResult.providerAvailable,
        ocrEngine: ocrResult.ocrEngine || "gemini_vision",
        extracted: ocrResult.data
      });
    });
  });
  router.post("/documents/upload", requireAuth, (req, res) => {
    upload.single("document")(req, res, async (uploadErr) => {
      if (uploadErr) {
        const msg = uploadErr.code === "LIMIT_FILE_SIZE" ? "Maximum File Size Exceeded! Please upload an image smaller than or equal to 5 MB." : uploadErr.message || "File upload failed.";
        res.status(400).json({ success: false, message: msg });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: "No document file uploaded." });
        return;
      }
      if (String(req.body?.isVoterIdCard || "") === "false") {
        res.status(400).json({
          success: false,
          message: "Invalid Document! Please upload a valid Indian Voter ID card."
        });
        return;
      }
      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          message: "File signature check failed. Upload a genuine JPG, PNG, WEBP, or PDF document."
        });
        return;
      }
      const voter = req.auth.voter;
      const ext = file.mimetype === "application/pdf" ? ".pdf" : file.mimetype === "image/png" ? ".png" : file.mimetype === "image/webp" ? ".webp" : ".jpg";
      const docId = `doc-${crypto5.randomUUID()}`;
      const storageKey = `${docId}${ext}`;
      try {
        const confinedTarget = resolveConfinedPath(PRIVATE_DOCS_DIR, storageKey);
        fs2.writeFileSync(confinedTarget, file.buffer);
      } catch {
        res.status(500).json({ success: false, message: "Failed to store document in private encrypted storage." });
        return;
      }
      let ocrStatus = String(req.body?.ocrStatus || "not_run");
      let ocrExtractedText = String(req.body?.ocrExtractedText || "").slice(0, 4e3);
      let ocrExtractedEpic = normalizeExtractedEpic(String(req.body?.ocrExtractedEpic || ""));
      let ocrExtractedName = String(req.body?.ocrExtractedName || "").trim();
      let ocrExtractedDob = String(req.body?.ocrExtractedDob || "").trim();
      let ocrExtractedGender = String(req.body?.ocrExtractedGender || "").trim();
      let ocrExtractedConstituency = String(req.body?.ocrExtractedConstituency || "").trim();
      if (!ocrExtractedEpic && ocrExtractedText) {
        ocrExtractedEpic = normalizeExtractedEpic(ocrExtractedText);
      }
      if (!ocrExtractedEpic && ocrStatus !== "completed") {
        const serverScan = await extractVoterIdWithGemini({
          buffer: file.buffer,
          mimeType: file.mimetype
        });
        if (serverScan.ok && serverScan.data) {
          if (serverScan.data.isVoterIdCard === false) {
            try {
              const badPath = resolveConfinedPath(PRIVATE_DOCS_DIR, storageKey);
              if (fs2.existsSync(badPath)) fs2.unlinkSync(badPath);
            } catch {
            }
            res.status(400).json({
              success: false,
              message: "Invalid Document! Please upload a valid Indian Voter ID card."
            });
            return;
          }
          ocrStatus = "completed";
          if (serverScan.data.epicNumber) ocrExtractedEpic = serverScan.data.epicNumber;
          if (serverScan.data.fullName && !ocrExtractedName) ocrExtractedName = serverScan.data.fullName;
          if (serverScan.data.dob && !ocrExtractedDob) ocrExtractedDob = serverScan.data.dob;
          if (serverScan.data.gender && !ocrExtractedGender) ocrExtractedGender = serverScan.data.gender;
          if (serverScan.data.constituency && !ocrExtractedConstituency) ocrExtractedConstituency = serverScan.data.constituency;
          if (serverScan.data.readableSummary && !ocrExtractedText) {
            ocrExtractedText = serverScan.data.readableSummary;
          }
        }
      }
      let idPhotoTemplateJson = null;
      if (req.body?.idPhotoDescriptor) {
        try {
          const parsedVec = JSON.parse(String(req.body.idPhotoDescriptor));
          if (Array.isArray(parsedVec) && parsedVec.length >= 16 && parsedVec.length <= 512) {
            idPhotoTemplateJson = JSON.stringify(parsedVec.map((v) => Number(v) || 0));
          }
        } catch {
        }
      }
      const discrepancies = [];
      if (ocrExtractedEpic && validateVoterIdFormat(ocrExtractedEpic).valid && ocrExtractedEpic !== voter.epic_number.toUpperCase()) {
        discrepancies.push(
          `Voter ID mismatch: Registration has "${voter.epic_number}" while OCR extracted "${ocrExtractedEpic}".`
        );
      }
      if (ocrExtractedName && !compareOcrNames(voter.full_name, ocrExtractedName)) {
        discrepancies.push(
          `Name mismatch: Registration has "${voter.full_name}" while OCR extracted "${ocrExtractedName}".`
        );
      }
      if (ocrExtractedDob && /^\d{4}-\d{2}-\d{2}$/.test(ocrExtractedDob) && ocrExtractedDob !== voter.dob) {
        discrepancies.push(
          `DOB mismatch: Registration has "${voter.dob}" while OCR extracted "${ocrExtractedDob}".`
        );
      }
      if (ocrExtractedConstituency) {
        const regNorm = normalizeConstituencyName(voter.constituency);
        const extNorm = normalizeConstituencyName(ocrExtractedConstituency);
        if (regNorm && extNorm && !regNorm.includes(extNorm) && !extNorm.includes(regNorm)) {
          discrepancies.push(
            `Constituency mismatch: Registration has "${voter.constituency}" while OCR extracted "${ocrExtractedConstituency}".`
          );
        }
      }
      const reviewStatus = discrepancies.length > 0 ? "mismatch_flagged" : "pending_review";
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1e3).toISOString();
      db.prepare(`
        INSERT INTO identity_documents (
          id, voter_id, private_storage_key, file_name, mime_type, file_size, uploaded_at,
          ocr_status, ocr_extracted_text, ocr_extracted_epic, ocr_extracted_name,
          ocr_extracted_dob, ocr_extracted_gender, ocr_extracted_constituency,
          discrepancies_json, review_status, retention_expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        docId,
        voter.id,
        storageKey,
        path4.basename(file.originalname || `voter_id${ext}`),
        file.mimetype,
        file.size,
        nowIso,
        ocrStatus,
        ocrExtractedText || null,
        ocrExtractedEpic || null,
        ocrExtractedName || null,
        ocrExtractedDob || null,
        ocrExtractedGender || null,
        ocrExtractedConstituency || null,
        JSON.stringify(discrepancies),
        reviewStatus,
        retentionExpiresAt
      );
      db.prepare(`
        UPDATE voters
        SET document_id = ?, document_status = ?, ocr_extracted_epic = ?, ocr_extracted_name = ?,
            ocr_discrepancies_json = ?,
            id_photo_template_json = COALESCE(?, id_photo_template_json)
        WHERE id = ?
      `).run(
        docId,
        reviewStatus,
        ocrExtractedEpic || null,
        ocrExtractedName || null,
        JSON.stringify(discrepancies),
        idPhotoTemplateJson,
        voter.id
      );
      if (reviewStatus === "mismatch_flagged") {
        addSecurityAlert(
          "medium",
          "OCR_MISMATCH",
          `Voter ID document OCR discrepancy flagged for ${voter.epic_number}: ${discrepancies.join(" | ")}`,
          getClientIp(req)
        );
      }
      addAuditLog(
        "VOTER_ID_DOCUMENT_UPLOADED",
        voter.epic_number,
        `Private Voter ID document stored (key ${docId}, status: ${reviewStatus}). Document is kept strictly off-chain.`
      );
      const updatedVoter = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
      res.status(201).json({
        success: true,
        message: reviewStatus === "mismatch_flagged" ? "Document stored privately, but OCR detected details differing from your registration form. Flagged for correction or Verification Officer review." : "Voter ID card accepted and stored privately for Verification Officer review.",
        document: {
          id: docId,
          voterId: voter.id,
          fileName: path4.basename(file.originalname || `voter_id${ext}`),
          mimeType: file.mimetype,
          fileSize: file.size,
          uploadedAt: nowIso,
          ocrStatus,
          ocrExtractedEpic: ocrExtractedEpic || void 0,
          ocrExtractedName: ocrExtractedName || void 0,
          ocrExtractedDob: ocrExtractedDob || void 0,
          ocrExtractedGender: ocrExtractedGender || void 0,
          ocrExtractedConstituency: ocrExtractedConstituency || void 0,
          discrepancies,
          reviewStatus,
          retentionExpiresAt
        },
        voter: formatVoterRow(updatedVoter)
      });
    });
  });
  router.get("/documents/:id/content", requireAuth, (req, res) => {
    const doc = db.prepare("SELECT * FROM identity_documents WHERE id = ?").get(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: "Document not found." });
      return;
    }
    const isOwner = doc.voter_id === req.auth.voterId;
    const isOfficer = ["admin", "verification_officer", "system_admin"].includes(req.auth.role);
    if (!isOwner && !isOfficer) {
      res.status(403).json({ success: false, message: "Access denied to private identity document." });
      return;
    }
    try {
      const confinedPath = resolveConfinedPath(PRIVATE_DOCS_DIR, doc.private_storage_key);
      if (!fs2.existsSync(confinedPath)) {
        res.status(404).json({ success: false, message: "Stored document file is unavailable." });
        return;
      }
      res.setHeader("Content-Type", doc.mime_type);
      res.setHeader("Cache-Control", "no-store, private");
      res.setHeader("Content-Disposition", `inline; filename="${sanitizeHeaderFilename(doc.file_name)}"`);
      fs2.createReadStream(confinedPath).pipe(res);
    } catch {
      res.status(400).json({ success: false, message: "Invalid document reference." });
    }
  });
  router.post("/documents/purge-expired", requireOfficerOrAdmin, (_req, res) => {
    const result = purgeExpiredRetentionData();
    res.json({ success: true, ...result });
  });
}

// server/routes/biometricRoutes.ts
import crypto6 from "node:crypto";
function registerBiometricRoutes(router) {
  router.post("/biometric/enroll", requireAuth, (req, res) => {
    const { consentGiven, templateVector, sourceType, blinkCount, motionScore } = req.body || {};
    const voter = req.auth.voter;
    if (!consentGiven) {
      res.status(400).json({
        success: false,
        message: "Explicit informed consent is required before creating a protected biometric reference."
      });
      return;
    }
    if (!Array.isArray(templateVector) || templateVector.length < 16 || templateVector.length > 512) {
      res.status(400).json({
        success: false,
        message: "Valid live face feature vector is required. Ensure your face is visible and well-lit."
      });
      return;
    }
    const parsedBlinks = Number(blinkCount ?? 0);
    const parsedMotion = Number(motionScore ?? 0);
    if (parsedBlinks < 1 && parsedMotion < 0.01) {
      res.status(400).json({
        success: false,
        message: "Liveness check required during enrollment: please blink naturally or move slightly in front of the live camera."
      });
      return;
    }
    const cleanVec = templateVector.map((v) => Number(v) || 0);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1e3).toISOString();
    db.prepare(`
      INSERT INTO face_templates (voter_id, consent_given, template_vector_json, source_type, enrolled_at, retention_expires_at)
      VALUES (?, 1, ?, ?, ?, ?)
      ON CONFLICT(voter_id) DO UPDATE SET
        consent_given = 1,
        template_vector_json = excluded.template_vector_json,
        source_type = excluded.source_type,
        enrolled_at = excluded.enrolled_at,
        retention_expires_at = excluded.retention_expires_at
    `).run(voter.id, JSON.stringify(cleanVec), String(sourceType || "live_enrollment"), nowIso, retentionExpiresAt);
    let idSimilarity = 1;
    let reviewStatus = "enrolled";
    let verificationOutcome = "passed";
    let reviewDecision = "approved";
    let enrollReason = "Live face template enrolled securely off-chain.";
    if (voter.id_photo_template_json) {
      try {
        const idVec = JSON.parse(voter.id_photo_template_json);
        if (Array.isArray(idVec) && idVec.length === cleanVec.length) {
          idSimilarity = Number(cosineSimilarity(idVec, cleanVec).toFixed(4));
          if (idSimilarity < 0.1 && voter.verification_status !== "verified") {
            reviewStatus = "manual_review_requested";
            verificationOutcome = "manual_review";
            reviewDecision = "pending";
            enrollReason = `Live face enrolled, but similarity against uploaded ID portrait (${(idSimilarity * 100).toFixed(1)}%) requires Verification Officer review.`;
          } else {
            enrollReason = `Live face enrolled and cross-checked against uploaded ID portrait (${(idSimilarity * 100).toFixed(1)}% match).`;
          }
        }
      } catch {
      }
    }
    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, session_token, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, NULL, ?, 'enrollment', 1, 1, ?, ?, ?, 0.72, ?, ?, ?, ?)
    `).run(
      `face-${crypto6.randomUUID()}`,
      voter.id,
      req.auth.token,
      parsedBlinks,
      parsedMotion,
      idSimilarity,
      verificationOutcome,
      enrollReason,
      nowIso,
      reviewDecision
    );
    db.prepare("UPDATE voters SET face_enrolled = 1, face_review_status = ? WHERE id = ?").run(reviewStatus, voter.id);
    addAuditLog("BIOMETRIC_FACE_ENROLLED", voter.epic_number, enrollReason);
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({
      success: true,
      reviewStatus,
      idPhotoSimilarity: idSimilarity,
      message: enrollReason,
      voter: formatVoterRow(updated)
    });
  });
  router.post("/biometric/verify", requireAuth, (req, res) => {
    const voter = req.auth.voter;
    const ip = getClientIp(req);
    const rate = checkRateLimit(`face_verify:${voter.id}`, 5, 15 * 60 * 1e3);
    if (!rate.allowed) {
      addSecurityAlert(
        "high",
        "FACE_CHECK_RATE_LIMIT",
        `Suspicious repeated face verification attempts for ${voter.epic_number}. Rate limit triggered.`,
        ip
      );
      res.status(429).json({
        success: false,
        outcome: "failed",
        message: `Too many failed face verification attempts. Please wait ${rate.retryAfterSec}s or request Manual Verification Review.`
      });
      return;
    }
    const { electionId, liveVector, blinkCount, motionScore, faceCount, consentGiven } = req.body || {};
    if (!consentGiven) {
      res.status(400).json({ success: false, outcome: "failed", message: "Consent is required for live face verification." });
      return;
    }
    const templateRow = db.prepare("SELECT * FROM face_templates WHERE voter_id = ?").get(voter.id);
    const idPhotoVec = voter.id_photo_template_json ? JSON.parse(voter.id_photo_template_json) : null;
    if (!templateRow && !idPhotoVec) {
      res.status(400).json({
        success: false,
        outcome: "failed",
        message: "No enrolled face reference found. Please complete Face Enrollment in your Voter Dashboard or request Manual Verification."
      });
      return;
    }
    const parsedFaces = Number(faceCount ?? 0);
    const parsedBlinks = Number(blinkCount ?? 0);
    const parsedMotion = Number(motionScore ?? 0);
    const isNeural128 = Array.isArray(liveVector) && liveVector.length === 128;
    const threshold = isNeural128 ? 0.75 : 0.65;
    const reviewThreshold = isNeural128 ? 0.66 : 0.5;
    let outcome = "failed";
    let livenessPassed = false;
    let needsReEnroll = false;
    let similarity = 0;
    let reason = "";
    if (parsedFaces !== 1) {
      outcome = "retry_required";
      reason = parsedFaces === 0 ? "No usable face detected inside the capture frame. Improve lighting and center your face." : "Multiple faces detected in frame. Ensure only the voter is visible.";
    } else if (parsedBlinks < 2 || parsedMotion < 4e-3) {
      outcome = "retry_required";
      reason = parsedBlinks < 2 ? `Blink liveness challenge incomplete (detected ${parsedBlinks}/2 natural blinks).` : "Anti-spoofing liveness check inconclusive (insufficient natural micro-motion; static image rejected).";
    } else if (!Array.isArray(liveVector) || liveVector.length < 16) {
      outcome = "retry_required";
      reason = "Face feature capture incomplete. Please hold steady and retry.";
    } else {
      const numericLive = liveVector.map(Number);
      const enrolledVec = templateRow ? JSON.parse(templateRow.template_vector_json || "[]") : [];
      const enrolledCompatible = Boolean(templateRow && enrolledVec.length === numericLive.length);
      const idCompatible = Boolean(idPhotoVec && idPhotoVec.length === numericLive.length);
      if (!enrolledCompatible && !idCompatible) {
        outcome = "retry_required";
        needsReEnroll = true;
        reason = "Your biometric template was created with an older format. Please complete a quick 1-step Face Reference enrollment in Voter Dashboard (or re-verify via Officer review).";
      } else {
        livenessPassed = true;
        const enrolledSim = enrolledCompatible ? cosineSimilarity(enrolledVec, numericLive) : 0;
        const idSim = idCompatible ? cosineSimilarity(idPhotoVec, numericLive) : 0;
        const enrollmentAlreadyCleared = Boolean(
          enrolledCompatible && (voter.verification_status === "verified" || voter.face_review_status === "enrolled" || voter.face_review_status === "manual_approved")
        );
        const idCrossCheckPassed = !idCompatible || !enrolledCompatible || enrollmentAlreadyCleared || idSim >= 0.6;
        similarity = Number((idCompatible && idSim >= threshold ? idSim : enrolledCompatible ? enrolledSim : idSim).toFixed(4));
        const scorePct = Math.round(similarity * 100);
        if (!idCrossCheckPassed) {
          outcome = "failed";
          reason = `Face Mismatch Detected! The captured face does not match the registered Voter ID photograph. (Face Match: ${Math.round(idSim * 100)}%)`;
        } else if (similarity >= threshold) {
          outcome = "passed";
          reason = `Face Verification Successful! Your identity has been verified. Face Match: ${scorePct}% \u2013 Verified Successfully. (Liveness Verification Successful!)`;
          if (!enrolledCompatible && idCompatible) {
            const nowEnrollIso = (/* @__PURE__ */ new Date()).toISOString();
            const retIso = new Date(Date.now() + 90 * 24 * 60 * 60 * 1e3).toISOString();
            db.prepare(`
              INSERT INTO face_templates (voter_id, consent_given, template_vector_json, source_type, enrolled_at, retention_expires_at)
              VALUES (?, 1, ?, 'id_verified_upgrade', ?, ?)
              ON CONFLICT(voter_id) DO UPDATE SET
                template_vector_json = excluded.template_vector_json,
                source_type = excluded.source_type,
                enrolled_at = excluded.enrolled_at,
                retention_expires_at = excluded.retention_expires_at
            `).run(voter.id, JSON.stringify(numericLive), nowEnrollIso, retIso);
          }
        } else if (similarity >= reviewThreshold) {
          outcome = "manual_review";
          reason = `Match confidence (${(similarity * 100).toFixed(1)}%) fell in the inconclusive review band. Please retry in better lighting or request Verification Officer manual review.`;
        } else {
          outcome = "failed";
          reason = `Face Mismatch Detected! The captured face does not match the registered Voter ID photograph. (Face Match: ${scorePct}% < ${Math.round(threshold * 100)}% required).`;
        }
      }
    }
    const verificationId = `face-${crypto6.randomUUID()}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, session_token, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, ?, ?, 'voting_check', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      verificationId,
      voter.id,
      electionId || null,
      req.auth.token,
      livenessPassed ? 1 : 0,
      parsedBlinks,
      parsedMotion,
      similarity,
      threshold,
      outcome,
      reason,
      nowIso,
      outcome === "passed" ? "approved" : "pending"
    );
    if (outcome === "passed" && voter.face_review_status === "manual_review_requested") {
      db.prepare("UPDATE voters SET face_review_status = 'enrolled' WHERE id = ?").run(voter.id);
    }
    if (outcome === "failed") {
      addSecurityAlert("medium", "UNAUTHORIZED_ACCESS", `Face verification mismatch for ${voter.epic_number}: ${reason}`, ip);
    }
    addAuditLog("FACE_VERIFICATION_CHECK", voter.epic_number, `Outcome: ${outcome.toUpperCase()} | Blinks: ${parsedBlinks} | Similarity: ${(similarity * 100).toFixed(1)}%`);
    res.status(outcome === "passed" ? 200 : 403).json({
      success: outcome === "passed",
      verificationId,
      outcome,
      livenessPassed,
      blinkCount: parsedBlinks,
      motionScore: parsedMotion,
      similarityScore: similarity,
      threshold,
      needsReEnroll,
      reason
    });
  });
  router.post("/biometric/manual-review", requireAuth, (req, res) => {
    const voter = req.auth.voter;
    const { electionId, reason } = req.body || {};
    const verificationId = `face-manual-${crypto6.randomUUID()}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      UPDATE face_verifications
      SET review_decision = 'superseded', reviewed_at = ?
      WHERE voter_id = ? AND purpose = 'manual_review_request' AND review_decision = 'pending'
    `).run(nowIso, voter.id);
    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, session_token, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, ?, ?, 'manual_review_request', 1, 0, 0, 0, 0, 0.65, 'manual_review', ?, ?, 'pending')
    `).run(
      verificationId,
      voter.id,
      electionId || null,
      req.auth.token,
      String(reason || "Voter requested accessible manual verification route (camera unavailable or unable to complete automated face check)."),
      nowIso
    );
    db.prepare("UPDATE voters SET face_review_status = ? WHERE id = ?").run("manual_review_requested", voter.id);
    addAuditLog("MANUAL_IDENTITY_REVIEW_REQUESTED", voter.epic_number, `Manual identity verification requested for election ${electionId || "general"}.`);
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.status(201).json({
      success: true,
      verificationId,
      message: "Manual verification request submitted to a Verification Officer. Ballot access unlocks once approved.",
      voter: formatVoterRow(updated)
    });
  });
}

// server/routes/ballotRoutes.ts
import crypto7 from "node:crypto";
var votingAuthGrants = /* @__PURE__ */ new Map();
function clearSessionVotingGrants(sessionToken) {
  for (const [k, grant] of votingAuthGrants.entries()) {
    if (grant.sessionToken === sessionToken) {
      votingAuthGrants.delete(k);
    }
  }
}
function registerBallotRoutes(router) {
  router.get("/voting/eligibility/:electionId", requireAuth, (req, res) => {
    const election = db.prepare("SELECT * FROM elections WHERE id = ?").get(req.params.electionId);
    if (!election) {
      res.status(404).json({ success: false, message: "Election not found." });
      return;
    }
    const result = evaluateEligibility(req.auth.voter, election, req.auth.token);
    res.json({
      success: true,
      election: formatElectionRow(election),
      eligibility: result,
      serverTimeIso: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  router.post("/voting/otp/send", requireAuth, async (req, res) => {
    const voter = req.auth.voter;
    const { electionId, faceVerificationId, channel } = req.body || {};
    const requestedChannel = channel === "email" ? "email" : channel === "both" ? "both" : "sms";
    if (voter.voting_otp_locked_until && Number(voter.voting_otp_locked_until) > Date.now()) {
      const waitMin = Math.ceil((Number(voter.voting_otp_locked_until) - Date.now()) / 6e4);
      res.status(423).json({
        success: false,
        message: `Voting OTP temporarily locked due to repeated invalid attempts. Retry in ${waitMin} minute(s).`
      });
      return;
    }
    const election = db.prepare("SELECT * FROM elections WHERE id = ?").get(String(electionId || ""));
    if (!election) {
      res.status(404).json({ success: false, message: "Selected election not found." });
      return;
    }
    const elig = evaluateEligibility(voter, election, req.auth.token);
    if (!elig.eligible) {
      res.status(403).json({ success: false, message: elig.reasons[0] || "Not eligible for this election.", reasons: elig.reasons });
      return;
    }
    const hasMob = Boolean(voter.mobile_verified);
    const hasEmail = Boolean(voter.email_verified);
    if (requestedChannel === "sms" && !hasMob) {
      res.status(403).json({
        success: false,
        message: "Your mobile number must be verified in your profile before receiving a voting-time SMS OTP."
      });
      return;
    }
    if (requestedChannel === "email" && !hasEmail) {
      res.status(403).json({
        success: false,
        message: "Your email address must be verified in your profile before receiving a voting-time Email OTP."
      });
      return;
    }
    if (requestedChannel === "both" && !hasMob && !hasEmail) {
      res.status(403).json({
        success: false,
        message: "Verify at least your mobile number or email address before receiving a voting-time OTP."
      });
      return;
    }
    const faceRow = faceVerificationId ? db.prepare("SELECT * FROM face_verifications WHERE id = ? AND voter_id = ? AND consumed_at IS NULL").get(String(faceVerificationId), voter.id) : void 0;
    const faceOk = faceRow && (faceRow.outcome === "passed" && (!faceRow.session_token || faceRow.session_token === req.auth.token) && Date.now() - new Date(faceRow.created_at).getTime() < 15 * 60 * 1e3 || faceRow.review_decision === "approved") || elig.facePassedRecently;
    if (!faceOk) {
      res.status(403).json({
        success: false,
        message: "Live face & blink liveness verification (or officer manual approval) must succeed before a voting OTP can be issued."
      });
      return;
    }
    const rate = checkRateLimit(`voting_otp:${voter.id}:${election.id}`, 5, 60 * 60 * 1e3);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `Voting OTP request limit reached. Please retry in ${rate.retryAfterSec}s.`
      });
      return;
    }
    const lastChallenge = db.prepare(
      `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp'
         ORDER BY created_at DESC LIMIT 1`
    ).get(voter.id, election.id);
    if (lastChallenge?.created_at && Date.now() - lastChallenge.created_at < 30 * 1e3) {
      const waitSec = Math.ceil((30 * 1e3 - (Date.now() - lastChallenge.created_at)) / 1e3);
      res.status(429).json({
        success: false,
        message: `Resend cooldown active. Wait ${waitSec}s before requesting a new voting OTP.`
      });
      return;
    }
    const challengeId = `votp-${crypto7.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1e3;
    db.prepare(
      `UPDATE otp_challenges SET consumed_at = ?
       WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp' AND consumed_at IS NULL`
    ).run(now, voter.id, election.id);
    const trySms = requestedChannel === "sms" || requestedChannel === "both" && hasMob;
    const tryEmail = requestedChannel === "email" || requestedChannel === "both" && hasEmail;
    const smsDelivery = trySms ? await sendRealSms({
      voterId: voter.id,
      toMobile: voter.mobile,
      body: `ElectraChain Voting System Security OTP: ${otp}. Valid for 5 minutes for "${election.title}". Never share this code.`,
      triggerType: "voting_otp",
      safeSummary: `Fresh voting-time SMS OTP requested for ${election.id} (code redacted)`
    }) : null;
    const emailDelivery = tryEmail ? await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: `ElectraChain Voting System \u2014 One-Time Ballot Security Code`,
      text: `ElectraChain Election Authority

Your single-use Voting Security OTP for "${election.title}" is: ${otp}

Valid for 5 minutes and bound to your active voting session. Sent directly by the ElectraChain Voting System server.`,
      triggerType: "voting_otp",
      safeSummary: `Fresh voting-time Email OTP requested for ${election.id} (code redacted)`
    }) : null;
    const deliveredVia = [];
    if (smsDelivery?.delivered) deliveredVia.push("sms");
    if (emailDelivery?.delivered) deliveredVia.push("email");
    const anyDelivered = deliveredVia.length > 0;
    const primaryStatus = anyDelivered ? "sent" : smsDelivery?.status || emailDelivery?.status || "failed";
    const providerMsgId = smsDelivery?.providerMessageId || emailDelivery?.providerMessageId || null;
    db.prepare(`
      INSERT INTO otp_challenges (
        challenge_id, voter_id, election_id, session_token, purpose, channel,
        otp_hash, expires_at, attempts, max_attempts, delivery_status, provider_message_id, created_at
      ) VALUES (?, ?, ?, ?, 'voting_otp', ?, ?, ?, 0, 5, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      election.id,
      req.auth.token,
      requestedChannel,
      otpHash,
      expiresAt,
      primaryStatus,
      providerMsgId,
      now
    );
    const maskedParts = [];
    if (trySms) maskedParts.push(maskMobile(voter.mobile));
    if (tryEmail) maskedParts.push(maskEmail(voter.email));
    const destinationMasked = maskedParts.join(" & ");
    if (!anyDelivered) {
      const anyConfigured = Boolean(smsDelivery?.providerConfigured || emailDelivery?.providerConfigured);
      const failureMsg = requestedChannel === "email" ? emailDelivery?.failureMessage : requestedChannel === "sms" ? smsDelivery?.failureMessage : smsDelivery?.failureMessage || emailDelivery?.failureMessage;
      res.status(503).json({
        success: false,
        providerConfigured: anyConfigured,
        deliveryStatus: primaryStatus,
        failureCode: smsDelivery?.failureCode || emailDelivery?.failureCode,
        destinationMasked,
        message: failureMsg || "System OTP delivery failed because SMS/Email provider credentials are not configured on the server."
      });
      return;
    }
    const deliveredMasks = [];
    if (deliveredVia.includes("sms")) deliveredMasks.push(`mobile ${maskMobile(voter.mobile)}`);
    if (deliveredVia.includes("email")) deliveredMasks.push(`email ${maskEmail(voter.email)}`);
    res.json({
      success: true,
      challengeId,
      expiresAt,
      cooldownSeconds: 30,
      deliveryStatus: primaryStatus,
      deliveredVia,
      providerMessageId: providerMsgId,
      destinationMasked,
      message: `Fresh 6-digit system OTP sent by ElectraChain server to ${deliveredMasks.join(" and ")}. Expires in 5 minutes.`
    });
  });
  router.post("/voting/otp/verify", requireAuth, (req, res) => {
    const voter = req.auth.voter;
    const { challengeId, electionId, otp } = req.body || {};
    if (voter.voting_otp_locked_until && Number(voter.voting_otp_locked_until) > Date.now()) {
      const waitMin = Math.ceil((Number(voter.voting_otp_locked_until) - Date.now()) / 6e4);
      res.status(423).json({
        success: false,
        message: `Voting OTP temporarily locked after repeated failures. Retry in ${waitMin} minute(s).`
      });
      return;
    }
    const challenge = db.prepare(
      `SELECT * FROM otp_challenges
         WHERE challenge_id = ? AND voter_id = ? AND election_id = ? AND purpose = 'voting_otp'`
    ).get(String(challengeId || ""), voter.id, String(electionId || ""));
    if (!challenge) {
      res.status(400).json({ success: false, message: "Voting OTP challenge not found or does not match this election." });
      return;
    }
    if (challenge.session_token !== req.auth.token) {
      res.status(403).json({ success: false, message: "OTP session binding mismatch. Request a fresh OTP in this session." });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: "OTP replay blocked: this code was already used or invalidated." });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: "Voting OTP has expired (5-minute limit). Request a fresh OTP." });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: "OTP attempt limit exceeded. Request a new voting OTP." });
      return;
    }
    const ok = verifyOtpHash(challenge.challenge_id, String(otp || ""), challenge.otp_hash);
    if (!ok) {
      const nextAttempts = Number(challenge.attempts) + 1;
      const totalFailed = Number(voter.voting_otp_failed_attempts || 0) + 1;
      db.prepare("UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?").run(
        nextAttempts,
        challenge.challenge_id
      );
      if (nextAttempts >= Number(challenge.max_attempts) || totalFailed >= 5) {
        const lockedUntil = Date.now() + 5 * 60 * 1e3;
        db.prepare("UPDATE voters SET voting_otp_failed_attempts = ?, voting_otp_locked_until = ? WHERE id = ?").run(
          totalFailed,
          lockedUntil,
          voter.id
        );
        addSecurityAlert(
          "high",
          "OTP_ABUSE",
          `Repeated invalid voting OTP attempts for ${voter.epic_number} in election ${electionId}. 5-minute OTP lockout applied.`,
          getClientIp(req)
        );
        res.status(423).json({
          success: false,
          message: "Too many invalid voting OTP attempts. Voting OTP locked for 5 minutes."
        });
        return;
      }
      db.prepare("UPDATE voters SET voting_otp_failed_attempts = ? WHERE id = ?").run(totalFailed, voter.id);
      res.status(400).json({
        success: false,
        message: `Incorrect voting OTP. ${Math.max(0, Number(challenge.max_attempts) - nextAttempts)} attempt(s) remaining.`
      });
      return;
    }
    db.prepare("UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ?").run(Date.now(), challenge.challenge_id);
    db.prepare("UPDATE voters SET voting_otp_failed_attempts = 0, voting_otp_locked_until = NULL WHERE id = ?").run(voter.id);
    const grantToken = `vgrant-${crypto7.randomBytes(24).toString("hex")}`;
    votingAuthGrants.set(grantToken, {
      voterId: voter.id,
      electionId: String(electionId),
      sessionToken: req.auth.token,
      expiresAt: Date.now() + 5 * 60 * 1e3,
      used: false
    });
    addAuditLog("VOTING_OTP_VERIFIED", voter.epic_number, `Fresh voting OTP verified for election ${electionId}.`);
    res.json({
      success: true,
      votingAuthorizationToken: grantToken,
      message: "Voting OTP verified! Confidential ballot booth unlocked for 5 minutes."
    });
  });
  router.post("/voting/cast", requireAuth, async (req, res) => {
    const voter = req.auth.voter;
    const ip = getClientIp(req);
    const { electionId, candidateId, candidateIds, votingAuthorizationToken, demoSandboxMode } = req.body || {};
    const election = db.prepare("SELECT * FROM elections WHERE id = ?").get(String(electionId || ""));
    if (!election) {
      res.status(404).json({ success: false, message: "Election not found." });
      return;
    }
    const rawSelections = Array.isArray(candidateIds) ? candidateIds.map(String) : candidateId ? [String(candidateId)] : [];
    const uniqueSelections = Array.from(new Set(rawSelections.filter(Boolean)));
    const maxSelections = Math.max(1, Number(election.max_selections || 1));
    if (uniqueSelections.length === 0 || uniqueSelections.length > maxSelections) {
      res.status(400).json({
        success: false,
        message: `Select between 1 and ${maxSelections} approved candidate(s) for this ballot.`
      });
      return;
    }
    const candidates = JSON.parse(election.candidates_json || "[]");
    const selectedCandidates = uniqueSelections.map(
      (cid) => candidates.find(
        (c) => c.id === cid && (c.approvalStatus === void 0 || c.approvalStatus === "approved")
      )
    ).filter(Boolean);
    if (selectedCandidates.length !== uniqueSelections.length) {
      res.status(400).json({ success: false, message: "One or more selected candidates are not approved for this election." });
      return;
    }
    const elig = evaluateEligibility(voter, election, req.auth.token);
    if (!elig.eligible) {
      if (elig.alreadyVoted) {
        addSecurityAlert(
          "critical",
          "DUPLICATE_VOTE_ATTEMPT",
          `Server blocked duplicate ballot attempt for ${voter.epic_number} in election ${election.id}.`,
          ip
        );
        addAuditLog("DUPLICATE_VOTE_BLOCKED", voter.epic_number, `Duplicate submission rejected server-side for ${election.id}.`);
        res.status(409).json({ success: false, message: elig.reasons[0] });
        return;
      }
      res.status(403).json({ success: false, message: elig.reasons[0], reasons: elig.reasons });
      return;
    }
    const isAllowedDemoSandbox = Boolean(demoSandboxMode) && Boolean(voter.is_demo_account) && Boolean(election.is_demo);
    if (!isAllowedDemoSandbox) {
      const grant = votingAuthorizationToken ? votingAuthGrants.get(String(votingAuthorizationToken)) : void 0;
      if (!grant || grant.used || grant.voterId !== voter.id || grant.electionId !== election.id || grant.sessionToken !== req.auth.token || Date.now() > grant.expiresAt) {
        res.status(403).json({
          success: false,
          message: "Complete Face Verification and Fresh Mobile OTP authentication before submitting your ballot."
        });
        return;
      }
      grant.used = true;
    }
    const nullifier = generateNullifierHash(voter.epic_number, election.id);
    const timestamp = Date.now();
    const secretSalt = crypto7.randomBytes(16).toString("hex");
    const selectionDigest = uniqueSelections.slice().sort().join(",");
    const receiptHash = sha256Hex(`${election.id}:${selectionDigest}:${timestamp}:${secretSalt}`);
    const receiptCode = generateReceiptCodeFromHash(receiptHash);
    const ballotCommitment = "0x" + sha256Hex(`BALLOT_COMMIT:${election.id}:${selectionDigest}:${secretSalt}`);
    const txHash = "0x" + sha256Hex(`${election.id}:${ballotCommitment}:${receiptHash}:${timestamp}`);
    let minedBlockNumber = 0;
    try {
      db.exec("BEGIN IMMEDIATE");
      const alreadySpent = db.prepare("SELECT 1 FROM used_nullifiers WHERE election_id = ? AND nullifier_hash = ?").get(election.id, nullifier);
      if (alreadySpent) {
        db.exec("ROLLBACK");
        addSecurityAlert(
          "critical",
          "DUPLICATE_VOTE_ATTEMPT",
          `Concurrent duplicate vote attempt blocked via DB nullifier constraint for ${voter.epic_number} in ${election.id}.`,
          ip
        );
        res.status(409).json({
          success: false,
          message: "Duplicate vote rejected: your nullifier has already been spent in this election."
        });
        return;
      }
      db.prepare("INSERT INTO used_nullifiers (election_id, nullifier_hash, spent_at) VALUES (?, ?, ?)").run(
        election.id,
        nullifier,
        timestamp
      );
      const votedList = JSON.parse(voter.has_voted_elections_json || "[]");
      if (!votedList.includes(election.id)) votedList.push(election.id);
      db.prepare("UPDATE voters SET has_voted_elections_json = ? WHERE id = ?").run(
        JSON.stringify(votedList),
        voter.id
      );
      db.prepare("UPDATE face_verifications SET consumed_at = ? WHERE voter_id = ? AND (election_id = ? OR session_token = ?) AND consumed_at IS NULL").run(
        timestamp,
        voter.id,
        election.id,
        req.auth.token
      );
      for (const cand of selectedCandidates) {
        db.prepare(`
          INSERT INTO anonymous_ballot_tallies (election_id, candidate_id, vote_count)
          VALUES (?, ?, 1)
          ON CONFLICT(election_id, candidate_id) DO UPDATE SET vote_count = vote_count + 1
        `).run(election.id, cand.id);
      }
      const latestBlock = db.prepare("SELECT * FROM blocks ORDER BY block_number DESC LIMIT 1").get();
      minedBlockNumber = Number(latestBlock.block_number) + 1;
      const merkleRoot = calculateMerkleRoot2([txHash]);
      const nonce = crypto7.randomInt(1e4, 99999);
      const blockHash = calculateBlockHash2(minedBlockNumber, timestamp, latestBlock.hash, merkleRoot, nonce);
      const signature = "0x" + sha256Hex(`${minedBlockNumber}:${txHash}:validator_ec_node`).slice(0, 64);
      db.prepare(`
        INSERT INTO blocks (block_number, timestamp, previous_hash, merkle_root, nonce, hash, mined_by, difficulty)
        VALUES (?, ?, ?, ?, ?, ?, ?, 2)
      `).run(
        minedBlockNumber,
        timestamp,
        latestBlock.hash,
        merkleRoot,
        nonce,
        blockHash,
        `0x3Fe...ValidatorNode-Cloud-0${minedBlockNumber % 3 + 1}`
      );
      db.prepare(`
        INSERT INTO ballot_transactions (
          tx_hash, block_number, election_id, candidate_id, ballot_commitment,
          timestamp, receipt_hash, signature, status, is_demo, constituency
        ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 'confirmed', ?, ?)
      `).run(
        txHash,
        minedBlockNumber,
        election.id,
        ballotCommitment,
        timestamp,
        receiptHash,
        signature,
        election.is_demo ? 1 : 0,
        election.constituency
      );
      db.prepare("UPDATE elections SET total_votes_cast = total_votes_cast + 1, updated_at = ? WHERE id = ?").run(
        new Date(timestamp).toISOString(),
        election.id
      );
      db.prepare(`
        INSERT INTO receipts (
          receipt_code, receipt_hash, voter_id, election_id, election_title,
          constituency, tx_hash, block_number, status, issued_at, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?)
      `).run(
        receiptCode,
        receiptHash,
        voter.id,
        election.id,
        election.title,
        election.constituency,
        txHash,
        minedBlockNumber,
        new Date(timestamp).toISOString(),
        election.is_demo ? 1 : 0
      );
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
      }
      res.status(500).json({
        success: false,
        message: err instanceof Error ? err.message : "Atomic ballot submission failed. Please retry."
      });
      return;
    }
    addAuditLog(
      "BALLOT_COMMITTED_TO_BLOCKCHAIN",
      `Nullifier: 0x${nullifier.slice(0, 12)}...`,
      `Anonymous ballot sealed in Block #${minedBlockNumber} (${election.is_demo ? "DEMO TESTNET" : "VERIFIED"}). Receipt: ${receiptCode}`,
      txHash
    );
    const smsNotif = await sendRealSms({
      voterId: voter.id,
      toMobile: voter.mobile,
      body: `ElectraChain: Your anonymous ballot for "${election.title}" was confirmed in Block #${minedBlockNumber}. Receipt: ${receiptCode}. Candidate choice is never disclosed.`,
      triggerType: "vote_accepted",
      safeSummary: `Vote confirmation SMS for ${election.id} (Receipt ${receiptCode})`,
      allowRetry: true
    });
    const verifyUrl = `${getAppBaseUrl(req)}/?verifyReceipt=${encodeURIComponent(receiptCode)}`;
    const emailNotif = await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: `ElectraChain Voting Receipt \u2014 ${receiptCode}`,
      text: `ElectraChain Confirmation

Receipt Reference: ${receiptCode}
Election: ${election.title} (${election.id})
Constituency: ${election.constituency}
Status: CONFIRMED
Block Number: #${minedBlockNumber}
Transaction Hash: ${txHash}
Cryptographic Receipt Hash: ${receiptHash}
Verify Authenticity: ${verifyUrl}
Timestamp: ${new Date(timestamp).toISOString()}

Privacy Guarantee: This receipt proves your ballot was included in the ledger without revealing your candidate choice or linking your identity to the ballot.`,
      triggerType: "vote_accepted",
      safeSummary: `Vote confirmation & receipt email (Receipt ${receiptCode})`,
      allowRetry: true
    });
    const freshVoter = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.status(201).json({
      success: true,
      message: "Vote atomically accepted and confirmed on the ElectraChain ledger!",
      receipt: {
        receiptCode,
        receiptHash,
        electionId: election.id,
        electionTitle: election.title,
        constituency: election.constituency,
        txHash,
        blockNumber: minedBlockNumber,
        status: "confirmed",
        issuedAt: new Date(timestamp).toISOString(),
        isDemo: Boolean(election.is_demo)
      },
      notifications: { sms: smsNotif, email: emailNotif },
      voter: formatVoterRow(freshVoter)
    });
  });
}

// server/routes/receiptExplorerRoutes.ts
function registerReceiptAndExplorerRoutes(router) {
  router.get("/receipts/:query", (req, res) => {
    const clean = decodeURIComponent(req.params.query || "").trim().toUpperCase();
    if (!clean) {
      res.status(400).json({ verified: false, message: "Receipt code or transaction hash is required." });
      return;
    }
    const receiptRow = db.prepare(
      `SELECT * FROM receipts
         WHERE UPPER(receipt_code) = ? OR UPPER(receipt_hash) = ? OR UPPER(tx_hash) = ?`
    ).get(clean, clean, clean);
    const normalizedChunk = clean.replace(/VR-|-/g, "");
    const txRow = receiptRow ? db.prepare("SELECT * FROM ballot_transactions WHERE tx_hash = ?").get(receiptRow.tx_hash) : db.prepare(
      `SELECT * FROM ballot_transactions
             WHERE UPPER(tx_hash) = ? OR UPPER(receipt_hash) = ? OR UPPER(receipt_hash) LIKE ?`
    ).get(clean, clean, `%${normalizedChunk}%`);
    if (!txRow) {
      res.json({
        verified: false,
        message: "No matching vote receipt found in the blockchain ledger. Verify the receipt code or QR link."
      });
      return;
    }
    if (txRow.status !== "confirmed") {
      res.json({
        verified: false,
        status: txRow.status,
        message: `Transaction exists with status "${txRow.status}" and has not reached confirmed acceptance yet.`
      });
      return;
    }
    const blockRow = db.prepare("SELECT * FROM blocks WHERE block_number = ?").get(txRow.block_number);
    const electionRow = db.prepare("SELECT * FROM elections WHERE id = ?").get(txRow.election_id);
    res.json({
      verified: true,
      message: `Cryptographic verification successful! Anonymous ballot receipt was confirmed in Block #${txRow.block_number}.`,
      receipt: {
        receiptCode: receiptRow?.receipt_code || generateReceiptCodeFromHash(txRow.receipt_hash),
        receiptHash: txRow.receipt_hash,
        electionId: txRow.election_id,
        electionTitle: receiptRow?.election_title || electionRow?.title || txRow.election_id,
        constituency: receiptRow?.constituency || txRow.constituency || electionRow?.constituency || "Verified District",
        txHash: txRow.tx_hash,
        blockNumber: Number(txRow.block_number),
        status: txRow.status,
        issuedAt: receiptRow?.issued_at || new Date(Number(txRow.timestamp)).toISOString(),
        isDemo: Boolean(receiptRow ? receiptRow.is_demo : txRow.is_demo)
      },
      block: blockRow ? {
        blockNumber: Number(blockRow.block_number),
        timestamp: Number(blockRow.timestamp),
        previousHash: blockRow.previous_hash,
        merkleRoot: blockRow.merkle_root,
        nonce: Number(blockRow.nonce),
        hash: blockRow.hash,
        minedBy: blockRow.mined_by,
        difficulty: Number(blockRow.difficulty)
      } : void 0,
      tx: {
        txHash: txRow.tx_hash,
        electionId: txRow.election_id,
        ballotCommitment: txRow.ballot_commitment,
        timestamp: Number(txRow.timestamp),
        blockNumber: Number(txRow.block_number),
        receiptHash: txRow.receipt_hash,
        signature: txRow.signature,
        status: txRow.status
      }
    });
  });
  router.post("/receipts/:receiptCode/email", requireAuth, async (req, res) => {
    const voter = req.auth.voter;
    const code = decodeURIComponent(req.params.receiptCode || "").trim().toUpperCase();
    const receipt = db.prepare("SELECT * FROM receipts WHERE UPPER(receipt_code) = ?").get(code);
    if (!receipt) {
      res.status(404).json({ success: false, message: "Voting receipt not found." });
      return;
    }
    const isOwner = receipt.voter_id === voter.id;
    const isAdmin = ["admin", "system_admin"].includes(voter.role);
    if (!isOwner && !isAdmin) {
      res.status(403).json({ success: false, message: "Access denied to this receipt." });
      return;
    }
    if (!voter.email_verified) {
      res.status(400).json({
        success: false,
        message: "Verify your email address first before requesting email receipt delivery."
      });
      return;
    }
    const verifyUrl = `${getAppBaseUrl(req)}/?verifyReceipt=${encodeURIComponent(receipt.receipt_code)}`;
    const emailRes = await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: `ElectraChain Voting Receipt \u2014 ${receipt.receipt_code}`,
      text: `ElectraChain Official Receipt Copy

Receipt Reference: ${receipt.receipt_code}
Election: ${receipt.election_title} (${receipt.election_id})
Constituency: ${receipt.constituency}
Status: ${String(receipt.status).toUpperCase()}
Block Number: #${receipt.block_number}
Transaction Hash: ${receipt.tx_hash}
Cryptographic Receipt Hash: ${receipt.receipt_hash}
Verify Online: ${verifyUrl}
Issued At: ${receipt.issued_at}

Privacy Guarantee: Candidate selection and personal Voter ID are excluded.`,
      triggerType: "vote_accepted",
      safeSummary: `Receipt email delivery requested (${receipt.receipt_code})`,
      allowRetry: true
    });
    if (!emailRes.delivered) {
      res.status(503).json({
        success: false,
        providerConfigured: emailRes.providerConfigured,
        delivery: emailRes,
        message: emailRes.failureMessage || "Email delivery failed."
      });
      return;
    }
    res.json({
      success: true,
      delivery: emailRes,
      message: `Privacy-safe receipt sent to ${maskEmail(voter.email)}.`
    });
  });
  router.get("/voter/me/dashboard", requireAuth, (req, res) => {
    const voter = req.auth.voter;
    const docs = db.prepare("SELECT * FROM identity_documents WHERE voter_id = ? ORDER BY uploaded_at DESC LIMIT 5").all(voter.id);
    const receipts = db.prepare("SELECT * FROM receipts WHERE voter_id = ? ORDER BY issued_at DESC").all(voter.id);
    const notifications = db.prepare("SELECT * FROM notifications WHERE voter_id = ? ORDER BY created_at DESC LIMIT 30").all(voter.id);
    const faceChecks = db.prepare("SELECT * FROM face_verifications WHERE voter_id = ? ORDER BY created_at DESC LIMIT 10").all(voter.id);
    const elections = db.prepare("SELECT * FROM elections ORDER BY start_date ASC").all();
    const constituency = voter.constituency_id ? db.prepare("SELECT * FROM constituencies WHERE id = ?").get(voter.constituency_id) : void 0;
    const electionStatuses = elections.map((e) => ({
      election: formatElectionRow(e),
      eligibility: evaluateEligibility(voter, e, req.auth.token)
    }));
    res.json({
      success: true,
      voter: formatVoterRow(voter),
      constituencyRecord: constituency ? {
        id: constituency.id,
        officialCode: constituency.official_code,
        name: constituency.name,
        district: constituency.district,
        state: constituency.state,
        sourceReference: constituency.source_reference,
        verificationStatus: constituency.verification_status
      } : null,
      documents: docs.map((d) => ({
        id: d.id,
        voterId: d.voter_id,
        fileName: d.file_name,
        mimeType: d.mime_type,
        fileSize: Number(d.file_size),
        uploadedAt: d.uploaded_at,
        ocrStatus: d.ocr_status,
        ocrExtractedEpic: d.ocr_extracted_epic || void 0,
        ocrExtractedName: d.ocr_extracted_name || void 0,
        ocrExtractedDob: d.ocr_extracted_dob || void 0,
        ocrExtractedGender: d.ocr_extracted_gender || void 0,
        ocrExtractedConstituency: d.ocr_extracted_constituency || void 0,
        discrepancies: JSON.parse(d.discrepancies_json || "[]"),
        reviewStatus: d.review_status,
        reviewedBy: d.reviewed_by || void 0,
        reviewedAt: d.reviewed_at || void 0,
        reviewReason: d.review_reason || void 0,
        retentionExpiresAt: d.retention_expires_at
      })),
      receipts: receipts.map((r) => ({
        receiptCode: r.receipt_code,
        receiptHash: r.receipt_hash,
        electionId: r.election_id,
        electionTitle: r.election_title,
        constituency: r.constituency,
        txHash: r.tx_hash,
        blockNumber: Number(r.block_number),
        status: r.status,
        issuedAt: r.issued_at,
        isDemo: Boolean(r.is_demo)
      })),
      notifications: notifications.map((n) => ({
        id: n.id,
        voterId: n.voter_id,
        channel: n.channel,
        triggerType: n.trigger_type,
        recipientMasked: n.recipient_masked,
        subject: n.subject || void 0,
        summary: n.summary,
        provider: n.provider,
        providerMessageId: n.provider_message_id || void 0,
        status: n.status,
        failureCode: n.failure_code || void 0,
        failureMessage: n.failure_message || void 0,
        retryCount: Number(n.retry_count || 0),
        createdAt: n.created_at,
        updatedAt: n.updated_at
      })),
      faceVerifications: faceChecks.map((f) => ({
        id: f.id,
        voterId: f.voter_id,
        electionId: f.election_id || void 0,
        purpose: f.purpose,
        consentGiven: Boolean(f.consent_given),
        livenessPassed: Boolean(f.liveness_passed),
        blinkCount: Number(f.blink_count),
        motionScore: Number(f.motion_score),
        similarityScore: Number(f.similarity_score),
        threshold: Number(f.threshold),
        outcome: f.outcome,
        reason: f.reason,
        createdAt: f.created_at,
        reviewedBy: f.reviewed_by || void 0,
        reviewedAt: f.reviewed_at || void 0,
        reviewDecision: f.review_decision || "pending"
      })),
      electionStatuses
    });
  });
  router.get("/blockchain", (_req, res) => {
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });
  router.post("/blockchain/tamper", (req, res) => {
    const blockNum = Number(req.body?.blockNumber ?? 1);
    const tx = db.prepare("SELECT * FROM ballot_transactions WHERE block_number = ? LIMIT 1").get(blockNum);
    if (!tx) {
      res.status(400).json({ success: false, message: `No transactions found in Block #${blockNum} to tamper.` });
      return;
    }
    if (tx.tx_hash !== "0xTAMPERED_INVALID_HASH_DEADBEEF") {
      setAppConfigJson("tamper_backup", {
        originalTxHash: tx.tx_hash,
        originalBallotCommitment: tx.ballot_commitment,
        blockNumber: blockNum
      });
    }
    db.prepare(
      `UPDATE ballot_transactions
       SET tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF', ballot_commitment = '0xTAMPERED_MALICIOUS_PAYLOAD'
       WHERE tx_hash = ?`
    ).run(tx.tx_hash);
    addSecurityAlert(
      "critical",
      "BLOCKCHAIN_TAMPER",
      `CRITICAL INTEGRITY FAILURE: Block #${blockNum} contents were modified! Merkle root and block hash validation failed.`,
      `${getClientIp(req)} (Demo Simulation)`
    );
    addAuditLog("TAMPER_DETECTED", "Integrity Sentinel", `Cryptographic mismatch detected on Block #${blockNum}`);
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });
  router.post("/blockchain/restore", (_req, res) => {
    const backup = getAppConfigJson(
      "tamper_backup",
      null
    );
    const tampered = db.prepare(`SELECT * FROM ballot_transactions WHERE tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF'`).all();
    if (tampered.length > 0) {
      if (backup?.originalTxHash) {
        db.prepare(
          `UPDATE ballot_transactions
           SET tx_hash = ?, ballot_commitment = ?
           WHERE tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF'`
        ).run(backup.originalTxHash, backup.originalBallotCommitment || null);
        db.prepare("DELETE FROM app_config WHERE key = ?").run("tamper_backup");
      } else {
        resetAllDemoData();
      }
    }
    addAuditLog("LEDGER_RESTORED", "System Admin", "Blockchain ledger re-synchronized and cryptographic validity restored");
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });
  router.get("/voters/lookup/:epic", (req, res) => {
    const clean = decodeURIComponent(req.params.epic || "").trim().toUpperCase();
    const voter = db.prepare("SELECT * FROM voters WHERE UPPER(epic_number) = ?").get(clean);
    if (!voter) {
      res.json({
        found: false,
        isEligible: false,
        status: "NOT_FOUND",
        notes: "Voter ID / EPIC number not found in electoral roll. Please register first."
      });
      return;
    }
    const isEligible = voter.verification_status === "verified" && Boolean(voter.is_registered_for_election);
    res.json({
      found: true,
      voter: formatVoterRow(voter),
      isEligible,
      status: String(voter.verification_status).toUpperCase(),
      notes: isEligible ? voter.is_demo_account ? "Identity confirmed in DEMO test registry. Eligible for matching DEMO constituency elections." : "Identity verified by Election Verification Officer. Eligible for matching constituency elections." : voter.verification_status === "pending" ? "Identity record found, but verification is pending contact/document/officer approval." : `Identity record status is ${String(voter.verification_status).toUpperCase()}.`
    });
  });
}

// server/worker.ts
var DEFAULT_NOTIF_CONFIG = {
  reminderDaysBefore: [7, 1],
  smsFooter: "ElectraChain Secure Voting",
  emailSignature: "ElectraChain Election Verification Authority",
  autoRetryEnabled: true,
  maxRetries: 3
};
function normalizeConstituencyName2(name) {
  return String(name || "").toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/g, "").trim();
}
async function processNotificationQueueOnce() {
  const cfg = getAppConfigJson("notification_config", DEFAULT_NOTIF_CONFIG);
  let retried = 0;
  let remindersSent = 0;
  if (cfg.autoRetryEnabled) {
    const pendingRetries = db.prepare(`
        SELECT * FROM notifications
        WHERE status = 'retry_scheduled' AND retry_payload_json IS NOT NULL
        ORDER BY updated_at ASC
        LIMIT 25
      `).all();
    for (const row of pendingRetries) {
      if (Number(row.retry_count || 0) >= Number(cfg.maxRetries || 3)) {
        db.prepare(`
          UPDATE notifications
          SET status = 'failed', failure_code = COALESCE(failure_code, 'MAX_RETRIES_EXCEEDED'),
              retry_payload_json = NULL, updated_at = ?
          WHERE id = ?
        `).run((/* @__PURE__ */ new Date()).toISOString(), row.id);
        continue;
      }
      try {
        const payload = JSON.parse(row.retry_payload_json);
        if (row.channel === "sms" && payload.toMobile && payload.body) {
          await sendRealSms({
            existingNotificationId: row.id,
            voterId: row.voter_id,
            toMobile: payload.toMobile,
            body: payload.body,
            triggerType: row.trigger_type,
            safeSummary: payload.safeSummary || row.summary,
            allowRetry: true
          });
          retried++;
        } else if (row.channel === "email" && payload.toEmail && payload.subject && payload.text) {
          await sendRealEmail({
            existingNotificationId: row.id,
            voterId: row.voter_id,
            toEmail: payload.toEmail,
            subject: payload.subject,
            text: payload.text,
            triggerType: row.trigger_type,
            safeSummary: payload.safeSummary || row.summary,
            allowRetry: true
          });
          retried++;
        }
      } catch {
      }
    }
  }
  const reminderDays = Array.isArray(cfg.reminderDaysBefore) ? cfg.reminderDaysBefore : [7, 1];
  const candidateElections = db.prepare(`
      SELECT * FROM elections
      WHERE status IN ('upcoming', 'scheduled', 'active')
        AND verification_state IN ('verified', 'demo')
    `).all();
  const nowMs = Date.now();
  const verifiedVoters = db.prepare(`
      SELECT * FROM voters
      WHERE verification_status = 'verified' AND is_registered_for_election = 1 AND is_demo_account = 0
    `).all();
  for (const elec of candidateElections) {
    const startMs = new Date(elec.start_date).getTime();
    if (Number.isNaN(startMs)) continue;
    const msUntilStart = startMs - nowMs;
    const hoursUntilStart = msUntilStart / (1e3 * 60 * 60);
    for (const daysBefore of reminderDays) {
      const targetHours = daysBefore * 24;
      if (hoursUntilStart <= 0 || hoursUntilStart > targetHours) continue;
      for (const voter of verifiedVoters) {
        const sameConst = voter.constituency_id && elec.constituency_id && voter.constituency_id === elec.constituency_id || normalizeConstituencyName2(voter.constituency) === normalizeConstituencyName2(elec.constituency);
        if (!sameConst) continue;
        const voted = JSON.parse(voter.has_voted_elections_json || "[]");
        if (voted.includes(elec.id)) continue;
        if (voter.mobile_verified && voter.sms_notifications_enabled) {
          const dedupeKey = `reminder:${elec.id}:${voter.id}:${daysBefore}d:sms`;
          const exists = db.prepare("SELECT 1 FROM notifications WHERE dedupe_key = ?").get(dedupeKey);
          if (!exists) {
            await sendRealSms({
              voterId: voter.id,
              toMobile: voter.mobile,
              body: `${cfg.smsFooter}: Reminder \u2014 "${elec.title}" (${elec.constituency}) starts on ${new Date(elec.start_date).toLocaleString()} (${elec.timezone}).`,
              triggerType: "election_reminder",
              safeSummary: `${daysBefore}-day election reminder SMS for ${elec.id}`,
              allowRetry: true,
              dedupeKey
            });
            remindersSent++;
          }
        }
        if (voter.email_verified && voter.email_notifications_enabled) {
          const dedupeKey = `reminder:${elec.id}:${voter.id}:${daysBefore}d:email`;
          const exists = db.prepare("SELECT 1 FROM notifications WHERE dedupe_key = ?").get(dedupeKey);
          if (!exists) {
            await sendRealEmail({
              voterId: voter.id,
              toEmail: voter.email,
              subject: `ElectraChain Reminder (${daysBefore}d): ${elec.title}`,
              text: `Hello ${voter.full_name},

This is an automated reminder that "${elec.title}" for ${elec.constituency} begins at ${elec.start_date} (${elec.timezone}).
Source: ${elec.source_reference}

${cfg.emailSignature}`,
              triggerType: "election_reminder",
              safeSummary: `${daysBefore}-day election reminder email for ${elec.id}`,
              allowRetry: true,
              dedupeKey
            });
            remindersSent++;
          }
        }
      }
    }
  }
  const { purgedDocs, purgedTemplates } = purgeExpiredRetentionData();
  return { retried, remindersSent, purgedDocs, purgedTemplates };
}

// server/routes/adminVoterRoutes.ts
function registerAdminVoterRoutes(router) {
  router.post("/admin/setup-passcode", (req, res) => {
    const status = getProviderStatus();
    if (!status.adminSetupRequired) {
      res.status(409).json({ success: false, message: "Admin passcode is already configured." });
      return;
    }
    const { passcode } = req.body || {};
    if (!passcode || String(passcode).trim().length < 8) {
      res.status(400).json({ success: false, message: "Passcode must be at least 8 characters." });
      return;
    }
    setAppConfigJson("admin_passcode_hash", hashPassword(String(passcode).trim()));
    addAuditLog("ADMIN_PASSCODE_CONFIGURED", "System Setup", "Initial Election Authority passcode configured.");
    res.json({ success: true, message: "Election Authority admin passcode configured." });
  });
  router.get("/admin/overview", requireOfficerOrAdmin, (req, res) => {
    const voters = db.prepare("SELECT * FROM voters ORDER BY registered_at DESC").all().map(
      formatVoterRow
    );
    const documents = db.prepare(`
          SELECT d.*, v.full_name as voter_name, v.epic_number
          FROM identity_documents d
          JOIN voters v ON v.id = d.voter_id
          ORDER BY d.uploaded_at DESC
        `).all().map((d) => ({
      id: d.id,
      voterId: d.voter_id,
      voterName: d.voter_name,
      epicNumber: d.epic_number,
      fileName: d.file_name,
      mimeType: d.mime_type,
      fileSize: Number(d.file_size),
      uploadedAt: d.uploaded_at,
      ocrStatus: d.ocr_status,
      ocrExtractedEpic: d.ocr_extracted_epic || void 0,
      ocrExtractedName: d.ocr_extracted_name || void 0,
      ocrExtractedDob: d.ocr_extracted_dob || void 0,
      ocrExtractedGender: d.ocr_extracted_gender || void 0,
      ocrExtractedConstituency: d.ocr_extracted_constituency || void 0,
      discrepancies: JSON.parse(d.discrepancies_json || "[]"),
      reviewStatus: d.review_status,
      reviewedBy: d.reviewed_by || void 0,
      reviewedAt: d.reviewed_at || void 0,
      reviewReason: d.review_reason || void 0,
      retentionExpiresAt: d.retention_expires_at
    }));
    const faceReviews = db.prepare(`
          SELECT f.*, v.full_name as voter_name, v.epic_number
          FROM face_verifications f
          JOIN voters v ON v.id = f.voter_id
          WHERE (f.outcome IN ('manual_review', 'failed') OR f.purpose = 'manual_review_request')
            AND COALESCE(f.review_decision, 'pending') != 'superseded'
          ORDER BY CASE WHEN COALESCE(f.review_decision, 'pending') = 'pending' THEN 0 ELSE 1 END, f.created_at DESC
          LIMIT 50
        `).all().map((f) => ({
      id: f.id,
      voterId: f.voter_id,
      voterName: f.voter_name,
      epicNumber: f.epic_number,
      electionId: f.election_id || void 0,
      purpose: f.purpose,
      consentGiven: Boolean(f.consent_given),
      livenessPassed: Boolean(f.liveness_passed),
      blinkCount: Number(f.blink_count),
      motionScore: Number(f.motion_score),
      similarityScore: Number(f.similarity_score),
      threshold: Number(f.threshold),
      outcome: f.outcome,
      reason: f.reason,
      createdAt: f.created_at,
      reviewedBy: f.reviewed_by || void 0,
      reviewedAt: f.reviewed_at || void 0,
      reviewDecision: f.review_decision || "pending"
    }));
    const notifications = db.prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 80").all().map((n) => ({
      id: n.id,
      voterId: n.voter_id,
      channel: n.channel,
      triggerType: n.trigger_type,
      recipientMasked: n.recipient_masked,
      subject: n.subject || void 0,
      summary: n.summary,
      provider: n.provider,
      providerMessageId: n.provider_message_id || void 0,
      status: n.status,
      failureCode: n.failure_code || void 0,
      failureMessage: n.failure_message || void 0,
      retryCount: Number(n.retry_count || 0),
      createdAt: n.created_at,
      updatedAt: n.updated_at
    }));
    const constituencies = db.prepare("SELECT * FROM constituencies ORDER BY name ASC").all().map((c) => ({
      id: c.id,
      officialCode: c.official_code,
      name: c.name,
      district: c.district,
      state: c.state,
      sourceReference: c.source_reference,
      verificationStatus: c.verification_status,
      updatedAt: c.updated_at
    }));
    const elections = db.prepare("SELECT * FROM elections ORDER BY updated_at DESC").all().map(formatElectionRow);
    const notificationConfig = getAppConfigJson("notification_config", {
      reminderDaysBefore: [7, 1],
      smsFooter: "ElectraChain Secure Voting",
      emailSignature: "ElectraChain Election Verification Authority",
      autoRetryEnabled: true,
      maxRetries: 3
    });
    addAuditLog("ADMIN_OVERVIEW_ACCESSED", req.auth.voter.epic_number, `Accessed officer/admin portal (Role: ${req.auth.role})`);
    res.json({
      success: true,
      voters,
      documents,
      faceReviews,
      notifications,
      constituencies,
      elections,
      notificationConfig,
      providerStatus: getProviderStatus()
    });
  });
  router.post("/admin/voters/:id/status", requireOfficerOrAdmin, (req, res) => {
    const { status, constituencyVerified } = req.body || {};
    const allowed = ["verified", "pending", "needs_correction", "rejected", "ineligible"];
    if (!allowed.includes(status)) {
      res.status(400).json({ success: false, message: "Invalid verification status." });
      return;
    }
    const voter = db.prepare("SELECT * FROM voters WHERE id = ?").get(req.params.id);
    if (!voter) {
      res.status(404).json({ success: false, message: "Voter not found." });
      return;
    }
    const age = calculateAgeYears(voter.dob);
    if (status === "verified" && age !== null && age < 18) {
      res.status(400).json({ success: false, message: "Cannot verify underage voter (< 18 years)." });
      return;
    }
    const isApproved = status === "verified";
    db.prepare(
      `UPDATE voters
       SET verification_status = ?, is_registered_for_election = ?, constituency_verified = ?
       WHERE id = ?`
    ).run(status, isApproved ? 1 : 0, constituencyVerified !== void 0 ? constituencyVerified ? 1 : 0 : isApproved ? 1 : 0, voter.id);
    addAuditLog(
      "VOTER_STATUS_CHANGED",
      req.auth.voter.epic_number,
      `Officer set voter ${voter.epic_number} status to ${String(status).toUpperCase()}`
    );
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({ success: true, voter: formatVoterRow(updated) });
  });
  router.post("/admin/voters/:id/role", requireElectionOrSysAdmin, (req, res) => {
    const { role } = req.body || {};
    const allowedRoles = ["voter", "verification_officer", "admin", "system_admin", "observer"];
    if (!allowedRoles.includes(role)) {
      res.status(400).json({ success: false, message: "Invalid user role." });
      return;
    }
    const voter = db.prepare("SELECT * FROM voters WHERE id = ?").get(req.params.id);
    if (!voter) {
      res.status(404).json({ success: false, message: "User record not found." });
      return;
    }
    db.prepare("UPDATE voters SET role = ? WHERE id = ?").run(role, voter.id);
    addAuditLog("USER_ROLE_ASSIGNED", req.auth.voter.epic_number, `Assigned role "${role}" to ${voter.epic_number}`);
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({ success: true, voter: formatVoterRow(updated) });
  });
  router.post("/admin/documents/:id/review", requireOfficerOrAdmin, (req, res) => {
    const { decision, reason } = req.body || {};
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ success: false, message: 'Decision must be "approved" or "rejected".' });
      return;
    }
    const doc = db.prepare("SELECT * FROM identity_documents WHERE id = ?").get(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: "Identity document not found." });
      return;
    }
    const voter = db.prepare("SELECT * FROM voters WHERE id = ?").get(doc.voter_id);
    const age = voter ? calculateAgeYears(voter.dob) : null;
    const isAdult = age === null || age >= 18;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const reviewer = req.auth.voter.epic_number;
    db.prepare(
      `UPDATE identity_documents
       SET review_status = ?, reviewed_by = ?, reviewed_at = ?, review_reason = ?
       WHERE id = ?`
    ).run(decision, reviewer, nowIso, String(reason || ""), doc.id);
    if (decision === "approved" && isAdult) {
      db.prepare(
        `UPDATE voters
         SET document_status = 'approved', verification_status = 'verified',
             is_registered_for_election = 1, constituency_verified = 1
         WHERE id = ?`
      ).run(doc.voter_id);
    } else if (decision === "approved" && !isAdult) {
      db.prepare(
        `UPDATE voters
         SET document_status = 'approved', verification_status = 'ineligible',
             is_registered_for_election = 0
         WHERE id = ?`
      ).run(doc.voter_id);
    } else {
      db.prepare(
        `UPDATE voters
         SET document_status = 'rejected', verification_status = 'needs_correction',
             is_registered_for_election = 0
         WHERE id = ?`
      ).run(doc.voter_id);
    }
    addAuditLog(
      "DOCUMENT_REVIEW_DECISION",
      reviewer,
      `Document ${doc.id} marked ${decision.toUpperCase()}. Reason: ${reason || "Officer verified"}`
    );
    res.json({
      success: true,
      message: decision === "approved" && !isAdult ? "Document approved, but voter remains INELIGIBLE due to minimum age (<18)." : `Document review recorded as ${decision}.`
    });
  });
  router.post("/admin/face-reviews/:id/decision", requireOfficerOrAdmin, (req, res) => {
    const { decision, reason } = req.body || {};
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ success: false, message: 'Decision must be "approved" or "rejected".' });
      return;
    }
    const row = db.prepare("SELECT * FROM face_verifications WHERE id = ?").get(req.params.id);
    if (!row) {
      res.status(404).json({ success: false, message: "Identity review request not found." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const reviewer = req.auth.voter.epic_number;
    const resolvedReason = String(reason || row.reason);
    db.prepare(
      `UPDATE face_verifications
       SET review_decision = ?, reviewed_by = ?, reviewed_at = ?, reason = ?
       WHERE id = ?`
    ).run(decision, reviewer, nowIso, resolvedReason, row.id);
    db.prepare(
      `UPDATE face_verifications
       SET review_decision = ?, reviewed_by = ?, reviewed_at = ?
       WHERE voter_id = ? AND id != ? AND COALESCE(review_decision, 'pending') = 'pending'
         AND (outcome = 'manual_review' OR purpose IN ('manual_review_request', 'enrollment'))`
    ).run(decision, reviewer, nowIso, row.voter_id, row.id);
    db.prepare("UPDATE voters SET face_review_status = ? WHERE id = ?").run(
      decision === "approved" ? "manual_approved" : "rejected",
      row.voter_id
    );
    addAuditLog(
      "IDENTITY_REVIEW_DECISION",
      reviewer,
      `Manual identity review ${row.id} ${decision.toUpperCase()} for voter ${row.voter_id}`
    );
    res.json({ success: true, message: `Manual identity review ${decision}.` });
  });
  router.put("/admin/notification-config", requireElectionOrSysAdmin, (req, res) => {
    const { reminderDaysBefore, smsFooter, emailSignature, autoRetryEnabled, maxRetries } = req.body || {};
    const days = Array.isArray(reminderDaysBefore) ? reminderDaysBefore.map(Number).filter((n) => Number.isFinite(n) && n > 0 && n <= 30) : [7, 1];
    const nextCfg = {
      reminderDaysBefore: days.length > 0 ? days : [7, 1],
      smsFooter: String(smsFooter || "ElectraChain Secure Voting").slice(0, 80),
      emailSignature: String(emailSignature || "ElectraChain Election Verification Authority").slice(0, 120),
      autoRetryEnabled: autoRetryEnabled !== false,
      maxRetries: Math.min(10, Math.max(1, Number(maxRetries || 3)))
    };
    setAppConfigJson("notification_config", nextCfg);
    addAuditLog("NOTIFICATION_CONFIG_UPDATED", req.auth.voter.epic_number, `Reminder days: [${nextCfg.reminderDaysBefore.join(", ")}], autoRetry=${nextCfg.autoRetryEnabled}`);
    res.json({ success: true, notificationConfig: nextCfg });
  });
  router.post("/admin/providers/test-email", requireOfficerOrAdmin, async (req, res) => {
    const toEmail = String(req.body?.toEmail || req.auth.voter.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ success: false, message: "Provide a valid recipient email address." });
      return;
    }
    const result = await sendRealEmail({
      voterId: req.auth.voter.id,
      toEmail,
      subject: "ElectraChain Email Delivery Verification Test",
      text: "This is a live test email from ElectraChain Voting System confirming your server Email API / SMTP key is working.",
      triggerType: "admin_provider_test",
      safeSummary: "Admin provider test email"
    });
    res.status(result.delivered ? 200 : 503).json({
      success: result.delivered,
      provider: result.provider,
      providerMessageId: result.providerMessageId,
      message: result.delivered ? `Test email sent successfully via ${result.provider} to ${toEmail}.` : result.failureMessage || "Email provider not configured."
    });
  });
  router.post("/admin/notifications/process-queue", requireOfficerOrAdmin, async (req, res) => {
    const summary = await processNotificationQueueOnce();
    addAuditLog("NOTIFICATION_QUEUE_PROCESSED", req.auth.voter.epic_number, `Retried=${summary.retried}, Reminders=${summary.remindersSent}, PurgedDocs=${summary.purgedDocs}`);
    res.json({ success: true, ...summary });
  });
  router.post("/admin/alerts/:id/resolve", requireOfficerOrAdmin, (req, res) => {
    db.prepare("UPDATE security_alerts SET resolved = 1 WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });
  router.post("/admin/reset-demo", requireOfficerOrAdmin, (_req, res) => {
    resetAllDemoData();
    addAuditLog("DEMO_RESET", "System Admin", "Academic demo database and blockchain ledger reset to baseline.");
    res.json({ success: true, message: "Demo state reset to baseline." });
  });
}

// server/routes/adminElectionRoutes.ts
import crypto8 from "node:crypto";
function registerAdminElectionRoutes(router) {
  router.post("/admin/constituencies", requireElectionOrSysAdmin, (req, res) => {
    const { officialCode, name, district, state, sourceReference, verificationStatus } = req.body || {};
    if (!officialCode || !name || !district || !state || !sourceReference) {
      res.status(400).json({ success: false, message: "All constituency fields and source reference are required." });
      return;
    }
    const id = `const-${crypto8.randomUUID().slice(0, 8)}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(`
      INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(officialCode).trim().toUpperCase(),
      String(name).trim(),
      String(district).trim(),
      String(state).trim(),
      String(sourceReference).trim(),
      verificationStatus === "verified" ? "verified" : verificationStatus === "pending_verification" ? "pending_verification" : "demo",
      nowIso
    );
    addAuditLog("CONSTITUENCY_ADDED", req.auth.voter.epic_number, `Constituency "${name}" (${officialCode}) added with source: ${sourceReference}`);
    res.status(201).json({ success: true, id });
  });
  router.patch("/admin/constituencies/:id/verify", requireElectionOrSysAdmin, (req, res) => {
    const { verificationStatus } = req.body || {};
    if (!["verified", "pending_verification", "demo"].includes(verificationStatus)) {
      res.status(400).json({ success: false, message: "Invalid verification status." });
      return;
    }
    db.prepare("UPDATE constituencies SET verification_status = ?, updated_at = ? WHERE id = ?").run(
      verificationStatus,
      (/* @__PURE__ */ new Date()).toISOString(),
      req.params.id
    );
    addAuditLog("CONSTITUENCY_VERIFIED", req.auth.voter.epic_number, `Constituency ${req.params.id} marked ${verificationStatus}`);
    res.json({ success: true });
  });
  router.post("/admin/elections/sync-official", requireElectionOrSysAdmin, async (req, res) => {
    const feed = await fetchOfficialElectionFeed();
    if (!feed.ok || !feed.elections) {
      res.status(feed.configured ? 502 : 503).json({
        success: false,
        configured: feed.configured,
        message: feed.errorMessage
      });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    let syncedCount = 0;
    for (const item of feed.elections) {
      if (!item.id || !item.title || !item.constituency || !item.startDate || !item.endDate) continue;
      db.prepare(`
        INSERT INTO elections (
          id, title, type, description, country, state, district, constituency_id, constituency,
          notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
          candidates_json, results_published, source_type, source_reference, verification_state,
          verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'official_api', ?, 'verified', ?, ?, 0, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          start_date = excluded.start_date,
          end_date = excluded.end_date,
          status = excluded.status,
          candidates_json = excluded.candidates_json,
          source_reference = excluded.source_reference,
          last_synced_at = excluded.last_synced_at,
          updated_at = excluded.updated_at
      `).run(
        String(item.id),
        String(item.title),
        String(item.type || "Parliamentary"),
        String(item.description || "Synchronized from authorized election authority API."),
        String(item.country || "India"),
        String(item.state || ""),
        String(item.district || ""),
        item.constituencyId || null,
        String(item.constituency),
        item.notificationDate || nowIso,
        String(item.startDate),
        String(item.endDate),
        String(item.timezone || "Asia/Kolkata"),
        String(item.status || "scheduled"),
        Number(item.totalEligibleVoters || 0),
        Number(item.totalVotesCast || 0),
        JSON.stringify(Array.isArray(item.candidates) ? item.candidates : []),
        item.resultsPublished ? 1 : 0,
        String(item.sourceReference || process.env.OFFICIAL_ELECTION_API_URL),
        "Synced from official election authority feed.",
        nowIso,
        Number(item.maxSelections || 1),
        req.auth.voter.epic_number,
        nowIso
      );
      syncedCount++;
    }
    addAuditLog("OFFICIAL_ELECTION_FEED_SYNCED", req.auth.voter.epic_number, `Synchronized ${syncedCount} verified election record(s) from official feed.`);
    res.json({ success: true, syncedCount, message: `Synchronized ${syncedCount} election record(s) from official feed.` });
  });
  router.post("/admin/elections", requireElectionOrSysAdmin, async (req, res) => {
    const {
      title,
      type,
      description,
      country,
      constituencyId,
      constituency,
      state,
      district,
      notificationDate,
      startDate,
      endDate,
      timezone,
      status,
      sourceType,
      sourceReference,
      verificationState,
      isDemo,
      maxSelections,
      candidates
    } = req.body || {};
    if (!title || !constituency || !sourceReference) {
      res.status(400).json({
        success: false,
        message: "Election title, constituency, and official/admin source reference are required."
      });
      return;
    }
    const elecId = `elec-${Date.now()}-${crypto8.randomInt(100, 999)}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const resolvedStart = startDate || nowIso;
    const resolvedEnd = endDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1e3).toISOString();
    const demoFlag = isDemo !== false && sourceType !== "official_api";
    const resolvedVerification = verificationState && ["verified", "pending_verification", "unverified", "demo"].includes(verificationState) ? verificationState : demoFlag ? "demo" : "verified";
    const candList = Array.isArray(candidates) && candidates.length > 0 ? candidates.map((c, idx) => ({
      id: `cand-${Date.now()}-${idx + 1}`,
      electionId: elecId,
      constituencyId: constituencyId || void 0,
      name: c.name || `Candidate ${idx + 1}`,
      party: c.party || "Independent",
      symbol: c.symbol || (idx === 0 ? "Torch of Unity" : "Wheel of Progress"),
      symbolIcon: c.symbolIcon || (idx === 0 ? "\u{1F5FD}" : "\u2699\uFE0F"),
      avatarUrl: c.avatarUrl || (idx % 2 === 0 ? "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80" : "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80"),
      age: Number(c.age || 42),
      education: c.education || "Public Administration",
      manifesto: Array.isArray(c.manifesto) ? c.manifesto : ["Transparent governance & digital services"],
      developmentPlans: c.developmentPlans || "Constituency modernization roadmap.",
      color: idx % 2 === 0 ? "#3B82F6" : "#F59E0B",
      approvalStatus: c.approvalStatus || "approved"
    })) : [];
    db.prepare(`
      INSERT INTO elections (
        id, title, type, description, country, state, district, constituency_id, constituency,
        notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
        candidates_json, results_published, source_type, source_reference, verification_state,
        verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5000, 0, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      elecId,
      String(title).trim(),
      String(type || "Demo"),
      String(description || "Administrator-scheduled election record."),
      String(country || "India").trim(),
      String(state || "Maharashtra").trim(),
      String(district || "Mumbai South Central").trim(),
      constituencyId || null,
      String(constituency).trim(),
      notificationDate || nowIso,
      resolvedStart,
      resolvedEnd,
      String(timezone || "Asia/Kolkata"),
      String(status || "active"),
      JSON.stringify(candList),
      String(sourceType || (demoFlag ? "demo" : "admin_verified")),
      String(sourceReference).trim(),
      resolvedVerification,
      demoFlag ? "Academic demo election created by administrator." : "Administrator-entered verified election record.",
      nowIso,
      demoFlag ? 1 : 0,
      Math.max(1, Number(maxSelections || 1)),
      req.auth.voter.epic_number,
      nowIso
    );
    addAuditLog(
      "ELECTION_CREATED",
      req.auth.voter.epic_number,
      `Election "${title}" created (Source: ${sourceReference}, Status: ${status || "active"}, Verification: ${resolvedVerification}, Demo: ${demoFlag})`
    );
    const eligibleVoters = db.prepare("SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0").all("verified");
    let notifiedCount = 0;
    if (resolvedVerification === "verified" || resolvedVerification === "demo") {
      for (const v of eligibleVoters) {
        const sameConst = constituencyId && v.constituency_id === constituencyId || normalizeConstituencyName(v.constituency) === normalizeConstituencyName(String(constituency));
        if (!sameConst) continue;
        notifiedCount++;
        if (v.mobile_verified && v.sms_notifications_enabled) {
          await sendRealSms({
            voterId: v.id,
            toMobile: v.mobile,
            body: `ElectraChain Notice: "${title}" scheduled for ${constituency}. Window: ${new Date(resolvedStart).toLocaleDateString()} to ${new Date(resolvedEnd).toLocaleDateString()}.`,
            triggerType: "election_scheduled",
            safeSummary: `Election schedule notice SMS for ${elecId}`,
            allowRetry: true
          });
        }
        if (v.email_verified && v.email_notifications_enabled) {
          await sendRealEmail({
            voterId: v.id,
            toEmail: v.email,
            subject: `ElectraChain Election Notice: ${title}`,
            text: `Election: ${title}
Constituency: ${constituency}
Source: ${sourceReference}
Voting Window: ${resolvedStart} to ${resolvedEnd} (${timezone || "Asia/Kolkata"})`,
            triggerType: "election_scheduled",
            safeSummary: `Election schedule notice email for ${elecId}`,
            allowRetry: true
          });
        }
      }
    }
    const created = db.prepare("SELECT * FROM elections WHERE id = ?").get(elecId);
    res.status(201).json({
      success: true,
      election: formatElectionRow(created),
      notifiedEligibleVoters: notifiedCount
    });
  });
  router.put("/admin/elections/:id", requireElectionOrSysAdmin, async (req, res) => {
    const elec = db.prepare("SELECT * FROM elections WHERE id = ?").get(req.params.id);
    if (!elec) {
      res.status(404).json({ success: false, message: "Election not found." });
      return;
    }
    const {
      startDate,
      endDate,
      timezone,
      notificationDate,
      sourceReference,
      verificationState,
      maxSelections
    } = req.body || {};
    const nextStart = startDate || elec.start_date;
    const nextEnd = endDate || elec.end_date;
    const nextTz = timezone || elec.timezone;
    const nextNotifDate = notificationDate !== void 0 ? notificationDate : elec.notification_date;
    const nextSource = sourceReference || elec.source_reference;
    const nextVerif = verificationState || elec.verification_state;
    const nextMaxSel = maxSelections ? Math.max(1, Number(maxSelections)) : elec.max_selections;
    db.prepare(`
      UPDATE elections
      SET start_date = ?, end_date = ?, timezone = ?, notification_date = ?,
          source_reference = ?, verification_state = ?, max_selections = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStart,
      nextEnd,
      nextTz,
      nextNotifDate,
      nextSource,
      nextVerif,
      nextMaxSel,
      (/* @__PURE__ */ new Date()).toISOString(),
      elec.id
    );
    addAuditLog(
      "ELECTION_SCHEDULE_UPDATED",
      req.auth.voter.epic_number,
      `Updated election ${elec.id} schedule/metadata (window: ${nextStart} to ${nextEnd}, verified=${nextVerif})`
    );
    const eligibleVoters = db.prepare("SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0").all("verified");
    for (const v of eligibleVoters) {
      const sameConst = elec.constituency_id && v.constituency_id === elec.constituency_id || normalizeConstituencyName(v.constituency) === normalizeConstituencyName(elec.constituency);
      if (!sameConst) continue;
      if (v.mobile_verified && v.sms_notifications_enabled) {
        await sendRealSms({
          voterId: v.id,
          toMobile: v.mobile,
          body: `ElectraChain Update: Schedule updated for "${elec.title}". New window: ${new Date(nextStart).toLocaleString()} to ${new Date(nextEnd).toLocaleString()} (${nextTz}).`,
          triggerType: "schedule_changed",
          safeSummary: `Schedule update SMS for ${elec.id}`,
          allowRetry: true
        });
      }
      if (v.email_verified && v.email_notifications_enabled) {
        await sendRealEmail({
          voterId: v.id,
          toEmail: v.email,
          subject: `ElectraChain Schedule Update: ${elec.title}`,
          text: `Election: ${elec.title}
Constituency: ${elec.constituency}
Updated Window: ${nextStart} to ${nextEnd} (${nextTz})
Source Reference: ${nextSource}`,
          triggerType: "schedule_changed",
          safeSummary: `Schedule update email for ${elec.id}`,
          allowRetry: true
        });
      }
    }
    const updated = db.prepare("SELECT * FROM elections WHERE id = ?").get(elec.id);
    res.json({ success: true, election: formatElectionRow(updated) });
  });
  router.patch("/admin/elections/:id/status", requireElectionOrSysAdmin, async (req, res) => {
    const { status, resultsPublished, verificationState } = req.body || {};
    const elec = db.prepare("SELECT * FROM elections WHERE id = ?").get(req.params.id);
    if (!elec) {
      res.status(404).json({ success: false, message: "Election not found." });
      return;
    }
    const nextStatus = status || elec.status;
    const nextPub = resultsPublished !== void 0 ? resultsPublished ? 1 : 0 : elec.results_published;
    const nextVerif = verificationState || elec.verification_state;
    db.prepare("UPDATE elections SET status = ?, results_published = ?, verification_state = ?, updated_at = ? WHERE id = ?").run(
      nextStatus,
      nextPub,
      nextVerif,
      (/* @__PURE__ */ new Date()).toISOString(),
      elec.id
    );
    addAuditLog(
      resultsPublished ? "RESULTS_PUBLISHED" : "ELECTION_STATUS_UPDATED",
      req.auth.voter.epic_number,
      `Election ${elec.id} status=${nextStatus}, verification=${nextVerif}, resultsPublished=${Boolean(nextPub)}`
    );
    if (nextStatus === "cancelled" && elec.status !== "cancelled") {
      const eligibleVoters = db.prepare("SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0").all("verified");
      for (const v of eligibleVoters) {
        const sameConst = elec.constituency_id && v.constituency_id === elec.constituency_id || normalizeConstituencyName(v.constituency) === normalizeConstituencyName(elec.constituency);
        if (!sameConst) continue;
        if (v.mobile_verified && v.sms_notifications_enabled) {
          await sendRealSms({
            voterId: v.id,
            toMobile: v.mobile,
            body: `ElectraChain Notice: Election "${elec.title}" (${elec.constituency}) has been CANCELLED.`,
            triggerType: "schedule_changed",
            safeSummary: `Cancellation notice SMS for ${elec.id}`,
            allowRetry: true
          });
        }
        if (v.email_verified && v.email_notifications_enabled) {
          await sendRealEmail({
            voterId: v.id,
            toEmail: v.email,
            subject: `ElectraChain Election Cancelled: ${elec.title}`,
            text: `Notice: The scheduled election "${elec.title}" for ${elec.constituency} has been marked CANCELLED by an authorized election administrator.`,
            triggerType: "schedule_changed",
            safeSummary: `Cancellation notice email for ${elec.id}`,
            allowRetry: true
          });
        }
      }
    }
    const updated = db.prepare("SELECT * FROM elections WHERE id = ?").get(elec.id);
    res.json({ success: true, election: formatElectionRow(updated) });
  });
  router.post("/admin/elections/:id/candidates", requireElectionOrSysAdmin, (req, res) => {
    const elec = db.prepare("SELECT * FROM elections WHERE id = ?").get(req.params.id);
    if (!elec) {
      res.status(404).json({ success: false, message: "Election not found." });
      return;
    }
    const { name, party, symbol, symbolIcon, age, education, manifesto, developmentPlans, approvalStatus } = req.body || {};
    if (!name || !party || !symbol) {
      res.status(400).json({ success: false, message: "Candidate name, party, and election symbol are required." });
      return;
    }
    const candidates = JSON.parse(elec.candidates_json || "[]");
    const newCand = {
      id: `cand-${Date.now()}-${crypto8.randomInt(100, 999)}`,
      electionId: elec.id,
      constituencyId: elec.constituency_id || void 0,
      name: String(name).trim(),
      party: String(party).trim(),
      symbol: String(symbol).trim(),
      symbolIcon: String(symbolIcon || "\u{1F5F3}\uFE0F"),
      avatarUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80",
      age: Number(age || 40),
      education: String(education || "Public Administration"),
      manifesto: Array.isArray(manifesto) ? manifesto : [String(manifesto || "Transparent civic governance")],
      developmentPlans: String(developmentPlans || "Constituency infrastructure & civic service improvements."),
      color: "#3B82F6",
      approvalStatus: approvalStatus && ["approved", "pending", "rejected"].includes(approvalStatus) ? approvalStatus : "pending"
    };
    candidates.push(newCand);
    db.prepare("UPDATE elections SET candidates_json = ?, updated_at = ? WHERE id = ?").run(
      JSON.stringify(candidates),
      (/* @__PURE__ */ new Date()).toISOString(),
      elec.id
    );
    addAuditLog("CANDIDATE_ADDED", req.auth.voter.epic_number, `Candidate "${newCand.name}" added to ${elec.id} (status: ${newCand.approvalStatus})`);
    const updated = db.prepare("SELECT * FROM elections WHERE id = ?").get(elec.id);
    res.status(201).json({ success: true, candidate: newCand, election: formatElectionRow(updated) });
  });
  router.patch("/admin/elections/:id/candidates/:candidateId", requireElectionOrSysAdmin, (req, res) => {
    const elec = db.prepare("SELECT * FROM elections WHERE id = ?").get(req.params.id);
    if (!elec) {
      res.status(404).json({ success: false, message: "Election not found." });
      return;
    }
    const { approvalStatus } = req.body || {};
    if (!["approved", "pending", "rejected"].includes(approvalStatus)) {
      res.status(400).json({ success: false, message: "Approval status must be approved, pending, or rejected." });
      return;
    }
    const candidates = JSON.parse(elec.candidates_json || "[]");
    const idx = candidates.findIndex((c) => c.id === req.params.candidateId);
    if (idx === -1) {
      res.status(404).json({ success: false, message: "Candidate not found in election." });
      return;
    }
    candidates[idx].approvalStatus = approvalStatus;
    db.prepare("UPDATE elections SET candidates_json = ?, updated_at = ? WHERE id = ?").run(
      JSON.stringify(candidates),
      (/* @__PURE__ */ new Date()).toISOString(),
      elec.id
    );
    addAuditLog("CANDIDATE_APPROVAL_UPDATED", req.auth.voter.epic_number, `Candidate ${candidates[idx].name} in ${elec.id} marked ${approvalStatus.toUpperCase()}`);
    const updated = db.prepare("SELECT * FROM elections WHERE id = ?").get(elec.id);
    res.json({ success: true, election: formatElectionRow(updated) });
  });
}

// server/routes/candidateHistoryRoutes.ts
import crypto9 from "node:crypto";
function buildFullCandidateRecord(profileRow) {
  const historyRows = db.prepare(
    `SELECT * FROM candidate_election_history WHERE candidate_id = ? ORDER BY election_year DESC`
  ).all(profileRow.id);
  const projectRows = db.prepare(
    `SELECT * FROM candidate_projects WHERE candidate_id = ? ORDER BY category ASC, id ASC`
  ).all(profileRow.id);
  const promiseRows = db.prepare(
    `SELECT * FROM candidate_promises WHERE candidate_id = ? ORDER BY election_year DESC`
  ).all(profileRow.id);
  const attendanceRow = db.prepare(`SELECT * FROM candidate_attendance_records WHERE candidate_id = ?`).get(profileRow.id);
  const sourceRows = db.prepare(`SELECT * FROM candidate_sources WHERE candidate_id = ? ORDER BY id ASC`).all(profileRow.id);
  const mapProject = (p) => ({
    id: p.id,
    category: p.category,
    projectName: p.project_name,
    description: p.description,
    location: p.location,
    startDate: p.start_date || "Data Not Available",
    completionDate: p.completion_date || "Data Not Available",
    status: p.status || "Data Not Available",
    sourceName: p.source_name,
    sourceUrl: p.source_url,
    verificationDate: p.verification_date
  });
  return {
    id: profileRow.id,
    name: profileRow.name,
    photoUrl: profileRow.photo_url || null,
    partyName: profileRow.party_name,
    partySymbol: profileRow.party_symbol,
    partySymbolIcon: profileRow.party_symbol_icon || "\u{1F3DB}\uFE0F",
    state: profileRow.state,
    constituency: profileRow.constituency,
    electionType: profileRow.election_type,
    previousElectionsContested: profileRow.previous_elections_contested === null || profileRow.previous_elections_contested === void 0 ? null : Number(profileRow.previous_elections_contested),
    previousElectionsWon: profileRow.previous_elections_won === null || profileRow.previous_elections_won === void 0 ? null : Number(profileRow.previous_elections_won),
    previousElectionsLost: profileRow.previous_elections_lost === null || profileRow.previous_elections_lost === void 0 ? null : Number(profileRow.previous_elections_lost),
    politicalExperience: profileRow.political_experience || "Data Not Available",
    educationalQualifications: profileRow.educational_qualifications || "Data Not Available",
    criminalCasesSummary: profileRow.criminal_cases_summary || "Data Not Available",
    declaredAssets: profileRow.declared_assets || "Data Not Available",
    declaredLiabilities: profileRow.declared_liabilities || "Data Not Available",
    verificationDate: profileRow.verification_date,
    isDemoData: Boolean(profileRow.is_demo_data),
    attendance: attendanceRow ? {
      houseName: attendanceRow.house_name,
      termLabel: attendanceRow.term_label,
      attendancePercent: attendanceRow.attendance_percent === null || attendanceRow.attendance_percent === void 0 ? null : Number(attendanceRow.attendance_percent),
      debatesParticipated: attendanceRow.debates_participated === null || attendanceRow.debates_participated === void 0 ? null : Number(attendanceRow.debates_participated),
      questionsRaised: attendanceRow.questions_raised === null || attendanceRow.questions_raised === void 0 ? null : Number(attendanceRow.questions_raised),
      privateMemberBills: attendanceRow.private_member_bills === null || attendanceRow.private_member_bills === void 0 ? null : Number(attendanceRow.private_member_bills),
      committeeParticipation: attendanceRow.committee_participation || "Data Not Available",
      note: attendanceRow.note || void 0,
      sourceName: attendanceRow.source_name,
      sourceUrl: attendanceRow.source_url,
      verificationDate: attendanceRow.verification_date
    } : null,
    electionHistory: historyRows.map((h) => ({
      id: h.id,
      electionYear: h.election_year,
      electionType: h.election_type,
      constituency: h.constituency,
      state: h.state,
      partyName: h.party_name,
      votesReceived: h.votes_received === null || h.votes_received === void 0 ? null : Number(h.votes_received),
      outcome: h.outcome,
      opponentDetails: h.opponent_details || "Data Not Available",
      marginVotes: h.margin_votes === null || h.margin_votes === void 0 ? null : Number(h.margin_votes),
      sourceName: h.source_name,
      sourceUrl: h.source_url,
      verificationDate: h.verification_date
    })),
    developmentProjects: projectRows.filter((p) => p.category === "development_project").map(mapProject),
    publicWelfareWork: projectRows.filter((p) => p.category === "public_welfare").map(mapProject),
    previousPromises: promiseRows.map((p) => ({
      id: p.id,
      electionYear: p.election_year,
      promiseText: p.promise_text,
      completionStatus: p.completion_status || "Data Not Available",
      evidenceNote: p.evidence_note || "Data Not Available",
      sourceName: p.source_name,
      sourceUrl: p.source_url,
      verificationDate: p.verification_date
    })),
    sources: sourceRows.map((s) => ({
      sourceName: s.source_name,
      sourceUrl: s.source_url,
      recordScope: s.record_scope,
      lastVerifiedDate: s.last_verified_date
    }))
  };
}
function registerCandidateHistoryRoutes(router) {
  router.get("/candidates/history", (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase();
    const state = String(req.query.state || "").trim();
    const constituency = String(req.query.constituency || "").trim();
    const party = String(req.query.party || "").trim();
    const electionType = String(req.query.electionType || "").trim();
    const includeDemo = String(req.query.includeDemo || "all").trim();
    const sort = String(req.query.sort || "name_asc").trim();
    const conditions = [];
    const params = [];
    if (q) {
      conditions.push(
        "(LOWER(name) LIKE ? OR LOWER(constituency) LIKE ? OR LOWER(party_name) LIKE ? OR LOWER(state) LIKE ?)"
      );
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (state) {
      conditions.push("LOWER(state) = LOWER(?)");
      params.push(state);
    }
    if (constituency) {
      conditions.push("LOWER(constituency) = LOWER(?)");
      params.push(constituency);
    }
    if (party) {
      conditions.push("LOWER(party_name) = LOWER(?)");
      params.push(party);
    }
    if (electionType) {
      conditions.push("LOWER(election_type) = LOWER(?)");
      params.push(electionType);
    }
    if (includeDemo === "verified_only") {
      conditions.push("is_demo_data = 0");
    } else if (includeDemo === "demo_only") {
      conditions.push("is_demo_data = 1");
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderClause = sort === "name_desc" ? "ORDER BY is_demo_data ASC, name DESC" : sort === "constituency_asc" ? "ORDER BY is_demo_data ASC, constituency ASC, name ASC" : "ORDER BY is_demo_data ASC, name ASC";
    const rows = db.prepare(`SELECT * FROM candidate_profiles ${whereClause} ${orderClause}`).all(...params);
    const allMetaRows = db.prepare("SELECT state, constituency, party_name, election_type FROM candidate_profiles").all();
    const uniqueSorted = (vals) => Array.from(new Set(vals.filter(Boolean))).sort((a, b) => a.localeCompare(b));
    res.json({
      success: true,
      neutralityNotice: "ElectraChain maintains strict political neutrality. Candidates are ordered neutrally with factual public records and never ranked or recommended.",
      candidates: rows.map(buildFullCandidateRecord),
      filters: {
        states: uniqueSorted(allMetaRows.map((r) => r.state)),
        constituencies: uniqueSorted(allMetaRows.map((r) => r.constituency)),
        parties: uniqueSorted(allMetaRows.map((r) => r.party_name)),
        electionTypes: uniqueSorted(allMetaRows.map((r) => r.election_type))
      }
    });
  });
  router.get("/candidates/history/:id", (req, res) => {
    const row = db.prepare("SELECT * FROM candidate_profiles WHERE id = ?").get(req.params.id);
    if (!row) {
      res.status(404).json({ success: false, message: "Candidate history profile not found." });
      return;
    }
    res.json({
      success: true,
      candidate: buildFullCandidateRecord(row)
    });
  });
  router.post("/admin/candidate-history", requireElectionOrSysAdmin, (req, res) => {
    const {
      name,
      photoUrl,
      partyName,
      partySymbol,
      partySymbolIcon,
      state,
      constituency,
      electionType,
      politicalExperience,
      educationalQualifications,
      criminalCasesSummary,
      declaredAssets,
      declaredLiabilities,
      sourceName,
      sourceUrl,
      isDemoData
    } = req.body || {};
    if (!name || !partyName || !state || !constituency || !sourceName || !sourceUrl) {
      res.status(400).json({
        success: false,
        message: "Name, party, state, constituency, official source name, and source URL are required."
      });
      return;
    }
    const id = `pub-${crypto9.randomUUID().slice(0, 8)}`;
    const verifiedDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO candidate_profiles (
        id, name, photo_url, party_name, party_symbol, party_symbol_icon,
        state, constituency, election_type, political_experience, educational_qualifications,
        criminal_cases_summary, declared_assets, declared_liabilities, verification_date, is_demo_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(name).trim(),
      photoUrl ? String(photoUrl).trim() : null,
      String(partyName).trim(),
      String(partySymbol || "Data Not Available").trim(),
      String(partySymbolIcon || "\u{1F3DB}\uFE0F"),
      String(state).trim(),
      String(constituency).trim(),
      String(electionType || "Lok Sabha Elections (General Elections)").trim(),
      String(politicalExperience || "Data Not Available").trim(),
      String(educationalQualifications || "Data Not Available").trim(),
      String(criminalCasesSummary || "Data Not Available").trim(),
      String(declaredAssets || "Data Not Available").trim(),
      String(declaredLiabilities || "Data Not Available").trim(),
      verifiedDate,
      isDemoData ? 1 : 0
    );
    db.prepare(`
      INSERT INTO candidate_sources (id, candidate_id, source_name, source_url, record_scope, last_verified_date)
      VALUES (?, ?, ?, ?, 'Primary Profile Record', ?)
    `).run(`src-${crypto9.randomUUID().slice(0, 8)}`, id, String(sourceName).trim(), String(sourceUrl).trim(), verifiedDate);
    addAuditLog("CANDIDATE_HISTORY_ADDED", req.auth.voter.epic_number, `Added factual candidate profile "${name}" (${constituency}, ${state}) verified from ${sourceName}`);
    const created = db.prepare("SELECT * FROM candidate_profiles WHERE id = ?").get(id);
    res.status(201).json({ success: true, candidate: buildFullCandidateRecord(created) });
  });
  router.post("/admin/candidate-history/:id/projects", requireElectionOrSysAdmin, (req, res) => {
    const profile = db.prepare("SELECT * FROM candidate_profiles WHERE id = ?").get(req.params.id);
    if (!profile) {
      res.status(404).json({ success: false, message: "Candidate profile not found." });
      return;
    }
    const { category, projectName, description, location, startDate, completionDate, status, sourceName, sourceUrl } = req.body || {};
    const validStatuses = ["Completed", "In Progress", "Pending", "Delayed", "Data Not Available"];
    const safeStatus = validStatuses.includes(status) ? status : "Data Not Available";
    if (!projectName || !description || !location || !sourceName || !sourceUrl) {
      res.status(400).json({ success: false, message: "Project name, description, location, source name, and source URL are required." });
      return;
    }
    const verifiedDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO candidate_projects (
        id, candidate_id, category, project_name, description, location,
        start_date, completion_date, status, source_name, source_url, verification_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `proj-${crypto9.randomUUID().slice(0, 8)}`,
      profile.id,
      category === "public_welfare" ? "public_welfare" : "development_project",
      String(projectName).trim(),
      String(description).trim(),
      String(location).trim(),
      String(startDate || "Data Not Available").trim(),
      String(completionDate || "Data Not Available").trim(),
      safeStatus,
      String(sourceName).trim(),
      String(sourceUrl).trim(),
      verifiedDate
    );
    const updated = db.prepare("SELECT * FROM candidate_profiles WHERE id = ?").get(profile.id);
    res.status(201).json({ success: true, candidate: buildFullCandidateRecord(updated) });
  });
  router.post("/admin/candidate-history/:id/promises", requireElectionOrSysAdmin, (req, res) => {
    const profile = db.prepare("SELECT * FROM candidate_profiles WHERE id = ?").get(req.params.id);
    if (!profile) {
      res.status(404).json({ success: false, message: "Candidate profile not found." });
      return;
    }
    const { electionYear, promiseText, completionStatus, evidenceNote, sourceName, sourceUrl } = req.body || {};
    const validStatuses = ["Completed", "Partially Completed", "Not Completed", "In Progress", "Verification Pending", "Data Not Available"];
    const safeStatus = validStatuses.includes(completionStatus) ? completionStatus : "Data Not Available";
    if (!promiseText || !sourceName || !sourceUrl) {
      res.status(400).json({ success: false, message: "Promise text, source name, and source URL are required." });
      return;
    }
    const verifiedDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO candidate_promises (
        id, candidate_id, election_year, promise_text, completion_status, evidence_note,
        source_name, source_url, verification_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `prom-${crypto9.randomUUID().slice(0, 8)}`,
      profile.id,
      String(electionYear || "Data Not Available").trim(),
      String(promiseText).trim(),
      safeStatus,
      String(evidenceNote || "Data Not Available").trim(),
      String(sourceName).trim(),
      String(sourceUrl).trim(),
      verifiedDate
    );
    const updated = db.prepare("SELECT * FROM candidate_profiles WHERE id = ?").get(profile.id);
    res.status(201).json({ success: true, candidate: buildFullCandidateRecord(updated) });
  });
}

// server/routes.ts
function createApiRouter() {
  const router = express.Router();
  router.use(express.json({ limit: "4mb" }));
  router.use(attachOptionalAuth);
  router.get("/bootstrap", (req, res) => {
    const electionsRows = db.prepare("SELECT * FROM elections ORDER BY updated_at DESC").all();
    const constituencyRows = db.prepare("SELECT * FROM constituencies ORDER BY name ASC").all();
    const blocks = getBlocksWithTransactions();
    const integrity = checkBlockchainIntegrity();
    const alertRows = db.prepare("SELECT * FROM security_alerts ORDER BY timestamp DESC LIMIT 100").all();
    const auditRows = db.prepare("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100").all();
    const tallyRows = db.prepare("SELECT election_id, candidate_id, vote_count FROM anonymous_ballot_tallies").all();
    const demoVoterRows = db.prepare("SELECT * FROM voters WHERE is_demo_account = 1 ORDER BY id ASC").all();
    const talliesByElection = {};
    for (const r of tallyRows) {
      if (!talliesByElection[r.election_id]) talliesByElection[r.election_id] = {};
      talliesByElection[r.election_id][r.candidate_id] = Number(r.vote_count);
    }
    res.json({
      success: true,
      currentUser: req.auth ? formatVoterRow(req.auth.voter) : null,
      elections: electionsRows.map(formatElectionRow),
      constituencies: constituencyRows.map((c) => ({
        id: c.id,
        officialCode: c.official_code,
        name: c.name,
        district: c.district,
        state: c.state,
        sourceReference: c.source_reference,
        verificationStatus: c.verification_status,
        updatedAt: c.updated_at
      })),
      blocks,
      integrity,
      talliesByElection,
      alerts: alertRows.map((a) => ({
        id: a.id,
        timestamp: a.timestamp,
        severity: a.severity,
        type: a.type,
        message: a.message,
        ipAddress: a.ip_address,
        resolved: Boolean(a.resolved)
      })),
      auditLogs: auditRows.map((l) => ({
        id: l.id,
        timestamp: l.timestamp,
        action: l.action,
        performedBy: l.performed_by,
        details: l.details,
        txHash: l.tx_hash || void 0
      })),
      demoPersonas: demoVoterRows.map(formatVoterRow),
      providerStatus: getProviderStatus()
    });
  });
  router.get("/providers/status", (_req, res) => {
    res.json({ success: true, ...getProviderStatus() });
  });
  router.post("/auth/register", async (req, res) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`register:${ip}`, 25, 15 * 60 * 1e3);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many registration requests. Please retry in ${rate.retryAfterSec}s.`
      });
      return;
    }
    const {
      fullName,
      dob,
      gender,
      epicNumber,
      state,
      district,
      constituencyId,
      constituency,
      mobile,
      email,
      password,
      consentGiven,
      smsNotificationsEnabled,
      emailNotificationsEnabled
    } = req.body || {};
    if (!fullName || String(fullName).trim().length < 3) {
      res.status(400).json({ success: false, message: "Full legal name must be at least 3 characters." });
      return;
    }
    const validGenders = ["Male", "Female", "Other", "Prefer not to say"];
    const safeGender = validGenders.includes(gender) ? gender : "Prefer not to say";
    const epicValidation = validateVoterIdFormat(String(epicNumber || ""));
    if (!epicValidation.valid) {
      res.status(400).json({ success: false, message: epicValidation.reason });
      return;
    }
    const age = calculateAgeYears(String(dob || ""));
    if (age === null) {
      res.status(400).json({ success: false, message: "A valid date of birth is required." });
      return;
    }
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ success: false, message: "A valid email address is required." });
      return;
    }
    const cleanMobile = String(mobile || "").trim();
    if (cleanMobile.replace(/\D/g, "").length < 10) {
      res.status(400).json({ success: false, message: "A valid mobile number (at least 10 digits) is required." });
      return;
    }
    if (!password || String(password).length < 6) {
      res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
      return;
    }
    if (!consentGiven) {
      res.status(400).json({
        success: false,
        message: "Informed consent for identity verification and data processing is required."
      });
      return;
    }
    const protectedRef = generateProtectedVoterRef(epicValidation.normalized);
    const existing = db.prepare("SELECT id FROM voters WHERE epic_number = ? OR voter_id_protected_ref = ? OR LOWER(email) = ?").get(epicValidation.normalized, protectedRef, cleanEmail);
    if (existing) {
      res.status(409).json({
        success: false,
        message: "A voter record with this Voter ID or email address already exists."
      });
      return;
    }
    let constRow;
    if (constituencyId) {
      constRow = db.prepare("SELECT * FROM constituencies WHERE id = ?").get(String(constituencyId));
      if (!constRow) {
        res.status(400).json({ success: false, message: "Selected constituency record does not exist." });
        return;
      }
    } else if (constituency) {
      constRow = db.prepare("SELECT * FROM constituencies WHERE LOWER(name) = LOWER(?)").get(String(constituency).trim());
    }
    if (!constRow) {
      constRow = db.prepare("SELECT * FROM constituencies ORDER BY id ASC LIMIT 1").get();
    }
    const resolvedConstId = constRow?.id || "const-42";
    const resolvedConstName = constRow?.name || "South Central Parliamentary";
    const resolvedState = String(state || constRow?.state || "Maharashtra").trim();
    const resolvedDistrict = String(district || constRow?.district || "Mumbai South Central").trim();
    const officialCheck = await verifyVoterAgainstOfficialService({
      epicNumber: epicValidation.normalized,
      fullName: String(fullName).trim(),
      dob: String(dob)
    });
    const status = age < 18 ? "ineligible" : "pending";
    const voterId = `voter-${crypto10.randomUUID()}`;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const smsOptIn = smsNotificationsEnabled === false ? 0 : 1;
    const emailOptIn = emailNotificationsEnabled === false ? 0 : 1;
    db.prepare(`
      INSERT INTO voters (
        id, epic_number, voter_id_protected_ref, full_name, gender, email, mobile, dob,
        state, district, constituency_id, constituency, constituency_verified,
        verification_status, is_registered_for_election, has_voted_elections_json,
        registered_at, role, password_hash, failed_login_attempts,
        mobile_verified, email_verified, consent_given, consent_timestamp,
        document_status, face_enrolled, face_review_status,
        sms_notifications_enabled, email_notifications_enabled, is_demo_account
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '[]', ?, 'voter', ?, 0, 0, 0, 1, ?, 'not_submitted', 0, 'not_started', ?, ?, 0)
    `).run(
      voterId,
      epicValidation.normalized,
      protectedRef,
      String(fullName).trim(),
      safeGender,
      cleanEmail,
      cleanMobile,
      String(dob),
      resolvedState,
      resolvedDistrict,
      resolvedConstId,
      resolvedConstName,
      officialCheck.verified ? 1 : 0,
      status,
      nowIso,
      hashPassword(String(password)),
      nowIso,
      smsOptIn,
      emailOptIn
    );
    const sessionToken = generateSessionToken();
    const now = Date.now();
    db.prepare("INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").run(
      sessionToken,
      voterId,
      "voter",
      now,
      now + 12 * 60 * 60 * 1e3
    );
    addAuditLog(
      "VOTER_REGISTRATION",
      epicValidation.normalized,
      `New voter registered (${resolvedConstName}). Initial status: ${status.toUpperCase()} (${officialCheck.reason})`
    );
    const smsRes = smsOptIn ? await sendRealSms({
      voterId,
      toMobile: cleanMobile,
      body: `ElectraChain: Registration received for ${resolvedConstName}. Next step: verify mobile, email, and upload Voter ID.`,
      triggerType: "registration_completed",
      safeSummary: "Registration acknowledgement SMS",
      allowRetry: true
    }) : null;
    const emailRes = emailOptIn ? await sendRealEmail({
      voterId,
      toEmail: cleanEmail,
      subject: "ElectraChain \u2014 Registration Received (Pending Verification)",
      text: `Hello ${String(fullName).trim()},

Your ElectraChain registration has been recorded with status: ${status.toUpperCase()}.
Constituency: ${resolvedConstName} (${resolvedDistrict}, ${resolvedState})

Next steps:
1. Verify your mobile number and email address.
2. Upload your Voter ID document for OCR & officer review.
3. Enroll your live face reference.

Note: ${officialCheck.reason}`,
      triggerType: "registration_completed",
      safeSummary: "Registration acknowledgement email",
      allowRetry: true
    }) : null;
    const createdRow = db.prepare("SELECT * FROM voters WHERE id = ?").get(voterId);
    res.status(201).json({
      success: true,
      message: status === "ineligible" ? "Registration recorded, but voter is ineligible due to minimum age requirement (18+)." : `Registration submitted! Account is marked Pending Verification until mobile, email, Voter ID document, and officer checks are completed. (${officialCheck.reason})`,
      token: sessionToken,
      voter: formatVoterRow(createdRow),
      officialVerification: officialCheck,
      notifications: { sms: smsRes, email: emailRes }
    });
  });
  router.post("/auth/login", (req, res) => {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || "").trim();
    const ip = getClientIp(req);
    if (!cleanId || !password) {
      res.status(400).json({ success: false, message: "Voter ID/Email and password are required." });
      return;
    }
    const voter = db.prepare("SELECT * FROM voters WHERE UPPER(epic_number) = UPPER(?) OR LOWER(email) = LOWER(?)").get(cleanId, cleanId);
    if (!voter) {
      addSecurityAlert("medium", "UNAUTHORIZED_ACCESS", `Failed login attempt for unknown identifier "${cleanId}"`, ip);
      res.status(401).json({ success: false, message: "Invalid Voter ID / Email or password." });
      return;
    }
    const now = Date.now();
    if (voter.locked_until && Number(voter.locked_until) > now) {
      const waitMin = Math.ceil((Number(voter.locked_until) - now) / 6e4);
      res.status(423).json({
        success: false,
        message: `Account temporarily locked after repeated failed attempts. Retry in ${waitMin} minute(s).`
      });
      return;
    }
    let valid = verifyPassword(String(password), voter.password_hash);
    if (!valid && ["admin", "system_admin"].includes(voter.role)) {
      const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
      if (envAdminPass && String(password) === envAdminPass) {
        valid = true;
      } else {
        const claimed = db.prepare("SELECT value FROM app_config WHERE key = ?").get("admin_passcode_hash");
        if (claimed?.value && verifyPassword(String(password), claimed.value)) {
          valid = true;
        }
      }
    }
    if (!valid) {
      const attempts = Number(voter.failed_login_attempts || 0) + 1;
      const MAX_ATTEMPTS = 3;
      const remaining = Math.max(0, MAX_ATTEMPTS - attempts);
      const lockedUntil = attempts >= MAX_ATTEMPTS ? now + 5 * 60 * 1e3 : null;
      db.prepare("UPDATE voters SET failed_login_attempts = ?, locked_until = ? WHERE id = ?").run(
        attempts,
        lockedUntil,
        voter.id
      );
      if (lockedUntil) {
        addSecurityAlert(
          "high",
          "FAILED_LOGINS",
          `Brute-force protection: Account ${voter.epic_number} locked for 5 minutes after ${MAX_ATTEMPTS} failed login attempts.`,
          ip
        );
      }
      res.status(401).json({
        success: false,
        message: remaining > 0 ? `Incorrect password. ${remaining} attempt(s) remaining before security lockout.` : "Incorrect password. Account locked for 5 minutes.",
        attemptsRemaining: remaining
      });
      return;
    }
    db.prepare("UPDATE voters SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?").run(voter.id);
    const token = generateSessionToken();
    db.prepare("INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").run(
      token,
      voter.id,
      voter.role,
      now,
      now + 12 * 60 * 60 * 1e3
    );
    addAuditLog("USER_LOGIN", voter.epic_number, `Authenticated via server session (Role: ${voter.role})`);
    const freshVoter = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({
      success: true,
      message: "Login successful.",
      token,
      user: formatVoterRow(freshVoter)
    });
  });
  router.post("/auth/demo-switch", (req, res) => {
    const { voterId } = req.body || {};
    if (!voterId) {
      if (req.auth) {
        db.prepare("DELETE FROM sessions WHERE token = ?").run(req.auth.token);
        clearSessionVotingGrants(req.auth.token);
      }
      res.json({ success: true, token: null, user: null });
      return;
    }
    const demoVoter = db.prepare("SELECT * FROM voters WHERE id = ? AND is_demo_account = 1").get(voterId);
    if (!demoVoter) {
      res.status(403).json({
        success: false,
        message: "1-Click persona switching is only permitted for seeded Demo accounts."
      });
      return;
    }
    const token = generateSessionToken();
    const now = Date.now();
    db.prepare("INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").run(
      token,
      demoVoter.id,
      demoVoter.role,
      now,
      now + 12 * 60 * 60 * 1e3
    );
    res.json({
      success: true,
      token,
      user: formatVoterRow(demoVoter)
    });
  });
  router.post("/auth/logout", requireAuth, (req, res) => {
    const token = req.auth.token;
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    db.prepare("UPDATE otp_challenges SET consumed_at = ? WHERE session_token = ? AND consumed_at IS NULL").run(
      Date.now(),
      token
    );
    clearSessionVotingGrants(token);
    res.json({ success: true, message: "Logged out and session invalidated." });
  });
  router.post("/auth/contact/send-otp", requireAuth, async (req, res) => {
    const { channel } = req.body || {};
    if (channel !== "mobile" && channel !== "email") {
      res.status(400).json({ success: false, message: 'Channel must be "mobile" or "email".' });
      return;
    }
    const voter = req.auth.voter;
    const rate = checkRateLimit(`contact_otp:${voter.id}:${channel}`, 8, 60 * 60 * 1e3);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `OTP rate limit reached. Retry in ${rate.retryAfterSec}s.`
      });
      return;
    }
    const recent = db.prepare(
      `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`
    ).get(voter.id, channel === "mobile" ? "mobile_verify" : "email_verify");
    if (recent?.created_at && Date.now() - recent.created_at < 30 * 1e3) {
      const waitSec = Math.ceil((30 * 1e3 - (Date.now() - recent.created_at)) / 1e3);
      res.status(429).json({
        success: false,
        message: `Please wait ${waitSec}s before requesting another verification code.`
      });
      return;
    }
    const challengeId = `otp-${crypto10.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const verifyToken = channel === "email" ? crypto10.randomBytes(24).toString("hex") : null;
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1e3;
    const purpose = channel === "mobile" ? "mobile_verify" : "email_verify";
    db.prepare("UPDATE otp_challenges SET consumed_at = ? WHERE voter_id = ? AND purpose = ? AND consumed_at IS NULL").run(
      now,
      voter.id,
      purpose
    );
    const verifyUrl = verifyToken ? `${getAppBaseUrl(req)}/?verifyEmailToken=${encodeURIComponent(verifyToken)}` : "";
    const delivery = channel === "mobile" ? await sendRealSms({
      voterId: voter.id,
      toMobile: voter.mobile,
      body: `ElectraChain Mobile Verification Code: ${otp}. Expires in 5 minutes. Do not share this code.`,
      triggerType: "mobile_verification",
      safeSummary: "Mobile ownership verification OTP (code redacted)"
    }) : await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: "ElectraChain \u2014 Verify Your Email Address",
      text: `Hello ${voter.full_name},

Confirm your ElectraChain email address using either method below (valid for 5 minutes):

1. Verification Link: ${verifyUrl}
2. One-Time Email Code: ${otp}

If you did not request this, you can safely ignore this message.`,
      triggerType: "email_verification",
      safeSummary: "Email ownership verification link & OTP (code redacted)"
    });
    db.prepare(`
      INSERT INTO otp_challenges (
        challenge_id, voter_id, election_id, session_token, purpose, channel,
        otp_hash, verify_token, expires_at, attempts, max_attempts, delivery_status, provider_message_id, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, 5, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      req.auth.token,
      purpose,
      channel,
      otpHash,
      verifyToken,
      expiresAt,
      delivery.status,
      delivery.providerMessageId || null,
      now
    );
    if (!delivery.delivered) {
      res.status(503).json({
        success: false,
        providerConfigured: delivery.providerConfigured,
        deliveryStatus: delivery.status,
        failureCode: delivery.failureCode,
        message: delivery.failureMessage || "Verification message could not be delivered.",
        destinationMasked: channel === "mobile" ? maskMobile(voter.mobile) : maskEmail(voter.email)
      });
      return;
    }
    res.json({
      success: true,
      challengeId,
      expiresAt,
      cooldownSeconds: 30,
      deliveryStatus: delivery.status,
      providerMessageId: delivery.providerMessageId,
      destinationMasked: channel === "mobile" ? maskMobile(voter.mobile) : maskEmail(voter.email),
      message: channel === "mobile" ? `A 6-digit verification code was sent to ${maskMobile(voter.mobile)}.` : `A verification link and 6-digit code were sent to ${maskEmail(voter.email)}.`
    });
  });
  router.post("/auth/contact/verify", requireAuth, (req, res) => {
    const { challengeId, otp, channel } = req.body || {};
    const voter = req.auth.voter;
    const purpose = channel === "mobile" ? "mobile_verify" : "email_verify";
    const challenge = db.prepare("SELECT * FROM otp_challenges WHERE challenge_id = ? AND voter_id = ? AND purpose = ?").get(String(challengeId || ""), voter.id, purpose);
    if (!challenge) {
      res.status(400).json({ success: false, message: "Verification challenge not found. Request a new code." });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: "This verification code has already been used or replaced." });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: "Verification code has expired. Please request a new code." });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: "Too many failed OTP attempts. Please request a new code." });
      return;
    }
    const isValid = verifyOtpHash(challenge.challenge_id, String(otp || ""), challenge.otp_hash);
    if (!isValid) {
      const nextAttempts = Number(challenge.attempts) + 1;
      db.prepare("UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?").run(
        nextAttempts,
        challenge.challenge_id
      );
      res.status(400).json({
        success: false,
        message: `Incorrect verification code. ${Math.max(0, Number(challenge.max_attempts) - nextAttempts)} attempt(s) remaining.`
      });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare("UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ?").run(Date.now(), challenge.challenge_id);
    if (channel === "mobile") {
      db.prepare("UPDATE voters SET mobile_verified = 1, mobile_verified_at = ? WHERE id = ?").run(nowIso, voter.id);
      addAuditLog("MOBILE_VERIFIED", voter.epic_number, `Mobile ownership confirmed (${maskMobile(voter.mobile)})`);
    } else {
      db.prepare("UPDATE voters SET email_verified = 1, email_verified_at = ? WHERE id = ?").run(nowIso, voter.id);
      addAuditLog("EMAIL_VERIFIED", voter.epic_number, `Email ownership confirmed (${maskEmail(voter.email)})`);
    }
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({
      success: true,
      message: `${channel === "mobile" ? "Mobile number" : "Email address"} verified successfully.`,
      voter: formatVoterRow(updated)
    });
  });
  router.get("/auth/contact/verify-email-link", (req, res) => {
    const token = String(req.query.token || "").trim();
    if (!token) {
      res.status(400).json({ success: false, message: "Missing email verification token." });
      return;
    }
    const challenge = db.prepare("SELECT * FROM otp_challenges WHERE verify_token = ? AND purpose = 'email_verify'").get(token);
    if (!challenge) {
      res.status(404).json({ success: false, message: "Invalid or unknown email verification link." });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: "This verification link has already been used or superseded." });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: "This email verification link has expired. Request a new one from your dashboard." });
      return;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare("UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ?").run(Date.now(), challenge.challenge_id);
    db.prepare("UPDATE voters SET email_verified = 1, email_verified_at = ? WHERE id = ?").run(nowIso, challenge.voter_id);
    const voter = db.prepare("SELECT * FROM voters WHERE id = ?").get(challenge.voter_id);
    if (voter) {
      addAuditLog("EMAIL_VERIFIED", voter.epic_number, `Email ownership confirmed via verification link (${maskEmail(voter.email)})`);
    }
    res.json({
      success: true,
      message: "Email address verified successfully via verification link!",
      voter: voter ? formatVoterRow(voter) : null
    });
  });
  router.patch("/voter/me/preferences", requireAuth, (req, res) => {
    const { smsNotificationsEnabled, emailNotificationsEnabled } = req.body || {};
    const voter = req.auth.voter;
    const smsVal = smsNotificationsEnabled === void 0 ? voter.sms_notifications_enabled : smsNotificationsEnabled ? 1 : 0;
    const emailVal = emailNotificationsEnabled === void 0 ? voter.email_notifications_enabled : emailNotificationsEnabled ? 1 : 0;
    db.prepare("UPDATE voters SET sms_notifications_enabled = ?, email_notifications_enabled = ? WHERE id = ?").run(
      smsVal,
      emailVal,
      voter.id
    );
    addAuditLog("NOTIFICATION_PREFS_UPDATED", voter.epic_number, `SMS notices=${Boolean(smsVal)}, Email notices=${Boolean(emailVal)}`);
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({ success: true, voter: formatVoterRow(updated) });
  });
  router.delete("/voter/me/biometrics", requireAuth, (req, res) => {
    const voter = req.auth.voter;
    db.prepare("DELETE FROM face_templates WHERE voter_id = ?").run(voter.id);
    db.prepare("UPDATE voters SET face_enrolled = 0, face_review_status = 'not_started' WHERE id = ?").run(voter.id);
    addAuditLog("BIOMETRIC_TEMPLATE_DELETED", voter.epic_number, "Voter exercised privacy right to delete stored off-chain biometric template.");
    const updated = db.prepare("SELECT * FROM voters WHERE id = ?").get(voter.id);
    res.json({ success: true, message: "Stored off-chain biometric template deleted.", voter: formatVoterRow(updated) });
  });
  registerDocumentRoutes(router);
  registerBiometricRoutes(router);
  registerBallotRoutes(router);
  registerReceiptAndExplorerRoutes(router);
  registerAdminVoterRoutes(router);
  registerAdminElectionRoutes(router);
  registerCandidateHistoryRoutes(router);
  return router;
}

// server/app.ts
var dbInitialized = false;
function createExpressApp() {
  if (!dbInitialized) {
    initializeDatabase();
    dbInitialized = true;
  }
  const app2 = express2();
  app2.set("trust proxy", 1);
  app2.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=()");
    next();
  });
  app2.get("/healthz", (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app2.use("/api", createApiRouter());
  return app2;
}

// <stdin>
var app = createExpressApp();
var stdin_default = app;
export {
  stdin_default as default
};
