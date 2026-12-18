import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db.ts';
import { addAuditLog, requireElectionOrSysAdmin } from './helpers.ts';

function buildFullCandidateRecord(profileRow: Record<string, any>) {
  const historyRows = db
    .prepare(
      `SELECT * FROM candidate_election_history WHERE candidate_id = ? ORDER BY election_year DESC`
    )
    .all(profileRow.id) as Record<string, any>[];

  const projectRows = db
    .prepare(
      `SELECT * FROM candidate_projects WHERE candidate_id = ? ORDER BY category ASC, id ASC`
    )
    .all(profileRow.id) as Record<string, any>[];

  const promiseRows = db
    .prepare(
      `SELECT * FROM candidate_promises WHERE candidate_id = ? ORDER BY election_year DESC`
    )
    .all(profileRow.id) as Record<string, any>[];

  const attendanceRow = db
    .prepare(`SELECT * FROM candidate_attendance_records WHERE candidate_id = ?`)
    .get(profileRow.id) as Record<string, any> | undefined;

  const sourceRows = db
    .prepare(`SELECT * FROM candidate_sources WHERE candidate_id = ? ORDER BY id ASC`)
    .all(profileRow.id) as Record<string, any>[];

  const mapProject = (p: Record<string, any>) => ({
    id: p.id,
    category: p.category,
    projectName: p.project_name,
    description: p.description,
    location: p.location,
    startDate: p.start_date || 'Data Not Available',
    completionDate: p.completion_date || 'Data Not Available',
    status: p.status || 'Data Not Available',
    sourceName: p.source_name,
    sourceUrl: p.source_url,
    verificationDate: p.verification_date
  });

  return {
    id: profileRow.id,
    name: profileRow.name,
    photoUrl: profileRow.photo_url || null,
    partyName: profileRow.party_name,
    partySymbol: profileRow.party_symbol,
    partySymbolIcon: profileRow.party_symbol_icon || '🏛️',
    state: profileRow.state,
    constituency: profileRow.constituency,
    electionType: profileRow.election_type,
    previousElectionsContested:
      profileRow.previous_elections_contested === null || profileRow.previous_elections_contested === undefined
        ? null
        : Number(profileRow.previous_elections_contested),
    previousElectionsWon:
      profileRow.previous_elections_won === null || profileRow.previous_elections_won === undefined
        ? null
        : Number(profileRow.previous_elections_won),
    previousElectionsLost:
      profileRow.previous_elections_lost === null || profileRow.previous_elections_lost === undefined
        ? null
        : Number(profileRow.previous_elections_lost),
    politicalExperience: profileRow.political_experience || 'Data Not Available',
    educationalQualifications: profileRow.educational_qualifications || 'Data Not Available',
    criminalCasesSummary: profileRow.criminal_cases_summary || 'Data Not Available',
    declaredAssets: profileRow.declared_assets || 'Data Not Available',
    declaredLiabilities: profileRow.declared_liabilities || 'Data Not Available',
    verificationDate: profileRow.verification_date,
    isDemoData: Boolean(profileRow.is_demo_data),
    attendance: attendanceRow
      ? {
          houseName: attendanceRow.house_name,
          termLabel: attendanceRow.term_label,
          attendancePercent:
            attendanceRow.attendance_percent === null || attendanceRow.attendance_percent === undefined
              ? null
              : Number(attendanceRow.attendance_percent),
          debatesParticipated:
            attendanceRow.debates_participated === null || attendanceRow.debates_participated === undefined
              ? null
              : Number(attendanceRow.debates_participated),
          questionsRaised:
            attendanceRow.questions_raised === null || attendanceRow.questions_raised === undefined
              ? null
              : Number(attendanceRow.questions_raised),
          privateMemberBills:
            attendanceRow.private_member_bills === null || attendanceRow.private_member_bills === undefined
              ? null
              : Number(attendanceRow.private_member_bills),
          committeeParticipation: attendanceRow.committee_participation || 'Data Not Available',
          note: attendanceRow.note || undefined,
          sourceName: attendanceRow.source_name,
          sourceUrl: attendanceRow.source_url,
          verificationDate: attendanceRow.verification_date
        }
      : null,
    electionHistory: historyRows.map(h => ({
      id: h.id,
      electionYear: h.election_year,
      electionType: h.election_type,
      constituency: h.constituency,
      state: h.state,
      partyName: h.party_name,
      votesReceived: h.votes_received === null || h.votes_received === undefined ? null : Number(h.votes_received),
      outcome: h.outcome,
      opponentDetails: h.opponent_details || 'Data Not Available',
      marginVotes: h.margin_votes === null || h.margin_votes === undefined ? null : Number(h.margin_votes),
      sourceName: h.source_name,
      sourceUrl: h.source_url,
      verificationDate: h.verification_date
    })),
    developmentProjects: projectRows.filter(p => p.category === 'development_project').map(mapProject),
    publicWelfareWork: projectRows.filter(p => p.category === 'public_welfare').map(mapProject),
    previousPromises: promiseRows.map(p => ({
      id: p.id,
      electionYear: p.election_year,
      promiseText: p.promise_text,
      completionStatus: p.completion_status || 'Data Not Available',
      evidenceNote: p.evidence_note || 'Data Not Available',
      sourceName: p.source_name,
      sourceUrl: p.source_url,
      verificationDate: p.verification_date
    })),
    sources: sourceRows.map(s => ({
      sourceName: s.source_name,
      sourceUrl: s.source_url,
      recordScope: s.record_scope,
      lastVerifiedDate: s.last_verified_date
    }))
  };
}

export function registerCandidateHistoryRoutes(router: express.Router) {
  // Public neutral search, filter & listing (strictly alphabetical/non-ranked)
  router.get('/candidates/history', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const state = String(req.query.state || '').trim();
    const constituency = String(req.query.constituency || '').trim();
    const party = String(req.query.party || '').trim();
    const electionType = String(req.query.electionType || '').trim();
    const includeDemo = String(req.query.includeDemo || 'all').trim();
    const sort = String(req.query.sort || 'name_asc').trim();

    const conditions: string[] = [];
    const params: any[] = [];

    if (q) {
      conditions.push(
        '(LOWER(name) LIKE ? OR LOWER(constituency) LIKE ? OR LOWER(party_name) LIKE ? OR LOWER(state) LIKE ?)'
      );
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (state) {
      conditions.push('LOWER(state) = LOWER(?)');
      params.push(state);
    }
    if (constituency) {
      conditions.push('LOWER(constituency) = LOWER(?)');
      params.push(constituency);
    }
    if (party) {
      conditions.push('LOWER(party_name) = LOWER(?)');
      params.push(party);
    }
    if (electionType) {
      conditions.push('LOWER(election_type) = LOWER(?)');
      params.push(electionType);
    }
    if (includeDemo === 'verified_only') {
      conditions.push('is_demo_data = 0');
    } else if (includeDemo === 'demo_only') {
      conditions.push('is_demo_data = 1');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderClause =
      sort === 'name_desc'
        ? 'ORDER BY is_demo_data ASC, name DESC'
        : sort === 'constituency_asc'
          ? 'ORDER BY is_demo_data ASC, constituency ASC, name ASC'
          : 'ORDER BY is_demo_data ASC, name ASC';

    const rows = db
      .prepare(`SELECT * FROM candidate_profiles ${whereClause} ${orderClause}`)
      .all(...params) as Record<string, any>[];

    const allMetaRows = db
      .prepare('SELECT state, constituency, party_name, election_type FROM candidate_profiles')
      .all() as Record<string, any>[];

    const uniqueSorted = (vals: string[]) => Array.from(new Set(vals.filter(Boolean))).sort((a, b) => a.localeCompare(b));

    res.json({
      success: true,
      neutralityNotice:
        'ElectraChain maintains strict political neutrality. Candidates are ordered neutrally with factual public records and never ranked or recommended.',
      candidates: rows.map(buildFullCandidateRecord),
      filters: {
        states: uniqueSorted(allMetaRows.map(r => r.state)),
        constituencies: uniqueSorted(allMetaRows.map(r => r.constituency)),
        parties: uniqueSorted(allMetaRows.map(r => r.party_name)),
        electionTypes: uniqueSorted(allMetaRows.map(r => r.election_type))
      }
    });
  });

  router.get('/candidates/history/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;
    if (!row) {
      res.status(404).json({ success: false, message: 'Candidate history profile not found.' });
      return;
    }
    res.json({
      success: true,
      candidate: buildFullCandidateRecord(row)
    });
  });

  router.post('/admin/candidate-history', requireElectionOrSysAdmin, (req, res) => {
    const {
      name,
      photoUrl,
      partyName,
      partySymbol,
      partySymbolIcon,
      state,
      constituency,
      electionType,
      politicalExperience,
      educationalQualifications,
      criminalCasesSummary,
      declaredAssets,
      declaredLiabilities,
      sourceName,
      sourceUrl,
      isDemoData
    } = req.body || {};

    if (!name || !partyName || !state || !constituency || !sourceName || !sourceUrl) {
      res.status(400).json({
        success: false,
        message: 'Name, party, state, constituency, official source name, and source URL are required.'
      });
      return;
    }

    const id = `pub-${crypto.randomUUID().slice(0, 8)}`;
    const verifiedDate = new Date().toISOString().slice(0, 10);

    db.prepare(`
      INSERT INTO candidate_profiles (
        id, name, photo_url, party_name, party_symbol, party_symbol_icon,
        state, constituency, election_type, political_experience, educational_qualifications,
        criminal_cases_summary, declared_assets, declared_liabilities, verification_date, is_demo_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      String(name).trim(),
      photoUrl ? String(photoUrl).trim() : null,
      String(partyName).trim(),
      String(partySymbol || 'Data Not Available').trim(),
      String(partySymbolIcon || '🏛️'),
      String(state).trim(),
      String(constituency).trim(),
      String(electionType || 'Lok Sabha Elections (General Elections)').trim(),
      String(politicalExperience || 'Data Not Available').trim(),
      String(educationalQualifications || 'Data Not Available').trim(),
      String(criminalCasesSummary || 'Data Not Available').trim(),
      String(declaredAssets || 'Data Not Available').trim(),
      String(declaredLiabilities || 'Data Not Available').trim(),
      verifiedDate,
      isDemoData ? 1 : 0
    );

    db.prepare(`
      INSERT INTO candidate_sources (id, candidate_id, source_name, source_url, record_scope, last_verified_date)
      VALUES (?, ?, ?, ?, 'Primary Profile Record', ?)
    `).run(`src-${crypto.randomUUID().slice(0, 8)}`, id, String(sourceName).trim(), String(sourceUrl).trim(), verifiedDate);

    addAuditLog('CANDIDATE_HISTORY_ADDED', req.auth!.voter.epic_number, `Added factual candidate profile "${name}" (${constituency}, ${state}) verified from ${sourceName}`);
    const created = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(id) as Record<string, any>;
    res.status(201).json({ success: true, candidate: buildFullCandidateRecord(created) });
  });

  router.post('/admin/candidate-history/:id/projects', requireElectionOrSysAdmin, (req, res) => {
    const profile = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!profile) {
      res.status(404).json({ success: false, message: 'Candidate profile not found.' });
      return;
    }

    const { category, projectName, description, location, startDate, completionDate, status, sourceName, sourceUrl } = req.body || {};
    const validStatuses = ['Completed', 'In Progress', 'Pending', 'Delayed', 'Data Not Available'];
    const safeStatus = validStatuses.includes(status) ? status : 'Data Not Available';
    if (!projectName || !description || !location || !sourceName || !sourceUrl) {
      res.status(400).json({ success: false, message: 'Project name, description, location, source name, and source URL are required.' });
      return;
    }

    const verifiedDate = new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO candidate_projects (
        id, candidate_id, category, project_name, description, location,
        start_date, completion_date, status, source_name, source_url, verification_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `proj-${crypto.randomUUID().slice(0, 8)}`,
      profile.id,
      category === 'public_welfare' ? 'public_welfare' : 'development_project',
      String(projectName).trim(),
      String(description).trim(),
      String(location).trim(),
      String(startDate || 'Data Not Available').trim(),
      String(completionDate || 'Data Not Available').trim(),
      safeStatus,
      String(sourceName).trim(),
      String(sourceUrl).trim(),
      verifiedDate
    );

    const updated = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(profile.id) as Record<string, any>;
    res.status(201).json({ success: true, candidate: buildFullCandidateRecord(updated) });
  });

  router.post('/admin/candidate-history/:id/promises', requireElectionOrSysAdmin, (req, res) => {
    const profile = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(req.params.id) as Record<string, any> | undefined;
    if (!profile) {
      res.status(404).json({ success: false, message: 'Candidate profile not found.' });
      return;
    }

    const { electionYear, promiseText, completionStatus, evidenceNote, sourceName, sourceUrl } = req.body || {};
    const validStatuses = ['Completed', 'Partially Completed', 'Not Completed', 'In Progress', 'Verification Pending', 'Data Not Available'];
    const safeStatus = validStatuses.includes(completionStatus) ? completionStatus : 'Data Not Available';
    if (!promiseText || !sourceName || !sourceUrl) {
      res.status(400).json({ success: false, message: 'Promise text, source name, and source URL are required.' });
      return;
    }

    const verifiedDate = new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO candidate_promises (
        id, candidate_id, election_year, promise_text, completion_status, evidence_note,
        source_name, source_url, verification_date
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `prom-${crypto.randomUUID().slice(0, 8)}`,
      profile.id,
      String(electionYear || 'Data Not Available').trim(),
      String(promiseText).trim(),
      safeStatus,
      String(evidenceNote || 'Data Not Available').trim(),
      String(sourceName).trim(),
      String(sourceUrl).trim(),
      verifiedDate
    );

    const updated = db.prepare('SELECT * FROM candidate_profiles WHERE id = ?').get(profile.id) as Record<string, any>;
    res.status(201).json({ success: true, candidate: buildFullCandidateRecord(updated) });
  });
}

