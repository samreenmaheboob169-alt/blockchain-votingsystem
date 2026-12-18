import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import { fetchOfficialElectionFeed, sendRealEmail, sendRealSms } from '../providers.ts';
import {
  addAuditLog,
  formatElectionRow,
  normalizeConstituencyName,
  requireElectionOrSysAdmin
} from './helpers.ts';

export function registerAdminElectionRoutes(router: express.Router) {
  router.post('/admin/constituencies', requireElectionOrSysAdmin, (req, res) => {
    const { officialCode, name, district, state, sourceReference, verificationStatus } = req.body || {};
    if (!officialCode || !name || !district || !state || !sourceReference) {
      res.status(400).json({ success: false, message: 'All constituency fields and source reference are required.' });
      return;
    }
    const id = `const-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO constituencies (id, official_code, name, district, state, source_reference, verification_status, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(officialCode).trim().toUpperCase(),
      String(name).trim(),
      String(district).trim(),
      String(state).trim(),
      String(sourceReference).trim(),
      verificationStatus === 'verified' ? 'verified' : verificationStatus === 'pending_verification' ? 'pending_verification' : 'demo',
      nowIso
    );

    addAuditLog('CONSTITUENCY_ADDED', req.auth!.voter.epic_number, `Constituency "${name}" (${officialCode}) added with source: ${sourceReference}`);
    res.status(201).json({ success: true, id });
  });

  router.patch('/admin/constituencies/:id/verify', requireElectionOrSysAdmin, (req, res) => {
    const { verificationStatus } = req.body || {};
    if (!['verified', 'pending_verification', 'demo'].includes(verificationStatus)) {
      res.status(400).json({ success: false, message: 'Invalid verification status.' });
      return;
    }
    db.prepare('UPDATE constituencies SET verification_status = ?, updated_at = ? WHERE id = ?').run(
      verificationStatus,
      new Date().toISOString(),
      req.params.id
    );
    addAuditLog('CONSTITUENCY_VERIFIED', req.auth!.voter.epic_number, `Constituency ${req.params.id} marked ${verificationStatus}`);
    res.json({ success: true });
  });

  router.post('/admin/elections/sync-official', requireElectionOrSysAdmin, async (req, res) => {
    const feed = await fetchOfficialElectionFeed();
    if (!feed.ok || !feed.elections) {
      res.status(feed.configured ? 502 : 503).json({
        success: false,
        configured: feed.configured,
        message: feed.errorMessage
      });
      return;
    }

    const nowIso = new Date().toISOString();
    let syncedCount = 0;

    for (const item of feed.elections) {
      if (!item.id || !item.title || !item.constituency || !item.startDate || !item.endDate) continue;
      db.prepare(`
        INSERT INTO elections (
          id, title, type, description, country, state, district, constituency_id, constituency,
          notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
          candidates_json, results_published, source_type, source_reference, verification_state,
          verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'official_api', ?, 'verified', ?, ?, 0, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          start_date = excluded.start_date,
          end_date = excluded.end_date,
          status = excluded.status,
          candidates_json = excluded.candidates_json,
          source_reference = excluded.source_reference,
          last_synced_at = excluded.last_synced_at,
          updated_at = excluded.updated_at
      `).run(
        String(item.id),
        String(item.title),
        String(item.type || 'Parliamentary'),
        String(item.description || 'Synchronized from authorized election authority API.'),
        String(item.country || 'India'),
        String(item.state || ''),
        String(item.district || ''),
        item.constituencyId || null,
        String(item.constituency),
        item.notificationDate || nowIso,
        String(item.startDate),
        String(item.endDate),
        String(item.timezone || 'Asia/Kolkata'),
        String(item.status || 'scheduled'),
        Number(item.totalEligibleVoters || 0),
        Number(item.totalVotesCast || 0),
        JSON.stringify(Array.isArray(item.candidates) ? item.candidates : []),
        item.resultsPublished ? 1 : 0,
        String(item.sourceReference || process.env.OFFICIAL_ELECTION_API_URL),
        'Synced from official election authority feed.',
        nowIso,
        Number(item.maxSelections || 1),
        req.auth!.voter.epic_number,
        nowIso
      );
      syncedCount++;
    }

    addAuditLog('OFFICIAL_ELECTION_FEED_SYNCED', req.auth!.voter.epic_number, `Synchronized ${syncedCount} verified election record(s) from official feed.`);
    res.json({ success: true, syncedCount, message: `Synchronized ${syncedCount} election record(s) from official feed.` });
  });

  router.post('/admin/elections', requireElectionOrSysAdmin, async (req, res) => {
    const {
      title,
      type,
      description,
      country,
      constituencyId,
      constituency,
      state,
      district,
      notificationDate,
      startDate,
      endDate,
      timezone,
      status,
      sourceType,
      sourceReference,
      verificationState,
      isDemo,
      maxSelections,
      candidates
    } = req.body || {};

    if (!title || !constituency || !sourceReference) {
      res.status(400).json({
        success: false,
        message: 'Election title, constituency, and official/admin source reference are required.'
      });
      return;
    }

    const elecId = `elec-${Date.now()}-${crypto.randomInt(100, 999)}`;
    const nowIso = new Date().toISOString();
    const resolvedStart = startDate || nowIso;
    const resolvedEnd = endDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const demoFlag = isDemo !== false && sourceType !== 'official_api';
    const resolvedVerification =
      verificationState && ['verified', 'pending_verification', 'unverified', 'demo'].includes(verificationState)
        ? verificationState
        : demoFlag
          ? 'demo'
          : 'verified';

    const candList = Array.isArray(candidates) && candidates.length > 0
      ? candidates.map((c: any, idx: number) => ({
          id: `cand-${Date.now()}-${idx + 1}`,
          electionId: elecId,
          constituencyId: constituencyId || undefined,
          name: c.name || `Candidate ${idx + 1}`,
          party: c.party || 'Independent',
          symbol: c.symbol || (idx === 0 ? 'Torch of Unity' : 'Wheel of Progress'),
          symbolIcon: c.symbolIcon || (idx === 0 ? '🗽' : '⚙️'),
          avatarUrl:
            c.avatarUrl ||
            (idx % 2 === 0
              ? 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80'
              : 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80'),
          age: Number(c.age || 42),
          education: c.education || 'Public Administration',
          manifesto: Array.isArray(c.manifesto) ? c.manifesto : ['Transparent governance & digital services'],
          developmentPlans: c.developmentPlans || 'Constituency modernization roadmap.',
          color: idx % 2 === 0 ? '#3B82F6' : '#F59E0B',
          approvalStatus: c.approvalStatus || 'approved'
        }))
      : [];

    db.prepare(`
      INSERT INTO elections (
        id, title, type, description, country, state, district, constituency_id, constituency,
        notification_date, start_date, end_date, timezone, status, total_eligible_voters, total_votes_cast,
        candidates_json, results_published, source_type, source_reference, verification_state,
        verification_note, last_synced_at, is_demo, max_selections, created_by, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5000, 0, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      elecId,
      String(title).trim(),
      String(type || 'Demo'),
      String(description || 'Administrator-scheduled election record.'),
      String(country || 'India').trim(),
      String(state || 'Maharashtra').trim(),
      String(district || 'Mumbai South Central').trim(),
      constituencyId || null,
      String(constituency).trim(),
      notificationDate || nowIso,
      resolvedStart,
      resolvedEnd,
      String(timezone || 'Asia/Kolkata'),
      String(status || 'active'),
      JSON.stringify(candList),
      String(sourceType || (demoFlag ? 'demo' : 'admin_verified')),
      String(sourceReference).trim(),
      resolvedVerification,
      demoFlag ? 'Academic demo election created by administrator.' : 'Administrator-entered verified election record.',
      nowIso,
      demoFlag ? 1 : 0,
      Math.max(1, Number(maxSelections || 1)),
      req.auth!.voter.epic_number,
      nowIso
    );

    addAuditLog(
      'ELECTION_CREATED',
      req.auth!.voter.epic_number,
      `Election "${title}" created (Source: ${sourceReference}, Status: ${status || 'active'}, Verification: ${resolvedVerification}, Demo: ${demoFlag})`
    );

    const eligibleVoters = db
      .prepare('SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0')
      .all('verified') as Record<string, any>[];

    let notifiedCount = 0;
    if (resolvedVerification === 'verified' || resolvedVerification === 'demo') {
      for (const v of eligibleVoters) {
        const sameConst =
          (constituencyId && v.constituency_id === constituencyId) ||
          normalizeConstituencyName(v.constituency) === normalizeConstituencyName(String(constituency));
        if (!sameConst) continue;
        notifiedCount++;
        if (v.mobile_verified && v.sms_notifications_enabled) {
          await sendRealSms({
            voterId: v.id,
            toMobile: v.mobile,
            body: `ElectraChain Notice: "${title}" scheduled for ${constituency}. Window: ${new Date(resolvedStart).toLocaleDateString()} to ${new Date(resolvedEnd).toLocaleDateString()}.`,
            triggerType: 'election_scheduled',
            safeSummary: `Election schedule notice SMS for ${elecId}`,
            allowRetry: true
          });
        }
        if (v.email_verified && v.email_notifications_enabled) {
          await sendRealEmail({
            voterId: v.id,
            toEmail: v.email,
            subject: `ElectraChain Election Notice: ${title}`,
            text: `Election: ${title}\nConstituency: ${constituency}\nSource: ${sourceReference}\nVoting Window: ${resolvedStart} to ${resolvedEnd} (${timezone || 'Asia/Kolkata'})`,
            triggerType: 'election_scheduled',
            safeSummary: `Election schedule notice email for ${elecId}`,
            allowRetry: true
          });
        }
      }
    }

    const created = db.prepare('SELECT * FROM elections WHERE id = ?').get(elecId) as Record<string, any>;
    res.status(201).json({
      success: true,
      election: formatElectionRow(created),
      notifiedEligibleVoters: notifiedCount
    });
  });

  router.put('/admin/elections/:id', requireElectionOrSysAdmin, async (req, res) => {
    const elec = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!elec) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const {
      startDate,
      endDate,
      timezone,
      notificationDate,
      sourceReference,
      verificationState,
      maxSelections
    } = req.body || {};

    const nextStart = startDate || elec.start_date;
    const nextEnd = endDate || elec.end_date;
    const nextTz = timezone || elec.timezone;
    const nextNotifDate = notificationDate !== undefined ? notificationDate : elec.notification_date;
    const nextSource = sourceReference || elec.source_reference;
    const nextVerif = verificationState || elec.verification_state;
    const nextMaxSel = maxSelections ? Math.max(1, Number(maxSelections)) : elec.max_selections;

    db.prepare(`
      UPDATE elections
      SET start_date = ?, end_date = ?, timezone = ?, notification_date = ?,
          source_reference = ?, verification_state = ?, max_selections = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStart,
      nextEnd,
      nextTz,
      nextNotifDate,
      nextSource,
      nextVerif,
      nextMaxSel,
      new Date().toISOString(),
      elec.id
    );

    addAuditLog(
      'ELECTION_SCHEDULE_UPDATED',
      req.auth!.voter.epic_number,
      `Updated election ${elec.id} schedule/metadata (window: ${nextStart} to ${nextEnd}, verified=${nextVerif})`
    );

    const eligibleVoters = db
      .prepare('SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0')
      .all('verified') as Record<string, any>[];
    for (const v of eligibleVoters) {
      const sameConst =
        (elec.constituency_id && v.constituency_id === elec.constituency_id) ||
        normalizeConstituencyName(v.constituency) === normalizeConstituencyName(elec.constituency);
      if (!sameConst) continue;
      if (v.mobile_verified && v.sms_notifications_enabled) {
        await sendRealSms({
          voterId: v.id,
          toMobile: v.mobile,
          body: `ElectraChain Update: Schedule updated for "${elec.title}". New window: ${new Date(nextStart).toLocaleString()} to ${new Date(nextEnd).toLocaleString()} (${nextTz}).`,
          triggerType: 'schedule_changed',
          safeSummary: `Schedule update SMS for ${elec.id}`,
          allowRetry: true
        });
      }
      if (v.email_verified && v.email_notifications_enabled) {
        await sendRealEmail({
          voterId: v.id,
          toEmail: v.email,
          subject: `ElectraChain Schedule Update: ${elec.title}`,
          text: `Election: ${elec.title}\nConstituency: ${elec.constituency}\nUpdated Window: ${nextStart} to ${nextEnd} (${nextTz})\nSource Reference: ${nextSource}`,
          triggerType: 'schedule_changed',
          safeSummary: `Schedule update email for ${elec.id}`,
          allowRetry: true
        });
      }
    }

    const updated = db.prepare('SELECT * FROM elections WHERE id = ?').get(elec.id) as Record<string, any>;
    res.json({ success: true, election: formatElectionRow(updated) });
  });

  router.patch('/admin/elections/:id/status', requireElectionOrSysAdmin, async (req, res) => {
    const { status, resultsPublished, verificationState } = req.body || {};
    const elec = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!elec) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }

    const nextStatus = status || elec.status;
    const nextPub = resultsPublished !== undefined ? (resultsPublished ? 1 : 0) : elec.results_published;
    const nextVerif = verificationState || elec.verification_state;

    db.prepare('UPDATE elections SET status = ?, results_published = ?, verification_state = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      nextPub,
      nextVerif,
      new Date().toISOString(),
      elec.id
    );

    addAuditLog(
      resultsPublished ? 'RESULTS_PUBLISHED' : 'ELECTION_STATUS_UPDATED',
      req.auth!.voter.epic_number,
      `Election ${elec.id} status=${nextStatus}, verification=${nextVerif}, resultsPublished=${Boolean(nextPub)}`
    );

    if (nextStatus === 'cancelled' && elec.status !== 'cancelled') {
      const eligibleVoters = db
        .prepare('SELECT * FROM voters WHERE verification_status = ? AND is_demo_account = 0')
        .all('verified') as Record<string, any>[];
      for (const v of eligibleVoters) {
        const sameConst =
          (elec.constituency_id && v.constituency_id === elec.constituency_id) ||
          normalizeConstituencyName(v.constituency) === normalizeConstituencyName(elec.constituency);
        if (!sameConst) continue;
        if (v.mobile_verified && v.sms_notifications_enabled) {
          await sendRealSms({
            voterId: v.id,
            toMobile: v.mobile,
            body: `ElectraChain Notice: Election "${elec.title}" (${elec.constituency}) has been CANCELLED.`,
            triggerType: 'schedule_changed',
            safeSummary: `Cancellation notice SMS for ${elec.id}`,
            allowRetry: true
          });
        }
        if (v.email_verified && v.email_notifications_enabled) {
          await sendRealEmail({
            voterId: v.id,
            toEmail: v.email,
            subject: `ElectraChain Election Cancelled: ${elec.title}`,
            text: `Notice: The scheduled election "${elec.title}" for ${elec.constituency} has been marked CANCELLED by an authorized election administrator.`,
            triggerType: 'schedule_changed',
            safeSummary: `Cancellation notice email for ${elec.id}`,
            allowRetry: true
          });
        }
      }
    }

    const updated = db.prepare('SELECT * FROM elections WHERE id = ?').get(elec.id) as Record<string, any>;
    res.json({ success: true, election: formatElectionRow(updated) });
  });

  router.post('/admin/elections/:id/candidates', requireElectionOrSysAdmin, (req, res) => {
    const elec = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!elec) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }
    const { name, party, symbol, symbolIcon, age, education, manifesto, developmentPlans, approvalStatus } = req.body || {};
    if (!name || !party || !symbol) {
      res.status(400).json({ success: false, message: 'Candidate name, party, and election symbol are required.' });
      return;
    }
    const candidates = JSON.parse(elec.candidates_json || '[]') as Array<Record<string, any>>;
    const newCand = {
      id: `cand-${Date.now()}-${crypto.randomInt(100, 999)}`,
      electionId: elec.id,
      constituencyId: elec.constituency_id || undefined,
      name: String(name).trim(),
      party: String(party).trim(),
      symbol: String(symbol).trim(),
      symbolIcon: String(symbolIcon || '🗳️'),
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
      age: Number(age || 40),
      education: String(education || 'Public Administration'),
      manifesto: Array.isArray(manifesto) ? manifesto : [String(manifesto || 'Transparent civic governance')],
      developmentPlans: String(developmentPlans || 'Constituency infrastructure & civic service improvements.'),
      color: '#3B82F6',
      approvalStatus: approvalStatus && ['approved', 'pending', 'rejected'].includes(approvalStatus) ? approvalStatus : 'pending'
    };
    candidates.push(newCand);
    db.prepare('UPDATE elections SET candidates_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(candidates),
      new Date().toISOString(),
      elec.id
    );
    addAuditLog('CANDIDATE_ADDED', req.auth!.voter.epic_number, `Candidate "${newCand.name}" added to ${elec.id} (status: ${newCand.approvalStatus})`);
    const updated = db.prepare('SELECT * FROM elections WHERE id = ?').get(elec.id) as Record<string, any>;
    res.status(201).json({ success: true, candidate: newCand, election: formatElectionRow(updated) });
  });

  router.patch('/admin/elections/:id/candidates/:candidateId', requireElectionOrSysAdmin, (req, res) => {
    const elec = db.prepare('SELECT * FROM elections WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!elec) {
      res.status(404).json({ success: false, message: 'Election not found.' });
      return;
    }
    const { approvalStatus } = req.body || {};
    if (!['approved', 'pending', 'rejected'].includes(approvalStatus)) {
      res.status(400).json({ success: false, message: 'Approval status must be approved, pending, or rejected.' });
      return;
    }
    const candidates = JSON.parse(elec.candidates_json || '[]') as Array<Record<string, any>>;
    const idx = candidates.findIndex(c => c.id === req.params.candidateId);
    if (idx === -1) {
      res.status(404).json({ success: false, message: 'Candidate not found in election.' });
      return;
    }
    candidates[idx].approvalStatus = approvalStatus;
    db.prepare('UPDATE elections SET candidates_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(candidates),
      new Date().toISOString(),
      elec.id
    );
    addAuditLog('CANDIDATE_APPROVAL_UPDATED', req.auth!.voter.epic_number, `Candidate ${candidates[idx].name} in ${elec.id} marked ${approvalStatus.toUpperCase()}`);
    const updated = db.prepare('SELECT * FROM elections WHERE id = ?').get(elec.id) as Record<string, any>;
    res.json({ success: true, election: formatElectionRow(updated) });
  });
}
