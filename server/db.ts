import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  INITIAL_VOTERS,
  INITIAL_ELECTIONS,
  INITIAL_BLOCKS,
  INITIAL_ALERTS,
  INITIAL_AUDIT_LOGS
} from '../src/data/mockData.ts';
import { seedCandidateHistoryTables } from './candidateSeed.ts';
import {
  configureServerHmacKey,
  hashPassword,
  generateProtectedVoterRef,
  calculateBlockHash,
  calculateMerkleRoot,
  resolveConfinedPath
} from './security.ts';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NOW_REGION
);
const DATA_DIR = IS_SERVERLESS
  ? path.join(os.tmpdir(), 'electrachain_data')
  : path.resolve(process.cwd(), 'server_data');
export const PRIVATE_DOCS_DIR = process.env.ELECTRACHAIN_DOCS_DIR
  ? path.resolve(process.env.ELECTRACHAIN_DOCS_DIR)
  : path.resolve(DATA_DIR, 'private_docs');

if (!process.env.ELECTRACHAIN_DB_PATH && !process.env.ELECTRACHAIN_DOCS_DIR && !fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(PRIVATE_DOCS_DIR)) {
  fs.mkdirSync(PRIVATE_DOCS_DIR, { recursive: true });
}

const DB_PATH = process.env.ELECTRACHAIN_DB_PATH
  ? path.resolve(process.env.ELECTRACHAIN_DB_PATH)
  : path.join(DATA_DIR, 'electrachain.sqlite');

const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

// Enable WAL mode & foreign keys
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function ensureColumn(tableName: string, columnName: string, columnDef: string) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (!cols.some(c => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef};`);
  }
}

export function getAppConfigJson<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value?: string } | undefined;
  if (!row?.value) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setAppConfigJson(key: string, value: unknown): void {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO app_config (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(value), nowIso);
}

export function initializeDatabase() {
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

    CREATE TABLE IF NOT EXISTS registration_email_otps (
      challenge_id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      verified_at INTEGER,
      verification_token_hash TEXT,
      consumed_at INTEGER,
      delivery_status TEXT NOT NULL DEFAULT 'queued',
      provider_message_id TEXT,
      created_at INTEGER NOT NULL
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

  // Safe additive column migrations for pre-existing databases
  ensureColumn('voters', 'sms_notifications_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('voters', 'email_notifications_enabled', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('voters', 'voting_otp_failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('voters', 'voting_otp_locked_until', 'INTEGER');
  ensureColumn('voters', 'id_photo_template_json', 'TEXT');
  ensureColumn('identity_documents', 'ocr_extracted_dob', 'TEXT');
  ensureColumn('identity_documents', 'ocr_extracted_gender', 'TEXT');
  ensureColumn('identity_documents', 'ocr_extracted_constituency', 'TEXT');
  ensureColumn('face_verifications', 'session_token', 'TEXT');
  ensureColumn('face_verifications', 'consumed_at', 'INTEGER');
  ensureColumn('otp_challenges', 'verify_token', 'TEXT');
  ensureColumn('elections', 'country', "TEXT DEFAULT 'India'");
  ensureColumn('elections', 'notification_date', 'TEXT');
  ensureColumn('elections', 'verification_note', 'TEXT');
  ensureColumn('notifications', 'retry_payload_json', 'TEXT');
  ensureColumn('notifications', 'dedupe_key', 'TEXT');

  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL;');
  db.exec('CREATE INDEX IF NOT EXISTS idx_otp_verify_token ON otp_challenges(verify_token) WHERE verify_token IS NOT NULL;');

  // Ensure persistent server HMAC secret so OTPs and protected voter refs survive server restarts
  let secretRow = db.prepare('SELECT value FROM app_config WHERE key = ?').get('server_hmac_secret') as { value?: string } | undefined;
  if (!secretRow?.value) {
    const generated = crypto.randomBytes(32).toString('hex');
    db.prepare('INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(
      'server_hmac_secret',
      generated,
      new Date().toISOString()
    );
    secretRow = { value: generated };
  }
  if (secretRow?.value) configureServerHmacKey(secretRow.value);

  // Initialize default notification config if absent
  const notifCfg = db.prepare('SELECT value FROM app_config WHERE key = ?').get('notification_config') as { value?: string } | undefined;
  if (!notifCfg?.value) {
    setAppConfigJson('notification_config', {
      reminderDaysBefore: [7, 1],
      smsFooter: 'ElectraChain Secure Voting',
      emailSignature: 'ElectraChain Election Verification Authority',
      autoRetryEnabled: true,
      maxRetries: 3
    });
  }

  seedInitialDataIfEmpty();
  ensureExtendedElectionCatalog();
  seedCandidateHistoryTables(db);
  purgeExpiredRetentionData();
}

export function purgeExpiredRetentionData(): { purgedDocs: number; purgedTemplates: number } {
  const nowIso = new Date().toISOString();
  const expiredDocs = db
    .prepare('SELECT id, private_storage_key FROM identity_documents WHERE retention_expires_at <= ?')
    .all(nowIso) as Array<{ id: string; private_storage_key: string }>;

  let purgedDocs = 0;
  for (const doc of expiredDocs) {
    try {
      const confined = resolveConfinedPath(PRIVATE_DOCS_DIR, doc.private_storage_key);
      if (fs.existsSync(confined)) fs.unlinkSync(confined);
    } catch {
      // ignore missing file
    }
    db.prepare('DELETE FROM identity_documents WHERE id = ?').run(doc.id);
    purgedDocs++;
  }

  const resTemplates = db
    .prepare('DELETE FROM face_templates WHERE retention_expires_at <= ?')
    .run(nowIso);
  const purgedTemplates = Number(resTemplates.changes || 0);

  if (purgedDocs > 0 || purgedTemplates > 0) {
    db.prepare(`
      INSERT INTO audit_logs (id, timestamp, action, performed_by, details, tx_hash)
      VALUES (?, ?, 'RETENTION_PURGE', 'System Privacy Retention Engine', ?, NULL)
    `).run(
      `audit-${crypto.randomUUID()}`,
      nowIso,
      `Purged ${purgedDocs} expired identity document(s) and ${purgedTemplates} expired biometric template(s) per 90-day retention policy.`
    );
  }

  return { purgedDocs, purgedTemplates };
}


export function ensureExtendedElectionCatalog() {
  const nowIso = new Date().toISOString();
  const upsertConst = db.prepare(`
    INSERT OR IGNORE INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  upsertConst.run('const-ballari', 'PC-09-BLR', 'Ballari Parliamentary', 'Ballari', 'Karnataka', 'DEMO Karnataka Electoral Roll Seed', 'demo', nowIso);
  upsertConst.run('const-indirect-01', 'IND-COLLEGE-01', 'Indirect Electoral College (MLAs / MPs)', 'New Delhi', 'India', 'Constitution of India Indirect Election Process', 'demo', nowIso);

  const startActive = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const endActive = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const defaultCandidates = (INITIAL_ELECTIONS[0]?.candidates || []).map(c => ({
    ...c,
    constituencyId: 'const-42',
    approvalStatus: 'approved'
  }));

  const insertMissingElec = db.prepare(`
    INSERT OR IGNORE INTO elections (
      id, title, type, description, country, state, district, constituency_id, constituency,
      notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
      candidates_json, results_published, source_type, source_reference, verification_state,
      verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const additionalDirectElections: Array<[string, string, string, string]> = [
    ['elec-vidhan-sabha', 'State Legislative Assembly Elections (Vidhan Sabha) 2026', 'State Legislative Assembly (Vidhan Sabha)', 'Direct citizen election to the State Legislative Assembly for South Central Assembly segment.'],
    ['elec-gram-panchayat', 'Gram Panchayat Elections 2026', 'Gram Panchayat', 'Direct grassroots village ward election under the Panchayati Raj system.'],
    ['elec-panchayat-samiti', 'Panchayat Samiti Elections (Taluk / Block Panchayat) 2026', 'Panchayat Samiti', 'Direct intermediate tier rural local body election at the block/taluk level.'],
    ['elec-zila-panchayat', 'Zila Panchayat Elections (District Panchayat) 2026', 'Zila Panchayat', 'Direct district-level Panchayati Raj representation election.'],
    ['elec-municipal-corp', 'Municipal Corporation Elections 2026', 'Municipal Corporation', 'Direct urban municipal corporation ward election for metropolitan civic governance.'],
    ['elec-municipal-council', 'Municipal Council Elections 2026', 'Municipal Council', 'Direct urban municipality ward election for town civic council.'],
    ['elec-nagar-panchayat', 'Nagar Panchayat Elections 2026', 'Nagar Panchayat', 'Direct transitional urban area local body ward election.'],
    ['elec-assembly-bye', 'Legislative Assembly By-Elections 2026', 'Legislative Assembly By-Election', 'Direct by-election to fill a vacant State Legislative Assembly seat.'],
    ['elec-lok-sabha-bye', 'Lok Sabha By-Elections 2026', 'Lok Sabha By-Election', 'Direct parliamentary by-election to fill a vacant Lok Sabha seat.'],
    ['elec-municipal-bye', 'Municipal By-Elections 2026', 'Municipal By-Election', 'Direct urban local body by-election for a vacant municipal ward.']
  ];

  for (const [id, title, type, desc] of additionalDirectElections) {
    const cands = defaultCandidates.map(c => ({ ...c, electionId: id }));
    insertMissingElec.run(
      id, title, type, desc, 'India', 'Maharashtra', 'Mumbai South Central',
      'const-42', 'South Central Parliamentary', nowIso, startActive, endActive,
      'Asia/Kolkata', 'active', 5000, 0, JSON.stringify(cands), 0, 'demo',
      'DEMO — Academic Prototype Direct Election Catalog', 'demo',
      'Eligible subject to constituency electoral roll match and 18+ age.', nowIso, 1, 1, 'admin-1', nowIso
    );
  }

  const ballariElections: Array<[string, string, string, string]> = [
    ['elec-ballari-lok-sabha', 'Ballari Lok Sabha Elections (General Elections) 2026', 'National', 'Direct citizen parliamentary election for Ballari Parliamentary constituency, Karnataka.'],
    ['elec-ballari-vidhan-sabha', 'Ballari State Legislative Assembly Elections (Vidhan Sabha) 2026', 'State Legislative Assembly (Vidhan Sabha)', 'Direct election to the Karnataka State Legislative Assembly for Ballari constituency.'],
    ['elec-ballari-gram-panchayat', 'Ballari Gram Panchayat Elections 2026', 'Gram Panchayat', 'Direct grassroots village panchayat election for Ballari district cluster.'],
    ['elec-ballari-panchayat-samiti', 'Ballari Panchayat Samiti Elections (Taluk / Block Panchayat) 2026', 'Panchayat Samiti', 'Direct intermediate tier rural local body election for Ballari Taluk Panchayat.'],
    ['elec-ballari-zila-panchayat', 'Ballari Zila Panchayat Elections (District Panchayat) 2026', 'Zila Panchayat', 'Direct district-level Panchayati Raj representation election for Ballari Zila Panchayat.'],
    ['elec-ballari-municipal-corp', 'Ballari Municipal Corporation Elections 2026', 'Municipal Corporation', 'Direct urban ward election for Ballari City Municipal Corporation.'],
    ['elec-ballari-municipal-council', 'Ballari Municipal Council Elections 2026', 'Municipal Council', 'Direct urban municipal council ward election in Ballari district.'],
    ['elec-ballari-nagar-panchayat', 'Ballari Nagar Panchayat Elections 2026', 'Nagar Panchayat', 'Direct transitional urban local body election in Ballari district.']
  ];

  for (const [id, title, type, desc] of ballariElections) {
    const cands = defaultCandidates.map(c => ({
      ...c,
      id: `${id}-${c.id}`,
      electionId: id,
      constituencyId: 'const-ballari'
    }));
    insertMissingElec.run(
      id, title, type, desc, 'India', 'Karnataka', 'Ballari',
      'const-ballari', 'Ballari Parliamentary', nowIso, startActive, endActive,
      'Asia/Kolkata', 'active', 4200, 0, JSON.stringify(cands), 0, 'demo',
      'DEMO — Ballari Parliamentary Academic Prototype Catalog', 'demo',
      'Eligible for verified Ballari Parliamentary voters (18+ age and matching constituency roll).', nowIso, 1, 1, 'admin-1', nowIso
    );
  }

  const indirectElections: Array<[string, string, string]> = [
    ['elec-indirect-president', 'President of India Election', 'Presidential Electoral College'],
    ['elec-indirect-vp', 'Vice President of India Election', 'Parliamentary Electoral College'],
    ['elec-indirect-rajya-sabha', 'Rajya Sabha Elections', 'Council of States (State MLAs)']
  ];

  for (const [id, title, type] of indirectElections) {
    insertMissingElec.run(
      id, title, type,
      'These elections are conducted through indirect electoral processes. Ordinary voters do not directly cast votes in these elections.',
      'India', 'Delhi', 'New Delhi', 'const-indirect-01', 'Indirect Electoral College (MLAs / MPs)',
      nowIso, startActive, endActive, 'Asia/Kolkata', 'upcoming', 776, 0, '[]', 0,
      'indirect_electoral_college', 'Constitution of India — Indirect Election', 'demo',
      'Ordinary citizens do not vote directly in indirect elections.', nowIso, 1, 1, 'system', nowIso
    );
  }
}

function seedInitialDataIfEmpty() {
  const nowIso = new Date().toISOString();

  // Seed Constituencies
  const constCount = db.prepare('SELECT COUNT(*) as c FROM constituencies').get() as { c: number };
  if (constCount.c === 0) {
    const insertConst = db.prepare(`
      INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const initialConstituencies = [
      ['const-42', 'PC-42-DEMO', 'South Central Parliamentary', 'Mumbai South Central', 'Maharashtra', 'DEMO Electoral Roll Seed (Academic Prototype)', 'demo', nowIso],
      ['const-18', 'AC-18-DEMO', 'Metropolitan Sector West', 'Mumbai Suburban', 'Maharashtra', 'DEMO Electoral Roll Seed (Academic Prototype)', 'demo', nowIso],
      ['const-univ-01', 'UNIV-01-DEMO', 'Campus Central Electoral District', 'Pune', 'Maharashtra', 'University Academic Demo Registry', 'demo', nowIso],
      ['const-north-09', 'MC-09-DEMO', 'North Suburban District', 'Bengaluru North', 'Karnataka', 'DEMO Electoral Roll Seed (Academic Prototype)', 'demo', nowIso],
      ['const-delhi-04', 'PC-04-DEMO', 'New Delhi Central', 'New Delhi', 'Delhi', 'DEMO Electoral Roll Seed (Academic Prototype)', 'demo', nowIso]
    ];
    for (const row of initialConstituencies) {
      insertConst.run(...row);
    }
  }

  // Seed Demo Voters (preserving all 6 existing demo personas with scrypt-hashed demo password "123456")
  const voterCount = db.prepare('SELECT COUNT(*) as c FROM voters').get() as { c: number };
  if (voterCount.c === 0) {
    const demoPassHash = hashPassword('123456');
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

    const genderMap: Record<string, string> = {
      'voter-1': 'Male',
      'voter-2': 'Female',
      'voter-3': 'Male',
      'voter-4': 'Female',
      'voter-5': 'Male',
      'admin-1': 'Prefer not to say'
    };

    for (const v of INITIAL_VOTERS) {
      const isVerified = v.verificationStatus === 'verified';
      insertVoter.run(
        v.id,
        v.epicNumber,
        generateProtectedVoterRef(v.epicNumber),
        v.fullName,
        genderMap[v.id] || 'Prefer not to say',
        v.email,
        v.mobile,
        v.dob,
        'Maharashtra',
        'Mumbai South Central',
        'const-42',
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
        isVerified ? 'approved' : 'pending_review',
        0,
        'not_started',
        1
      );
    }
  }

  // Seed Elections (explicitly labeled as DEMO with dynamic active window so demo elections stay testable!)
  const elecCount = db.prepare('SELECT COUNT(*) as c FROM elections').get() as { c: number };
  if (elecCount.c === 0) {
    const insertElec = db.prepare(`
      INSERT INTO elections (
        id, title, type, description, country, state, district, constituency_id, constituency,
        notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
        candidates_json, results_published, source_type, source_reference, verification_state,
        verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const startActive = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const endActive1 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const endActive2 = new Date(Date.now() + 12 * 24 * 60 * 60 * 1000).toISOString();

    for (const e of INITIAL_ELECTIONS) {
      const constId =
        e.id === 'elec-1' ? 'const-42' : e.id === 'elec-2' ? 'const-18' : 'const-univ-01';
      const normalizedConst =
        e.id === 'elec-1'
          ? 'South Central Parliamentary'
          : e.id === 'elec-2'
            ? 'Metropolitan Sector West'
            : 'Campus Central Electoral District';
      const candidates = e.candidates.map(c => ({
        ...c,
        constituencyId: constId,
        approvalStatus: 'approved'
      }));
      const startD = e.status === 'active' ? startActive : e.startDate;
      const endD = e.id === 'elec-1' ? endActive1 : e.id === 'elec-2' ? endActive2 : e.endDate;

      insertElec.run(
        e.id,
        e.title,
        e.type,
        e.description,
        'India',
        'Maharashtra',
        e.id === 'elec-3' ? 'Pune' : 'Mumbai South Central',
        constId,
        normalizedConst,
        nowIso,
        startD,
        endD,
        'Asia/Kolkata',
        e.status,
        e.totalEligibleVoters,
        e.totalVotesCast,
        JSON.stringify(candidates),
        e.resultsPublished ? 1 : 0,
        'demo',
        'DEMO — Internal Academic Prototype Seed (Not Official ECI Data)',
        'demo',
        'Seeded internal academic demo election.',
        nowIso,
        1,
        1,
        'admin-1',
        nowIso
      );
    }
  }

  // Seed Blockchain Blocks & Transactions
  const blockCount = db.prepare('SELECT COUNT(*) as c FROM blocks').get() as { c: number };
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

    let prevHash = '0000000000000000000000000000000000000000000000000000000000000000';
    for (const b of INITIAL_BLOCKS) {
      const realMerkle = calculateMerkleRoot(b.transactions.map(tx => tx.txHash));
      const realPrev = b.blockNumber === 0 ? b.previousHash : prevHash;
      const realHash = calculateBlockHash(b.blockNumber, b.timestamp, realPrev, realMerkle, b.nonce);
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
          'South Central Parliamentary'
        );
        const code = `VR-${tx.receiptHash.slice(0, 4).toUpperCase()}-${tx.receiptHash.slice(4, 8).toUpperCase()}-${tx.receiptHash.slice(8, 12).toUpperCase()}`;
        insertReceipt.run(
          code,
          tx.receiptHash,
          null,
          tx.electionId,
          'National Parliamentary Lok Sabha Demo Election 2026',
          'South Central Parliamentary',
          tx.txHash,
          b.blockNumber,
          tx.status,
          new Date(tx.timestamp).toISOString(),
          1
        );
      }
    }
  }

  // Seed Security Alerts
  const alertCount = db.prepare('SELECT COUNT(*) as c FROM security_alerts').get() as { c: number };
  if (alertCount.c === 0) {
    const insertAlert = db.prepare(`
      INSERT INTO security_alerts (id, timestamp, severity, type, message, ip_address, resolved)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of INITIAL_ALERTS) {
      insertAlert.run(a.id, a.timestamp, a.severity, a.type, a.message, a.ipAddress, a.resolved ? 1 : 0);
    }
  }

  // Seed Audit Logs
  const auditCount = db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number };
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

export function resetAllDemoData() {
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
