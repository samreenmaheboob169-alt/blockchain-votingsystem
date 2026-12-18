import express from 'express';
import { db, resetAllDemoData, getAppConfigJson, setAppConfigJson } from '../db.ts';
import { generateReceiptCodeFromHash, maskEmail } from '../security.ts';
import { sendRealEmail } from '../providers.ts';
import {
  addAuditLog,
  addSecurityAlert,
  checkBlockchainIntegrity,
  evaluateEligibility,
  formatElectionRow,
  formatVoterRow,
  getAppBaseUrl,
  getBlocksWithTransactions,
  getClientIp,
  requireAuth
} from './helpers.ts';

export function registerReceiptAndExplorerRoutes(router: express.Router) {
  router.get('/receipts/:query', (req, res) => {
    const clean = decodeURIComponent(req.params.query || '').trim().toUpperCase();
    if (!clean) {
      res.status(400).json({ verified: false, message: 'Receipt code or transaction hash is required.' });
      return;
    }

    const receiptRow = db
      .prepare(
        `SELECT * FROM receipts
         WHERE UPPER(receipt_code) = ? OR UPPER(receipt_hash) = ? OR UPPER(tx_hash) = ?`
      )
      .get(clean, clean, clean) as Record<string, any> | undefined;

    const normalizedChunk = clean.replace(/VR-|-/g, '');
    const txRow = receiptRow
      ? (db.prepare('SELECT * FROM ballot_transactions WHERE tx_hash = ?').get(receiptRow.tx_hash) as Record<string, any> | undefined)
      : (db
          .prepare(
            `SELECT * FROM ballot_transactions
             WHERE UPPER(tx_hash) = ? OR UPPER(receipt_hash) = ? OR UPPER(receipt_hash) LIKE ?`
          )
          .get(clean, clean, `%${normalizedChunk}%`) as Record<string, any> | undefined);

    if (!txRow) {
      res.json({
        verified: false,
        message: 'No matching vote receipt found in the blockchain ledger. Verify the receipt code or QR link.'
      });
      return;
    }

    if (txRow.status !== 'confirmed') {
      res.json({
        verified: false,
        status: txRow.status,
        message: `Transaction exists with status "${txRow.status}" and has not reached confirmed acceptance yet.`
      });
      return;
    }

    const blockRow = db.prepare('SELECT * FROM blocks WHERE block_number = ?').get(txRow.block_number) as
      | Record<string, any>
      | undefined;
    const electionRow = db.prepare('SELECT * FROM elections WHERE id = ?').get(txRow.election_id) as
      | Record<string, any>
      | undefined;

    res.json({
      verified: true,
      message: `Cryptographic verification successful! Anonymous ballot receipt was confirmed in Block #${txRow.block_number}.`,
      receipt: {
        receiptCode: receiptRow?.receipt_code || generateReceiptCodeFromHash(txRow.receipt_hash),
        receiptHash: txRow.receipt_hash,
        electionId: txRow.election_id,
        electionTitle: receiptRow?.election_title || electionRow?.title || txRow.election_id,
        constituency: receiptRow?.constituency || txRow.constituency || electionRow?.constituency || 'Verified District',
        txHash: txRow.tx_hash,
        blockNumber: Number(txRow.block_number),
        status: txRow.status,
        issuedAt: receiptRow?.issued_at || new Date(Number(txRow.timestamp)).toISOString(),
        isDemo: Boolean(receiptRow ? receiptRow.is_demo : txRow.is_demo)
      },
      block: blockRow
        ? {
            blockNumber: Number(blockRow.block_number),
            timestamp: Number(blockRow.timestamp),
            previousHash: blockRow.previous_hash,
            merkleRoot: blockRow.merkle_root,
            nonce: Number(blockRow.nonce),
            hash: blockRow.hash,
            minedBy: blockRow.mined_by,
            difficulty: Number(blockRow.difficulty)
          }
        : undefined,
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

  router.post('/receipts/:receiptCode/email', requireAuth, async (req, res) => {
    const voter = req.auth!.voter;
    const code = decodeURIComponent(req.params.receiptCode || '').trim().toUpperCase();
    const receipt = db
      .prepare('SELECT * FROM receipts WHERE UPPER(receipt_code) = ?')
      .get(code) as Record<string, any> | undefined;

    if (!receipt) {
      res.status(404).json({ success: false, message: 'Voting receipt not found.' });
      return;
    }

    const isOwner = receipt.voter_id === voter.id;
    const isAdmin = ['admin', 'system_admin'].includes(voter.role);
    if (!isOwner && !isAdmin) {
      res.status(403).json({ success: false, message: 'Access denied to this receipt.' });
      return;
    }

    if (!voter.email_verified) {
      res.status(400).json({
        success: false,
        message: 'Verify your email address first before requesting email receipt delivery.'
      });
      return;
    }

    const verifyUrl = `${getAppBaseUrl(req)}/?verifyReceipt=${encodeURIComponent(receipt.receipt_code)}`;
    const emailRes = await sendRealEmail({
      voterId: voter.id,
      toEmail: voter.email,
      subject: `ElectraChain Voting Receipt — ${receipt.receipt_code}`,
      text: `ElectraChain Official Receipt Copy\n\nReceipt Reference: ${receipt.receipt_code}\nElection: ${receipt.election_title} (${receipt.election_id})\nConstituency: ${receipt.constituency}\nStatus: ${String(receipt.status).toUpperCase()}\nBlock Number: #${receipt.block_number}\nTransaction Hash: ${receipt.tx_hash}\nCryptographic Receipt Hash: ${receipt.receipt_hash}\nVerify Online: ${verifyUrl}\nIssued At: ${receipt.issued_at}\n\nPrivacy Guarantee: Candidate selection and personal Voter ID are excluded.`,
      triggerType: 'vote_accepted',
      safeSummary: `Receipt email delivery requested (${receipt.receipt_code})`,
      allowRetry: true
    });

    if (!emailRes.delivered) {
      res.status(503).json({
        success: false,
        providerConfigured: emailRes.providerConfigured,
        delivery: emailRes,
        message: emailRes.failureMessage || 'Email delivery failed.'
      });
      return;
    }

    res.json({
      success: true,
      delivery: emailRes,
      message: `Privacy-safe receipt sent to ${maskEmail(voter.email)}.`
    });
  });

  router.get('/voter/me/dashboard', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const docs = db
      .prepare('SELECT * FROM identity_documents WHERE voter_id = ? ORDER BY uploaded_at DESC LIMIT 5')
      .all(voter.id) as Record<string, any>[];
    const receipts = db
      .prepare('SELECT * FROM receipts WHERE voter_id = ? ORDER BY issued_at DESC')
      .all(voter.id) as Record<string, any>[];
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE voter_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(voter.id) as Record<string, any>[];
    const faceChecks = db
      .prepare('SELECT * FROM face_verifications WHERE voter_id = ? ORDER BY created_at DESC LIMIT 10')
      .all(voter.id) as Record<string, any>[];
    const elections = db.prepare('SELECT * FROM elections ORDER BY start_date ASC').all() as Record<string, any>[];
    const constituency = voter.constituency_id
      ? (db.prepare('SELECT * FROM constituencies WHERE id = ?').get(voter.constituency_id) as Record<string, any> | undefined)
      : undefined;

    const electionStatuses = elections.map(e => ({
      election: formatElectionRow(e),
      eligibility: evaluateEligibility(voter, e, req.auth!.token)
    }));

    res.json({
      success: true,
      voter: formatVoterRow(voter),
      constituencyRecord: constituency
        ? {
            id: constituency.id,
            officialCode: constituency.official_code,
            name: constituency.name,
            district: constituency.district,
            state: constituency.state,
            sourceReference: constituency.source_reference,
            verificationStatus: constituency.verification_status
          }
        : null,
      documents: docs.map(d => ({
        id: d.id,
        voterId: d.voter_id,
        fileName: d.file_name,
        mimeType: d.mime_type,
        fileSize: Number(d.file_size),
        uploadedAt: d.uploaded_at,
        ocrStatus: d.ocr_status,
        ocrExtractedEpic: d.ocr_extracted_epic || undefined,
        ocrExtractedName: d.ocr_extracted_name || undefined,
        ocrExtractedDob: d.ocr_extracted_dob || undefined,
        ocrExtractedGender: d.ocr_extracted_gender || undefined,
        ocrExtractedConstituency: d.ocr_extracted_constituency || undefined,
        discrepancies: JSON.parse(d.discrepancies_json || '[]'),
        reviewStatus: d.review_status,
        reviewedBy: d.reviewed_by || undefined,
        reviewedAt: d.reviewed_at || undefined,
        reviewReason: d.review_reason || undefined,
        retentionExpiresAt: d.retention_expires_at
      })),
      receipts: receipts.map(r => ({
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
      notifications: notifications.map(n => ({
        id: n.id,
        voterId: n.voter_id,
        channel: n.channel,
        triggerType: n.trigger_type,
        recipientMasked: n.recipient_masked,
        subject: n.subject || undefined,
        summary: n.summary,
        provider: n.provider,
        providerMessageId: n.provider_message_id || undefined,
        status: n.status,
        failureCode: n.failure_code || undefined,
        failureMessage: n.failure_message || undefined,
        retryCount: Number(n.retry_count || 0),
        createdAt: n.created_at,
        updatedAt: n.updated_at
      })),
      faceVerifications: faceChecks.map(f => ({
        id: f.id,
        voterId: f.voter_id,
        electionId: f.election_id || undefined,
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
        reviewedBy: f.reviewed_by || undefined,
        reviewedAt: f.reviewed_at || undefined,
        reviewDecision: f.review_decision || 'pending'
      })),
      electionStatuses
    });
  });

  router.get('/blockchain', (_req, res) => {
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });

  router.post('/blockchain/tamper', (req, res) => {
    const blockNum = Number(req.body?.blockNumber ?? 1);
    const tx = db
      .prepare('SELECT * FROM ballot_transactions WHERE block_number = ? LIMIT 1')
      .get(blockNum) as Record<string, any> | undefined;

    if (!tx) {
      res.status(400).json({ success: false, message: `No transactions found in Block #${blockNum} to tamper.` });
      return;
    }

    if (tx.tx_hash !== '0xTAMPERED_INVALID_HASH_DEADBEEF') {
      setAppConfigJson('tamper_backup', {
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
      'critical',
      'BLOCKCHAIN_TAMPER',
      `CRITICAL INTEGRITY FAILURE: Block #${blockNum} contents were modified! Merkle root and block hash validation failed.`,
      `${getClientIp(req)} (Demo Simulation)`
    );
    addAuditLog('TAMPER_DETECTED', 'Integrity Sentinel', `Cryptographic mismatch detected on Block #${blockNum}`);

    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });

  router.post('/blockchain/restore', (_req, res) => {
    const backup = getAppConfigJson<{ originalTxHash?: string; originalBallotCommitment?: string } | null>(
      'tamper_backup',
      null
    );

    const tampered = db
      .prepare(`SELECT * FROM ballot_transactions WHERE tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF'`)
      .all() as Record<string, any>[];

    if (tampered.length > 0) {
      if (backup?.originalTxHash) {
        db.prepare(
          `UPDATE ballot_transactions
           SET tx_hash = ?, ballot_commitment = ?
           WHERE tx_hash = '0xTAMPERED_INVALID_HASH_DEADBEEF'`
        ).run(backup.originalTxHash, backup.originalBallotCommitment || null);
        db.prepare('DELETE FROM app_config WHERE key = ?').run('tamper_backup');
      } else {
        resetAllDemoData();
      }
    }

    addAuditLog('LEDGER_RESTORED', 'System Admin', 'Blockchain ledger re-synchronized and cryptographic validity restored');
    res.json({
      success: true,
      blocks: getBlocksWithTransactions(),
      integrity: checkBlockchainIntegrity()
    });
  });

  router.get('/voters/lookup/:epic', (req, res) => {
    const clean = decodeURIComponent(req.params.epic || '').trim().toUpperCase();
    const voter = db.prepare('SELECT * FROM voters WHERE UPPER(epic_number) = ?').get(clean) as
      | Record<string, any>
      | undefined;

    if (!voter) {
      res.json({
        found: false,
        isEligible: false,
        status: 'NOT_FOUND',
        notes: 'Voter ID / EPIC number not found in electoral roll. Please register first.'
      });
      return;
    }

    const isEligible = voter.verification_status === 'verified' && Boolean(voter.is_registered_for_election);
    res.json({
      found: true,
      voter: formatVoterRow(voter),
      isEligible,
      status: String(voter.verification_status).toUpperCase(),
      notes: isEligible
        ? voter.is_demo_account
          ? 'Identity confirmed in DEMO test registry. Eligible for matching DEMO constituency elections.'
          : 'Identity verified by Election Verification Officer. Eligible for matching constituency elections.'
        : voter.verification_status === 'pending'
          ? 'Identity record found, but verification is pending contact/document/officer approval.'
          : `Identity record status is ${String(voter.verification_status).toUpperCase()}.`
    });
  });
}
