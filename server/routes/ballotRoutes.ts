import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import {
  calculateBlockHash,
  calculateMerkleRoot,
  generateNullifierHash,
  generateReceiptCodeFromHash,
  sha256Hex
} from '../security.ts';
import { sendRealEmail } from '../providers.ts';
import {
  addAuditLog,
  addSecurityAlert,
  evaluateEligibility,
  formatElectionRow,
  formatVoterRow,
  getAppBaseUrl,
  getClientIp,
  requireAuth
} from './helpers.ts';

export function clearSessionVotingGrants(_sessionToken: string) {
  // Voting authorization is bound directly to server-verified face verification rows in SQLite
}

export function registerBallotRoutes(router: express.Router) {
  router.get('/voting/eligibility/:electionId', requireAuth, (req, res) => {
    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.electionId) as
      | Record<string, any>
      | undefined;
    if (!election) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const result = evaluateEligibility(req.auth!.voter, election, req.auth!.token);
    res.json({
      success: true,
      election: formatElectionRow(election),
      eligibility: result,
      serverTimeIso: new Date().toISOString()
    });
  });

  router.post('/voting/cast', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const ip = getClientIp(req);
    const { electionId, candidateId, candidateIds, faceVerificationId, demoSandboxMode } = req.body || {};

    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId || '')) as
      | Record<string, any>
      | undefined;

    if (!election) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const rawSelections: string[] = Array.isArray(candidateIds)
      ? candidateIds.map(String)
      : candidateId
        ? [String(candidateId)]
        : [];
    const uniqueSelections = Array.from(new Set(rawSelections.filter(Boolean)));
    const maxSelections = Math.max(1, Number(election.max_selections || 1));

    if (uniqueSelections.length === 0 || uniqueSelections.length > maxSelections) {
      res.status(400).json({
        success: false,
        message: `Select between 1 and ${maxSelections} approved candidate(s) for this ballot.`
      });
      return;
    }

    const candidates = JSON.parse(election.candidates_json || '[]') as Array<Record<string, any>>;
    const selectedCandidates = uniqueSelections
      .map(cid =>
        candidates.find(
          c => c.id === cid && (c.approvalStatus === undefined || c.approvalStatus === 'approved')
        )
      )
      .filter(Boolean) as Array<Record<string, any>>;

    if (selectedCandidates.length !== uniqueSelections.length) {
      res.status(400).json({ success: false, message: 'One or more selected candidates are not approved for this election.' });
      return;
    }

    const elig = evaluateEligibility(voter, election, req.auth!.token);
    if (!elig.eligible) {
      if (elig.alreadyVoted) {
        addSecurityAlert(
          'critical',
          'DUPLICATE_VOTE_ATTEMPT',
          `Server blocked duplicate ballot attempt for ${voter.epic_number} in election ${election.id}.`,
          ip
        );
        addAuditLog('DUPLICATE_VOTE_BLOCKED', voter.epic_number, `Duplicate submission rejected server-side for ${election.id}.`);
        res.status(409).json({ success: false, message: elig.reasons[0] });
        return;
      }
      res.status(403).json({ success: false, message: elig.reasons[0], reasons: elig.reasons });
      return;
    }

    const isAllowedDemoSandbox =
      Boolean(demoSandboxMode) && Boolean(voter.is_demo_account) && Boolean(election.is_demo);

    let verifiedFaceId: string | null = null;
    if (!isAllowedDemoSandbox) {
      const faceRow = faceVerificationId
        ? (db
            .prepare(
              `SELECT * FROM face_verifications
               WHERE id = ? AND voter_id = ? AND consumed_at IS NULL
                 AND (
                   (purpose = 'voting_check' AND outcome = 'passed' AND (election_id = ? OR election_id IS NULL) AND (session_token IS NULL OR session_token = ?))
                   OR (review_decision = 'approved' AND (purpose = 'manual_review_request' OR outcome = 'manual_review'))
                 )`
            )
            .get(String(faceVerificationId), voter.id, election.id, req.auth!.token) as Record<string, any> | undefined)
        : (db
            .prepare(
              `SELECT * FROM face_verifications
               WHERE voter_id = ? AND consumed_at IS NULL
                 AND (
                   (purpose = 'voting_check' AND outcome = 'passed' AND (election_id = ? OR election_id IS NULL) AND (session_token IS NULL OR session_token = ?))
                   OR (review_decision = 'approved' AND (purpose = 'manual_review_request' OR outcome = 'manual_review') AND (election_id = ? OR election_id IS NULL))
                 )
               ORDER BY reviewed_at DESC, created_at DESC LIMIT 1`
            )
            .get(voter.id, election.id, req.auth!.token, election.id) as Record<string, any> | undefined);

      const isRecentLivePass =
        Boolean(faceRow) &&
        faceRow!.purpose === 'voting_check' &&
        faceRow!.outcome === 'passed' &&
        Date.now() - new Date(faceRow!.created_at).getTime() < 15 * 60 * 1000;
      const isOfficerManualApproved =
        Boolean(faceRow) &&
        voter.face_review_status === 'manual_approved' &&
        faceRow!.review_decision === 'approved';

      if (!elig.facePassedRecently && !isRecentLivePass && !isOfficerManualApproved) {
        res.status(403).json({
          success: false,
          message: 'Complete Two-Blink Live Face Verification matching your registered Voter ID before submitting your ballot.'
        });
        return;
      }
      verifiedFaceId = faceRow?.id || null;
    }

    const nullifier = generateNullifierHash(voter.epic_number, election.id);
    const timestamp = Date.now();
    const secretSalt = crypto.randomBytes(16).toString('hex');
    const selectionDigest = uniqueSelections.slice().sort().join(',');
    const receiptHash = sha256Hex(`${election.id}:${selectionDigest}:${timestamp}:${secretSalt}`);
    const receiptCode = generateReceiptCodeFromHash(receiptHash);
    const ballotCommitment = '0x' + sha256Hex(`BALLOT_COMMIT:${election.id}:${selectionDigest}:${secretSalt}`);
    const txHash = '0x' + sha256Hex(`${election.id}:${ballotCommitment}:${receiptHash}:${timestamp}`);

    let minedBlockNumber = 0;

    try {
      db.exec('BEGIN IMMEDIATE');

      const alreadySpent = db
        .prepare('SELECT 1 FROM used_nullifiers WHERE election_id = ? AND nullifier_hash = ?')
        .get(election.id, nullifier);
      if (alreadySpent) {
        db.exec('ROLLBACK');
        addSecurityAlert(
          'critical',
          'DUPLICATE_VOTE_ATTEMPT',
          `Concurrent duplicate vote attempt blocked via DB nullifier constraint for ${voter.epic_number} in ${election.id}.`,
          ip
        );
        res.status(409).json({
          success: false,
          message: 'Duplicate vote rejected: your nullifier has already been spent in this election.'
        });
        return;
      }

      db.prepare('INSERT INTO used_nullifiers (election_id, nullifier_hash, spent_at) VALUES (?, ?, ?)').run(
        election.id,
        nullifier,
        timestamp
      );

      const votedList: string[] = JSON.parse(voter.has_voted_elections_json || '[]');
      if (!votedList.includes(election.id)) votedList.push(election.id);
      db.prepare('UPDATE voters SET has_voted_elections_json = ? WHERE id = ?').run(
        JSON.stringify(votedList),
        voter.id
      );

      if (verifiedFaceId) {
        db.prepare('UPDATE face_verifications SET consumed_at = ? WHERE id = ?').run(timestamp, verifiedFaceId);
      }

      db.prepare('UPDATE face_verifications SET consumed_at = ? WHERE voter_id = ? AND (election_id = ? OR session_token = ?) AND consumed_at IS NULL').run(
        timestamp,
        voter.id,
        election.id,
        req.auth!.token
      );

      for (const cand of selectedCandidates) {
        db.prepare(`
          INSERT INTO anonymous_ballot_tallies (election_id, candidate_id, vote_count)
          VALUES (?, ?, 1)
          ON CONFLICT(election_id, candidate_id) DO UPDATE SET vote_count = vote_count + 1
        `).run(election.id, cand.id);
      }

      const latestBlock = db
        .prepare('SELECT * FROM blocks ORDER BY block_number DESC LIMIT 1')
        .get() as Record<string, any>;
      minedBlockNumber = Number(latestBlock.block_number) + 1;
      const merkleRoot = calculateMerkleRoot([txHash]);
      const nonce = crypto.randomInt(10000, 99999);
      const blockHash = calculateBlockHash(minedBlockNumber, timestamp, latestBlock.hash, merkleRoot, nonce);
      const signature = '0x' + sha256Hex(`${minedBlockNumber}:${txHash}:validator_ec_node`).slice(0, 64);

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
        `0x3Fe...ValidatorNode-Cloud-0${(minedBlockNumber % 3) + 1}`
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

      db.prepare('UPDATE elections SET total_votes_cast = total_votes_cast + 1, updated_at = ? WHERE id = ?').run(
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

      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({
        success: false,
        message: err instanceof Error ? err.message : 'Atomic ballot submission failed. Please retry.'
      });
      return;
    }

    addAuditLog(
      'BALLOT_COMMITTED_TO_BLOCKCHAIN',
      `Nullifier: 0x${nullifier.slice(0, 12)}...`,
      `Anonymous ballot sealed in Block #${minedBlockNumber} (${election.is_demo ? 'DEMO TESTNET' : 'VERIFIED'}). Receipt: ${receiptCode}`,
      txHash
    );

    const verifyUrl = `${getAppBaseUrl(req)}/?verifyReceipt=${encodeURIComponent(receiptCode)}`;
    const emailNotif = await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: `ElectraChain Voting Receipt — ${receiptCode}`,
      text: `ElectraChain Confirmation\n\nReceipt Reference: ${receiptCode}\nElection: ${election.title} (${election.id})\nConstituency: ${election.constituency}\nStatus: CONFIRMED\nBlock Number: #${minedBlockNumber}\nTransaction Hash: ${txHash}\nCryptographic Receipt Hash: ${receiptHash}\nVerify Authenticity: ${verifyUrl}\nTimestamp: ${new Date(timestamp).toISOString()}\n\nPrivacy Guarantee: This receipt proves your ballot was included in the ledger without revealing your candidate choice or linking your identity to the ballot.`,
      triggerType: 'vote_accepted',
      safeSummary: `Vote confirmation & receipt email (Receipt ${receiptCode})`,
      allowRetry: true
    });

    const freshVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;

    res.status(201).json({
      success: true,
      message: 'Vote atomically accepted and confirmed on the ElectraChain ledger!',
      receipt: {
        receiptCode,
        receiptHash,
        electionId: election.id,
        electionTitle: election.title,
        constituency: election.constituency,
        txHash,
        blockNumber: minedBlockNumber,
        status: 'confirmed',
        issuedAt: new Date(timestamp).toISOString(),
        isDemo: Boolean(election.is_demo)
      },
      notifications: { email: emailNotif },
      voter: formatVoterRow(freshVoter)
    });
  });
}
