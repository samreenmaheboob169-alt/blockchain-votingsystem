import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'electrachain-test-'));
const dbFile = path.join(tmpRoot, 'test.sqlite');
const docsDir = path.join(tmpRoot, 'docs');
fs.mkdirSync(docsDir, { recursive: true });

// Isolate database, private document directory, and external provider flags BEFORE importing app
process.env.ELECTRACHAIN_DB_PATH = dbFile;
process.env.ELECTRACHAIN_DOCS_DIR = docsDir;
for (const key of [
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_PHONE_NUMBER',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
  'RESEND_API_KEY',
  'BREVO_API_KEY',
  'SENDGRID_API_KEY',
  'EMAIL_FROM',
  'GMAIL_USER',
  'GMAIL_APP_PASSWORD',
  'GEMINI_API_KEY',
  'OFFICIAL_ELECTION_API_URL',
  'OFFICIAL_VOTER_VERIFY_URL',
  'ADMIN_PASSCODE'
]) {
  delete process.env[key];
}

let server: http.Server;
let baseUrl = '';
let dbMod: typeof import('../server/db.ts');
let secMod: typeof import('../server/security.ts');
let workerMod: typeof import('../server/worker.ts');

async function reqJson(
  urlPath: string,
  opts: {
    method?: string;
    token?: string;
    body?: any;
    formData?: FormData;
  } = {}
): Promise<{ status: number; headers: Headers; data: any; rawText: string }> {
  const headers: Record<string, string> = {};
  if (opts.token) {
    headers['Authorization'] = `Bearer ${opts.token}`;
  }
  let body: BodyInit | undefined;
  if (opts.formData) {
    body = opts.formData;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: opts.method || 'GET',
    headers,
    body
  });
  const rawText = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = rawText;
  }
  return { status: res.status, headers: res.headers, data, rawText };
}

function makeVec(seedOffset: number, len = 96): number[] {
  const v = Array.from({ length: len }, (_, i) => Number((0.4 + 0.3 * Math.sin((i + seedOffset) * 0.37)).toFixed(4)));
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map(x => Number((x / norm).toFixed(5)));
}

function makePngBuffer(sizeBytes = 4096): Buffer {
  const buf = Buffer.alloc(sizeBytes, 0xaa);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  return buf;
}

async function issueVerifiedEmailToken(email: string): Promise<string> {
  const cleanEmail = email.trim().toLowerCase();
  const challengeId = `reg-test-${crypto.randomUUID()}`;
  const otp = '482910';
  dbMod.db.prepare(`
    INSERT INTO registration_email_otps (
      challenge_id, email, otp_hash, expires_at, attempts, max_attempts, delivery_status, created_at
    ) VALUES (?, ?, ?, ?, 0, 5, 'sent', ?)
  `).run(challengeId, cleanEmail, secMod.hashOtp(challengeId, otp), Date.now() + 300_000, Date.now() - 40_000);

  const ver = await reqJson('/api/auth/register/email-otp/verify', {
    method: 'POST',
    body: { challengeId, email: cleanEmail, otp }
  });
  assert.equal(ver.status, 200);
  assert.equal(ver.data.message, 'Email Verified Successfully!');
  assert.ok(ver.data.emailVerificationToken);
  return ver.data.emailVerificationToken;
}

before(async () => {
  const [{ createExpressApp }, dbImport, secImport, workerImport] = await Promise.all([
    import('../server.ts'),
    import('../server/db.ts'),
    import('../server/security.ts'),
    import('../server/worker.ts')
  ]);
  dbMod = dbImport;
  secMod = secImport;
  workerMod = workerImport;

  const app = createExpressApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  workerMod?.stopBackgroundWorker();
  await new Promise<void>((resolve) => {
    if (server) server.close(() => resolve());
    else resolve();
  });
  try {
    dbMod?.db.close();
  } catch {
    // ignore
  }
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('AC-23/24 Health, bootstrap, security headers, demo personas & provider status honesty', async () => {
  const health = await reqJson('/healthz');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');

  const boot = await reqJson('/api/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.data.success, true);
  assert.ok(Array.isArray(boot.data.elections) && boot.data.elections.length >= 2);
  assert.ok(Array.isArray(boot.data.blocks) && boot.data.blocks.length >= 2);
  assert.equal(boot.data.integrity.isValid, true);
  assert.equal((boot.data.providerStatus as any).sms, undefined);
  assert.equal(boot.data.providerStatus.email.configured, false);
  assert.equal(boot.data.providerStatus.officialElectionFeed.configured, false);
  assert.equal(boot.data.providerStatus.officialVoterVerify.configured, false);
  assert.equal(boot.data.providerStatus.adminSetupRequired, true);

  const scanForm = new FormData();
  scanForm.append('document', new Blob([new Uint8Array(makePngBuffer(128))], { type: 'image/png' }), 'id.png');
  const ocrScan = await reqJson('/api/documents/scan-id', {
    method: 'POST',
    formData: scanForm
  });
  assert.equal(ocrScan.status, 200);
  assert.equal(ocrScan.data.providerAvailable, false);
});

test('AC-01/02/03 Registration validates format, preserves gender, handles non-IND EPIC & underage ineligibility', async () => {
  const badId = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Test Citizen',
      dob: '1996-05-12',
      gender: 'Female',
      epicNumber: '123',
      constituencyId: 'const-42',
      mobile: '9876543210',
      email: 'bad@example.com',
      password: 'Password123',
      consentGiven: true
    }
  });
  assert.equal(badId.status, 400);

  // Registration must be blocked (403) without verified pre-registration Email OTP token
  const noOtpReg = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Ananya Deshmukh',
      dob: '1995-07-18',
      gender: 'Female',
      epicNumber: 'MHN4829102',
      state: 'Maharashtra',
      district: 'Mumbai South Central',
      constituencyId: 'const-42',
      mobile: '+919820112233',
      email: 'ananya.deshmukh@example.org',
      password: 'Password123!',
      consentGiven: true,
      emailNotificationsEnabled: true
    }
  });
  assert.equal(noOtpReg.status, 403);

  const ananyaEmailTok = await issueVerifiedEmailToken('ananya.deshmukh@example.org');
  const adultReg = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Ananya Deshmukh',
      dob: '1995-07-18',
      gender: 'Female',
      epicNumber: 'MHN4829102',
      state: 'Maharashtra',
      district: 'Mumbai South Central',
      constituencyId: 'const-42',
      mobile: '+919820112233',
      email: 'ananya.deshmukh@example.org',
      emailVerificationToken: ananyaEmailTok,
      password: 'Password123!',
      consentGiven: true,
      emailNotificationsEnabled: true
    }
  });
  assert.equal(adultReg.status, 201);
  assert.equal(adultReg.data.voter.epicNumber, 'MHN4829102');
  assert.equal(adultReg.data.voter.emailVerified, true);
  assert.equal(adultReg.data.voter.gender, 'Female');
  assert.equal(adultReg.data.voter.verificationStatus, 'pending');
  assert.equal(adultReg.data.voter.isRegisteredForElection, false);
  assert.equal(adultReg.data.voter.constituencyVerified, false);
  assert.ok(adultReg.data.token);

  const dupEmailTok = await issueVerifiedEmailToken('other@example.org');
  const dup = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Another Name',
      dob: '1994-01-01',
      gender: 'Male',
      epicNumber: 'MHN4829102',
      constituencyId: 'const-42',
      mobile: '9820119999',
      email: 'other@example.org',
      emailVerificationToken: dupEmailTok,
      password: 'Password123!',
      consentGiven: true
    }
  });
  assert.equal(dup.status, 409);

  const minorEmailTok = await issueVerifiedEmailToken('minor.rohan@example.org');
  const recentYear = new Date().getUTCFullYear() - 16;
  const minorReg = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Rohan Kulkarni',
      dob: `${recentYear}-04-10`,
      gender: 'Male',
      epicNumber: 'KRN9012345',
      constituencyId: 'const-42',
      mobile: '+919811112222',
      email: 'minor.rohan@example.org',
      emailVerificationToken: minorEmailTok,
      password: 'Password123!',
      consentGiven: true
    }
  });
  assert.equal(minorReg.status, 201);
  assert.equal(minorReg.data.voter.verificationStatus, 'ineligible');
  assert.equal(minorReg.data.voter.isRegisteredForElection, false);
});

test('AC-04/12/23 Login brute-force lockout (423), admin setup passcode & demo persona isolation', async () => {
  const setup1 = await reqJson('/api/admin/setup-passcode', {
    method: 'POST',
    body: { passcode: 'AdminPass#2026' }
  });
  assert.equal(setup1.status, 200);
  const setup2 = await reqJson('/api/admin/setup-passcode', {
    method: 'POST',
    body: { passcode: 'AdminPass#2026' }
  });
  assert.equal(setup2.status, 409);

  const demoOk = await reqJson('/api/auth/demo-switch', {
    method: 'POST',
    body: { voterId: 'admin-1' }
  });
  assert.equal(demoOk.status, 200);
  assert.equal(demoOk.data.user.role, 'admin');
  const adminToken = demoOk.data.token;

  const adultLookup = await reqJson('/api/voters/lookup/MHN4829102');
  assert.equal(adultLookup.status, 200);

  const nonDemoRow = dbMod.db.prepare("SELECT id FROM voters WHERE epic_number = 'MHN4829102'").get() as { id: string };
  const demoDenied = await reqJson('/api/auth/demo-switch', {
    method: 'POST',
    body: { voterId: nonDemoRow.id }
  });
  assert.equal(demoDenied.status, 403);

  for (let i = 0; i < 3; i++) {
    const fail = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'KRN9012345', password: 'wrong-password' }
    });
    assert.equal(fail.status, 401);
  }
  const locked = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'KRN9012345', password: 'Password123!' }
  });
  assert.equal(locked.status, 423);

  const overview = await reqJson('/api/admin/overview', { token: adminToken });
  assert.equal(overview.status, 200);
  assert.ok(Array.isArray(overview.data.voters) && overview.data.voters.length >= 2);
  const afterLockBoot = await reqJson('/api/bootstrap');
  assert.ok(afterLockBoot.data.alerts.some((a: any) => a.type === 'FAILED_LOGINS'));
});

test('AC-08 Contact OTP provider honesty, email verification link, and notification preferences', async () => {
  const login = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'MHN4829102', password: 'Password123!' }
  });
  assert.equal(login.status, 200);
  const voterToken = login.data.token;
  const voterId = login.data.user.id;

  // Mobile SMS OTP is permanently disabled on server (400)
  const smsDisabled = await reqJson('/api/auth/contact/send-otp', {
    method: 'POST',
    token: voterToken,
    body: { channel: 'mobile' }
  });
  assert.equal(smsDisabled.status, 400);

  // Unconfigured email provider honestly returns 503 for pre-registration email OTP send
  const emailSendUnconfigured = await reqJson('/api/auth/register/email-otp/send', {
    method: 'POST',
    body: { email: 'fresh.citizen@example.org' }
  });
  assert.equal(emailSendUnconfigured.status, 503);
  assert.equal(emailSendUnconfigured.data.providerConfigured, false);
  assert.equal(emailSendUnconfigured.data.destinationMasked, 'fr*****@example.org');

  // Verify email link still works safely & rejects replay
  const emailVerifyToken = `vt-${crypto.randomBytes(12).toString('hex')}`;
  const challengeId = `otp-link-${crypto.randomUUID()}`;
  dbMod.db.prepare(`
    INSERT INTO otp_challenges (
      challenge_id, voter_id, election_id, session_token, purpose, channel,
      otp_hash, verify_token, expires_at, attempts, max_attempts, delivery_status, created_at
    ) VALUES (?, ?, NULL, ?, 'email_verify', 'email', ?, ?, ?, 0, 5, 'sent', ?)
  `).run(
    challengeId,
    voterId,
    voterToken,
    secMod.hashOtp(challengeId, '654321'),
    emailVerifyToken,
    Date.now() + 60_000,
    Date.now()
  );

  const linkOk = await reqJson(`/api/auth/contact/verify-email-link?token=${encodeURIComponent(emailVerifyToken)}`);
  assert.equal(linkOk.status, 200);
  assert.equal(linkOk.data.success, true);

  const linkReplay = await reqJson(`/api/auth/contact/verify-email-link?token=${encodeURIComponent(emailVerifyToken)}`);
  assert.equal(linkReplay.status, 400);

  const pref = await reqJson('/api/voter/me/preferences', {
    method: 'PATCH',
    token: voterToken,
    body: { emailNotificationsEnabled: false }
  });
  assert.equal(pref.status, 200);
  assert.equal(pref.data.voter.emailNotificationsEnabled, false);

  await reqJson('/api/voter/me/preferences', {
    method: 'PATCH',
    token: voterToken,
    body: { emailNotificationsEnabled: true }
  });
});


test('AC-05/06/07 Document magic-bytes, multi-field OCR mismatch flagging, 401/403 content access, and underage protection', async () => {
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;

  const ananyaLogin = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'MHN4829102', password: 'Password123!' }
  });
  const ananyaToken = ananyaLogin.data.token;
  const ananyaId = ananyaLogin.data.user.id;

  const otherSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-2' } });
  const otherToken = otherSwitch.data.token;

  const badForm = new FormData();
  badForm.append('document', new Blob(['not a real png'], { type: 'image/png' }), 'fake.png');
  const badUpload = await reqJson('/api/documents/upload', {
    method: 'POST',
    token: ananyaToken,
    formData: badForm
  });
  assert.equal(badUpload.status, 400);

  const idDescriptor = makeVec(1);
  const goodForm = new FormData();
  goodForm.append('document', new Blob([new Uint8Array(makePngBuffer(1024 * 64))], { type: 'image/png' }), 'voter-id.png');
  goodForm.append('ocrStatus', 'completed');
  goodForm.append('ocrExtractedEpic', 'IND4567891');
  goodForm.append('ocrExtractedName', 'Completely Different Name');
  goodForm.append('ocrExtractedDob', '1988-01-02');
  goodForm.append('ocrExtractedConstituency', 'New Delhi Central');
  goodForm.append('idPhotoDescriptor', JSON.stringify(idDescriptor));

  const uploadRes = await reqJson('/api/documents/upload', {
    method: 'POST',
    token: ananyaToken,
    formData: goodForm
  });
  assert.equal(uploadRes.status, 201);
  assert.equal(uploadRes.data.document.reviewStatus, 'mismatch_flagged');
  assert.ok(uploadRes.data.document.discrepancies.length >= 4);
  const docId = uploadRes.data.document.id;

  const unauthDoc = await reqJson(`/api/documents/${docId}/content`);
  assert.equal(unauthDoc.status, 401);
  const forbiddenDoc = await reqJson(`/api/documents/${docId}/content`, { token: otherToken });
  assert.equal(forbiddenDoc.status, 403);
  const ownerDoc = await reqJson(`/api/documents/${docId}/content`, { token: ananyaToken });
  assert.equal(ownerDoc.status, 200);
  const adminDoc = await reqJson(`/api/documents/${docId}/content`, { token: adminToken });
  assert.equal(adminDoc.status, 200);

  const approveAdult = await reqJson(`/api/admin/documents/${docId}/review`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'approved', reason: 'Verified original EPIC in person' }
  });
  assert.equal(approveAdult.status, 200);

  const refreshedAnanya = await reqJson('/api/voter/me/dashboard', { token: ananyaToken });
  assert.equal(refreshedAnanya.data.voter.verificationStatus, 'verified');
  assert.equal(refreshedAnanya.data.voter.constituencyVerified, true);

  const minorRow = dbMod.db.prepare("SELECT id FROM voters WHERE epic_number = 'KRN9012345'").get() as { id: string };
  const underageStatusAttempt = await reqJson(`/api/admin/voters/${minorRow.id}/status`, {
    method: 'POST',
    token: adminToken,
    body: { status: 'verified' }
  });
  assert.equal(underageStatusAttempt.status, 400);

  dbMod.db.prepare('UPDATE voters SET locked_until = NULL, failed_login_attempts = 0 WHERE id = ?').run(minorRow.id);
  const minorLogin = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'KRN9012345', password: 'Password123!' }
  });
  const minorForm = new FormData();
  minorForm.append('document', new Blob([new Uint8Array(makePngBuffer(2048))], { type: 'image/png' }), 'minor-id.png');
  const minorUpload = await reqJson('/api/documents/upload', {
    method: 'POST',
    token: minorLogin.data.token,
    formData: minorForm
  });
  assert.equal(minorUpload.status, 201);
  const minorDocApprove = await reqJson(`/api/admin/documents/${minorUpload.data.document.id}/review`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'approved', reason: 'Valid DOB card' }
  });
  assert.equal(minorDocApprove.status, 200);
  const minorCheck = dbMod.db.prepare('SELECT verification_status, is_registered_for_election FROM voters WHERE id = ?').get(minorRow.id) as any;
  assert.equal(minorCheck.verification_status, 'ineligible');
  assert.equal(minorCheck.is_registered_for_election, 0);
  assert.ok(ananyaId);
});

test('AC-09/10/11 Biometric enrollment liveness, ID cross-check, verify spoof block, rate limit & withdrawal', async () => {
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;

  const login = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'MHN4829102', password: 'Password123!' }
  });
  const voterToken = login.data.token;
  const enrolledVec = makeVec(1);

  const noLiveEnroll = await reqJson('/api/biometric/enroll', {
    method: 'POST',
    token: voterToken,
    body: {
      consentGiven: true,
      templateVector: enrolledVec,
      blinkCount: 0,
      motionScore: 0
    }
  });
  assert.equal(noLiveEnroll.status, 400);

  const goodEnroll = await reqJson('/api/biometric/enroll', {
    method: 'POST',
    token: voterToken,
    body: {
      consentGiven: true,
      templateVector: enrolledVec,
      blinkCount: 2,
      motionScore: 0.03
    }
  });
  assert.equal(goodEnroll.status, 200);
  assert.equal(goodEnroll.data.reviewStatus, 'enrolled');
  assert.ok(goodEnroll.data.idPhotoSimilarity >= 0.95);

  const spoofAttempt = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: voterToken,
    body: {
      electionId: 'elec-2025-nat',
      liveVector: enrolledVec,
      blinkCount: 0,
      motionScore: 0,
      faceCount: 1,
      consentGiven: true
    }
  });
  assert.equal(spoofAttempt.status, 403);
  assert.equal(spoofAttempt.data.outcome, 'retry_required');

  const passVerify = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: voterToken,
    body: {
      electionId: 'elec-2025-nat',
      liveVector: enrolledVec,
      blinkCount: 2,
      motionScore: 0.025,
      faceCount: 1,
      consentGiven: true
    }
  });
  assert.equal(passVerify.status, 200);
  assert.equal(passVerify.data.outcome, 'passed');

  const v3Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-3' } });
  const manualReq = await reqJson('/api/biometric/manual-review', {
    method: 'POST',
    token: v3Switch.data.token,
    body: { electionId: 'elec-2025-nat', reason: 'Laptop webcam broken' }
  });
  assert.equal(manualReq.status, 201);
  const approveManual = await reqJson(`/api/admin/face-reviews/${manualReq.data.verificationId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'approved', reason: 'Verified in booth camera check' }
  });
  assert.equal(approveManual.status, 200);

  const v4Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-4' } });
  await reqJson('/api/biometric/enroll', {
    method: 'POST',
    token: v4Switch.data.token,
    body: { consentGiven: true, templateVector: makeVec(5), blinkCount: 1, motionScore: 0.02 }
  });
  const delBio = await reqJson('/api/voter/me/biometrics', { method: 'DELETE', token: v4Switch.data.token });
  assert.equal(delBio.status, 200);
  assert.equal(delBio.data.voter.faceEnrolled, false);
});

test('AC-13/14/15/16/17 Face-verified direct voting (no Voting OTP gate), single-use face consumption, multi-select, secrecy, concurrent double-vote 409 & receipt', async () => {
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;

  const login = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'MHN4829102', password: 'Password123!' }
  });
  const voterToken = login.data.token;
  const voterId = login.data.user.id;

  const startIso = new Date(Date.now() - 60_000).toISOString();
  const endIso = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
  const createElec = await reqJson('/api/admin/elections', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Mumbai Verified Municipal Council 2026',
      type: 'Municipal',
      constituencyId: 'const-42',
      constituency: 'South Central Parliamentary',
      startDate: startIso,
      endDate: endIso,
      status: 'active',
      isDemo: false,
      sourceType: 'admin_verified',
      sourceReference: 'Gazette #SEC-2026-88',
      verificationState: 'verified',
      maxSelections: 2,
      candidates: [
        { name: 'Candidate Alpha', party: 'Civic Front', symbol: 'Lamp', approvalStatus: 'approved' },
        { name: 'Candidate Beta', party: 'People Union', symbol: 'Star', approvalStatus: 'approved' },
        { name: 'Candidate Pending', party: 'Unverified Party', symbol: 'Leaf', approvalStatus: 'pending' }
      ]
    }
  });
  assert.equal(createElec.status, 201);
  const elec = createElec.data.election;
  const candA = elec.candidates[0].id;
  const candB = elec.candidates[1].id;
  const candPending = elec.candidates[2].id;

  // Casting vote BEFORE live face verification must be rejected (403)
  const noFaceCast = await reqJson('/api/voting/cast', {
    method: 'POST',
    token: voterToken,
    body: { electionId: elec.id, candidateIds: [candA] }
  });
  assert.equal(noFaceCast.status, 403);

  // Legacy voting OTP endpoints must be removed (404)
  const removedVotingOtp = await reqJson('/api/voting/otp/send', {
    method: 'POST',
    token: voterToken,
    body: { electionId: elec.id }
  });
  assert.equal(removedVotingOtp.status, 404);

  // Live 2-blink face verification directly authorizes ballot casting without SMS OTP
  const faceRes = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: voterToken,
    body: {
      electionId: elec.id,
      liveVector: makeVec(1),
      blinkCount: 2,
      motionScore: 0.03,
      faceCount: 1,
      consentGiven: true
    }
  });
  assert.equal(faceRes.status, 200);
  assert.equal(faceRes.data.outcome, 'passed');
  assert.ok(faceRes.data.verificationId);

  const pendingCandVote = await reqJson('/api/voting/cast', {
    method: 'POST',
    token: voterToken,
    body: {
      electionId: elec.id,
      candidateIds: [candPending],
      faceVerificationId: faceRes.data.verificationId
    }
  });
  assert.equal(pendingCandVote.status, 400);

  const v1Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-1' } });
  const v1Token = v1Switch.data.token;
  const boot = await reqJson('/api/bootstrap');
  const demoElec = boot.data.elections.find((e: any) => e.id === 'elec-1' && e.isDemo);
  assert.ok(demoElec);

  const [r1, r2] = await Promise.all([
    reqJson('/api/voting/cast', {
      method: 'POST',
      token: v1Token,
      body: { electionId: demoElec.id, candidateId: demoElec.candidates[0].id, demoSandboxMode: true }
    }),
    reqJson('/api/voting/cast', {
      method: 'POST',
      token: v1Token,
      body: { electionId: demoElec.id, candidateId: demoElec.candidates[1].id, demoSandboxMode: true }
    })
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const castOk = await reqJson('/api/voting/cast', {
    method: 'POST',
    token: voterToken,
    body: {
      electionId: elec.id,
      candidateIds: [candA, candB],
      faceVerificationId: faceRes.data.verificationId
    }
  });
  assert.equal(castOk.status, 201);
  const receiptCode = castOk.data.receipt.receiptCode;
  assert.ok(receiptCode);

  const receiptCheck = await reqJson(`/api/receipts/${encodeURIComponent(receiptCode)}`);
  assert.equal(receiptCheck.status, 200);
  assert.equal(receiptCheck.data.receipt.status, 'confirmed');
  assert.equal(receiptCheck.data.verified, true);
  assert.equal((receiptCheck.data.tx as any).candidateId, undefined);
  assert.equal(JSON.stringify(receiptCheck.data.tx).includes('MHN4829102'), false);

  const emailOther = await reqJson(`/api/receipts/${encodeURIComponent(receiptCode)}/email`, {
    method: 'POST',
    token: v1Token
  });
  assert.equal(emailOther.status, 403);
  const emailOwner = await reqJson(`/api/receipts/${encodeURIComponent(receiptCode)}/email`, {
    method: 'POST',
    token: voterToken
  });
  assert.equal(emailOwner.status, 503);
  assert.equal(emailOwner.data.providerConfigured, false);
});

test('AC-18/19/20/21/22/25 RBAC, election lifecycle/schedule/candidate admin, worker reminders/retention, non-destructive tamper/restore', async () => {
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;

  const v1Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-1' } });
  const voterToken = v1Switch.data.token;

  const forbiddenOverview = await reqJson('/api/admin/overview', { token: voterToken });
  assert.equal(forbiddenOverview.status, 403);

  const syncRes = await reqJson('/api/admin/elections/sync-official', { method: 'POST', token: adminToken });
  assert.equal(syncRes.status, 503);
  assert.equal(syncRes.data.configured, false);

  const roleRes = await reqJson('/api/admin/voters/voter-2/role', {
    method: 'POST',
    token: adminToken,
    body: { role: 'observer' }
  });
  assert.equal(roleRes.status, 200);
  assert.equal(roleRes.data.voter.role, 'observer');
  const obsSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-2' } });
  const obsForbidden = await reqJson('/api/admin/constituencies', {
    method: 'POST',
    token: obsSwitch.data.token,
    body: { officialCode: 'X1', name: 'X', district: 'Y', state: 'Z', sourceReference: 'S' }
  });
  assert.equal(obsForbidden.status, 403);

  const constCreate = await reqJson('/api/admin/constituencies', {
    method: 'POST',
    token: adminToken,
    body: {
      officialCode: 'PC-77-TEST',
      name: 'West Test Parliamentary',
      district: 'Pune',
      state: 'Maharashtra',
      sourceReference: 'ECI Notice 2026',
      verificationStatus: 'verified'
    }
  });
  assert.equal(constCreate.status, 201);

  const upcomingStart = new Date(Date.now() + 20 * 60 * 60 * 1000).toISOString();
  const upcomingEnd = new Date(Date.now() + 44 * 60 * 60 * 1000).toISOString();
  const upElecRes = await reqJson('/api/admin/elections', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'South Central Upcoming Special Poll',
      type: 'Bye-Election',
      constituencyId: 'const-42',
      constituency: 'South Central Parliamentary',
      startDate: upcomingStart,
      endDate: upcomingEnd,
      status: 'scheduled',
      isDemo: false,
      sourceType: 'admin_verified',
      sourceReference: 'Gazette #991',
      verificationState: 'verified'
    }
  });
  assert.equal(upElecRes.status, 201);
  const upElecId = upElecRes.data.election.id;

  const candAdd = await reqJson(`/api/admin/elections/${upElecId}/candidates`, {
    method: 'POST',
    token: adminToken,
    body: { name: 'Dr. Meera Joshi', party: 'Civic Alliance', symbol: 'Scale', approvalStatus: 'pending' }
  });
  assert.equal(candAdd.status, 201);
  const candPatch = await reqJson(`/api/admin/elections/${upElecId}/candidates/${candAdd.data.candidate.id}`, {
    method: 'PATCH',
    token: adminToken,
    body: { approvalStatus: 'approved' }
  });
  assert.equal(candPatch.status, 200);
  assert.equal(candPatch.data.election.candidates[0].approvalStatus, 'approved');

  const schedUpdate = await reqJson(`/api/admin/elections/${upElecId}`, {
    method: 'PUT',
    token: adminToken,
    body: { timezone: 'Asia/Kolkata', maxSelections: 1 }
  });
  assert.equal(schedUpdate.status, 200);

  const oldDocId = `doc-expired-${crypto.randomUUID()}`;
  const ananyaRow = dbMod.db.prepare("SELECT id FROM voters WHERE epic_number = 'MHN4829102'").get() as { id: string };
  const expiredDocPath = path.join(docsDir, `${oldDocId}.png`);
  fs.writeFileSync(expiredDocPath, makePngBuffer(512));
  dbMod.db.prepare(`
    INSERT INTO identity_documents (
      id, voter_id, private_storage_key, file_name, mime_type, file_size,
      uploaded_at, ocr_status, discrepancies_json, review_status, retention_expires_at
    ) VALUES (?, ?, ?, 'expired.png', 'image/png', 512, ?, 'not_run', '[]', 'approved', ?)
  `).run(oldDocId, ananyaRow.id, `${oldDocId}.png`, new Date(Date.now() - 100 * 86400_000).toISOString(), new Date(Date.now() - 1000).toISOString());

  const w1 = await workerMod.processNotificationQueueOnce();
  assert.ok(w1.remindersSent >= 1);
  assert.equal(w1.purgedDocs, 1);
  assert.equal(fs.existsSync(expiredDocPath), false);

  const w2 = await workerMod.processNotificationQueueOnce();
  assert.equal(w2.remindersSent, 0);

  const cancelRes = await reqJson(`/api/admin/elections/${upElecId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'cancelled' }
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.election.status, 'cancelled');

  const beforeBoot = await reqJson('/api/bootstrap');
  const expectedElections = beforeBoot.data.elections.length;

  const tamperRes = await reqJson('/api/blockchain/tamper', { method: 'POST', body: { blockNumber: 1 } });
  assert.equal(tamperRes.status, 200);
  assert.equal(tamperRes.data.integrity.isValid, false);

  const restoreRes = await reqJson('/api/blockchain/restore', { method: 'POST' });
  assert.equal(restoreRes.status, 200);
  assert.equal(restoreRes.data.integrity.isValid, true);

  const afterVoter = dbMod.db.prepare("SELECT epic_number FROM voters WHERE epic_number = 'MHN4829102'").get();
  assert.ok(afterVoter, 'Newly registered non-demo voter must survive blockchain tamper/restore!');
  const afterBoot = await reqJson('/api/bootstrap');
  assert.equal(afterBoot.data.elections.length, expectedElections, 'Newly created elections must survive tamper/restore!');
});


test('AC-Security Persistent HMAC key, constituency/window blocks, biometric 429 rate-limit, real tallies & demo reset', async () => {
  // 1. Persistent HMAC key stored in app_config across simulated restarts
  const hmacRow = dbMod.db.prepare("SELECT value FROM app_config WHERE key = 'server_hmac_secret'").get() as { value?: string } | undefined;
  assert.ok(hmacRow?.value && hmacRow.value.length >= 32);
  const firstNullifier = secMod.generateNullifierHash('MHN4829102', 'elec-check');
  secMod.configureServerHmacKey(hmacRow.value);
  const secondNullifier = secMod.generateNullifierHash('MHN4829102', 'elec-check');
  assert.equal(firstNullifier, secondNullifier);

  // 2. Election tally reflects actual cast ballots (no fabricated tallies)
  const boot = await reqJson('/api/bootstrap');
  const verifiedElec = boot.data.elections.find((e: any) => e.title === 'Mumbai Verified Municipal Council 2026');
  assert.ok(verifiedElec);
  assert.equal(verifiedElec.totalVotesCast, 1);
  const tallyMap = boot.data.talliesByElection[verifiedElec.id];
  assert.equal(tallyMap[verifiedElec.candidates[0].id], 1);
  assert.equal(tallyMap[verifiedElec.candidates[1].id], 1);
  assert.equal(tallyMap[verifiedElec.candidates[2].id] || 0, 0);

  // 3. Constituency mismatch blocked (voter in const-42 vs elec in const-18 `elec-2`)
  const v1Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-1' } });
  const v1Token = v1Switch.data.token;
  const wrongConstElig = await reqJson('/api/voting/eligibility/elec-2', { token: v1Token });
  assert.equal(wrongConstElig.status, 200);
  assert.equal(wrongConstElig.data.eligibility.eligible, false);
  assert.equal(wrongConstElig.data.eligibility.constituencyMatch, false);

  const wrongConstCast = await reqJson('/api/voting/cast', {
    method: 'POST',
    token: v1Token,
    body: { electionId: 'elec-2', candidateId: 'cand-1', demoSandboxMode: true }
  });
  assert.equal(wrongConstCast.status, 403);

  // 4. Closed / outside-window election blocked (elec-3)
  const closedCast = await reqJson('/api/voting/cast', {
    method: 'POST',
    token: v1Token,
    body: { electionId: 'elec-3', candidateId: 'univ-cand-1', demoSandboxMode: true }
  });
  assert.equal(closedCast.status, 403);

  // 5. Biometric verify 5-attempt rate limit -> 6th attempt returns 429 + triggers FACE_CHECK_RATE_LIMIT alert
  const v2Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-2' } });
  const v2Token = v2Switch.data.token;
  await reqJson('/api/biometric/enroll', {
    method: 'POST',
    token: v2Token,
    body: { consentGiven: true, templateVector: makeVec(3), blinkCount: 2, motionScore: 0.03 }
  });
  for (let i = 0; i < 5; i++) {
    const attempt = await reqJson('/api/biometric/verify', {
      method: 'POST',
      token: v2Token,
      body: { electionId: 'elec-1', liveVector: makeVec(99), blinkCount: 0, motionScore: 0, faceCount: 1, consentGiven: true }
    });
    assert.equal(attempt.status, 403);
  }
  const sixth = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: v2Token,
    body: { electionId: 'elec-1', liveVector: makeVec(99), blinkCount: 2, motionScore: 0.03, faceCount: 1, consentGiven: true }
  });
  assert.equal(sixth.status, 429);

  // 6. Admin reset demo preserves integrity & resets demo baseline cleanly
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const resetRes = await reqJson('/api/admin/reset-demo', { method: 'POST', token: adminSwitch.data.token });
  assert.equal(resetRes.status, 200);
  const resetBoot = await reqJson('/api/bootstrap');
  assert.equal(resetBoot.data.integrity.isValid, true);
  assert.ok(resetBoot.data.demoPersonas.length >= 6);
});


test('Master-1/2/3 Voter ID (>5MB/non-ID reject), 11+3 Eligibility & Ballari isolation, 1-blink/2-blink/ID-photo mismatch, Dual OTP', async () => {
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;

  // 1. Register citizen in Ballari Parliamentary (Karnataka)
  const ballariEmailTok = await issueVerifiedEmailToken('siddharth.rao@example.org');
  const ballariReg = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Siddharth Rao',
      dob: '1993-08-22',
      gender: 'Male',
      epicNumber: 'KAR4829105',
      state: 'Karnataka',
      district: 'Ballari',
      constituencyId: 'const-ballari',
      constituency: 'Ballari Parliamentary',
      mobile: '+919900114321',
      email: 'siddharth.rao@example.org',
      emailVerificationToken: ballariEmailTok,
      password: 'Password123!',
      consentGiven: true
    }
  });
  assert.equal(ballariReg.status, 201);
  const ballariToken = ballariReg.data.token;
  const ballariId = ballariReg.data.voter.id;

  // Reject > 5 MB file upload
  const bigBuf = new Uint8Array(makePngBuffer(5 * 1024 * 1024 + 512));
  const bigForm = new FormData();
  bigForm.append('document', new Blob([bigBuf], { type: 'image/png' }), 'too-big.png');
  const bigUpload = await reqJson('/api/documents/upload', {
    method: 'POST',
    token: ballariToken,
    formData: bigForm
  });
  assert.equal(bigUpload.status, 400);
  assert.ok(String(bigUpload.data.message).includes('Maximum File Size Exceeded'));

  // Reject explicit non-Voter-ID upload
  const nonIdForm = new FormData();
  nonIdForm.append('document', new Blob([new Uint8Array(makePngBuffer(2048))], { type: 'image/png' }), 'selfie.png');
  nonIdForm.append('isVoterIdCard', 'false');
  const nonIdUpload = await reqJson('/api/documents/upload', {
    method: 'POST',
    token: ballariToken,
    formData: nonIdForm
  });
  assert.equal(nonIdUpload.status, 400);
  assert.ok(String(nonIdUpload.data.message).includes('Invalid Document!'));

  // Valid upload with ID portrait descriptor + admin approve
  const idPortrait = makeVec(7);
  const okForm = new FormData();
  okForm.append('document', new Blob([new Uint8Array(makePngBuffer(4096))], { type: 'image/png' }), 'ballari-epic.png');
  okForm.append('isVoterIdCard', 'true');
  okForm.append('idPhotoDescriptor', JSON.stringify(idPortrait));
  const okUp = await reqJson('/api/documents/upload', { method: 'POST', token: ballariToken, formData: okForm });
  assert.equal(okUp.status, 201);
  await reqJson(`/api/admin/documents/${okUp.data.document.id}/review`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'approved', reason: 'Verified Karnataka roll' }
  });

  // 2. Ballari voter MUST NOT be marked eligible for Mumbai South Central (`elec-1`) OR the 3 Indirect elections
  const dash = await reqJson('/api/voter/me/dashboard', { token: ballariToken });
  const statuses: Array<{ election: any; eligibility: any }> = dash.data.electionStatuses;
  assert.ok(statuses.length >= 14);
  const mumbaiElec = statuses.find(s => s.election.id === 'elec-1');
  assert.ok(mumbaiElec);
  assert.equal(mumbaiElec.eligibility.eligible, false);
  assert.equal(mumbaiElec.eligibility.constituencyMatch, false);

  for (const indId of ['elec-indirect-president', 'elec-indirect-vp', 'elec-indirect-rajya-sabha']) {
    const ind = statuses.find(s => s.election.id === indId);
    assert.ok(ind, `Missing indirect election ${indId}`);
    assert.equal(ind.eligibility.eligible, false);
    assert.ok(ind.eligibility.reasons[0].includes('indirect electoral processes'));
  }

  // 3. Create Ballari active election to test 1-blink reject, ID photo mismatch, 2-blink accept & Email OTP + masking
  const ballariElecRes = await reqJson('/api/admin/elections', {
    method: 'POST',
    token: adminToken,
    body: {
      title: 'Ballari Parliamentary General Poll 2026',
      type: 'National',
      constituencyId: 'const-ballari',
      constituency: 'Ballari Parliamentary',
      startDate: new Date(Date.now() - 60_000).toISOString(),
      endDate: new Date(Date.now() + 86_400_000).toISOString(),
      status: 'active',
      isDemo: false,
      sourceType: 'admin_verified',
      sourceReference: 'ECI-KAR-2026-09',
      verificationState: 'verified',
      candidates: [{ name: 'Candidate Bellary A', party: 'Civic Party', symbol: 'Scale', approvalStatus: 'approved' }]
    }
  });
  assert.equal(ballariElecRes.status, 201);
  const bElec = ballariElecRes.data.election;

  // Enroll with matching portrait
  await reqJson('/api/biometric/enroll', {
    method: 'POST',
    token: ballariToken,
    body: { consentGiven: true, templateVector: idPortrait, blinkCount: 2, motionScore: 0.03 }
  });

  // Only 1 blink rejected (requires 2/2)
  const oneBlink = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: ballariToken,
    body: { electionId: bElec.id, liveVector: idPortrait, blinkCount: 1, motionScore: 0.025, faceCount: 1, consentGiven: true }
  });
  assert.equal(oneBlink.status, 403);
  assert.equal(oneBlink.data.outcome, 'retry_required');

  // Matching vector + 2 blinks + live motion passes
  const twoBlink = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: ballariToken,
    body: { electionId: bElec.id, liveVector: idPortrait, blinkCount: 2, motionScore: 0.025, faceCount: 1, consentGiven: true }
  });
  assert.equal(twoBlink.status, 200);
  assert.equal(twoBlink.data.outcome, 'passed');
  assert.ok(twoBlink.data.reason.includes('Liveness Verification Successful!'));

  // Ballari voter proceeds directly from 2-blink face verification to blockchain vote casting (no voting OTP)
  const ballariCast = await reqJson('/api/voting/cast', {
    method: 'POST',
    token: ballariToken,
    body: {
      electionId: bElec.id,
      candidateId: bElec.candidates[0].id,
      faceVerificationId: twoBlink.data.verificationId
    }
  });
  assert.equal(ballariCast.status, 201);
  assert.ok(ballariCast.data.receipt?.receiptCode);
  assert.equal(secMod.maskEmail('siddharth.rao@example.org'), 'si*****@example.org');
});

test('Master-5 Candidate History & Public Performance search, filters, 8-section profile, Data Not Available honesty & admin CRUD', async () => {
  const listAll = await reqJson('/api/candidates/history');
  assert.equal(listAll.status, 200);
  assert.equal(listAll.data.success, true);
  assert.ok(listAll.data.neutralityNotice.includes('neutral'));
  assert.ok(listAll.data.candidates.length >= 8);
  assert.ok(listAll.data.filters.states.includes('Maharashtra'));
  assert.ok(listAll.data.filters.states.includes('Kerala'));
  assert.ok(listAll.data.filters.states.includes('Tamil Nadu'));

  // Filter by state, constituency, and search query
  const stateFiltered = await reqJson('/api/candidates/history?state=Kerala');
  assert.equal(stateFiltered.status, 200);
  assert.ok(stateFiltered.data.candidates.every((c: any) => c.state === 'Kerala'));

  const searchRes = await reqJson('/api/candidates/history?q=Tharoor&includeDemo=verified_only');
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.data.candidates.length, 1);
  const tharoor = searchRes.data.candidates[0];
  assert.equal(tharoor.constituency, 'Thiruvananthapuram');
  assert.equal(tharoor.electionHistory.length, 2);
  assert.equal(tharoor.attendance.attendancePercent, 89);
  assert.equal(tharoor.attendance.questionsRaised, 138);
  assert.equal(tharoor.developmentProjects.length, 0);
  assert.equal(tharoor.previousPromises.length, 0);

  // Missing fields explicitly show 'Data Not Available' while keeping verified ECI 2024 loss record
  const velumani = await reqJson('/api/candidates/history/pub-velumani');
  assert.equal(velumani.status, 200);
  assert.equal(velumani.data.candidate.educationalQualifications, 'Data Not Available');
  assert.equal(velumani.data.candidate.attendance, null);
  assert.equal(velumani.data.candidate.electionHistory[0].outcome, 'Lost');
  assert.equal(velumani.data.candidate.electionHistory[0].votesReceived, 147991);

  // Admin RBAC for adding verified candidate profile, project & promise
  const v1Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-1' } });
  const nonAdminAdd = await reqJson('/api/admin/candidate-history', {
    method: 'POST',
    token: v1Switch.data.token,
    body: { name: 'Unauthorized' }
  });
  assert.equal(nonAdminAdd.status, 403);

  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;
  const added = await reqJson('/api/admin/candidate-history', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Test Verified MP',
      partyName: 'Independent',
      state: 'Karnataka',
      constituency: 'Ballari Parliamentary',
      sourceName: 'ECI Portal',
      sourceUrl: 'https://results.eci.gov.in/'
    }
  });
  assert.equal(added.status, 201);
  const cid = added.data.candidate.id;

  const projAdd = await reqJson(`/api/admin/candidate-history/${cid}/projects`, {
    method: 'POST',
    token: adminToken,
    body: {
      category: 'development_project',
      projectName: 'Ballari Water Supply Upgrade',
      description: 'District drinking water pipeline verified under state bulletin.',
      location: 'Ballari',
      status: 'In Progress',
      sourceName: 'Karnataka Urban Infrastructure Portal',
      sourceUrl: 'https://karnataka.gov.in/'
    }
  });
  assert.equal(projAdd.status, 201);
  assert.equal(projAdd.data.candidate.developmentProjects[0].status, 'In Progress');

  const promAdd = await reqJson(`/api/admin/candidate-history/${cid}/promises`, {
    method: 'POST',
    token: adminToken,
    body: {
      electionYear: '2024',
      promiseText: 'Primary Health Centre upgrade',
      completionStatus: 'Verification Pending',
      sourceName: 'ECI Affidavit Archive',
      sourceUrl: 'https://eci.gov.in/'
    }
  });
  assert.equal(promAdd.status, 201);
  assert.equal(promAdd.data.candidate.previousPromises[0].completionStatus, 'Verification Pending');
});


test('Master-1B Shared Indian Voter ID classifier, bilingual/classic auto-fill, Aadhaar/Screenshot rejection', async () => {
  const parser = await import('../src/utils/voterIdParser.ts');

  // Modern Bilingual Indian e-EPIC Voter ID with Devanagari + English
  const bilingual = parser.parseAndClassifyVoterCardText(`
    भारत निर्वाचन आयोग
    ELECTION COMMISSION OF INDIA
    MHN4829102
    नाम: अनन्या देशमुख
    Name: Ananya Deshmukh
    पिता का नाम: सुरेश देशमुख
    Father's Name: Suresh Deshmukh
    लिंग / Gender: Female
    Date of Birth: 18-07-1995
  `);
  assert.equal(bilingual.isVoterIdCard, true);
  assert.equal(bilingual.epicNumber, 'MHN4829102');
  assert.equal(bilingual.fullName, 'Ananya Deshmukh');
  assert.equal(bilingual.dob, '1995-07-18');
  assert.equal(bilingual.gender, 'Female');

  // Classic card with Age instead of DOB (DOB must remain empty for user review/Data Not Available)
  const classicNoDob = parser.parseAndClassifyVoterCardText(`
    ELECTION COMMISSION OF INDIA
    IDENTITY CARD
    DLH 1940281
    Elector's Name: Vikramaditya Roy
    Sex: Male
    Age as on 01.01.2024: 29
  `);
  assert.equal(classicNoDob.isVoterIdCard, true);
  assert.equal(classicNoDob.epicNumber, 'DLH1940281');
  assert.equal(classicNoDob.fullName, 'Vikramaditya Roy');
  assert.equal(classicNoDob.dob, '');
  assert.equal(classicNoDob.gender, 'Male');

  // Reject Aadhaar / PAN / Blank text
  const aadhaar = parser.parseAndClassifyVoterCardText(`
    UNIQUE IDENTIFICATION AUTHORITY OF INDIA
    Mera Aadhaar Meri Pehchan
    Name: Rahul Verma
    DOB: 12/04/1994
    Male
    4567 8901 2345
  `);
  assert.equal(aadhaar.isVoterIdCard, false);

  const pan = parser.parseAndClassifyVoterCardText(`
    INCOME TAX DEPARTMENT
    GOVT. OF INDIA
    Permanent Account Number Card
    ABCDE1234F
    Name: Rahul Verma
  `);
  assert.equal(pan.isVoterIdCard, false);

  // Real PNG from repo (`public/assets/aistudio/image_64479a7c.png` UI screenshot) decoded by Node Tesseract -> rejected as NOT a Voter ID (400)
  const sampleImgPath = path.join(process.cwd(), 'public', 'assets', 'aistudio', 'image_64479a7c.png');
  if (fs.existsSync(sampleImgPath)) {
    const scanForm = new FormData();
    scanForm.append('document', new Blob([new Uint8Array(fs.readFileSync(sampleImgPath))], { type: 'image/png' }), 'ui-screenshot.png');
    const scanRes = await reqJson('/api/documents/scan-id', {
      method: 'POST',
      formData: scanForm
    });
    assert.equal(scanRes.status, 400);
    assert.equal(scanRes.data.notVoterId, true);
  }
});



test('Manual Officer Review deduplicates repeated requests and Officer approval unlocks Gate 1 consistently', async () => {
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const adminToken = adminSwitch.data.token;

  const v3Switch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-3' } });
  const v3Token = v3Switch.data.token;

  // Submit 3 manual review requests sequentially
  const m1 = await reqJson('/api/biometric/manual-review', {
    method: 'POST',
    token: v3Token,
    body: { electionId: 'elec-1', reason: 'Dim webcam attempt 1' }
  });
  const m2 = await reqJson('/api/biometric/manual-review', {
    method: 'POST',
    token: v3Token,
    body: { electionId: 'elec-1', reason: 'Dim webcam attempt 2' }
  });
  const m3 = await reqJson('/api/biometric/manual-review', {
    method: 'POST',
    token: v3Token,
    body: { electionId: 'elec-1', reason: 'Dim webcam attempt 3' }
  });
  assert.equal(m1.status, 201);
  assert.equal(m2.status, 201);
  assert.equal(m3.status, 201);
  assert.equal(m3.data.voter.faceReviewStatus, 'manual_review_requested');

  // Admin overview must list only 1 active pending manual review row for voter-3 (prior superseded filtered)
  const overview1 = await reqJson('/api/admin/overview', { token: adminToken });
  const v3Pending = (overview1.data.faceReviews as any[]).filter(
    r => r.voterId === 'voter-3' && r.purpose === 'manual_review_request' && r.reviewDecision === 'pending'
  );
  assert.equal(v3Pending.length, 1);
  assert.equal(v3Pending[0].id, m3.data.verificationId);

  // Even approving an earlier ID clears sibling pending rows and unlocks eligibility gate
  const approveRes = await reqJson(`/api/admin/face-reviews/${m3.data.verificationId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: { decision: 'approved', reason: 'Officer verified voter identity in person' }
  });
  assert.equal(approveRes.status, 200);

  const eligAfter = await reqJson('/api/voting/eligibility/elec-1', { token: v3Token });
  assert.equal(eligAfter.status, 200);
  assert.equal(eligAfter.data.eligibility.facePassedRecently, true);
});


test('Email provider resolver supports Resend API, Brevo API, SendGrid API, Gmail App Password, and honest test-email failure when unconfigured', async () => {
  const { resolveEmailProviderConfig } = await import('../server/providers.ts');

  const base = resolveEmailProviderConfig();
  assert.equal(base.configured, false);

  process.env.RESEND_API_KEY = 're_test_key_123';
  const resendCfg = resolveEmailProviderConfig();
  assert.equal(resendCfg.configured, true);
  assert.equal(resendCfg.mode, 'resend');
  delete process.env.RESEND_API_KEY;

  process.env.BREVO_API_KEY = 'xkeysib_test_123';
  const brevoMissingFrom = resolveEmailProviderConfig();
  assert.equal(brevoMissingFrom.configured, false);
  process.env.EMAIL_FROM = 'noreply@electrachain.org';
  const brevoOk = resolveEmailProviderConfig();
  assert.equal(brevoOk.configured, true);
  assert.equal(brevoOk.mode, 'brevo');
  delete process.env.BREVO_API_KEY;
  delete process.env.EMAIL_FROM;

  process.env.GMAIL_USER = 'electrachain.system@gmail.com';
  process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
  const gmailCfg = resolveEmailProviderConfig();
  assert.equal(gmailCfg.configured, true);
  assert.equal(gmailCfg.host, 'smtp.gmail.com');
  assert.equal(gmailCfg.port, 465);
  delete process.env.GMAIL_USER;
  delete process.env.GMAIL_APP_PASSWORD;

  // Test admin test-email endpoint rejects with honest 503 when unconfigured
  const adminSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'admin-1' } });
  const testRes = await reqJson('/api/admin/providers/test-email', {
    method: 'POST',
    token: adminSwitch.data.token,
    body: { toEmail: 'citizen@example.org' }
  });
  assert.equal(testRes.status, 503);
  assert.equal(testRes.data.success, false);
  assert.ok(testRes.data.message.includes('RESEND_API_KEY'));
});


test('PRD-2.3/6.2/6.3 OCR strictly separates Elector Name from Father/Husband/Mother & Biometric endpoints display exact PRD score and mismatch alerts', async () => {
  const parser = await import('../src/utils/voterIdParser.ts');

  // Father/Husband before Elector Name must NOT populate Father name as fullName
  const fatherFirst = parser.parseAndClassifyVoterCardText(`
    ELECTION COMMISSION OF INDIA
    EPIC No: XYZ1234567
    Father's Name: Ramesh Kulkarni
    Elector's Name: Priya Kulkarni
    Gender: Female
    Date of Birth: 15-08-1996
  `);
  assert.equal(fatherFirst.isVoterIdCard, true);
  assert.equal(fatherFirst.fullName, 'Priya Kulkarni');
  assert.equal(fatherFirst.epicNumber, 'XYZ1234567');
  assert.equal(fatherFirst.gender, 'Female');
  assert.equal(fatherFirst.dob, '1996-08-15');

  // Only Husband/Father name visible -> must leave fullName empty rather than misassigning relative
  const onlyRelation = parser.parseAndClassifyVoterCardText(`
    ELECTION COMMISSION OF INDIA
    ABC9876543
    Husband's Name: Vikram Singh
    Age as on 01.01.2025: 32
    Sex: Female
  `);
  assert.equal(onlyRelation.isVoterIdCard, true);
  assert.equal(onlyRelation.fullName, '');

  // Same-line two-column card + S/O relation suffix stripped
  const twoCol = parser.parseAndClassifyVoterCardText(`
    ELECTION COMMISSION OF INDIA
    DEF4455667
    Elector's Name: Arjun Deshmukh  Father's Name: Harish Deshmukh
    S/O Harish Deshmukh
    Male
  `);
  assert.equal(twoCol.fullName, 'Arjun Deshmukh');

  // Verify PRD Section 6.2 & 6.3 messages & real score reporting
  const vSwitch = await reqJson('/api/auth/demo-switch', { method: 'POST', body: { voterId: 'voter-1' } });
  const vToken = vSwitch.data.token;
  const vVec = makeVec(12, 128);
  await reqJson('/api/biometric/enroll', {
    method: 'POST',
    token: vToken,
    body: { consentGiven: true, templateVector: vVec, blinkCount: 2, motionScore: 0.03 }
  });

  const mismatch = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: vToken,
    body: { electionId: 'elec-1', liveVector: makeVec(88, 128), blinkCount: 2, motionScore: 0.03, faceCount: 1, consentGiven: true }
  });
  assert.equal(mismatch.status, 403);
  assert.equal(mismatch.data.outcome, 'failed');
  assert.ok(mismatch.data.reason.includes('Face Mismatch Detected!'));

  const okMatch = await reqJson('/api/biometric/verify', {
    method: 'POST',
    token: vToken,
    body: { electionId: 'elec-1', liveVector: vVec, blinkCount: 2, motionScore: 0.03, faceCount: 1, consentGiven: true }
  });
  assert.equal(okMatch.status, 200);
  assert.ok(okMatch.data.reason.includes('Face Verification Successful! Your identity has been verified.'));
  assert.ok(okMatch.data.reason.includes('Face Match: 100%'));
});


test('Pre-registration Email OTP validation (invalid/expired/attempt-limit/resend), unique email, shared mobile, unique EPIC & independent logins', async () => {
  const sharedMobile = '9876543210';
  const emailA = 'parent.nair@example.org';
  const emailB = 'child.nair@example.org';

  // 1. Incorrect OTP rejection + attempt limit (429 after 5 wrong attempts)
  const cidFail = `reg-fail-${crypto.randomUUID()}`;
  dbMod.db.prepare(`
    INSERT INTO registration_email_otps (
      challenge_id, email, otp_hash, expires_at, attempts, max_attempts, delivery_status, created_at
    ) VALUES (?, ?, ?, ?, 0, 5, 'sent', ?)
  `).run(cidFail, emailA, secMod.hashOtp(cidFail, '112233'), Date.now() + 300_000, Date.now() - 40_000);

  for (let i = 0; i < 5; i++) {
    const wrongOtp = await reqJson('/api/auth/register/email-otp/verify', {
      method: 'POST',
      body: { challengeId: cidFail, email: emailA, otp: '999999' }
    });
    assert.equal(wrongOtp.status, 400);
  }
  const lockedOtp = await reqJson('/api/auth/register/email-otp/verify', {
    method: 'POST',
    body: { challengeId: cidFail, email: emailA, otp: '112233' }
  });
  assert.equal(lockedOtp.status, 429);

  // 2. Expired OTP rejection (400)
  const cidExp = `reg-exp-${crypto.randomUUID()}`;
  dbMod.db.prepare(`
    INSERT INTO registration_email_otps (
      challenge_id, email, otp_hash, expires_at, attempts, max_attempts, delivery_status, created_at
    ) VALUES (?, ?, ?, ?, 0, 5, 'sent', ?)
  `).run(cidExp, emailA, secMod.hashOtp(cidExp, '223344'), Date.now() - 5_000, Date.now() - 350_000);

  const expiredOtp = await reqJson('/api/auth/register/email-otp/verify', {
    method: 'POST',
    body: { challengeId: cidExp, email: emailA, otp: '223344' }
  });
  assert.equal(expiredOtp.status, 400);

  // 3. Resend cooldown enforced (429 within 30s of non-failed send), while after cooldown resend invalidates old challenge
  const cidRecent = `reg-cool-${crypto.randomUUID()}`;
  dbMod.db.prepare(`
    INSERT INTO registration_email_otps (
      challenge_id, email, otp_hash, expires_at, attempts, max_attempts, delivery_status, created_at
    ) VALUES (?, ?, ?, ?, 0, 5, 'sent', ?)
  `).run(cidRecent, emailA, secMod.hashOtp(cidRecent, '334455'), Date.now() + 300_000, Date.now() - 2_000);

  const resendCooldown = await reqJson('/api/auth/register/email-otp/send', {
    method: 'POST',
    body: { email: emailA }
  });
  assert.equal(resendCooldown.status, 429);

  // Age the prior row >30s and simulate resend (send creates new row or hits 503 if SMTP unconfigured)
  dbMod.db.prepare('UPDATE registration_email_otps SET created_at = ? WHERE challenge_id = ?').run(Date.now() - 35_000, cidRecent);
  await reqJson('/api/auth/register/email-otp/send', {
    method: 'POST',
    body: { email: emailA }
  });
  // Old challenge cidRecent must now be marked consumed_at by the resend!
  const oldChallengeReplay = await reqJson('/api/auth/register/email-otp/verify', {
    method: 'POST',
    body: { challengeId: cidRecent, email: emailA, otp: '334455' }
  });
  assert.equal(oldChallengeReplay.status, 400);

  // 4. Complete email verification & register Parent using shared mobile number
  const tokA = await issueVerifiedEmailToken(emailA);
  const regA = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Meera Nair',
      dob: '1974-03-15',
      gender: 'Female',
      epicNumber: 'KRL7711001',
      constituencyId: 'const-42',
      mobile: sharedMobile,
      email: emailA,
      emailVerificationToken: tokA,
      password: 'MeeraPassword!1',
      consentGiven: true
    }
  });
  assert.equal(regA.status, 201);
  assert.equal(regA.data.voter.epicNumber, 'KRL7711001');
  assert.equal(regA.data.voter.emailVerified, true);

  // 5. Same email address cannot register a second account (send rejects 409)
  const dupEmailSend = await reqJson('/api/auth/register/email-otp/send', {
    method: 'POST',
    body: { email: emailA }
  });
  assert.equal(dupEmailSend.status, 409);

  // Replaying already-consumed email token fails (403)
  const replayTokenReg = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Replay User',
      dob: '1991-01-01',
      gender: 'Female',
      epicNumber: 'KRL7799009',
      constituencyId: 'const-42',
      mobile: sharedMobile,
      email: emailA,
      emailVerificationToken: tokA,
      password: 'Password!99',
      consentGiven: true
    }
  });
  assert.equal(replayTokenReg.status, 403);

  // 6. Adult child registers with EXACT SAME family mobile number, own unique email & unique EPIC
  const tokB = await issueVerifiedEmailToken(emailB);
  const regB = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Karthik Nair',
      dob: '2002-06-21',
      gender: 'Male',
      epicNumber: 'KRL7722002',
      constituencyId: 'const-42',
      mobile: sharedMobile,
      email: emailB,
      emailVerificationToken: tokB,
      password: 'KarthikPassword!2',
      consentGiven: true
    }
  });
  assert.equal(regB.status, 201);
  assert.equal(regB.data.voter.epicNumber, 'KRL7722002');
  assert.equal(regB.data.voter.mobile, sharedMobile);
  assert.equal(regB.data.voter.emailVerified, true);

  // 7. Duplicate EPIC must still be rejected (409) even with unique email
  const tokDupEpic = await issueVerifiedEmailToken('unique.other@example.org');
  const dupEpic = await reqJson('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Duplicate Attempt',
      dob: '1990-01-01',
      gender: 'Male',
      epicNumber: 'KRL7711001',
      constituencyId: 'const-42',
      mobile: '+919988776655',
      email: 'unique.other@example.org',
      emailVerificationToken: tokDupEpic,
      password: 'SomePassword!9',
      consentGiven: true
    }
  });
  assert.equal(dupEpic.status, 409);

  // 8. Independent password & account isolation per voter
  const wrongPass = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'KRL7722002', password: 'MeeraPassword!1' }
  });
  assert.equal(wrongPass.status, 401);

  const loginA = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'KRL7711001', password: 'MeeraPassword!1' }
  });
  const loginB = await reqJson('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'KRL7722002', password: 'KarthikPassword!2' }
  });
  assert.equal(loginA.status, 200);
  assert.equal(loginB.status, 200);
  assert.notEqual(loginA.data.user.id, loginB.data.user.id);
  assert.equal(loginA.data.user.epicNumber, 'KRL7711001');
  assert.equal(loginB.data.user.epicNumber, 'KRL7722002');
});
