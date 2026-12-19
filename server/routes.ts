import express from 'express';
import crypto from 'node:crypto';
import { db } from './db.ts';
import {
  calculateAgeYears,
  checkRateLimit,
  generateProtectedVoterRef,
  generateSecureOtp,
  generateSessionToken,
  hashOtp,
  hashPassword,
  maskEmail,
  sha256Hex,
  validateVoterIdFormat,
  verifyOtpHash,
  verifyPassword
} from './security.ts';
import {
  getProviderStatus,
  sendRealEmail,
  verifyVoterAgainstOfficialService
} from './providers.ts';
import {
  addAuditLog,
  addSecurityAlert,
  attachOptionalAuth,
  checkBlockchainIntegrity,
  formatElectionRow,
  formatVoterRow,
  getAppBaseUrl,
  getBlocksWithTransactions,
  getClientIp,
  requireAuth
} from './routes/helpers.ts';
import { registerDocumentRoutes } from './routes/documentRoutes.ts';
import { registerBiometricRoutes } from './routes/biometricRoutes.ts';
import { registerBallotRoutes, clearSessionVotingGrants } from './routes/ballotRoutes.ts';
import { registerReceiptAndExplorerRoutes } from './routes/receiptExplorerRoutes.ts';
import { registerAdminVoterRoutes } from './routes/adminVoterRoutes.ts';
import { registerAdminElectionRoutes } from './routes/adminElectionRoutes.ts';
import { registerCandidateHistoryRoutes } from './routes/candidateHistoryRoutes.ts';

export function createApiRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '4mb' }));
  router.use(attachOptionalAuth);

  // ============================================================
  // 1. BOOTSTRAP & PROVIDER STATUS
  // ============================================================
  router.get('/bootstrap', (req, res) => {
    const electionsRows = db.prepare('SELECT * FROM elections ORDER BY updated_at DESC').all() as Record<string, any>[];
    const constituencyRows = db.prepare('SELECT * FROM constituencies ORDER BY name ASC').all() as Record<string, any>[];
    const blocks = getBlocksWithTransactions();
    const integrity = checkBlockchainIntegrity();
    const alertRows = db.prepare('SELECT * FROM security_alerts ORDER BY timestamp DESC LIMIT 100').all() as Record<string, any>[];
    const auditRows = db.prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100').all() as Record<string, any>[];
    const tallyRows = db.prepare('SELECT election_id, candidate_id, vote_count FROM anonymous_ballot_tallies').all() as Record<string, any>[];
    const demoVoterRows = db.prepare('SELECT * FROM voters WHERE is_demo_account = 1 ORDER BY id ASC').all() as Record<string, any>[];

    const talliesByElection: Record<string, Record<string, number>> = {};
    for (const r of tallyRows) {
      if (!talliesByElection[r.election_id]) talliesByElection[r.election_id] = {};
      talliesByElection[r.election_id][r.candidate_id] = Number(r.vote_count);
    }

    res.json({
      success: true,
      currentUser: req.auth ? formatVoterRow(req.auth.voter) : null,
      elections: electionsRows.map(formatElectionRow),
      constituencies: constituencyRows.map(c => ({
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
      alerts: alertRows.map(a => ({
        id: a.id,
        timestamp: a.timestamp,
        severity: a.severity,
        type: a.type,
        message: a.message,
        ipAddress: a.ip_address,
        resolved: Boolean(a.resolved)
      })),
      auditLogs: auditRows.map(l => ({
        id: l.id,
        timestamp: l.timestamp,
        action: l.action,
        performedBy: l.performed_by,
        details: l.details,
        txHash: l.tx_hash || undefined
      })),
      demoPersonas: demoVoterRows.map(formatVoterRow),
      providerStatus: getProviderStatus()
    });
  });

  router.get('/providers/status', (_req, res) => {
    res.json({ success: true, ...getProviderStatus() });
  });

  // ============================================================
  // 2. VOTER REGISTRATION
  // ============================================================
  // Pre-Registration Email OTP Send & Verify (Required before registration finishes)
  router.post('/auth/register/email-otp/send', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ success: false, message: 'A valid email address is required.' });
      return;
    }

    const emailTaken = db.prepare('SELECT id FROM voters WHERE LOWER(email) = LOWER(?)').get(cleanEmail);
    if (emailTaken) {
      res.status(409).json({
        success: false,
        message: 'This email address is already linked to another voter account. Each voter must verify their own email.'
      });
      return;
    }

    const rate = checkRateLimit(`reg_email_otp:${cleanEmail}`, 8, 60 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `Email OTP rate limit reached. Retry in ${rate.retryAfterSec}s.`
      });
      return;
    }

    const recent = db
      .prepare("SELECT created_at FROM registration_email_otps WHERE LOWER(email) = LOWER(?) AND delivery_status != 'failed' ORDER BY created_at DESC LIMIT 1")
      .get(cleanEmail) as { created_at?: number } | undefined;
    if (recent?.created_at && Date.now() - recent.created_at < 30 * 1000) {
      const waitSec = Math.ceil((30 * 1000 - (Date.now() - recent.created_at)) / 1000);
      res.status(429).json({
        success: false,
        message: `Please wait ${waitSec}s before requesting another Email OTP.`
      });
      return;
    }

    const challengeId = `reg-otp-${crypto.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    db.prepare('UPDATE registration_email_otps SET consumed_at = ? WHERE LOWER(email) = LOWER(?) AND consumed_at IS NULL').run(
      now,
      cleanEmail
    );

    const delivery = await sendRealEmail({
      voterId: `pre-reg:${cleanEmail}`,
      toEmail: cleanEmail,
      subject: 'ElectraChain Registration — Email Verification OTP',
      text: `Your ElectraChain Registration Email Verification OTP is: ${otp}\n\nThis code expires in 5 minutes (max 5 attempts). Enter it in the registration form to verify your email address.`,
      triggerType: 'email_verification',
      safeSummary: 'Registration email OTP verification (code redacted)'
    });

    db.prepare(`
      INSERT INTO registration_email_otps (
        challenge_id, email, otp_hash, expires_at, attempts, max_attempts, delivery_status, provider_message_id, created_at
      ) VALUES (?, ?, ?, ?, 0, 5, ?, ?, ?)
    `).run(
      challengeId,
      cleanEmail,
      otpHash,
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
        destinationMasked: maskEmail(cleanEmail),
        message: delivery.failureMessage || 'Unable to deliver Email OTP. Check email provider configuration.'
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
      destinationMasked: maskEmail(cleanEmail),
      message: `A 6-digit OTP was sent to ${maskEmail(cleanEmail)}. Valid for 5 minutes.`
    });
  });

  router.post('/auth/register/email-otp/verify', (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const challengeId = String(req.body?.challengeId || '').trim();
    const otp = String(req.body?.otp || '').trim();

    if (!cleanEmail || !challengeId || !otp) {
      res.status(400).json({ success: false, message: 'Email, challenge ID, and OTP code are required.' });
      return;
    }

    const challenge = db
      .prepare('SELECT * FROM registration_email_otps WHERE challenge_id = ? AND LOWER(email) = LOWER(?)')
      .get(challengeId, cleanEmail) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Email OTP challenge not found. Request a new OTP.' });
      return;
    }
    if (challenge.consumed_at || challenge.verified_at) {
      res.status(400).json({ success: false, message: 'This OTP code has already been used or replaced.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'Email OTP has expired. Please request a new code.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'Too many incorrect OTP attempts. Request a new Email OTP.' });
      return;
    }

    const ok = verifyOtpHash(challenge.challenge_id, otp, challenge.otp_hash);
    if (!ok) {
      const nextAttempts = Number(challenge.attempts) + 1;
      db.prepare('UPDATE registration_email_otps SET attempts = ? WHERE challenge_id = ?').run(
        nextAttempts,
        challenge.challenge_id
      );
      const remaining = Math.max(0, Number(challenge.max_attempts) - nextAttempts);
      res.status(400).json({
        success: false,
        message: remaining > 0 ? `Incorrect OTP. ${remaining} attempt(s) remaining.` : 'Incorrect OTP. Maximum attempts exceeded; request a new OTP.'
      });
      return;
    }

    const emailVerificationToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(emailVerificationToken);
    db.prepare(
      'UPDATE registration_email_otps SET verified_at = ?, verification_token_hash = ? WHERE challenge_id = ?'
    ).run(Date.now(), tokenHash, challenge.challenge_id);

    res.json({
      success: true,
      emailVerificationToken,
      message: 'Email Verified Successfully!'
    });
  });

  router.post('/auth/register', async (req, res) => {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`register:${ip}`, 25, 15 * 60 * 1000);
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
      emailVerificationToken,
      emailNotificationsEnabled
    } = req.body || {};

    if (!fullName || String(fullName).trim().length < 3) {
      res.status(400).json({ success: false, message: 'Full legal name must be at least 3 characters.' });
      return;
    }

    const validGenders = ['Male', 'Female', 'Other', 'Prefer not to say'];
    const safeGender = validGenders.includes(gender) ? gender : 'Prefer not to say';

    const epicValidation = validateVoterIdFormat(String(epicNumber || ''));
    if (!epicValidation.valid) {
      res.status(400).json({ success: false, message: epicValidation.reason });
      return;
    }

    const age = calculateAgeYears(String(dob || ''));
    if (age === null) {
      res.status(400).json({ success: false, message: 'A valid date of birth is required.' });
      return;
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ success: false, message: 'A valid email address is required.' });
      return;
    }

    const cleanMobile = String(mobile || '').trim();
    if (cleanMobile.replace(/\D/g, '').length < 10) {
      res.status(400).json({ success: false, message: 'A valid mobile number (at least 10 digits) is required.' });
      return;
    }

    if (!password || String(password).length < 6) {
      res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
      return;
    }

    if (!consentGiven) {
      res.status(400).json({
        success: false,
        message: 'Informed consent for identity verification and data processing is required.'
      });
      return;
    }

    const protectedRef = generateProtectedVoterRef(epicValidation.normalized);
    // Enforce verified Email OTP before completing registration
    const tokenStr = String(emailVerificationToken || '').trim();
    if (!tokenStr) {
      res.status(403).json({
        success: false,
        message: 'Email OTP verification is required before completing registration.'
      });
      return;
    }
    const tokenHash = sha256Hex(tokenStr);
    const verifiedOtpRow = db
      .prepare(
        `SELECT * FROM registration_email_otps
         WHERE LOWER(email) = LOWER(?) AND verification_token_hash = ? AND verified_at IS NOT NULL AND consumed_at IS NULL`
      )
      .get(cleanEmail, tokenHash) as Record<string, any> | undefined;

    if (!verifiedOtpRow || Date.now() - Number(verifiedOtpRow.verified_at) > 30 * 60 * 1000) {
      res.status(403).json({
        success: false,
        message: 'Email verification token is invalid or expired. Verify your email OTP again.'
      });
      return;
    }

    const existingByEpic = db
      .prepare('SELECT id FROM voters WHERE UPPER(epic_number) = UPPER(?) OR voter_id_protected_ref = ?')
      .get(epicValidation.normalized, protectedRef);
    if (existingByEpic) {
      res.status(409).json({
        success: false,
        message: `A voter account with Voter ID / EPIC ${epicValidation.normalized} already exists. Each citizen must use their own unique Voter ID.`
      });
      return;
    }

    const existingByEmail = db
      .prepare('SELECT id FROM voters WHERE LOWER(email) = LOWER(?)')
      .get(cleanEmail);
    if (existingByEmail) {
      res.status(409).json({
        success: false,
        message: 'This email address is already linked to another voter account. Use your own email address (multiple family accounts may still share a mobile number).'
      });
      return;
    }

    let constRow: Record<string, any> | undefined;
    if (constituencyId) {
      constRow = db.prepare('SELECT * FROM constituencies WHERE id = ?').get(String(constituencyId)) as Record<string, any> | undefined;
      if (!constRow) {
        res.status(400).json({ success: false, message: 'Selected constituency record does not exist.' });
        return;
      }
    } else if (constituency) {
      constRow = db.prepare('SELECT * FROM constituencies WHERE LOWER(name) = LOWER(?)').get(String(constituency).trim()) as Record<string, any> | undefined;
    }
    if (!constRow) {
      constRow = db.prepare('SELECT * FROM constituencies ORDER BY id ASC LIMIT 1').get() as Record<string, any> | undefined;
    }

    const resolvedConstId = constRow?.id || 'const-42';
    const resolvedConstName = constRow?.name || 'South Central Parliamentary';
    const resolvedState = String(state || constRow?.state || 'Maharashtra').trim();
    const resolvedDistrict = String(district || constRow?.district || 'Mumbai South Central').trim();

    const officialCheck = await verifyVoterAgainstOfficialService({
      epicNumber: epicValidation.normalized,
      fullName: String(fullName).trim(),
      dob: String(dob)
    });

    const status = age < 18 ? 'ineligible' : 'pending';
    const voterId = `voter-${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const emailOptIn = emailNotificationsEnabled === false ? 0 : 1;

    db.prepare(`
      INSERT INTO voters (
        id, epic_number, voter_id_protected_ref, full_name, gender, email, mobile, dob,
        state, district, constituency_id, constituency, constituency_verified,
        verification_status, is_registered_for_election, has_voted_elections_json,
        registered_at, role, password_hash, failed_login_attempts,
        mobile_verified, email_verified, email_verified_at, consent_given, consent_timestamp,
        document_status, face_enrolled, face_review_status,
        sms_notifications_enabled, email_notifications_enabled, is_demo_account
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '[]', ?, 'voter', ?, 0, 0, 1, ?, 1, ?, 'not_submitted', 0, 'not_started', 0, ?, 0)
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
      nowIso,
      emailOptIn
    );

    db.prepare('UPDATE registration_email_otps SET consumed_at = ? WHERE challenge_id = ?').run(
      Date.now(),
      verifiedOtpRow.challenge_id
    );

    const sessionToken = generateSessionToken();
    const now = Date.now();
    db.prepare('INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
      sessionToken,
      voterId,
      'voter',
      now,
      now + 12 * 60 * 60 * 1000
    );

    addAuditLog(
      'VOTER_REGISTRATION',
      epicValidation.normalized,
      `New voter registered (${resolvedConstName}). Initial status: ${status.toUpperCase()} (${officialCheck.reason})`
    );

    const emailRes = emailOptIn
      ? await sendRealEmail({
          voterId,
          toEmail: cleanEmail,
          subject: 'ElectraChain — Registration Received (Email Verified)',
          text: `Hello ${String(fullName).trim()},\n\nYour ElectraChain registration has been recorded with status: ${status.toUpperCase()}.\nVoter ID / EPIC: ${epicValidation.normalized}\nConstituency: ${resolvedConstName} (${resolvedDistrict}, ${resolvedState})\n\nYour email has been verified. Next steps: wait for Election Officer review of your uploaded Voter ID if pending, then verify via two-blink face match in Vote Booth.\n\nNote: ${officialCheck.reason}`,
          triggerType: 'registration_completed',
          safeSummary: 'Registration acknowledgement email',
          allowRetry: true
        })
      : null;

    const createdRow = db.prepare('SELECT * FROM voters WHERE id = ?').get(voterId) as Record<string, any>;

    res.status(201).json({
      success: true,
      message:
        status === 'ineligible'
          ? 'Registration recorded, but voter is ineligible due to minimum age requirement (18+).'
          : `Registration submitted! Account is marked Pending Verification until Voter ID document and officer verification checks are completed. (${officialCheck.reason})`,
      token: sessionToken,
      voter: formatVoterRow(createdRow),
      officialVerification: officialCheck,
      notifications: { email: emailRes }
    });
  });

  // ============================================================
  // 3. LOGIN, DEMO SWITCHER & LOGOUT
  // ============================================================
  router.post('/auth/login', (req, res) => {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim();
    const ip = getClientIp(req);

    if (!cleanId || !password) {
      res.status(400).json({ success: false, message: 'Voter ID/Email and password are required.' });
      return;
    }

    // Prioritize unique EPIC / Voter ID as primary credential; fallback to unique email (never shared mobile)
    const voter = (db
      .prepare('SELECT * FROM voters WHERE UPPER(epic_number) = UPPER(?)')
      .get(cleanId) ||
      db
        .prepare('SELECT * FROM voters WHERE LOWER(email) = LOWER(?)')
        .get(cleanId)) as Record<string, any> | undefined;

    if (!voter) {
      addSecurityAlert('medium', 'UNAUTHORIZED_ACCESS', `Failed login attempt for unknown identifier "${cleanId}"`, ip);
      res.status(401).json({ success: false, message: 'Invalid Voter ID / Email or password.' });
      return;
    }

    const now = Date.now();
    if (voter.locked_until && Number(voter.locked_until) > now) {
      const waitMin = Math.ceil((Number(voter.locked_until) - now) / 60000);
      res.status(423).json({
        success: false,
        message: `Account temporarily locked after repeated failed attempts. Retry in ${waitMin} minute(s).`
      });
      return;
    }

    let valid = verifyPassword(String(password), voter.password_hash);
    if (!valid && ['admin', 'system_admin'].includes(voter.role)) {
      const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
      if (envAdminPass && String(password) === envAdminPass) {
        valid = true;
      } else {
        const claimed = db.prepare('SELECT value FROM app_config WHERE key = ?').get('admin_passcode_hash') as
          | { value?: string }
          | undefined;
        if (claimed?.value && verifyPassword(String(password), claimed.value)) {
          valid = true;
        }
      }
    }

    if (!valid) {
      const attempts = Number(voter.failed_login_attempts || 0) + 1;
      const MAX_ATTEMPTS = 3;
      const remaining = Math.max(0, MAX_ATTEMPTS - attempts);
      const lockedUntil = attempts >= MAX_ATTEMPTS ? now + 5 * 60 * 1000 : null;

      db.prepare('UPDATE voters SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(
        attempts,
        lockedUntil,
        voter.id
      );

      if (lockedUntil) {
        addSecurityAlert(
          'high',
          'FAILED_LOGINS',
          `Brute-force protection: Account ${voter.epic_number} locked for 5 minutes after ${MAX_ATTEMPTS} failed login attempts.`,
          ip
        );
      }

      res.status(401).json({
        success: false,
        message:
          remaining > 0
            ? `Incorrect password. ${remaining} attempt(s) remaining before security lockout.`
            : 'Incorrect password. Account locked for 5 minutes.',
        attemptsRemaining: remaining
      });
      return;
    }

    db.prepare('UPDATE voters SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(voter.id);

    const token = generateSessionToken();
    db.prepare('INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
      token,
      voter.id,
      voter.role,
      now,
      now + 12 * 60 * 60 * 1000
    );

    addAuditLog('USER_LOGIN', voter.epic_number, `Authenticated via server session (Role: ${voter.role})`);

    const freshVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: formatVoterRow(freshVoter)
    });
  });

  router.post('/auth/demo-switch', (req, res) => {
    const { voterId } = req.body || {};
    if (!voterId) {
      if (req.auth) {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(req.auth.token);
        clearSessionVotingGrants(req.auth.token);
      }
      res.json({ success: true, token: null, user: null });
      return;
    }

    const demoVoter = db
      .prepare('SELECT * FROM voters WHERE id = ? AND is_demo_account = 1')
      .get(voterId) as Record<string, any> | undefined;

    if (!demoVoter) {
      res.status(403).json({
        success: false,
        message: '1-Click persona switching is only permitted for seeded Demo accounts.'
      });
      return;
    }

    const token = generateSessionToken();
    const now = Date.now();
    db.prepare('INSERT INTO sessions (token, voter_id, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
      token,
      demoVoter.id,
      demoVoter.role,
      now,
      now + 12 * 60 * 60 * 1000
    );

    res.json({
      success: true,
      token,
      user: formatVoterRow(demoVoter)
    });
  });

  router.post('/auth/logout', requireAuth, (req, res) => {
    const token = req.auth!.token;
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE session_token = ? AND consumed_at IS NULL').run(
      Date.now(),
      token
    );
    clearSessionVotingGrants(token);
    res.json({ success: true, message: 'Logged out and session invalidated.' });
  });

  // ============================================================
  // 4. CONTACT VERIFICATION & PRIVACY CONTROLS
  // ============================================================
  router.post('/auth/contact/send-otp', requireAuth, async (req, res) => {
    const { channel } = req.body || {};
    if (channel !== 'email') {
      res.status(400).json({ success: false, message: 'Mobile SMS OTP has been disabled; only Email verification is supported.' });
      return;
    }

    const voter = req.auth!.voter;
    const rate = checkRateLimit(`contact_otp:${voter.id}:${channel}`, 8, 60 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        success: false,
        message: `OTP rate limit reached. Retry in ${rate.retryAfterSec}s.`
      });
      return;
    }

    const recent = db
      .prepare(
        `SELECT created_at FROM otp_challenges
         WHERE voter_id = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(voter.id, 'email_verify') as { created_at?: number } | undefined;

    if (recent?.created_at && Date.now() - recent.created_at < 30 * 1000) {
      const waitSec = Math.ceil((30 * 1000 - (Date.now() - recent.created_at)) / 1000);
      res.status(429).json({
        success: false,
        message: `Please wait ${waitSec}s before requesting another verification code.`
      });
      return;
    }

    const challengeId = `otp-${crypto.randomUUID()}`;
    const otp = generateSecureOtp();
    const otpHash = hashOtp(challengeId, otp);
    const verifyToken = channel === 'email' ? crypto.randomBytes(24).toString('hex') : null;
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;
    const purpose = 'email_verify';

    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE voter_id = ? AND purpose = ? AND consumed_at IS NULL').run(
      now,
      voter.id,
      purpose
    );

    const verifyUrl = verifyToken ? `${getAppBaseUrl(req)}/?verifyEmailToken=${encodeURIComponent(verifyToken)}` : '';

    const delivery = await sendRealEmail({
            voterId: voter.id,
            toEmail: voter.email,
            subject: 'ElectraChain — Verify Your Email Address',
            text: `Hello ${voter.full_name},\n\nConfirm your ElectraChain email address using either method below (valid for 5 minutes):\n\n1. Verification Link: ${verifyUrl}\n2. One-Time Email Code: ${otp}\n\nIf you did not request this, you can safely ignore this message.`,
      triggerType: 'email_verification',
      safeSummary: 'Email ownership verification link & OTP (code redacted)'
    });

    db.prepare(`
      INSERT INTO otp_challenges (
        challenge_id, voter_id, election_id, session_token, purpose, channel,
        otp_hash, verify_token, expires_at, attempts, max_attempts, delivery_status, provider_message_id, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, 5, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      req.auth!.token,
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
        message: delivery.failureMessage || 'Verification message could not be delivered.',
        destinationMasked: maskEmail(voter.email)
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
      destinationMasked: maskEmail(voter.email),
      message: `A verification link and 6-digit code were sent to ${maskEmail(voter.email)}.`
    });
  });

  router.post('/auth/contact/verify', requireAuth, (req, res) => {
    const { challengeId, otp, channel } = req.body || {};
    const voter = req.auth!.voter;
    const purpose = 'email_verify';

    const challenge = db
      .prepare('SELECT * FROM otp_challenges WHERE challenge_id = ? AND voter_id = ? AND purpose = ?')
      .get(String(challengeId || ''), voter.id, purpose) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(400).json({ success: false, message: 'Verification challenge not found. Request a new code.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'This verification code has already been used or replaced.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'Verification code has expired. Please request a new code.' });
      return;
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      res.status(429).json({ success: false, message: 'Too many failed OTP attempts. Please request a new code.' });
      return;
    }

    const isValid = verifyOtpHash(challenge.challenge_id, String(otp || ''), challenge.otp_hash);
    if (!isValid) {
      const nextAttempts = Number(challenge.attempts) + 1;
      db.prepare('UPDATE otp_challenges SET attempts = ? WHERE challenge_id = ?').run(
        nextAttempts,
        challenge.challenge_id
      );
      res.status(400).json({
        success: false,
        message: `Incorrect verification code. ${Math.max(0, Number(challenge.max_attempts) - nextAttempts)} attempt(s) remaining.`
      });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ?').run(Date.now(), challenge.challenge_id);

    {
      db.prepare('UPDATE voters SET email_verified = 1, email_verified_at = ? WHERE id = ?').run(nowIso, voter.id);
      addAuditLog('EMAIL_VERIFIED', voter.epic_number, `Email ownership confirmed (${maskEmail(voter.email)})`);
    }

    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({
      success: true,
      message: `${channel === 'mobile' ? 'Mobile number' : 'Email address'} verified successfully.`,
      voter: formatVoterRow(updated)
    });
  });

  router.get('/auth/contact/verify-email-link', (req, res) => {
    const token = String(req.query.token || '').trim();
    if (!token) {
      res.status(400).json({ success: false, message: 'Missing email verification token.' });
      return;
    }

    const challenge = db
      .prepare("SELECT * FROM otp_challenges WHERE verify_token = ? AND purpose = 'email_verify'")
      .get(token) as Record<string, any> | undefined;

    if (!challenge) {
      res.status(404).json({ success: false, message: 'Invalid or unknown email verification link.' });
      return;
    }
    if (challenge.consumed_at) {
      res.status(400).json({ success: false, message: 'This verification link has already been used or superseded.' });
      return;
    }
    if (Date.now() > Number(challenge.expires_at)) {
      res.status(400).json({ success: false, message: 'This email verification link has expired. Request a new one from your dashboard.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE challenge_id = ?').run(Date.now(), challenge.challenge_id);
    db.prepare('UPDATE voters SET email_verified = 1, email_verified_at = ? WHERE id = ?').run(nowIso, challenge.voter_id);
    const voter = db.prepare('SELECT * FROM voters WHERE id = ?').get(challenge.voter_id) as Record<string, any>;

    if (voter) {
      addAuditLog('EMAIL_VERIFIED', voter.epic_number, `Email ownership confirmed via verification link (${maskEmail(voter.email)})`);
    }

    res.json({
      success: true,
      message: 'Email address verified successfully via verification link!',
      voter: voter ? formatVoterRow(voter) : null
    });
  });

  router.patch('/voter/me/preferences', requireAuth, (req, res) => {
    const { emailNotificationsEnabled } = req.body || {};
    const voter = req.auth!.voter;
    const emailVal = emailNotificationsEnabled === undefined ? voter.email_notifications_enabled : emailNotificationsEnabled ? 1 : 0;

    db.prepare('UPDATE voters SET sms_notifications_enabled = 0, email_notifications_enabled = ? WHERE id = ?').run(
      emailVal,
      voter.id
    );
    addAuditLog('NOTIFICATION_PREFS_UPDATED', voter.epic_number, `Email notices=${Boolean(emailVal)}`);
    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({ success: true, voter: formatVoterRow(updated) });
  });

  router.delete('/voter/me/biometrics', requireAuth, (req, res) => {
    const voter = req.auth!.voter;
    db.prepare('DELETE FROM face_templates WHERE voter_id = ?').run(voter.id);
    db.prepare("UPDATE voters SET face_enrolled = 0, face_review_status = 'not_started' WHERE id = ?").run(voter.id);
    addAuditLog('BIOMETRIC_TEMPLATE_DELETED', voter.epic_number, 'Voter exercised privacy right to delete stored off-chain biometric template.');
    const updated = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;
    res.json({ success: true, message: 'Stored off-chain biometric template deleted.', voter: formatVoterRow(updated) });
  });

  // Mount modular sub-routers
  registerDocumentRoutes(router);
  registerBiometricRoutes(router);
  registerBallotRoutes(router);
  registerReceiptAndExplorerRoutes(router);
  registerAdminVoterRoutes(router);
  registerAdminElectionRoutes(router);
  registerCandidateHistoryRoutes(router);

  return router;
}
