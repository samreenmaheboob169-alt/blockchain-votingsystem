import { db, getAppConfigJson, purgeExpiredRetentionData } from './db.ts';
import { sendRealEmail, sendRealSms } from './providers.ts';

export interface NotificationConfig {
  reminderDaysBefore: number[];
  smsFooter: string;
  emailSignature: string;
  autoRetryEnabled: boolean;
  maxRetries: number;
}

const DEFAULT_NOTIF_CONFIG: NotificationConfig = {
  reminderDaysBefore: [7, 1],
  smsFooter: 'ElectraChain Secure Voting',
  emailSignature: 'ElectraChain Election Verification Authority',
  autoRetryEnabled: true,
  maxRetries: 3
};

function normalizeConstituencyName(name: string): string {
  return String(name || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '').trim();
}

export async function processNotificationQueueOnce(): Promise<{
  retried: number;
  remindersSent: number;
  purgedDocs: number;
  purgedTemplates: number;
}> {
  const cfg = getAppConfigJson<NotificationConfig>('notification_config', DEFAULT_NOTIF_CONFIG);
  let retried = 0;
  let remindersSent = 0;

  // 1. Retry transient notification failures safely (only non-OTP notifications with retry_payload_json)
  if (cfg.autoRetryEnabled) {
    const pendingRetries = db
      .prepare(`
        SELECT * FROM notifications
        WHERE status = 'retry_scheduled' AND retry_payload_json IS NOT NULL
        ORDER BY updated_at ASC
        LIMIT 25
      `)
      .all() as Array<Record<string, any>>;

    for (const row of pendingRetries) {
      if (Number(row.retry_count || 0) >= Number(cfg.maxRetries || 3)) {
        db.prepare(`
          UPDATE notifications
          SET status = 'failed', failure_code = COALESCE(failure_code, 'MAX_RETRIES_EXCEEDED'),
              retry_payload_json = NULL, updated_at = ?
          WHERE id = ?
        `).run(new Date().toISOString(), row.id);
        continue;
      }

      try {
        const payload = JSON.parse(row.retry_payload_json);
        if (row.channel === 'sms' && payload.toMobile && payload.body) {
          await sendRealSms({
            existingNotificationId: row.id,
            voterId: row.voter_id,
            toMobile: payload.toMobile,
            body: payload.body,
            triggerType: row.trigger_type,
            safeSummary: payload.safeSummary || row.summary,
            allowRetry: true
          });
          retried++;
        } else if (row.channel === 'email' && payload.toEmail && payload.subject && payload.text) {
          await sendRealEmail({
            existingNotificationId: row.id,
            voterId: row.voter_id,
            toEmail: payload.toEmail,
            subject: payload.subject,
            text: payload.text,
            triggerType: row.trigger_type,
            safeSummary: payload.safeSummary || row.summary,
            allowRetry: true
          });
          retried++;
        }
      } catch {
        // leave for next cycle or fail if malformed
      }
    }
  }

  // 2. Scheduled election reminders (e.g., 7 days and 1 day before start_date)
  const reminderDays = Array.isArray(cfg.reminderDaysBefore) ? cfg.reminderDaysBefore : [7, 1];
  const candidateElections = db
    .prepare(`
      SELECT * FROM elections
      WHERE status IN ('upcoming', 'scheduled', 'active')
        AND verification_state IN ('verified', 'demo')
    `)
    .all() as Array<Record<string, any>>;

  const nowMs = Date.now();
  const verifiedVoters = db
    .prepare(`
      SELECT * FROM voters
      WHERE verification_status = 'verified' AND is_registered_for_election = 1 AND is_demo_account = 0
    `)
    .all() as Array<Record<string, any>>;

  for (const elec of candidateElections) {
    const startMs = new Date(elec.start_date).getTime();
    if (Number.isNaN(startMs)) continue;
    const msUntilStart = startMs - nowMs;
    const hoursUntilStart = msUntilStart / (1000 * 60 * 60);

    for (const daysBefore of reminderDays) {
      const targetHours = daysBefore * 24;
      // Trigger within [0 .. targetHours] if start is still in the future (or within 24h window for 1-day reminder)
      if (hoursUntilStart <= 0 || hoursUntilStart > targetHours) continue;

      for (const voter of verifiedVoters) {
        const sameConst =
          (voter.constituency_id && elec.constituency_id && voter.constituency_id === elec.constituency_id) ||
          normalizeConstituencyName(voter.constituency) === normalizeConstituencyName(elec.constituency);
        if (!sameConst) continue;

        const voted: string[] = JSON.parse(voter.has_voted_elections_json || '[]');
        if (voted.includes(elec.id)) continue;

        if (voter.mobile_verified && voter.sms_notifications_enabled) {
          const dedupeKey = `reminder:${elec.id}:${voter.id}:${daysBefore}d:sms`;
          const exists = db.prepare('SELECT 1 FROM notifications WHERE dedupe_key = ?').get(dedupeKey);
          if (!exists) {
            await sendRealSms({
              voterId: voter.id,
              toMobile: voter.mobile,
              body: `${cfg.smsFooter}: Reminder — "${elec.title}" (${elec.constituency}) starts on ${new Date(elec.start_date).toLocaleString()} (${elec.timezone}).`,
              triggerType: 'election_reminder',
              safeSummary: `${daysBefore}-day election reminder SMS for ${elec.id}`,
              allowRetry: true,
              dedupeKey
            });
            remindersSent++;
          }
        }

        if (voter.email_verified && voter.email_notifications_enabled) {
          const dedupeKey = `reminder:${elec.id}:${voter.id}:${daysBefore}d:email`;
          const exists = db.prepare('SELECT 1 FROM notifications WHERE dedupe_key = ?').get(dedupeKey);
          if (!exists) {
            await sendRealEmail({
              voterId: voter.id,
              toEmail: voter.email,
              subject: `ElectraChain Reminder (${daysBefore}d): ${elec.title}`,
              text: `Hello ${voter.full_name},\n\nThis is an automated reminder that "${elec.title}" for ${elec.constituency} begins at ${elec.start_date} (${elec.timezone}).\nSource: ${elec.source_reference}\n\n${cfg.emailSignature}`,
              triggerType: 'election_reminder',
              safeSummary: `${daysBefore}-day election reminder email for ${elec.id}`,
              allowRetry: true,
              dedupeKey
            });
            remindersSent++;
          }
        }
      }
    }
  }

  // 3. Enforce 90-day retention policy cleanup
  const { purgedDocs, purgedTemplates } = purgeExpiredRetentionData();

  return { retried, remindersSent, purgedDocs, purgedTemplates };
}

let workerTimer: NodeJS.Timeout | null = null;

export function startBackgroundWorker(intervalMs = 60_000) {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    processNotificationQueueOnce().catch(() => {
      // background worker should never crash the HTTP server
    });
  }, intervalMs);
  workerTimer.unref();
}

export function stopBackgroundWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
