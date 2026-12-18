import express from 'express';
import {
  db,
  resetAllDemoData,
  getAppConfigJson,
  setAppConfigJson
} from '../db.ts';
import { calculateAgeYears, hashPassword } from '../security.ts';
import { getProviderStatus, sendRealEmail } from '../providers.ts';
import { processNotificationQueueOnce } from '../worker.ts';
import {
  addAuditLog,
  formatElectionRow,
  formatVoterRow,
  requireElectionOrSysAdmin,
  requireOfficerOrAdmin
} from './helpers.ts';

export function registerAdminVoterRoutes(router: express.Router) {
  router.post('/admin/setup-passcode', (req, res) => {
    const status = getProviderStatus();
    if (!status.adminSetupRequired) {
      res.status(409).json({ success: false, message: 'Admin passcode is already configured.' });
      return;
    }
    const { passcode } = req.body || {};
    if (!passcode || String(passcode).trim().length < 8) {
      res.status(400).json({ success: false, message: 'Passcode must be at least 8 characters.' });
      return;
    }
    setAppConfigJson('admin_passcode_hash', hashPassword(String(passcode).trim()));
    addAuditLog('ADMIN_PASSCODE_CONFIGURED', 'System Setup', 'Initial Election Authority passcode configured.');
    res.json({ success: true, message: 'Election Authority admin passcode configured.' });
  });

  router.get('/admin/overview', requireOfficerOrAdmin, (req, res) => {
    const voters = (db.prepare('SELECT * FROM voters ORDER BY registered_at DESC').all() as Record<string, any>[]).map(
      formatVoterRow
    );
    const documents = (
      db
        .prepare(`
          SELECT d.*, v.full_name as voter_name, v.epic_number
          FROM identity_documents d
          JOIN voters v ON v.id = d.voter_id
          ORDER BY d.uploaded_at DESC
        `)
        .all() as Record<string, any>[]
    ).map(d => ({
      id: d.id,
      voterId: d.voter_id,
      voterName: d.voter_name,
      epicNumber: d.epic_number,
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
    }));

    const faceReviews = (
      db
        .prepare(`
          SELECT f.*, v.full_name as voter_name, v.epic_number
          FROM face_verifications f
          JOIN voters v ON v.id = f.voter_id
          WHERE (f.outcome IN ('manual_review', 'failed') OR f.purpose = 'manual_review_request')
            AND COALESCE(f.review_decision, 'pending') != 'superseded'
          ORDER BY CASE WHEN COALESCE(f.review_decision, 'pending') = 'pending' THEN 0 ELSE 1 END, f.created_at DESC
          LIMIT 50
        `)
        .all() as Record<string, any>[]
    ).map(f => ({
      id: f.id,
      voterId: f.voter_id,
      voterName: f.voter_name,
      epicNumber: f.epic_number,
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
    }));

    const notifications = (
      db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 80').all() as Record<string, any>[]
    ).map(n => ({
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
    }));

    const constituencies = (
      db.prepare('SELECT * FROM constituencies ORDER BY name ASC').all() as Record<string, any>[]
    ).map(c => ({
      id: c.id,
      officialCode: c.official_code,
      name: c.name,
      district: c.district,
      state: c.state,
      sourceReference: c.source_reference,
      verificationStatus: c.verification_status,
      updatedAt: c.updated_at
    }));

    const elections = (
      db.prepare('SELECT * FROM elections ORDER BY updated_at DESC').all() as Record<string, any>[]
    ).map(formatElectionRow);

    const notificationConfig = getAppConfigJson('notification_config', {
      reminderDaysBefore: [7, 1],
      smsFooter: 'ElectraChain Secure Voting',
      emailSignature: 'ElectraChain Election Verification Authority',
      autoRetryEnabled: true,
      maxRetries: 3
    });

    addAuditLog('ADMIN_OVERVIEW_ACCESSED', req.auth!.voter.epic_number, `Accessed officer/admin portal (Role: ${req.auth!.role})`);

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

  router.post('/admin/voters/:id/status', requireOfficerOrAdmin, (req, res) => {
    const { status, constituencyVerified } = req.body || {};
    const allowed = ['verified', 'pending', 'needs_correction', 'rejected', 'ineligible'];
    if (!allowed.includes(status)) {
      res.status(400).json({ success: false, message: 'Invalid verification status.' });
      return;
    }

    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!voter) {
      res.status(404).json({ success: false, message: 'Voter not found.' });
      return;
    }

    const age = calculateAgeYears(voter.dob);
    if (status === 'verified' && age !== null && age < 18) {
      res.status(400).json({ success: false, message: 'Cannot verify underage voter (< 18 years).' });
      return;
    }

    const isApproved = status === 'verified';
    db.prepare(
      `UPDATE voters
       SET verification_status = ?, is_registered_for_election = ?, constituency_verified = ?
       WHERE id = ?`
    ).run(status, isApproved ? 1 : 0, constituencyVerified !== undefined ? (constituencyVerified ? 1 : 0) : isApproved ? 1 : 0, voter.id);

    addAuditLog(
      'VOTER_STATUS_CHANGED',
      req.auth!.voter.epic_number,
      `Officer set voter ${voter.epic_number} status to ${String(status).toUpperCase()}`
    );

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({ success: true, voter: formatVoterRow(updated) });
  });

  router.post('/admin/voters/:id/role', requireElectionOrSysAdmin, (req, res) => {
    const { role } = req.body || {};
    const allowedRoles = ['voter', 'verification_officer', 'admin', 'system_admin', 'observer'];
    if (!allowedRoles.includes(role)) {
      res.status(400).json({ success: false, message: 'Invalid user role.' });
      return;
    }
    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!voter) {
      res.status(404).json({ success: false, message: 'User record not found.' });
      return;
    }
    db.prepare('UPDATE voters SET role = ? WHERE id = ?').run(role, voter.id);
    addAuditLog('USER_ROLE_ASSIGNED', req.auth!.voter.epic_number, `Assigned role "${role}" to ${voter.epic_number}`);
    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({ success: true, voter: formatVoterRow(updated) });
  });

  router.post('/admin/documents/:id/review', requireOfficerOrAdmin, (req, res) => {
    const { decision, reason } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ success: false, message: 'Decision must be "approved" or "rejected".' });
      return;
    }

    const doc = db.prepare('SELECT * FROM identity_documents WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;
    if (!doc) {
      res.status(404).json({ success: false, message: 'Identity document not found.' });
      return;
    }

    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(doc.voter_id) as Record<string, any> | undefined;
    const age = voter ? calculateAgeYears(voter.dob) : null;
    const isAdult = age === null || age >= 18;

    const nowIso = new Date().toISOString();
    const reviewer = req.auth!.voter.epic_number;
    db.prepare(
      `UPDATE identity_documents
       SET review_status = ?, reviewed_by = ?, reviewed_at = ?, review_reason = ?
       WHERE id = ?`
    ).run(decision, reviewer, nowIso, String(reason || ''), doc.id);

    if (decision === 'approved' && isAdult) {
      db.prepare(
        `UPDATE voters
         SET document_status = 'approved', verification_status = 'verified',
             is_registered_for_election = 1, constituency_verified = 1
         WHERE id = ?`
      ).run(doc.voter_id);
    } else if (decision === 'approved' && !isAdult) {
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
      'DOCUMENT_REVIEW_DECISION',
      reviewer,
      `Document ${doc.id} marked ${decision.toUpperCase()}. Reason: ${reason || 'Officer verified'}`
    );

    res.json({
      success: true,
      message:
        decision === 'approved' && !isAdult
          ? 'Document approved, but voter remains INELIGIBLE due to minimum age (<18).'
          : `Document review recorded as ${decision}.`
    });
  });

  router.post('/admin/face-reviews/:id/decision', requireOfficerOrAdmin, (req, res) => {
    const { decision, reason } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ success: false, message: 'Decision must be "approved" or "rejected".' });
      return;
    }

    const row = db.prepare('SELECT * FROM face_verifications WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;
    if (!row) {
      res.status(404).json({ success: false, message: 'Identity review request not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const reviewer = req.auth!.voter.epic_number;
    const resolvedReason = String(reason || row.reason);
    db.prepare(
      `UPDATE face_verifications
       SET review_decision = ?, reviewed_by = ?, reviewed_at = ?, reason = ?
       WHERE id = ?`
    ).run(decision, reviewer, nowIso, resolvedReason, row.id);

    // Clear all pending sibling manual/enrollment requests for this voter so latest decision stays consistent
    db.prepare(
      `UPDATE face_verifications
       SET review_decision = ?, reviewed_by = ?, reviewed_at = ?
       WHERE voter_id = ? AND id != ? AND COALESCE(review_decision, 'pending') = 'pending'
         AND (outcome = 'manual_review' OR purpose IN ('manual_review_request', 'enrollment'))`
    ).run(decision, reviewer, nowIso, row.voter_id, row.id);

    db.prepare('UPDATE voters SET face_review_status = ? WHERE id = ?').run(
      decision === 'approved' ? 'manual_approved' : 'rejected',
      row.voter_id
    );

    addAuditLog(
      'IDENTITY_REVIEW_DECISION',
      reviewer,
      `Manual identity review ${row.id} ${decision.toUpperCase()} for voter ${row.voter_id}`
    );

    res.json({ success: true, message: `Manual identity review ${decision}.` });
  });

  router.put('/admin/notification-config', requireElectionOrSysAdmin, (req, res) => {
    const { reminderDaysBefore, smsFooter, emailSignature, autoRetryEnabled, maxRetries } = req.body || {};
    const days = Array.isArray(reminderDaysBefore)
      ? reminderDaysBefore.map(Number).filter(n => Number.isFinite(n) && n > 0 && n <= 30)
      : [7, 1];
    const nextCfg = {
      reminderDaysBefore: days.length > 0 ? days : [7, 1],
      smsFooter: String(smsFooter || 'ElectraChain Secure Voting').slice(0, 80),
      emailSignature: String(emailSignature || 'ElectraChain Election Verification Authority').slice(0, 120),
      autoRetryEnabled: autoRetryEnabled !== false,
      maxRetries: Math.min(10, Math.max(1, Number(maxRetries || 3)))
    };
    setAppConfigJson('notification_config', nextCfg);
    addAuditLog('NOTIFICATION_CONFIG_UPDATED', req.auth!.voter.epic_number, `Reminder days: [${nextCfg.reminderDaysBefore.join(', ')}], autoRetry=${nextCfg.autoRetryEnabled}`);
    res.json({ success: true, notificationConfig: nextCfg });
  });

  router.post('/admin/providers/test-email', requireOfficerOrAdmin, async (req, res) => {
    const toEmail = String(req.body?.toEmail || req.auth!.voter.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      res.status(400).json({ success: false, message: 'Provide a valid recipient email address.' });
      return;
    }
    const result = await sendRealEmail({
      voterId: req.auth!.voter.id,
      toEmail,
      subject: 'ElectraChain Email Delivery Verification Test',
      text: 'This is a live test email from ElectraChain Voting System confirming your server Email API / SMTP key is working.',
      triggerType: 'admin_provider_test',
      safeSummary: 'Admin provider test email'
    });
    res.status(result.delivered ? 200 : 503).json({
      success: result.delivered,
      provider: result.provider,
      providerMessageId: result.providerMessageId,
      message: result.delivered
        ? `Test email sent successfully via ${result.provider} to ${toEmail}.`
        : result.failureMessage || 'Email provider not configured.'
    });
  });

  router.post('/admin/notifications/process-queue', requireOfficerOrAdmin, async (req, res) => {
    const summary = await processNotificationQueueOnce();
    addAuditLog('NOTIFICATION_QUEUE_PROCESSED', req.auth!.voter.epic_number, `Retried=${summary.retried}, Reminders=${summary.remindersSent}, PurgedDocs=${summary.purgedDocs}`);
    res.json({ success: true, ...summary });
  });

  router.post('/admin/alerts/:id/resolve', requireOfficerOrAdmin, (req, res) => {
    db.prepare('UPDATE security_alerts SET resolved = 1 WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  router.post('/admin/reset-demo', requireOfficerOrAdmin, (_req, res) => {
    resetAllDemoData();
    addAuditLog('DEMO_RESET', 'System Admin', 'Academic demo database and blockchain ledger reset to baseline.');
    res.json({ success: true, message: 'Demo state reset to baseline.' });
  });
}
