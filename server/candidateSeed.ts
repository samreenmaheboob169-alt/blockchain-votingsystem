import type { DatabaseSync } from 'node:sqlite';

const VERIFIED_DATE = '2026-12-18';

export function seedCandidateHistoryTables(db: DatabaseSync) {
  const existingCount = db.prepare('SELECT COUNT(*) as c FROM candidate_profiles').get() as { c: number };
  if (existingCount.c > 0) return;

  const insertParty = db.prepare(`
    INSERT OR IGNORE INTO political_parties (id, name, short_name, symbol, symbol_icon, official_website)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const parties = [
    ['party-ncpsp', 'Nationalist Congress Party – Sharadchandra Pawar', 'NCP-SP', 'Man Blowing Turha', '🎺', 'https://results.eci.gov.in/'],
    ['party-inc', 'Indian National Congress', 'INC', 'Hand', '✋', 'https://www.inc.in/'],
    ['party-bjp', 'Bharatiya Janata Party', 'BJP', 'Lotus', '🪷', 'https://www.bjp.org/'],
    ['party-dmk', 'Dravida Munnetra Kazhagam', 'DMK', 'Rising Sun', '🌅', 'https://results.eci.gov.in/'],
    ['party-ncp', 'Nationalist Congress Party', 'NCP', 'Clock', '🕰️', 'https://results.eci.gov.in/'],
    ['party-aiadmk', 'All India Anna Dravida Munnetra Kazhagam', 'AIADMK', 'Two Leaves', '🌿', 'https://results.eci.gov.in/'],
    ['party-demo-pa', 'Progressive Alliance (PA)', 'PA', 'Torch of Wisdom', '🔥', 'https://results.eci.gov.in/'],
    ['party-demo-ndf', 'National Democratic Front (NDF)', 'NDF', 'Rising Sun', '🌅', 'https://results.eci.gov.in/'],
    ['party-demo-epm', 'Ecological People’s Movement (EPM)', 'EPM', 'Green Banyan Tree', '🌳', 'https://results.eci.gov.in/'],
    ['party-demo-saf', 'Student Action Forum', 'SAF', 'Open Book', '📖', 'https://results.eci.gov.in/'],
    ['party-demo-cvu', 'Campus Voice United', 'CVU', 'Megaphone', '📢', 'https://results.eci.gov.in/']
  ];
  for (const p of parties) insertParty.run(...p);

  const insertProfile = db.prepare(`
    INSERT OR IGNORE INTO candidate_profiles (
      id, name, photo_url, party_id, party_name, party_symbol, party_symbol_icon,
      state, constituency, election_type, previous_elections_contested, previous_elections_won,
      previous_elections_lost, political_experience, educational_qualifications,
      criminal_cases_summary, declared_assets, declared_liabilities, verification_date, is_demo_data
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO candidate_election_history (
      id, candidate_id, election_year, election_type, constituency, state,
      party_name, votes_received, outcome, opponent_details, margin_votes,
      source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAttendance = db.prepare(`
    INSERT OR REPLACE INTO candidate_attendance_records (
      candidate_id, house_name, term_label, attendance_percent, debates_participated,
      questions_raised, private_member_bills, committee_participation, note,
      source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertProject = db.prepare(`
    INSERT INTO candidate_projects (
      id, candidate_id, category, project_name, description, location,
      start_date, completion_date, status, source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPromise = db.prepare(`
    INSERT INTO candidate_promises (
      id, candidate_id, election_year, promise_text, completion_status,
      evidence_note, source_name, source_url, verification_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSource = db.prepare(`
    INSERT INTO candidate_sources (id, candidate_id, source_name, source_url, record_scope, last_verified_date)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  // Alphabetical real public reference profiles verified via PRS India, MyNeta (ADR), & ECI 2019/2024 records
  // All unavailable fields strictly say "Data Not Available".
  insertProfile.run(
    'pub-kanimozhi',
    'Kanimozhi Karunanidhi',
    null,
    'party-dmk',
    'Dravida Munnetra Kazhagam (DMK)',
    'Rising Sun',
    '🌅',
    'Tamil Nadu',
    'Thoothukkudi',
    'Lok Sabha Elections (General Elections)',
    2,
    2,
    0,
    'Member of Parliament (17th & 18th Lok Sabha from Thoothukkudi, 2019–present)',
    'Graduate',
    '2 declared cases (MyNeta 2024 Lok Sabha Affidavit)',
    'Rs 60+ Crore (MyNeta 2024 Affidavit Summary)',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-kanimozhi-2024',
    'pub-kanimozhi',
    '2024',
    'Lok Sabha General Election',
    'Thoothukkudi',
    'Tamil Nadu',
    'DMK',
    540729,
    'Won',
    'Runner-up: R. Sivasamy Velumani (AIADMK — 1,47,991 votes)',
    392738,
    'Election Commission of India / MyNeta 2024',
    'https://www.myneta.info/LokSabha2024/',
    VERIFIED_DATE
  );
  insertHistory.run(
    'hist-kanimozhi-2019',
    'pub-kanimozhi',
    '2019',
    'Lok Sabha General Election',
    'Thoothukkudi',
    'Tamil Nadu',
    'DMK',
    563143,
    'Won',
    'Runner-up: Dr. Tamilisai Soundararajan (BJP — 2,14,497 / 2,15,934 votes)',
    347209,
    'Election Commission of India Statistical Reports',
    'https://www.eci.gov.in/statistical-report/statistical-reports',
    VERIFIED_DATE
  );
  insertAttendance.run(
    'pub-kanimozhi',
    'Lok Sabha',
    '18th Lok Sabha (PRS MPTrack)',
    71,
    30,
    107,
    3,
    'Data Not Available',
    'Attendance and participation figures compiled from PRS Legislative Research MPTrack.',
    'PRS Legislative Research (MPTrack)',
    'https://prsindia.org/mptrack/18-lok-sabha',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-gadkari',
    'Nitin Jairam Gadkari',
    null,
    'party-bjp',
    'Bharatiya Janata Party (BJP)',
    'Lotus',
    '🪷',
    'Maharashtra',
    'Nagpur',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    'Member of Parliament (Nagpur, Lok Sabha) & Union Cabinet Minister (verified via ECI/PRS)',
    'Doctorate (LL.B., B.Com.)',
    '10 declared cases (MyNeta 2024 Lok Sabha Affidavit)',
    'Rs 28+ Crore (MyNeta 2024 Affidavit Summary)',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-gadkari-2024',
    'pub-gadkari',
    '2024',
    'Lok Sabha General Election',
    'Nagpur',
    'Maharashtra',
    'BJP',
    655027,
    'Won',
    'Runner-up: Vikas Thakre (INC — 5,17,424 votes)',
    137603,
    'Election Commission of India / MyNeta 2024',
    'https://www.myneta.info/LokSabha2024/',
    VERIFIED_DATE
  );
  insertHistory.run(
    'hist-gadkari-2019',
    'pub-gadkari',
    '2019',
    'Lok Sabha General Election',
    'Nagpur',
    'Maharashtra',
    'BJP',
    660221,
    'Won',
    'Runner-up: Nana Patole (INC — 4,44,212 votes)',
    216009,
    'Election Commission of India Statistical Reports',
    'https://www.eci.gov.in/statistical-report/statistical-reports',
    VERIFIED_DATE
  );
  insertAttendance.run(
    'pub-gadkari',
    'Lok Sabha',
    '18th Lok Sabha (PRS MPTrack)',
    null,
    null,
    null,
    null,
    'Data Not Available',
    'Union Ministers are exempt from parliamentary attendance signing and question tally on PRS MPTrack.',
    'PRS Legislative Research (MPTrack)',
    'https://prsindia.org/mptrack/18-lok-sabha',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-velumani',
    'R. Sivasamy Velumani',
    null,
    'party-aiadmk',
    'All India Anna Dravida Munnetra Kazhagam (AIADMK)',
    'Two Leaves',
    '🌿',
    'Tamil Nadu',
    'Thoothukkudi',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-velumani-2024',
    'pub-velumani',
    '2024',
    'Lok Sabha General Election',
    'Thoothukkudi',
    'Tamil Nadu',
    'AIADMK',
    147991,
    'Lost',
    'Winner: Kanimozhi Karunanidhi (DMK — 5,40,729 votes)',
    null,
    'Election Commission of India Results',
    'https://results.eci.gov.in/',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-rajeev',
    'Rajeev Chandrasekhar',
    null,
    'party-bjp',
    'Bharatiya Janata Party (BJP)',
    'Lotus',
    '🪷',
    'Kerala',
    'Thiruvananthapuram',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    '2024 Lok Sabha Contender from Thiruvananthapuram (verified ECI result)',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-rajeev-2024',
    'pub-rajeev',
    '2024',
    'Lok Sabha General Election',
    'Thiruvananthapuram',
    'Kerala',
    'BJP',
    342078,
    'Lost',
    'Winner: Shashi Tharoor (INC — 3,58,155 votes)',
    null,
    'Election Commission of India Results',
    'https://results.eci.gov.in/',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-tharoor',
    'Shashi Tharoor',
    null,
    'party-inc',
    'Indian National Congress (INC)',
    'Hand',
    '✋',
    'Kerala',
    'Thiruvananthapuram',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    'Member of Parliament (Thiruvananthapuram, Lok Sabha; verified 2019 & 2024 terms)',
    'Doctorate (Ph.D.)',
    '12 declared cases (MyNeta 2024 Lok Sabha Affidavit)',
    'Rs 56+ Crore (MyNeta 2024 Affidavit Summary)',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-tharoor-2024',
    'pub-tharoor',
    '2024',
    'Lok Sabha General Election',
    'Thiruvananthapuram',
    'Kerala',
    'INC',
    358155,
    'Won',
    'Runner-up: Rajeev Chandrasekhar (BJP — 3,42,078 votes)',
    16077,
    'Election Commission of India / MyNeta 2024',
    'https://www.myneta.info/LokSabha2024/',
    VERIFIED_DATE
  );
  insertHistory.run(
    'hist-tharoor-2019',
    'pub-tharoor',
    '2019',
    'Lok Sabha General Election',
    'Thiruvananthapuram',
    'Kerala',
    'INC',
    414057,
    'Won',
    'Runner-up: Kummanam Rajasekharan (BJP — 3,16,142 votes)',
    97915,
    'Election Commission of India Statistical Reports',
    'https://www.eci.gov.in/statistical-report/statistical-reports',
    VERIFIED_DATE
  );
  insertAttendance.run(
    'pub-tharoor',
    'Lok Sabha',
    '18th Lok Sabha (PRS MPTrack)',
    89,
    37,
    138,
    6,
    'Data Not Available',
    'Attendance and participation figures compiled from PRS Legislative Research MPTrack.',
    'PRS Legislative Research (MPTrack)',
    'https://prsindia.org/mptrack/18-lok-sabha',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-sunetra',
    'Sunetra Ajitdada Pawar',
    null,
    'party-ncp',
    'Nationalist Congress Party (NCP)',
    'Clock',
    '🕰️',
    'Maharashtra',
    'Baramati',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    '2024 Lok Sabha Contender from Baramati (verified ECI result)',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-sunetra-2024',
    'pub-sunetra',
    '2024',
    'Lok Sabha General Election',
    'Baramati',
    'Maharashtra',
    'NCP',
    573979,
    'Lost',
    'Winner: Supriya Sule (NCP-SP — 7,32,312 votes)',
    null,
    'Election Commission of India Results',
    'https://results.eci.gov.in/',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-sule',
    'Supriya Sule',
    null,
    'party-ncpsp',
    'Nationalist Congress Party – Sharadchandra Pawar (NCP-SP)',
    'Man Blowing Turha',
    '🎺',
    'Maharashtra',
    'Baramati',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    'Member of Parliament (Baramati, Lok Sabha; verified 2019 & 2024 terms)',
    'Graduate (B.Sc., Jayhind College, Mumbai University, 1992)',
    '0 declared cases (MyNeta 2024 Lok Sabha Affidavit)',
    'Rs 166+ Crore (MyNeta 2024 Affidavit Summary)',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-sule-2024',
    'pub-sule',
    '2024',
    'Lok Sabha General Election',
    'Baramati',
    'Maharashtra',
    'NCP-SP',
    732312,
    'Won',
    'Runner-up: Sunetra Ajitdada Pawar (NCP — 5,73,979 votes)',
    158333,
    'Election Commission of India / MyNeta 2024',
    'https://www.myneta.info/LokSabha2024/',
    VERIFIED_DATE
  );
  insertHistory.run(
    'hist-sule-2019',
    'pub-sule',
    '2019',
    'Lok Sabha General Election',
    'Baramati',
    'Maharashtra',
    'NCP',
    686714,
    'Won',
    'Runner-up: Kanchan Rahul Kool (BJP — 5,30,940 votes)',
    155774,
    'Election Commission of India Statistical Reports',
    'https://www.eci.gov.in/statistical-report/statistical-reports',
    VERIFIED_DATE
  );
  insertAttendance.run(
    'pub-sule',
    'Lok Sabha',
    '18th Lok Sabha (PRS MPTrack)',
    97,
    null,
    null,
    null,
    'Data Not Available',
    'Attendance percentage from PRS Legislative Research MPTrack. Exact question/debate breakdown not included in snapshot (verify directly on PRS MPTrack).',
    'PRS Legislative Research (MPTrack)',
    'https://prsindia.org/mptrack/18-lok-sabha',
    VERIFIED_DATE
  );

  insertProfile.run(
    'pub-thakre',
    'Vikas Thakre',
    null,
    'party-inc',
    'Indian National Congress (INC)',
    'Hand',
    '✋',
    'Maharashtra',
    'Nagpur',
    'Lok Sabha Elections (General Elections)',
    null,
    null,
    null,
    '2024 Lok Sabha Contender from Nagpur (verified ECI result)',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    'Data Not Available',
    VERIFIED_DATE,
    0
  );
  insertHistory.run(
    'hist-thakre-2024',
    'pub-thakre',
    '2024',
    'Lok Sabha General Election',
    'Nagpur',
    'Maharashtra',
    'INC',
    517424,
    'Lost',
    'Winner: Nitin Jairam Gadkari (BJP — 6,55,027 votes)',
    null,
    'Election Commission of India Results',
    'https://results.eci.gov.in/',
    VERIFIED_DATE
  );

  const realIds = [
    'pub-kanimozhi',
    'pub-gadkari',
    'pub-velumani',
    'pub-rajeev',
    'pub-tharoor',
    'pub-sunetra',
    'pub-sule',
    'pub-thakre'
  ];

  // Add official reference sources & explicit "Data Not Available" baseline items where official project/promise registries are unverified
  for (const cid of realIds) {
    insertSource.run(`src-eci-${cid}`, cid, 'Election Commission of India (ECI)', 'https://results.eci.gov.in/', 'Official Election Results', VERIFIED_DATE);
    insertSource.run(`src-myneta-${cid}`, cid, 'MyNeta / ADR India', 'https://www.myneta.info/LokSabha2024/', 'Sworn Affidavits, Education, Assets & Cases', VERIFIED_DATE);
    insertSource.run(`src-prs-${cid}`, cid, 'PRS Legislative Research (MPTrack)', 'https://prsindia.org/mptrack/18-lok-sabha', 'Lok Sabha Attendance & Participation', VERIFIED_DATE);
    insertSource.run(`src-sansad-${cid}`, cid, 'Digital Sansad (Parliament of India)', 'https://sansad.in/ls', 'Official Parliamentary Records', VERIFIED_DATE);
  }

  // Academic Demo Ballot Nominees (explicitly labeled is_demo_data = 1, zero invented official history)
  const demoNominees = [
    {
      id: 'cand-1',
      name: 'Dr. Aruna Sengupta',
      photoUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&auto=format&fit=crop&q=80',
      partyId: 'party-demo-pa',
      partyName: 'Progressive Alliance (PA)',
      symbol: 'Torch of Wisdom',
      icon: '🔥',
      state: 'Maharashtra',
      constituency: 'South Central Parliamentary',
      electionType: 'Lok Sabha Elections (General Elections)',
      education: 'Ph.D. in Public Policy, IIT Delhi alumnus',
      proposedPlan: 'Establish 4 tech-skill incubators, transition 70% of public transit to EV buses within 3 years, and build 15 flood-resilient smart drainage corridors.'
    },
    {
      id: 'cand-2',
      name: 'Rajeshwar "Raj" Singhania',
      photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
      partyId: 'party-demo-ndf',
      partyName: 'National Democratic Front (NDF)',
      symbol: 'Rising Sun',
      icon: '🌅',
      state: 'Maharashtra',
      constituency: 'South Central Parliamentary',
      electionType: 'Lok Sabha Elections (General Elections)',
      education: 'M.S. in Civil Engineering & Infrastructure Economics',
      proposedPlan: 'Accelerate the outer ring corridor expansion, allocate 250 crore INR for rural irrigation automation, and modernize state emergency dispatch.'
    },
    {
      id: 'cand-3',
      name: 'Meenakshi Sundaram',
      photoUrl: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400&auto=format&fit=crop&q=80',
      partyId: 'party-demo-epm',
      partyName: 'Ecological People’s Movement (EPM)',
      symbol: 'Green Banyan Tree',
      icon: '🌳',
      state: 'Maharashtra',
      constituency: 'South Central Parliamentary',
      electionType: 'Lok Sabha Elections (General Elections)',
      education: 'Master of Environmental Science, Former UN Youth Delegate',
      proposedPlan: 'Rejuvenate 12 historic urban lake ecosystems, plant 500,000 indigenous trees with geo-tagging, and convert old landfill sites into botanical parks.'
    }
  ];

  for (const d of demoNominees) {
    insertProfile.run(
      d.id,
      d.name,
      d.photoUrl,
      d.partyId,
      d.partyName,
      d.symbol,
      d.icon,
      d.state,
      d.constituency,
      d.electionType,
      null,
      null,
      null,
      'Academic Demo Nominee (simulated candidate on local ballot)',
      d.education,
      'Data Not Available',
      'Data Not Available',
      'Data Not Available',
      VERIFIED_DATE,
      1
    );
    insertProject.run(
      `proj-${d.id}`,
      d.id,
      'development_project',
      'Proposed Constituency Roadmap (Academic Demo)',
      d.proposedPlan,
      d.constituency,
      'Data Not Available',
      'Data Not Available',
      'Data Not Available',
      'ElectraChain Academic Demo Ballot',
      'https://results.eci.gov.in/',
      VERIFIED_DATE
    );
    insertPromise.run(
      `prom-${d.id}`,
      d.id,
      '2026',
      d.proposedPlan,
      'Data Not Available',
      'Academic demonstration manifesto pledge; no prior official completion audit exists.',
      'ElectraChain Academic Demo Ballot',
      'https://results.eci.gov.in/',
      VERIFIED_DATE
    );
    insertSource.run(
      `src-demo-${d.id}`,
      d.id,
      'ElectraChain Academic Demo Ballot Record',
      'https://results.eci.gov.in/',
      'Demo Candidate Manifesto & Academic Prototype Label',
      VERIFIED_DATE
    );
  }
}

