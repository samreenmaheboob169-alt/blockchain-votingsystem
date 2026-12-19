import type { Gender } from '../types/index.ts';

export interface ParsedVoterCardText {
  isVoterIdCard: boolean;
  epicNumber: string;
  fullName: string;
  dob: string;
  gender: Gender | '';
  state: string;
  district: string;
  constituency: string;
}

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Puducherry', 'Chandigarh'
];

const MONTHS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12'
};

function fixOcrDigitLookalikes(rawTail: string): string {
  return rawTail
    .replace(/[OoQq]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Zz]/g, '2')
    .replace(/B/g, '8');
}

export function extractEpicFromText(raw: string): string {
  const upper = String(raw || '').toUpperCase();
  if (!upper) return '';

  const slashMatch = upper.match(/[A-Z]{2}\s*\/\s*\d{2}\s*\/\s*\d{3}\s*\/\s*\d{6,7}/);
  if (slashMatch) {
    return slashMatch[0].replace(/\s+/g, '');
  }

  // Handle standard ABC1234567, ABC 1234567, or OCR-split ABC 123 4567
  const splitDigitsMatch = upper.matchAll(/\b([A-Z]{2,3})[\s\-:/]*(\d{3,4})\s*(\d{3,4})\b/g);
  for (const m of splitDigitsMatch) {
    const digits = `${m[2]}${m[3]}`;
    if (digits.length >= 7 && digits.length <= 8 && !/^(\d)\1+$/.test(digits)) {
      return `${m[1]}${digits}`;
    }
  }

  // Tolerant OCR lookalike repair when tail has at least 4 real digits
  const fuzzyTokens = upper.matchAll(/\b([A-Z]{3})[\s\-]*([A-Z0-9|]{7})\b/g);
  for (const m of fuzzyTokens) {
    const digitCount = (m[2].match(/\d/g) || []).length;
    if (digitCount < 4) continue;
    const repaired = fixOcrDigitLookalikes(m[2]);
    if (/^\d{7}$/.test(repaired) && !/^(\d)\1+$/.test(repaired)) {
      return `${m[1]}${repaired}`;
    }
  }

  return '';
}

function parseDateToken(snippet: string): string {
  const clean = String(snippet || '');
  const ymd = clean.match(/\b(19\d{2}|20[0-2]\d)\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\b/);
  if (ymd) {
    const y = Number(ymd[1]), m = Number(ymd[2]), d = Number(ymd[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmy = clean.match(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(19\d{2}|20[0-2]\d)\b/);
  if (dmy) {
    const day = Number(dmy[1]), month = Number(dmy[2]), year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const named = clean.match(/\b(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s\-,]+(19\d{2}|20[0-2]\d)\b/);
  if (named) {
    const day = Number(named[1]);
    const month = MONTHS[named[2].toLowerCase()];
    const year = Number(named[3]);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${month}-${String(day).padStart(2, '0')}`;
    }
  }
  return '';
}

export function extractDobFromText(raw: string): string {
  const lines = String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const skipLine = (line: string) => /age\s*as\s*on|\bas\s*on\b|download|issue|printed/i.test(line);

  // Pass 1: Look on explicit DOB / Date of Birth lines and immediately following line
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (skipLine(line)) continue;
    if (/date\s*of\s*birth|\bdob\b|birth/i.test(line)) {
      const sameLine = parseDateToken(line);
      if (sameLine) return sameLine;
      if (lines[i + 1] && !skipLine(lines[i + 1])) {
        const nextLine = parseDateToken(lines[i + 1]);
        if (nextLine) return nextLine;
      }
    }
  }

  // Pass 2: Look for unlabeled birth dates (must be at least 10 years ago so print dates don't bleed in)
  const maxAllowedYear = new Date().getUTCFullYear() - 10;
  for (const line of lines) {
    if (skipLine(line)) continue;
    const parsed = parseDateToken(line);
    if (parsed && Number(parsed.slice(0, 4)) <= maxAllowedYear) {
      return parsed;
    }
  }
  return '';
}

const RELATION_KEYWORD_RE =
  /(?:\b(?:father|fath[eo]r|fatner|husband|husb[ae]nd|mother|moth[eo]r|guardian|relation)['’]?s?\b|\b(?:s\s*\/\s*o|w\s*\/\s*o|d\s*\/\s*o|c\s*\/\s*o)\b|\b(?:son|wife|daughter|care)\s+of\b|पिता|पति|माता)/i;

function cleanExtractedNameCandidate(candidate: string): string {
  return String(candidate || '')
    .replace(/\s+(?:Father|Fath[eo]r|Husband|Husb[ae]nd|Mother|Guardian|Relation|S\s*\/\s*O|W\s*\/\s*O|D\s*\/\s*O|C\s*\/\s*O|Son\s+of|Wife\s+of|Daughter\s+of|Age|Gender|Sex|DOB|Date\s+of\s+Birth|Male|Female).*$/i, '')
    .replace(/[^A-Za-z\s.'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractNameFromText(raw: string): string {
  const lines = String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const relationNames = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (RELATION_KEYWORD_RE.test(line)) {
      const relAfterLabel = line.replace(/^.*?(?:father|fath[eo]r|fatner|husband|husb[ae]nd|mother|moth[eo]r|guardian|relation)['’]?s?(?:\s*n[aeo]r?me)?\s*[:\-;.]*\s*/i, '');
      const relClean = cleanExtractedNameCandidate(relAfterLabel);
      if (relClean.length >= 3 && !/\belector\b/i.test(line)) {
        relationNames.add(relClean.toLowerCase());
      }
      if (/[:\-;.]?\s*$/.test(line) && lines[i + 1]) {
        const nextRelClean = cleanExtractedNameCandidate(lines[i + 1]);
        if (nextRelClean.length >= 3) relationNames.add(nextRelClean.toLowerCase());
      }
    }
  }

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    if (RELATION_KEYWORD_RE.test(line)) {
      const relIdx = line.search(RELATION_KEYWORD_RE);
      const beforeRel = relIdx > 0 ? line.slice(0, relIdx).trim() : '';
      if (/(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|Full\s*N[ae]me|\bN[aeo]r?me)/i.test(beforeRel)) {
        line = beforeRel;
      } else {
        continue;
      }
    }

    if (i > 0 && RELATION_KEYWORD_RE.test(lines[i - 1]) && !/(?:N[aeo]r?me|Elector|Voter)/i.test(line)) {
      continue;
    }

    const colonMatch = line.match(
      /(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|Full\s*N[ae]me|\bN[aeo]r?me)\s*[:\-;.]+\s*([A-Za-z][A-Za-z\s.'-]{2,48})/i
    );
    if (colonMatch && colonMatch[1]) {
      const cleaned = cleanExtractedNameCandidate(colonMatch[1]);
      if (cleaned.length >= 3 && !relationNames.has(cleaned.toLowerCase())) return cleaned;
    }

    const spaceMatch = line.match(
      /(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|\/\s*N[aeo]r?me)\s+([A-Za-z][A-Za-z\s.'-]{2,48})/i
    ) || line.match(/\bName\s{2,}([A-Za-z][A-Za-z\s.'-]{2,48})/i)
      || line.match(/\bName\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){1,3})/);
    if (spaceMatch && spaceMatch[1]) {
      const cleaned = cleanExtractedNameCandidate(spaceMatch[1]);
      if (cleaned.length >= 3 && !relationNames.has(cleaned.toLowerCase())) return cleaned;
    }

    if (/(?:Elector'?s?\s*N[ae]me|Voter'?s?\s*N[ae]me|\/\s*N[aeo]r?me|\bName)\s*[:\-;.]?\s*$/i.test(line) && lines[i + 1]) {
      if (!RELATION_KEYWORD_RE.test(lines[i + 1])) {
        const nextCand = cleanExtractedNameCandidate(lines[i + 1]);
        if (
          nextCand.length >= 3 &&
          !relationNames.has(nextCand.toLowerCase()) &&
          !/^(?:male|female|dob|date|gender|sex|father|husband|mother|epic)$/i.test(nextCand)
        ) {
          return nextCand;
        }
      }
    }
  }
  return '';
}

export function extractGenderFromText(raw: string): Gender | '' {
  const lines = String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const text = lines.join('\n');
  const lower = text.toLowerCase();

  if (/\bthird\s*gender\b|\btransgender\b/.test(lower)) return 'Other';
  if (/\bfema[l1i]e\b|(?:sex|gender)\s*[:\-;\/]\s*f\b|\bmahila\b/i.test(text)) return 'Female';
  if (/\bma[l1i]e\b|(?:sex|gender)\s*[:\-;\/]\s*m\b|\bpurush\b/i.test(text)) return 'Male';

  // Handle multiline "Gender :" followed by "Female" / "Male" / "F" / "M"
  for (let i = 0; i < lines.length - 1; i++) {
    if (/\b(?:gender|sex)\b/i.test(lines[i])) {
      const next = lines[i + 1].trim().toLowerCase();
      if (/^f(?:ema[l1i]e)?\b/.test(next)) return 'Female';
      if (/^m(?:a[l1i]e)?\b/.test(next)) return 'Male';
      if (/^other|^third/.test(next)) return 'Other';
    }
  }
  return '';
}

function extractConstituencyOrState(raw: string): { state: string; district: string; constituency: string } {
  let state = '';
  let district = '';
  let constituency = '';
  const text = String(raw || '');
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    const cMatch = line.match(/(?:Assembly|Parliamentary)?\s*Constituency(?:\s*No\.?\s*(?:and|&)?\s*Name)?\s*[:\-]\s*(.+)/i);
    if (cMatch && cMatch[1] && !constituency) {
      constituency = cMatch[1].trim().replace(/^\d+\s*[-\s]+/, '').slice(0, 80);
    }
    const sMatch = line.match(/\bState\s*[:\-]\s*([A-Za-z\s]{2,40})/i);
    if (sMatch && sMatch[1] && !state) {
      state = sMatch[1].replace(/\s+(?:Download|Date|District|Pin|Constituency|Assembly|EPIC).*$/i, '').trim();
    }
    const dMatch = line.match(/\bDistrict\s*[:\-]\s*([A-Za-z\s]{2,40})/i);
    if (dMatch && dMatch[1] && !district) {
      district = dMatch[1].replace(/\s+(?:Download|Date|State|Pin|Constituency|Assembly|EPIC).*$/i, '').trim();
    }
  }
  if (!state) {
    const lowerText = text.toLowerCase();
    const foundState = INDIAN_STATES.find(st => new RegExp(`\\b${st.toLowerCase()}\\b`).test(lowerText));
    if (foundState) state = foundState;
  }
  return { state, district, constituency };
}

export function parseAndClassifyVoterCardText(rawText: string): ParsedVoterCardText {
  const text = String(rawText || '').trim();
  const lower = text.toLowerCase();

  const epicNumber = extractEpicFromText(text);
  const fullName = extractNameFromText(text);
  const dob = extractDobFromText(text);
  const gender = extractGenderFromText(text);
  const loc = extractConstituencyOrState(text);

  const hasOfficialEciHeader =
    /election\s*commission|elector'?s?\s*photo\s*identity|elector\s*photo\s*identity|photo\s*identity\s*card|electoral\s*registration|\be-?epic\b|nvsp|voters\.eci|निर्वाचन\s*आयोग|मतदाता\s*पहचान/i.test(
      lower
    );

  const hasGenericIdentityCard = /\bidentity\s*card\b/i.test(lower);

  const voterFieldSignals = [
    Boolean(fullName) || /elector'?s?\s*n[ae]me|\bn[aeo]r?me\s*[:\-]/i.test(lower),
    /father'?s?\s*name|husband'?s?\s*name|mother'?s?\s*name/i.test(lower),
    Boolean(dob) || /date\s*of\s*birth|\bdob\b|\bage\s*as\s*on|\bage\s*[:\-]/i.test(lower),
    Boolean(gender) || /\bgender\b|\bsex\b|\bmale\b|\bfemale\b/i.test(lower),
    Boolean(loc.constituency) || /assembly\s*constituency|parliamentary\s*constituency|constituency\s*[:\-]|polling\s*station|part\s*no|download\s*date/i.test(lower)
  ].filter(Boolean).length;

  const hasConflictingNonVoterDoc =
    /unique\s*identification|\baadhaar\b|\buidai\b|mera\s*aadhaar|\bvid\s*:|income\s*tax|permanent\s*account\s*number|\bpan\s*card\b|driving\s*licen[cs]e|transport\s*department|republic\s*of\s*india.*passport|student\s*id|school\s*id|university\s*id|employee\s*id|tax\s*invoice|bank\s*statement|boarding\s*pass|ocr\s*extraction|private\s*off-chain\s*storage|click\s*to\s*upload/i.test(
      lower
    );

  let isVoterIdCard = false;
  if (hasConflictingNonVoterDoc && !hasOfficialEciHeader) {
    isVoterIdCard = false;
  } else if (hasOfficialEciHeader && (Boolean(epicNumber) || voterFieldSignals >= 2)) {
    isVoterIdCard = true;
  } else if (Boolean(epicNumber) && (voterFieldSignals >= 1 || hasGenericIdentityCard)) {
    isVoterIdCard = true;
  } else if (hasGenericIdentityCard && voterFieldSignals >= 2 && !hasConflictingNonVoterDoc) {
    isVoterIdCard = true;
  }

  return {
    isVoterIdCard,
    epicNumber,
    fullName,
    dob,
    gender,
    state: loc.state,
    district: loc.district,
    constituency: loc.constituency
  };
}

