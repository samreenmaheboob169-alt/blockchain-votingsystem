import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import {
  calculateBlockHash,
  calculateMerkleRoot,
  generateNullifierHash
} from '../security.ts';

export interface AuthContext {
  token: string;
  voterId: string;
  role: string;
  voter: Record<string, any>;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function formatVoterRow(row: Record<string, any>) {
  if (!row) return null;
  return {
    id: row.id,
    epicNumber: row.epic_number,
    fullName: row.full_name,
    gender: row.gender || 'Prefer not to say',
    email: row.email,
    mobile: row.mobile,
    dob: row.dob,
    state: row.state || '',
    district: row.district || '',
    constituencyId: row.constituency_id || '',
    constituency: row.constituency,
    constituencyVerified: Boolean(row.constituency_verified),
    verificationStatus: row.verification_status,
    isRegisteredForElection: Boolean(row.is_registered_for_election),
    hasVotedElections: JSON.parse(row.has_voted_elections_json || '[]'),
    registeredAt: row.registered_at,
    role: row.role,
    failedLoginAttempts: Number(row.failed_login_attempts || 0),
    lockedUntil: row.locked_until || undefined,
    mobileVerified: Boolean(row.mobile_verified),
    mobileVerifiedAt: row.mobile_verified_at || undefined,
    emailVerified: Boolean(row.email_verified),
    emailVerifiedAt: row.email_verified_at || undefined,
    consentGiven: Boolean(row.consent_given),
    consentTimestamp: row.consent_timestamp || undefined,
    documentId: row.document_id || undefined,
    documentStatus: row.document_status || 'not_submitted',
    ocrExtractedEpic: row.ocr_extracted_epic || undefined,
    ocrExtractedName: row.ocr_extracted_name || undefined,
    ocrDiscrepancies: JSON.parse(row.ocr_discrepancies_json || '[]'),
    faceEnrolled: Boolean(row.face_enrolled),
    faceReviewStatus: row.face_review_status || 'not_started',
    smsNotificationsEnabled: row.sms_notifications_enabled === undefined ? true : Boolean(row.sms_notifications_enabled),
    emailNotificationsEnabled: row.email_notifications_enabled === undefined ? true : Boolean(row.email_notifications_enabled),
    isDemoAccount: Boolean(row.is_demo_account)
  };
}

export function formatElectionRow(row: Record<string, any>) {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    description: row.description,
    country: row.country || 'India',
    state: row.state,
    district: row.district,
    constituencyId: row.constituency_id,
    constituency: row.constituency,
    notificationDate: row.notification_date || undefined,
    startDate: row.start_date,
    endDate: row.end_date,
    timezone: row.timezone || 'Asia/Kolkata',
    status: row.status,
    totalEligibleVoters: Number(row.total_eligible_voters || 0),
    totalVotesCast: Number(row.total_votes_cast || 0),
    candidates: JSON.parse(row.candidates_json || '[]'),
    resultsPublished: Boolean(row.results_published),
    sourceType: row.source_type || 'demo',
    sourceReference: row.source_reference || 'DEMO',
    verificationState: row.verification_state || 'demo',
    verificationNote: row.verification_note || undefined,
    lastSyncedAt: row.last_synced_at,
    isDemo: Boolean(row.is_demo),
    maxSelections: Number(row.max_selections || 1),
    createdBy: row.created_by,
    updatedAt: row.updated_at
  };
}

export function getBlocksWithTransactions() {
  const blockRows = db.prepare('SELECT * FROM blocks ORDER BY block_number ASC').all() as Record<string, any>[];
  const txStmt = db.prepare('SELECT * FROM ballot_transactions WHERE block_number = ? ORDER BY timestamp ASC');
  return blockRows.map(b => {
    const txs = (txStmt.all(b.block_number) as Record<string, any>[]).map(t => ({
      txHash: t.tx_hash,
      electionId: t.election_id,
      ...(t.candidate_id ? { candidateId: t.candidate_id } : {}),
      ballotCommitment: t.ballot_commitment || undefined,
      timestamp: Number(t.timestamp),
      blockNumber: Number(t.block_number),
      receiptHash: t.receipt_hash,
      signature: t.signature,
      status: t.status,
      isDemo: Boolean(t.is_demo),
      constituency: t.constituency || undefined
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

export function checkBlockchainIntegrity() {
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
    const calculatedMerkle = calculateMerkleRoot(curr.transactions.map(t => t.txHash));
    if (curr.merkleRoot !== calculatedMerkle) {
      return {
        isValid: false,
        tamperedBlockIndex: i,
        errorReason: `Block #${curr.blockNumber} Merkle root mismatch! Transactions were modified.`
      };
    }
    const calculatedHash = calculateBlockHash(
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

export function addAuditLog(action: string, performedBy: string, details: string, txHash?: string) {
  db.prepare(`
    INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(`audit-${crypto.randomUUID()}`, new Date().toISOString(), action, performedBy, details, txHash || null);
}

export function addSecurityAlert(
  severity: 'low' | 'medium' | 'high' | 'critical',
  type: string,
  message: string,
  ipAddress: string
) {
  db.prepare(`
    INSERT INTO security_alerts (id, timestamp, severity, type, message, ip_address, resolved)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `).run(`alert-${crypto.randomUUID()}`, new Date().toISOString(), severity, type, message, ipAddress);
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || '127.0.0.1';
}

export function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL') {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export function attachOptionalAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const session = db
        .prepare('SELECT * FROM sessions WHERE token = ? AND expires_at > ?')
        .get(token, Date.now()) as Record<string, any> | undefined;
      if (session) {
        const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(session.voter_id) as Record<string, any> | undefined;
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

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
    return;
  }
  next();
}

export function requireOfficerOrAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: 'Authentication required.' });
    return;
  }
  const allowed = ['admin', 'verification_officer', 'system_admin'];
  if (!allowed.includes(req.auth.role)) {
    res.status(403).json({ success: false, message: 'Role-based access denied: Election Officer or Admin role required.' });
    return;
  }
  next();
}

export function requireElectionOrSysAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) {
    res.status(401).json({ success: false, message: 'Authentication required.' });
    return;
  }
  if (!['admin', 'system_admin'].includes(req.auth.role)) {
    res.status(403).json({ success: false, message: 'Role-based access denied: Election Administrator or System Administrator role required.' });
    return;
  }
  next();
}

export function normalizeConstituencyName(name: string): string {
  return String(name || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();
}

export function evaluateEligibility(voter: Record<string, any>, election: Record<string, any>, sessionToken?: string) {
  const reasons: string[] = [];
  const now = Date.now();
  const startMs = new Date(election.start_date).getTime();

  const isIndirect =
    election.source_type === 'indirect_electoral_college' ||
    election.constituency_id === 'const-indirect-01' ||
    /\b(president of india|vice president of india|rajya sabha)\b/i.test(String(election.title || ''));
  if (isIndirect) {
    reasons.push('These elections are conducted through indirect electoral processes. Ordinary voters do not directly cast votes in these elections.');
  }
  const endMs = new Date(election.end_date).getTime();

  const verificationOk = voter.verification_status === 'verified' && Boolean(voter.is_registered_for_election);
  if (!verificationOk) {
    reasons.push(`Account verification status is "${voter.verification_status}". Officer verification is required before voting.`);
  }

  if (!voter.constituency_verified && !voter.is_demo_account) {
    reasons.push('Constituency assignment is pending verification by an authorized officer or roll service.');
  }

  const isElectionVerified =
    election.verification_state === 'verified' ||
    (Boolean(election.is_demo) && election.verification_state === 'demo');
  if (!isElectionVerified) {
    reasons.push('Election record is unverified or pending official verification.');
  }

  const statusActive = election.status === 'active';
  if (!statusActive) {
    reasons.push(`Election status is "${election.status}" (voting requires "active" status).`);
  }

  const withinWindow = !Number.isNaN(startMs) && !Number.isNaN(endMs) && now >= startMs && now <= endMs;
  if (!withinWindow) {
    reasons.push('Current server time is outside the configured election voting window.');
  }

  const constituencyMatch =
    (voter.constituency_id && election.constituency_id && voter.constituency_id === election.constituency_id) ||
    normalizeConstituencyName(voter.constituency || '') === normalizeConstituencyName(election.constituency || '');

  if (!constituencyMatch) {
    reasons.push(
      `Constituency mismatch: Your registered constituency (${voter.constituency}) does not match this election (${election.constituency}).`
    );
  }

  const nullifier = generateNullifierHash(voter.epic_number, election.id);
  const spent = db
    .prepare('SELECT 1 FROM used_nullifiers WHERE election_id = ? AND nullifier_hash = ?')
    .get(election.id, nullifier);
  const votedList: string[] = JSON.parse(voter.has_voted_elections_json || '[]');
  const alreadyVoted = Boolean(spent) || votedList.includes(election.id);
  if (alreadyVoted) {
    reasons.push('Duplicate ballot blocked: A ballot has already been accepted for your nullifier in this election.');
  }

  const latestFace = db
    .prepare(
      `SELECT * FROM face_verifications
       WHERE voter_id = ? AND (election_id = ? OR purpose = 'manual_review_request') AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(voter.id, election.id) as Record<string, any> | undefined;

  const sessionMatches = !sessionToken || !latestFace?.session_token || latestFace.session_token === sessionToken;
  const latestManualApproved =
    voter.face_review_status === 'manual_approved'
      ? (db
          .prepare(
            `SELECT id FROM face_verifications
             WHERE voter_id = ? AND review_decision = 'approved' AND consumed_at IS NULL
               AND (election_id = ? OR election_id IS NULL OR purpose IN ('manual_review_request', 'enrollment'))
             ORDER BY reviewed_at DESC, created_at DESC LIMIT 1`
          )
          .get(voter.id, election.id) as Record<string, any> | undefined)
      : undefined;

  const facePassedRecently =
    Boolean(
      latestFace &&
        sessionMatches &&
        latestFace.outcome === 'passed' &&
        Date.now() - new Date(latestFace.created_at).getTime() < 15 * 60 * 1000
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
