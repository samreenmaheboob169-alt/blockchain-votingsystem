import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import { db } from './db.ts';
import { maskEmail, maskMobile } from './security.ts';

export interface DeliveryResult {
  delivered: boolean;
  providerConfigured: boolean;
  provider: string;
  providerMessageId?: string;
  notificationId: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'retry_scheduled';
  failureCode?: string;
  failureMessage?: string;
}

export function normalizeMobileE164(raw: string): string {
  const cleaned = String(raw || '').replace(/[\s()-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  const digits = cleaned.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return `+${digits}`;
}


function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildHtmlEmailFromText(text: string): string {
  const escaped = escapeHtmlBasic(text).replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#1d4ed8;text-decoration:underline;font-weight:600;">$1</a>'
  );
  return `<div style="font-family:Arial,sans-serif;line-height:1.55;color:#0f172a;max-width:560px;margin:0 auto;padding:16px;border:1px solid #e2e8f0;border-radius:12px;">
    <h2 style="margin:0 0 12px;font-size:16px;color:#1e3a8a;">ElectraChain Voting System</h2>
    <div style="white-space:pre-wrap;font-size:14px;">${escaped}</div>
    <p style="margin:18px 0 0;font-size:11px;color:#64748b;">Automated system security notification from ElectraChain. Never share your OTP.</p>
  </div>`;
}

export function resolveEmailProviderConfig(): {
  configured: boolean;
  provider: string;
  mode: 'resend' | 'brevo' | 'sendgrid' | 'smtp' | 'none';
  apiKey?: string;
  from?: string;
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  missingReason?: string;
} {
  const customFrom = process.env.EMAIL_FROM?.trim() || process.env.SMTP_FROM?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    return {
      configured: true,
      provider: 'Resend Email API',
      mode: 'resend',
      apiKey: resendKey,
      from: customFrom || 'ElectraChain Voting System <onboarding@resend.dev>'
    };
  }

  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    const sender = customFrom || process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim();
    if (!sender) {
      return {
        configured: false,
        provider: 'Brevo Email API',
        mode: 'none',
        missingReason: 'BREVO_API_KEY is set, but EMAIL_FROM is missing. Set EMAIL_FROM in .env (your verified sender address).'
      };
    }
    return { configured: true, provider: 'Brevo Email API', mode: 'brevo', apiKey: brevoKey, from: sender };
  }

  const sendgridKey = process.env.SENDGRID_API_KEY?.trim();
  if (sendgridKey) {
    const sender = customFrom || process.env.SMTP_USER?.trim() || process.env.GMAIL_USER?.trim();
    if (!sender) {
      return {
        configured: false,
        provider: 'SendGrid Email API',
        mode: 'none',
        missingReason: 'SENDGRID_API_KEY is set, but EMAIL_FROM is missing. Set EMAIL_FROM in .env (your verified sender address).'
      };
    }
    return { configured: true, provider: 'SendGrid Email API', mode: 'sendgrid', apiKey: sendgridKey, from: sender };
  }

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (gmailUser && gmailPass) {
    return {
      configured: true,
      provider: 'Gmail SMTP (App Password)',
      mode: 'smtp',
      host: 'smtp.gmail.com',
      port: 465,
      user: gmailUser,
      pass: gmailPass,
      from: customFrom || gmailUser
    };
  }

  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || '587');
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = customFrom || user;
  if (host && user && pass && from) {
    return { configured: true, provider: 'SMTP (Nodemailer)', mode: 'smtp', host, port, user, pass, from };
  }

  return {
    configured: false,
    provider: 'Email API / SMTP',
    mode: 'none',
    missingReason:
      'Real Email provider is not configured. Set RESEND_API_KEY (or BREVO_API_KEY / SENDGRID_API_KEY + EMAIL_FROM, or GMAIL_USER + GMAIL_APP_PASSWORD / SMTP_HOST + SMTP_USER + SMTP_PASS) in .env.'
  };
}

export function getProviderStatus() {
  const smsConfigured = Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER
  );
  const emailCfg = resolveEmailProviderConfig();
  const emailConfigured = emailCfg.configured;
  const officialFeedConfigured = Boolean(
    process.env.OFFICIAL_ELECTION_API_URL && process.env.OFFICIAL_ELECTION_API_KEY
  );
  const officialVoterVerifyConfigured = Boolean(
    process.env.OFFICIAL_VOTER_VERIFY_URL && process.env.OFFICIAL_VOTER_VERIFY_API_KEY
  );
  const adminPasscodeConfigured = Boolean(
    process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0
  );
  const claimedRow = db
    .prepare('SELECT value FROM app_config WHERE key = ?')
    .get('admin_passcode_hash') as { value?: string } | undefined;

  return {
    sms: {
      provider: 'Twilio SMS API',
      configured: smsConfigured,
      requiredEnvVars: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']
    },
    email: {
      provider: emailCfg.provider,
      configured: emailConfigured,
      requiredEnvVars: ['RESEND_API_KEY (or BREVO_API_KEY / SENDGRID_API_KEY)', 'EMAIL_FROM', 'GMAIL_USER + GMAIL_APP_PASSWORD', 'or SMTP_HOST, SMTP_USER, SMTP_PASS']
    },
    officialElectionFeed: {
      configured: officialFeedConfigured,
      requiredEnvVars: ['OFFICIAL_ELECTION_API_URL', 'OFFICIAL_ELECTION_API_KEY']
    },
    officialVoterVerify: {
      configured: officialVoterVerifyConfigured,
      requiredEnvVars: ['OFFICIAL_VOTER_VERIFY_URL', 'OFFICIAL_VOTER_VERIFY_API_KEY']
    },
    adminPasscodeConfigured,
    adminSetupRequired: !adminPasscodeConfigured && !claimedRow?.value,
    serverTimeIso: new Date().toISOString()
  };
}

function recordOrUpdateNotification(params: {
  existingNotificationId?: string;
  voterId: string;
  channel: 'sms' | 'email';
  triggerType: string;
  recipientMasked: string;
  subject?: string;
  summary: string;
  provider: string;
  providerMessageId?: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'retry_scheduled';
  failureCode?: string;
  failureMessage?: string;
  retryPayloadJson?: string | null;
  dedupeKey?: string;
}): string {
  const nowIso = new Date().toISOString();

  if (params.existingNotificationId) {
    db.prepare(`
      UPDATE notifications
      SET status = ?, provider_message_id = COALESCE(?, provider_message_id),
          failure_code = ?, failure_message = ?, retry_count = retry_count + 1,
          retry_payload_json = CASE WHEN ? IN ('sent', 'delivered', 'failed') THEN NULL ELSE retry_payload_json END,
          updated_at = ?
      WHERE id = ?
    `).run(
      params.status,
      params.providerMessageId || null,
      params.failureCode || null,
      params.failureMessage || null,
      params.status,
      nowIso,
      params.existingNotificationId
    );
    return params.existingNotificationId;
  }

  const id = `notif-${crypto.randomUUID()}`;
  try {
    db.prepare(`
      INSERT INTO notifications (
        id, voter_id, channel, trigger_type, recipient_masked, subject, summary,
        provider, provider_message_id, status, failure_code, failure_message,
        retry_count, retry_payload_json, dedupe_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      id,
      params.voterId,
      params.channel,
      params.triggerType,
      params.recipientMasked,
      params.subject || null,
      params.summary,
      params.provider,
      params.providerMessageId || null,
      params.status,
      params.failureCode || null,
      params.failureMessage || null,
      params.retryPayloadJson || null,
      params.dedupeKey || null,
      nowIso,
      nowIso
    );
  } catch (err: any) {
    if (String(err?.message || '').includes('UNIQUE')) {
      const existing = params.dedupeKey
        ? (db.prepare('SELECT id FROM notifications WHERE dedupe_key = ?').get(params.dedupeKey) as { id?: string } | undefined)
        : undefined;
      return existing?.id || id;
    }
    throw err;
  }
  return id;
}

/**
 * Sends a real SMS via Twilio REST API when configured.
 * Strictly NEVER fakes delivery or leaks OTP codes in logs/DB summary when credentials are missing.
 */
export async function sendRealSms(params: {
  voterId: string;
  toMobile: string;
  body: string;
  triggerType: string;
  safeSummary: string;
  allowRetry?: boolean;
  dedupeKey?: string;
  existingNotificationId?: string;
}): Promise<DeliveryResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  const masked = maskMobile(params.toMobile);
  const retryJson =
    params.allowRetry && params.triggerType !== 'voting_otp' && params.triggerType !== 'mobile_verification'
      ? JSON.stringify({ toMobile: params.toMobile, body: params.body, triggerType: params.triggerType, safeSummary: params.safeSummary })
      : null;

  if (!sid || !token || !from) {
    const failureMessage =
      'Real SMS provider is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in environment variables.';
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: 'sms',
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: 'Twilio SMS API',
      status: 'failed',
      failureCode: 'PROVIDER_NOT_CONFIGURED',
      failureMessage,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: false,
      provider: 'Twilio SMS API',
      notificationId,
      status: 'failed',
      failureCode: 'PROVIDER_NOT_CONFIGURED',
      failureMessage
    };
  }

  try {
    const normalizedTo = normalizeMobileE164(params.toMobile);
    const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
    const form = new URLSearchParams({
      To: normalizedTo,
      From: from,
      Body: params.body
    });

    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10000)
      }
    );

    const payload = (await response.json().catch(() => ({}))) as {
      sid?: string;
      status?: string;
      code?: number;
      message?: string;
    };

    if (!response.ok || !payload.sid) {
      const failureCode = payload.code ? `TWILIO_${payload.code}` : `HTTP_${response.status}`;
      const failureMessage = payload.message || 'SMS provider rejected the message.';
      const status = response.status >= 500 && retryJson ? 'retry_scheduled' : 'failed';
      const notificationId = recordOrUpdateNotification({
        existingNotificationId: params.existingNotificationId,
        voterId: params.voterId,
        channel: 'sms',
        triggerType: params.triggerType,
        recipientMasked: masked,
        summary: params.safeSummary,
        provider: 'Twilio SMS API',
        status,
        failureCode,
        failureMessage,
        retryPayloadJson: status === 'retry_scheduled' ? retryJson : null,
        dedupeKey: params.dedupeKey
      });
      return {
        delivered: false,
        providerConfigured: true,
        provider: 'Twilio SMS API',
        notificationId,
        status,
        failureCode,
        failureMessage
      };
    }

    const mappedStatus =
      payload.status === 'delivered'
        ? 'delivered'
        : payload.status === 'queued'
          ? 'queued'
          : 'sent';

    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: 'sms',
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: 'Twilio SMS API',
      providerMessageId: payload.sid,
      status: mappedStatus,
      dedupeKey: params.dedupeKey
    });

    return {
      delivered: true,
      providerConfigured: true,
      provider: 'Twilio SMS API',
      providerMessageId: payload.sid,
      notificationId,
      status: mappedStatus
    };
  } catch (err) {
    const failureMessage = err instanceof Error ? err.message : 'Network error reaching SMS provider';
    const status = retryJson ? 'retry_scheduled' : 'failed';
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: 'sms',
      triggerType: params.triggerType,
      recipientMasked: masked,
      summary: params.safeSummary,
      provider: 'Twilio SMS API',
      status,
      failureCode: 'NETWORK_ERROR',
      failureMessage,
      retryPayloadJson: retryJson,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: true,
      provider: 'Twilio SMS API',
      notificationId,
      status,
      failureCode: 'NETWORK_ERROR',
      failureMessage
    };
  }
}

/**
 * Sends a real Email via Nodemailer SMTP when configured.
 * Strictly NEVER fakes delivery when SMTP credentials are missing.
 */
export async function sendRealEmail(params: {
  voterId: string;
  toEmail: string;
  subject: string;
  text: string;
  html?: string;
  triggerType: string;
  safeSummary: string;
  allowRetry?: boolean;
  dedupeKey?: string;
  existingNotificationId?: string;
}): Promise<DeliveryResult> {
  const cfg = resolveEmailProviderConfig();
  const masked = maskEmail(params.toEmail);
  const retryJson =
    params.allowRetry && params.triggerType !== 'email_verification' && params.triggerType !== 'voting_otp'
      ? JSON.stringify({ toEmail: params.toEmail, subject: params.subject, text: params.text, triggerType: params.triggerType, safeSummary: params.safeSummary })
      : null;

  if (!cfg.configured || cfg.mode === 'none' || !cfg.from) {
    const failureMessage =
      cfg.missingReason ||
      'Real Email provider is not configured. Set RESEND_API_KEY (or BREVO_API_KEY / SENDGRID_API_KEY + EMAIL_FROM, or SMTP_* credentials) in .env.';
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: 'email',
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: cfg.provider,
      status: 'failed',
      failureCode: 'PROVIDER_NOT_CONFIGURED',
      failureMessage,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: false,
      provider: cfg.provider,
      notificationId,
      status: 'failed',
      failureCode: 'PROVIDER_NOT_CONFIGURED',
      failureMessage
    };
  }

  const systemFrom = cfg.from.includes('<') ? cfg.from : `ElectraChain Voting System <${cfg.from}>`;
  const htmlBody = params.html || buildHtmlEmailFromText(params.text);

  try {
    let messageId = '';

    if (cfg.mode === 'resend' && cfg.apiKey) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: systemFrom,
          to: [params.toEmail],
          subject: params.subject,
          text: params.text,
          html: htmlBody
        }),
        signal: AbortSignal.timeout(12000)
      });
      const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
      if (!resp.ok || !json.id) {
        throw new Error(json.message || `Resend API rejected delivery (HTTP ${resp.status})`);
      }
      messageId = json.id;
    } else if (cfg.mode === 'brevo' && cfg.apiKey) {
      const pureEmail = cfg.from.match(/<([^>]+)>/)?.[1] || cfg.from;
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': cfg.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          sender: { name: 'ElectraChain Voting System', email: pureEmail },
          to: [{ email: params.toEmail }],
          subject: params.subject,
          textContent: params.text,
          htmlContent: htmlBody
        }),
        signal: AbortSignal.timeout(12000)
      });
      const json = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!resp.ok) {
        throw new Error(json.message || `Brevo API rejected delivery (HTTP ${resp.status})`);
      }
      messageId = json.messageId || `brevo-${Date.now()}`;
    } else if (cfg.mode === 'sendgrid' && cfg.apiKey) {
      const pureEmail = cfg.from.match(/<([^>]+)>/)?.[1] || cfg.from;
      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: params.toEmail }] }],
          from: { email: pureEmail, name: 'ElectraChain Voting System' },
          subject: params.subject,
          content: [
            { type: 'text/plain', value: params.text },
            { type: 'text/html', value: htmlBody }
          ]
        }),
        signal: AbortSignal.timeout(12000)
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(errText || `SendGrid API rejected delivery (HTTP ${resp.status})`);
      }
      messageId = resp.headers.get('x-message-id') || `sg-${Date.now()}`;
    } else {
      const transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port || 587,
        secure: (cfg.port || 587) === 465,
        auth: { user: cfg.user, pass: cfg.pass }
      });
      const info = await transporter.sendMail({
        from: systemFrom,
        to: params.toEmail,
        subject: params.subject,
        text: params.text,
        html: htmlBody
      });
      messageId = info.messageId;
    }

    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: 'email',
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: cfg.provider,
      providerMessageId: messageId,
      status: 'sent',
      dedupeKey: params.dedupeKey
    });

    return {
      delivered: true,
      providerConfigured: true,
      provider: cfg.provider,
      providerMessageId: messageId,
      notificationId,
      status: 'sent'
    };
  } catch (err) {
    const failureMessage = err instanceof Error ? err.message : 'Email delivery failed';
    const status = retryJson ? 'retry_scheduled' : 'failed';
    const notificationId = recordOrUpdateNotification({
      existingNotificationId: params.existingNotificationId,
      voterId: params.voterId,
      channel: 'email',
      triggerType: params.triggerType,
      recipientMasked: masked,
      subject: params.subject,
      summary: params.safeSummary,
      provider: cfg.provider,
      status,
      failureCode: 'EMAIL_DELIVERY_ERROR',
      failureMessage,
      retryPayloadJson: retryJson,
      dedupeKey: params.dedupeKey
    });
    return {
      delivered: false,
      providerConfigured: true,
      provider: cfg.provider,
      notificationId,
      status,
      failureCode: 'EMAIL_DELIVERY_ERROR',
      failureMessage
    };
  }
}

/**
 * Authorized Official Election Data Feed Integration Boundary.
 * Strictly NEVER invents or fabricates election records if feed is unconfigured or fails.
 */
export async function fetchOfficialElectionFeed(): Promise<{
  ok: boolean;
  configured: boolean;
  elections?: Array<Record<string, any>>;
  errorMessage?: string;
}> {
  const url = process.env.OFFICIAL_ELECTION_API_URL?.trim();
  const apiKey = process.env.OFFICIAL_ELECTION_API_KEY?.trim();

  if (!url || !apiKey) {
    return {
      ok: false,
      configured: false,
      errorMessage:
        'Official election data feed is not configured. Set OFFICIAL_ELECTION_API_URL and OFFICIAL_ELECTION_API_KEY, or use authorized administrator import/creation.'
    };
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        errorMessage: `Official election feed returned HTTP ${response.status}. Existing verified records preserved without inventing data.`
      };
    }

    const payload = (await response.json().catch(() => null)) as any;
    const records = Array.isArray(payload) ? payload : Array.isArray(payload?.elections) ? payload.elections : null;
    if (!records) {
      return {
        ok: false,
        configured: true,
        errorMessage: 'Official election feed response did not contain a valid elections array.'
      };
    }

    return { ok: true, configured: true, elections: records };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      errorMessage: err instanceof Error ? err.message : 'Unable to reach official election data feed.'
    };
  }
}

/**
 * Authorized Official Voter Verification Integration Boundary.
 * Returns pendingManualReview=true if unconfigured; never falsely marks a voter officially verified from regex alone.
 */
export async function verifyVoterAgainstOfficialService(params: {
  epicNumber: string;
  fullName: string;
  dob: string;
}): Promise<{
  configured: boolean;
  verified: boolean;
  pendingManualReview: boolean;
  constituencyCode?: string;
  reason: string;
}> {
  const url = process.env.OFFICIAL_VOTER_VERIFY_URL?.trim();
  const apiKey = process.env.OFFICIAL_VOTER_VERIFY_API_KEY?.trim();

  if (!url || !apiKey) {
    return {
      configured: false,
      verified: false,
      pendingManualReview: true,
      reason: 'No official electoral verification integration configured. Marked pending for Verification Officer review.'
    };
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(8000)
    });
    const data = (await response.json().catch(() => ({}))) as any;
    if (!response.ok) {
      return {
        configured: true,
        verified: false,
        pendingManualReview: true,
        reason: data?.message || `Official voter verification service returned HTTP ${response.status}; marked pending manual review.`
      };
    }
    return {
      configured: true,
      verified: Boolean(data?.verified),
      pendingManualReview: !data?.verified,
      constituencyCode: data?.constituencyCode,
      reason: data?.reason || (data?.verified ? 'Verified by authorized electoral verification service.' : 'Record could not be confirmed automatically; flagged for officer review.')
    };
  } catch (err) {
    return {
      configured: true,
      verified: false,
      pendingManualReview: true,
      reason: err instanceof Error ? err.message : 'Official voter verification service unavailable; marked pending manual review.'
    };
  }
}
