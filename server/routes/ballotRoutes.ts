import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import {
  calculateBlockHash,
  calculateMerkleRoot,
  checkRateLimit,
  generateNullifierHash,
  generateReceiptCodeFromHash,
  generateSecureOtp,
  hashOtp,
  maskEmail,
  maskMobile,
  sha256Hex,
  verifyOtpHash
} from '../security.ts';
import { sendRealEmail, sendRealSms } from '../providers.ts';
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

export interface VotingAuthGrant {
  voterId: string;
  electionId: string;
  sessionToken: string;
  expiresAt: number;
  used: boolean;
}
export const votingAuthGrants = new Map<string, VotingAuthGrant>();

export function clearSessionVotingGrants(sessionToken: string) {
  for (const [k, grant] of votingAuthGrants.entries()) {
    if (grant.sessionToken === sessionToken) {
      votingAuthGrants.delete(k);
    }
  }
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

  router.post('/voting/otp/send', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const { electionId, faceVerificationId, channel } = req.body || {};
    const requestedChannel: 'sms' | 'email' | 'both' =
      channel === 'email' ? 'email' : channel === 'both' ? 'both' : 'sms';

    if (voter.voting_otp_locked_until && Number(voter.voting_otp_locked_until) > Date.now()) {
      const waitMin = Math.ceil((Number(voter.voting_otp_locked_until) - Date.now()) / 60000);
      res.status(423).json({
        success: false,
        message: `Voting OTP temporarily locked due to repeated invalid attempts. Retry in ${waitMin} minute(s).`
      });
      return;
    }

    const election = db.prepare('SELECT * FROM elections WHERE id = ?').get(String(electionId || '')) as
      | Record<string, any>
      | undefined;
    if (!election) {
      res.status(404).json({ success: false, message: 'Selected election not found.' });
      return;
    }

    const elig = evaluateEligibility(voter, election, req.auth!.token);
    if (!elig.eligible) {
      res.status(403).json({ success: false, message: elig.reasons[0] || 'Not eligible for this election.', reasons: elig.reasons });
      return;
    }

    const hasMob = Boolean(voter.mobile_verified);
    const hasEmail = Boolean(voter.email_verified);
    if (requestedChannel === 'sms' && !hasMob) {
      res.status(403).json({
        success: false,
        message: 'Your mobile number must be verified in your profile before receiving a voting-time SMS OTP.'
      });
      return;
    }
    if (requestedChannel === 'email' && !hasEmail) {
      res.status(403).json({
        success: false,
        message: 'Your email address must be verified in your profile before receiving a voting-time Email OTP.'
      });
      return;
    }
    if (requestedChannel === 'both' && !hasMob && !hasEmail) {
      res.status(403).json({
        success: false,
        message: 'Verify at least your mobile number or email address before receiving a voting-time OTP.'
      });
      return;
    }

    const faceRow = faceVerificationId
      ? (db
          .prepare('SELECT * FROM face_verifications WHERE id = ? AND voter_id = ? AND consumed_at IS NULL')
          .get(String(faceVerificationId), voter.id) as Record<string, any> | undefined)
      : undefined;

    const faceOk =
      (faceRow &&
        ((faceRow.outcome === 'passed' &&
          (!faceRow.session_token || faceRow.session_token === req.auth!.token) &&
          Date.now() - new Date(faceRow.created_at).getTime() < 15 * 60 * 1000) ||
          faceRow.review_decision === 'approved')) ||
      elig.facePassedRecently;

    if (!faceOk) {
      res.status(403).json({
        success: false,
        message: 'Live face & blink liveness verification (or officer manual approval) must succeed before a voting OTP can be issued.'
      });
      return;
    }

    const rate = checkRateLimit(`voting_otp:${voter.id}:${election.id}`, 5, 60 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `Voting OTP request limit reached. Please retry in ${rate.retryAfterSec}s.`
      });
      return;
    }

    const lastChallenge = db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(voter.id, election.id) as { created_at?: number } | undefined;

    if (lastChallenge?.created_at && Date.now() - lastChallenge.created_at < 30 * 1000) {
      const waitSec = Math.ceil((30 * 1000 - (Date.now() - lastChallenge.created_at)) / 1000);
      res.status(429).json({
        success: false,
        message: `Resend cooldown active. Wait ${waitSec}s before requesting a new voting OTP.`
      });
      return;
    }

    const challengeId = `votp-${crypto.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    db.prepare(
      `UPDATE otp_challenges SET consumed_at = ?
       WHERE voter_id = ? AND election_id = ? AND purpose = 'voting_otp' AND consumed_at IS NULL`
    ).run(now, voter.id, election.id);

    const trySms = requestedChannel === 'sms' || (requestedChannel === 'both' && hasMob);
    const tryEmail = requestedChannel === 'email' || (requestedChannel === 'both' && hasEmail);

    const smsDelivery = trySms
      ? await sendRealSms({
          voterId: voter.id,
          toMobile: voter.mobile,
          body: `ElectraChain Voting System Security OTP: ${otp}. Valid for 5 minutes for "${election.title}". Never share this code.`,
          triggerType: 'voting_otp',
          safeSummary: `Fresh voting-time SMS OTP requested for ${election.id} (code redacted)`
        })
      : null;

    const emailDelivery = tryEmail
      ? await sendRealEmail({
          voterId: voter.id,
          toEmail: voter.email,
          subject: `ElectraChain Voting System — One-Time Ballot Security Code`,
          text: `ElectraChain Election Authority\n\nYour single-use Voting Security OTP for "${election.title}" is: ${otp}\n\nValid for 5 minutes and bound to your active voting session. Sent directly by the ElectraChain Voting System server.`,
          triggerType: 'voting_otp',
          safeSummary: `Fresh voting-time Email OTP requested for ${election.id} (code redacted)`
        })
      : null;

    const deliveredVia: Array<'sms' | 'email'> = [];
    if (smsDelivery?.delivered) deliveredVia.push('sms');
    if (emailDelivery?.delivered) deliveredVia.push('email');
    const anyDelivered = deliveredVia.length > 0;
    const primaryStatus = anyDelivered ? 'sent' : smsDelivery?.status || emailDelivery?.status || 'failed';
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
      req.auth!.token,
      requestedChannel,
      otpHash,
      expiresAt,
      primaryStatus,
      providerMsgId,
      now
    );

    const maskedParts: string[] = [];
    if (trySms) maskedParts.push(maskMobile(voter.mobile));
    if (tryEmail) maskedParts.push(maskEmail(voter.email));
    const destinationMasked = maskedParts.join(' & ');

    if (!anyDelivered) {
      const anyConfigured = Boolean(smsDelivery?.providerConfigured || emailDelivery?.providerConfigured);
      const failureMsg =
        requestedChannel === 'email'
          ? emailDelivery?.failureMessage
          : requestedChannel === 'sms'
            ? smsDelivery?.failureMessage
            : smsDelivery?.failureMessage || emailDelivery?.failureMessage;
      res.status(503).json({
        success: false,
        providerConfigured: anyConfigured,
        deliveryStatus: primaryStatus,
        failureCode: smsDelivery?.failureCode || emailDelivery?.failureCode,
        destinationMasked,
        message:
          failureMsg ||
          'System OTP delivery failed because SMS/Email provider credentials are not configured on the server.'
      });
      return;
    }

    const deliveredMasks: string[] = [];
    if (deliveredVia.includes('sms')) deliveredMasks.push(`mobile ${maskMobile(voter.mobile)}`);
    if (deliveredVia.includes('email')) deliveredMasks.push(`email ${maskEmail(voter.email)}`);

    res.json({
      success: true,
      challengeId,
      expiresAt,
      cooldownSeconds: 30,
      deliveryStatus: primaryStatus,
      deliveredVia,
      providerMessageId: providerMsgId,
      destinationMasked,
      message: `Fresh 6-digit system OTP sent by ElectraChain server to ${deliveredMasks.join(' and ')}. Expires in 5 minutes.`
    });
  });

  router.post('/voting/otp/verify', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const { challengeId, electionId, otp } = req.body || {};

    if (voter.voting_otp_locked_until && Number(voter.voting_otp_locked_until) > Date.now()) {
      const waitMin = Math.ceil((Number(voter.voting_otp_locked_until) - Date.now()) / 60000);
      res.status(423).json({
        success: false,
        message: `Voting OTP temporarily locked after repeated failures. Retry in ${waitMin} minute(s).`
      });
      return;
    }

    const challenge = db
      .prepare(
        `SELECT * FROM otp_challenges
         WHERE challenge_id = ? AND voter_id = ? AND election_id = ? AND purpose = 'voting_otp'`
      )
      .get(String(challengeId || ''), voter.id, String(electionId || '')) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Voting OTP challenge not found or does not match this election.' });
      return;
    }
    if (challenge.session_token !== req.auth!.token) {
      res.status(403).json({ success: false, message: 'OTP session binding mismatch. Request a fresh OTP in this session.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'OTP replay blocked: this code was already used or invalidated.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'Voting OTP has expired (5-minute limit). Request a fresh OTP.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'OTP attempt limit exceeded. Request a new voting OTP.' });
      return;
    }

    const ok = verifyOtpHash(challenge.challenge_id, String(otp || ''), challenge.otp_hash);
    if (!ok) {
      const nextAttempts = Number(challenge.attempts) + 1;
      const totalFailed = Number(voter.voting_otp_failed_attempts || 0) + 1;
      db.prepare('UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?').run(
        nextAttempts,
        challenge.challenge_id
      );

      if (nextAttempts >= Number(challenge.max_attempts) || totalFailed >= 5) {
        const lockedUntil = Date.now() + 5 * 60 * 1000;
        db.prepare('UPDATE voters SET voting_otp_failed_attempts = ?, voting_otp_locked_until = ? WHERE id = ?').run(
          totalFailed,
          lockedUntil,
          voter.id
        );
        addSecurityAlert(
          'high',
          'OTP_ABUSE',
          `Repeated invalid voting OTP attempts for ${voter.epic_number} in election ${electionId}. 5-minute OTP lockout applied.`,
          getClientIp(req)
        );
        res.status(423).json({
          success: false,
          message: 'Too many invalid voting OTP attempts. Voting OTP locked for 5 minutes.'
        });
        return;
      }

      db.prepare('UPDATE voters SET voting_otp_failed_attempts = ? WHERE id = ?').run(totalFailed, voter.id);
      res.status(400).json({
        success: false,
        message: `Incorrect voting OTP. ${Math.max(0, Number(challenge.max_attempts) - nextAttempts)} attempt(s) remaining.`
      });
      return;
    }

    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ?').run(Date.now(), challenge.challenge_id);
    db.prepare('UPDATE voters SET voting_otp_failed_attempts = 0, voting_otp_locked_until = NULL WHERE id = ?').run(voter.id);

    const grantToken = `vgrant-${crypto.randomBytes(24).toString('hex')}`;
    votingAuthGrants.set(grantToken, {
      voterId: voter.id,
      electionId: String(electionId),
      sessionToken: req.auth!.token,
      expiresAt: Date.now() + 5 * 60 * 1000,
      used: false
    });

    addAuditLog('VOTING_OTP_VERIFIED', voter.epic_number, `Fresh voting OTP verified for election ${electionId}.`);

    res.json({
      success: true,
      votingAuthorizationToken: grantToken,
      message: 'Voting OTP verified! Confidential ballot booth unlocked for 5 minutes.'
    });
  });

  router.post('/voting/cast', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const ip = getClientIp(req);
    const { electionId, candidateId, candidateIds, votingAuthorizationToken, demoSandboxMode } = req.body || {};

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

    if (!isAllowedDemoSandbox) {
      const grant = votingAuthorizationToken ? votingAuthGrants.get(String(votingAuthorizationToken)) : undefined;
      if (
        !grant ||
        grant.used ||
        grant.voterId !== voter.id ||
        grant.electionId !== election.id ||
        grant.sessionToken !== req.auth!.token ||
        Date.now() > grant.expiresAt
      ) {
        res.status(403).json({
          success: false,
          message: 'Complete Face Verification and Fresh Mobile OTP authentication before submitting your ballot.'
        });
        return;
      }
      grant.used = true;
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

    const smsNotif = await sendRealSms({
      voterId: voter.id,
      toMobile: voter.mobile,
      body: `ElectraChain: Your anonymous ballot for "${election.title}" was confirmed in Block #${minedBlockNumber}. Receipt: ${receiptCode}. Candidate choice is never disclosed.`,
      triggerType: 'vote_accepted',
      safeSummary: `Vote confirmation SMS for ${election.id} (Receipt ${receiptCode})`,
      allowRetry: true
    });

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
      notifications: { sms: smsNotif, email: emailNotif },
      voter: formatVoterRow(freshVoter)
    });
  });
}
