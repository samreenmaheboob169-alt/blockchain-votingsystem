import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import { checkRateLimit, cosineSimilarity } from '../security.ts';
import {
  addAuditLog,
  addSecurityAlert,
  formatVoterRow,
  getClientIp,
  requireAuth
} from './helpers.ts';

export function registerBiometricRoutes(router: express.Router) {
  router.post('/biometric/enroll', requireAuth, (req, res) => {
    const { consentGiven, templateVector, sourceType, blinkCount, motionScore } = req.body || {};
    const voter = req.auth!.voter;

    if (!consentGiven) {
      res.status(400).json({
        success: false,
        message: 'Explicit informed consent is required before creating a protected biometric reference.'
      });
      return;
    }

    if (!Array.isArray(templateVector) || templateVector.length < 16 || templateVector.length > 512) {
      res.status(400).json({
        success: false,
        message: 'Valid live face feature vector is required. Ensure your face is visible and well-lit.'
      });
      return;
    }

    const parsedBlinks = Number(blinkCount ?? 0);
    const parsedMotion = Number(motionScore ?? 0);
    if (parsedBlinks < 1 && parsedMotion < 0.01) {
      res.status(400).json({
        success: false,
        message: 'Liveness check required during enrollment: please blink naturally or move slightly in front of the live camera.'
      });
      return;
    }

    const cleanVec = templateVector.map(v => Number(v) || 0);
    const nowIso = new Date().toISOString();
    const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

    db.prepare(`
      INSERT INTO face_templates (voter_id, consent_given, template_vector_json, source_type, enrolled_at, retention_expires_at)
      VALUES (?, 1, ?, ?, ?, ?)
      ON CONFLICT(voter_id) DO UPDATE SET
        consent_given = 1,
        template_vector_json = excluded.template_vector_json,
        source_type = excluded.source_type,
        enrolled_at = excluded.enrolled_at,
        retention_expires_at = excluded.retention_expires_at
    `).run(voter.id, JSON.stringify(cleanVec), String(sourceType || 'live_enrollment'), nowIso, retentionExpiresAt);

    let idSimilarity = 1.0;
    let reviewStatus = 'enrolled';
    let verificationOutcome: 'passed' | 'manual_review' = 'passed';
    let reviewDecision = 'approved';
    let enrollReason = 'Live face template enrolled securely off-chain.';

    if (voter.id_photo_template_json) {
      try {
        const idVec = JSON.parse(voter.id_photo_template_json) as number[];
        if (Array.isArray(idVec) && idVec.length === cleanVec.length) {
          idSimilarity = Number(cosineSimilarity(idVec, cleanVec).toFixed(4));
          if (idSimilarity < 0.10 && voter.verification_status !== 'verified') {
            reviewStatus = 'manual_review_requested';
            verificationOutcome = 'manual_review';
            reviewDecision = 'pending';
            enrollReason = `Live face enrolled, but similarity against uploaded ID portrait (${(idSimilarity * 100).toFixed(1)}%) requires Verification Officer review.`;
          } else {
            enrollReason = `Live face enrolled and cross-checked against uploaded ID portrait (${(idSimilarity * 100).toFixed(1)}% match).`;
          }
        }
      } catch {
        // ignore parse error
      }
    }

    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, session_token, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, NULL, ?, 'enrollment', 1, 1, ?, ?, ?, 0.72, ?, ?, ?, ?)
    `).run(
      `face-${crypto.randomUUID()}`,
      voter.id,
      req.auth!.token,
      parsedBlinks,
      parsedMotion,
      idSimilarity,
      verificationOutcome,
      enrollReason,
      nowIso,
      reviewDecision
    );

    db.prepare('UPDATE voters SET face_enrolled = 1, face_review_status = ? WHERE id = ?').run(reviewStatus, voter.id);
    addAuditLog('BIOMETRIC_FACE_ENROLLED', voter.epic_number, enrollReason);

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({
      success: true,
      reviewStatus,
      idPhotoSimilarity: idSimilarity,
      message: enrollReason,
      voter: formatVoterRow(updated)
    });
  });

  router.post('/biometric/verify', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const ip = getClientIp(req);
    const rate = checkRateLimit(`face_verify:${voter.id}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      addSecurityAlert(
        'high',
        'FACE_CHECK_RATE_LIMIT',
        `Suspicious repeated face verification attempts for ${voter.epic_number}. Rate limit triggered.`,
        ip
      );
      res.status(429).json({
        success: false,
        outcome: 'failed',
        message: `Too many failed face verification attempts. Please wait ${rate.retryAfterSec}s or request Manual Verification Review.`
      });
      return;
    }

    const { electionId, liveVector, blinkCount, motionScore, faceCount, consentGiven } = req.body || {};

    if (!consentGiven) {
      res.status(400).json({ success: false, outcome: 'failed', message: 'Consent is required for live face verification.' });
      return;
    }

    const templateRow = db.prepare('SELECT * FROM face_templates WHERE voter_id = ?').get(voter.id) as
      | Record<string, any>
      | undefined;
    const idPhotoVec = voter.id_photo_template_json
      ? (JSON.parse(voter.id_photo_template_json) as number[])
      : null;

    if (!templateRow && !idPhotoVec) {
      res.status(400).json({
        success: false,
        outcome: 'failed',
        message: 'No enrolled face reference found. Please complete Face Enrollment in your Voter Dashboard or request Manual Verification.'
      });
      return;
    }

    const parsedFaces = Number(faceCount ?? 0);
    const parsedBlinks = Number(blinkCount ?? 0);
    const parsedMotion = Number(motionScore ?? 0);
    const isNeural128 = Array.isArray(liveVector) && liveVector.length === 128;
    const threshold = isNeural128 ? 0.75 : 0.65;
    const reviewThreshold = isNeural128 ? 0.66 : 0.50;

    let outcome: 'passed' | 'retry_required' | 'manual_review' | 'failed' = 'failed';
    let livenessPassed = false;
    let needsReEnroll = false;
    let similarity = 0;
    let reason = '';

    if (parsedFaces !== 1) {
      outcome = 'retry_required';
      reason =
        parsedFaces === 0
          ? 'No usable face detected inside the capture frame. Improve lighting and center your face.'
          : 'Multiple faces detected in frame. Ensure only the voter is visible.';
    } else if (parsedBlinks < 2 || parsedMotion < 0.004) {
      outcome = 'retry_required';
      reason =
        parsedBlinks < 2
          ? `Blink liveness challenge incomplete (detected ${parsedBlinks}/2 natural blinks).`
          : 'Anti-spoofing liveness check inconclusive (insufficient natural micro-motion; static image rejected).';
    } else if (!Array.isArray(liveVector) || liveVector.length < 16) {
      outcome = 'retry_required';
      reason = 'Face feature capture incomplete. Please hold steady and retry.';
    } else {
      const numericLive = liveVector.map(Number);
      const enrolledVec = templateRow ? (JSON.parse(templateRow.template_vector_json || '[]') as number[]) : [];
      const enrolledCompatible = Boolean(templateRow && enrolledVec.length === numericLive.length);
      const idCompatible = Boolean(idPhotoVec && idPhotoVec.length === numericLive.length);

      if (!enrolledCompatible && !idCompatible) {
        outcome = 'retry_required';
        needsReEnroll = true;
        reason = 'Your biometric template was created with an older format. Please complete a quick 1-step Face Reference enrollment in Voter Dashboard (or re-verify via Officer review).';
      } else {
        livenessPassed = true;
        const enrolledSim = enrolledCompatible ? cosineSimilarity(enrolledVec, numericLive) : 0;
        const idSim = idCompatible ? cosineSimilarity(idPhotoVec!, numericLive) : 0;

        const enrollmentAlreadyCleared = Boolean(
          enrolledCompatible &&
            (voter.verification_status === 'verified' ||
              voter.face_review_status === 'enrolled' ||
              voter.face_review_status === 'manual_approved')
        );
        const idCrossCheckPassed =
          !idCompatible ||
          !enrolledCompatible ||
          enrollmentAlreadyCleared ||
          idSim >= 0.60;

        similarity = Number((idCompatible && idSim >= threshold ? idSim : enrolledCompatible ? enrolledSim : idSim).toFixed(4));
        const scorePct = Math.round(similarity * 100);

        if (!idCrossCheckPassed) {
          outcome = 'failed';
          reason = `Face Mismatch Detected! The captured face does not match the registered Voter ID photograph. (Face Match: ${Math.round(idSim * 100)}%)`;
        } else if (similarity >= threshold) {
          outcome = 'passed';
          reason = `Face Verification Successful! Your identity has been verified. Face Match: ${scorePct}% – Verified Successfully. (Liveness Verification Successful!)`;
          // If verified directly against upgraded 128-dim ID portrait while enrolled template was legacy, upgrade face_templates automatically
          if (!enrolledCompatible && idCompatible) {
            const nowEnrollIso = new Date().toISOString();
            const retIso = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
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
          outcome = 'manual_review';
          reason = `Match confidence (${(similarity * 100).toFixed(1)}%) fell in the inconclusive review band. Please retry in better lighting or request Verification Officer manual review.`;
        } else {
          outcome = 'failed';
          reason = `Face Mismatch Detected! The captured face does not match the registered Voter ID photograph. (Face Match: ${scorePct}% < ${Math.round(threshold * 100)}% required).`;
        }
      }
    }

    const verificationId = `face-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    db.prepare(`
      INSERT INTO face_verifications (
        id, voter_id, election_id, session_token, purpose, consent_given, liveness_passed, blink_count,
        motion_score, similarity_score, threshold, outcome, reason, created_at, review_decision
      ) VALUES (?, ?, ?, ?, 'voting_check', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      verificationId,
      voter.id,
      electionId || null,
      req.auth!.token,
      livenessPassed ? 1 : 0,
      parsedBlinks,
      parsedMotion,
      similarity,
      threshold,
      outcome,
      reason,
      nowIso,
      outcome === 'passed' ? 'approved' : 'pending'
    );

    if (outcome === 'passed' && voter.face_review_status === 'manual_review_requested') {
      db.prepare("UPDATE voters SET face_review_status = 'enrolled' WHERE id = ?").run(voter.id);
    }
    if (outcome === 'failed') {
      addSecurityAlert('medium', 'UNAUTHORIZED_ACCESS', `Face verification mismatch for ${voter.epic_number}: ${reason}`, ip);
    }

    addAuditLog('FACE_VERIFICATION_CHECK', voter.epic_number, `Outcome: ${outcome.toUpperCase()} | Blinks: ${parsedBlinks} | Similarity: ${(similarity * 100).toFixed(1)}%`);

    res.status(outcome === 'passed' ? 200 : 403).json({
      success: outcome === 'passed',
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

  router.post('/biometric/manual-review', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    const { electionId, reason } = req.body || {};
    const verificationId = `face-manual-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();

    // Deduplicate prior pending manual-review rows so officer queue stays single-entry per voter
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
      req.auth!.token,
      String(reason || 'Voter requested accessible manual verification route (camera unavailable or unable to complete automated face check).'),
      nowIso
    );

    db.prepare('UPDATE voters SET face_review_status = ? WHERE id = ?').run('manual_review_requested', voter.id);
    addAuditLog('MANUAL_IDENTITY_REVIEW_REQUESTED', voter.epic_number, `Manual identity verification requested for election ${electionId || 'general'}.`);

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.status(201).json({
      success: true,
      verificationId,
      message: 'Manual verification request submitted to a Verification Officer. Ballot access unlocks once approved.',
      voter: formatVoterRow(updated)
    });
  });
}
