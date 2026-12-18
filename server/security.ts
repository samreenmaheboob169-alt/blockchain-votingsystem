import crypto from 'node:crypto';
import path from 'node:path';

// Cryptographic server signing key: uses SESSION_SECRET env override if set,
// or persisted server secret initialized from SQLite app_config on startup.
let persistedServerKey: string | null = null;
const ephemeralFallbackKey = crypto.randomBytes(32).toString('hex');

export function configureServerHmacKey(secret: string) {
  if (secret && secret.trim().length >= 32) {
    persistedServerKey = secret.trim();
  }
}

export function getServerHmacKey(): string {
  return process.env.SESSION_SECRET?.trim() || persistedServerKey || ephemeralFallbackKey;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':');
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hexHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }
  return false;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateSecureOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(challengeId: string, otp: string): string {
  return crypto
    .createHmac('sha256', getServerHmacKey())
    .update(`${challengeId}:${otp.trim()}`)
    .digest('hex');
}

export function verifyOtpHash(challengeId: string, otp: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashOtp(challengeId, otp), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateNullifierHash(epicNumber: string, electionId: string): string {
  const pepper = process.env.NULLIFIER_PEPPER || 'ELECTRA_NULLIFIER_PEPPER_2026';
  return sha256Hex(`${epicNumber.trim().toUpperCase()}:${electionId}:${pepper}`);
}

export function generateProtectedVoterRef(epicNumber: string): string {
  return sha256Hex(`VOTER_ID_REF:${epicNumber.trim().toUpperCase()}:${getServerHmacKey().slice(0, 16)}`);
}

export function calculateMerkleRoot(txHashes: string[]): string {
  if (txHashes.length === 0) return '0'.repeat(64);
  let level = [...txHashes];
  while (level.length > 1) {
    const next: string[] = [];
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

export function calculateBlockHash(
  blockNumber: number,
  timestamp: number,
  previousHash: string,
  merkleRoot: string,
  nonce: number
): string {
  return sha256Hex(`${blockNumber}:${timestamp}:${previousHash}:${merkleRoot}:${nonce}`);
}

export function generateReceiptCodeFromHash(receiptHash: string): string {
  const c1 = receiptHash.slice(0, 4).toUpperCase();
  const c2 = receiptHash.slice(4, 8).toUpperCase();
  const c3 = receiptHash.slice(8, 12).toUpperCase();
  return `VR-${c1}-${c2}-${c3}`;
}

/**
 * Validates Voter ID / EPIC format without assuming 'IND' prefix.
 * Accepts standard 10-character EPIC (2-3 uppercase letters + 7-8 digits, e.g., ABC1234567, MHN4920184, IND7849102)
 * as well as legacy slash-delimited EPIC formats (e.g., MH/12/345/678901).
 * NOTE: Format validation alone NEVER constitutes official verification.
 */
export function validateVoterIdFormat(raw: string): { valid: boolean; normalized: string; reason?: string } {
  const upper = raw.trim().toUpperCase();
  if (!upper) {
    return { valid: false, normalized: '', reason: 'Voter ID / EPIC number is required.' };
  }
  const normalized = upper.includes('/')
    ? upper.replace(/\s+/g, '')
    : upper.replace(/[\s-]+/g, '');
  const standardEpic = /^[A-Z]{2,3}\d{7,8}$/;
  const legacyEpic = /^[A-Z]{2}\/\d{2}\/\d{3}\/\d{6,7}$/;
  if (!standardEpic.test(normalized) && !legacyEpic.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'Voter ID must follow a valid EPIC format (e.g., 3 letters + 7 digits like MHN1234567 / DLH4829102, or legacy XX/00/000/000000).'
    };
  }
  const digits = normalized.replace(/\D/g, '');
  if (/^(\d)\1+$/.test(digits)) {
    return {
      valid: false,
      normalized,
      reason: 'Voter ID numeric sequence appears invalid (repeated identical digits).'
    };
  }
  return { valid: true, normalized };
}

/**
 * Compares extracted OCR name with registration full legal name using normalized token matching.
 * Returns true if names reasonably agree; false when there is a clear name mismatch.
 */
export function compareOcrNames(registeredName: string, extractedName: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(t => t.length >= 2);
  const regTokens = norm(registeredName);
  const extTokens = norm(extractedName);
  if (regTokens.length === 0 || extTokens.length === 0) return true;
  const matched = extTokens.filter(t => regTokens.some(r => r === t || r.startsWith(t) || t.startsWith(r)));
  return matched.length >= 1 && matched.length / Math.min(regTokens.length, extTokens.length) >= 0.5;
}

export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `******${digits.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '*****';
  const safeLocal = local.length <= 2 ? `${local[0] || '*'}*****` : `${local.slice(0, 2)}*****`;
  return `${safeLocal}@${domain}`;
}

export function calculateAgeYears(dobIso: string): number | null {
  const parsed = new Date(dobIso);
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - parsed.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - parsed.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < parsed.getUTCDate())) {
    age--;
  }
  return age;
}

export function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

export function resolveConfinedPath(baseDir: string, fileName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const safeName = path.basename(fileName);
  const resolvedTarget = path.resolve(resolvedBase, safeName);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Invalid storage path');
  }
  return resolvedTarget;
}

export function sanitizeHeaderFilename(name: string): string {
  return path.basename(name || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function cosineSimilarity(a: number[], b: number[]): number {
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

const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): {
  allowed: boolean;
  retryAfterSec: number;
  remaining: number;
} {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter(ts => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxRequests - timestamps.length) };
}
