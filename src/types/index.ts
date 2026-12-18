export type UserRole = 'voter' | 'admin' | 'verification_officer' | 'system_admin' | 'observer';

export type Gender = 'Male' | 'Female' | 'Other' | 'Prefer not to say';

export type VerificationStatus = 'verified' | 'pending' | 'needs_correction' | 'rejected' | 'ineligible';

export type ElectionStatus =
  | 'draft'
  | 'pending_verification'
  | 'upcoming'
  | 'scheduled'
  | 'active'
  | 'closed'
  | 'completed'
  | 'cancelled';

export interface ConstituencyRecord {
  id: string;
  officialCode: string;
  name: string;
  district: string;
  state: string;
  sourceReference: string;
  verificationStatus: 'verified' | 'pending_verification' | 'demo';
  updatedAt: string;
}

export interface Voter {
  id: string;
  epicNumber: string; // Voter ID (supports valid prefixes e.g., ABC1234567, IND9823471, MH/12/345/678901)
  fullName: string;
  gender?: Gender;
  email: string;
  mobile: string;
  dob: string;
  country?: string;
  state?: string;
  district?: string;
  constituencyId?: string;
  constituency: string;
  constituencyVerified?: boolean;
  verificationStatus: VerificationStatus;
  isRegisteredForElection: boolean;
  hasVotedElections: string[]; // List of election IDs voted in
  registeredAt: string;
  role: UserRole;
  passwordHash?: string;
  failedLoginAttempts: number;
  lockedUntil?: number;
  mobileVerified?: boolean;
  mobileVerifiedAt?: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  consentGiven?: boolean;
  consentTimestamp?: string;
  documentId?: string;
  documentStatus?: 'not_submitted' | 'pending_review' | 'mismatch_flagged' | 'approved' | 'rejected';
  ocrExtractedEpic?: string;
  ocrExtractedName?: string;
  ocrExtractedDob?: string;
  ocrExtractedGender?: string;
  ocrExtractedConstituency?: string;
  ocrDiscrepancies?: string[];
  faceEnrolled?: boolean;
  faceReviewStatus?: 'not_started' | 'enrolled' | 'manual_review_requested' | 'manual_approved' | 'rejected';
  smsNotificationsEnabled?: boolean;
  emailNotificationsEnabled?: boolean;
  isDemoAccount?: boolean;
}

export interface IdentityDocumentRecord {
  id: string;
  voterId: string;
  voterName?: string;
  epicNumber?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAt: string;
  ocrStatus: 'not_run' | 'completed' | 'failed';
  ocrExtractedText?: string;
  ocrExtractedEpic?: string;
  ocrExtractedName?: string;
  ocrExtractedDob?: string;
  ocrExtractedGender?: string;
  ocrExtractedConstituency?: string;
  discrepancies: string[];
  reviewStatus: 'pending_review' | 'mismatch_flagged' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewReason?: string;
  retentionExpiresAt: string;
}

export interface FaceVerificationRecord {
  id: string;
  voterId: string;
  voterName?: string;
  epicNumber?: string;
  electionId?: string;
  purpose: 'enrollment' | 'voting_check' | 'manual_review_request';
  consentGiven: boolean;
  livenessPassed: boolean;
  blinkCount: number;
  motionScore: number;
  similarityScore: number;
  threshold: number;
  outcome: 'passed' | 'retry_required' | 'manual_review' | 'failed';
  reason: string;
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewDecision?: 'approved' | 'rejected' | 'pending';
}

export interface Candidate {
  id: string;
  electionId: string;
  constituencyId?: string;
  name: string;
  party: string;
  symbol: string;
  symbolIcon: string;
  avatarUrl: string;
  age: number;
  education: string;
  manifesto: string[];
  developmentPlans: string;
  color: string;
  approvalStatus?: 'approved' | 'pending' | 'rejected';
}

export interface Election {
  id: string;
  title: string;
  type: 'National' | 'State' | 'University' | 'Municipal' | 'Assembly' | 'Parliamentary' | 'Local-Body' | 'Demo';
  description: string;
  state?: string;
  district?: string;
  constituencyId?: string;
  constituency: string;
  startDate: string;
  endDate: string;
  timezone?: string;
  status: ElectionStatus;
  totalEligibleVoters: number;
  totalVotesCast: number;
  candidates: Candidate[];
  resultsPublished: boolean;
  sourceType?: 'official_api' | 'admin_verified' | 'demo' | 'indirect_electoral_college';
  sourceReference?: string;
  verificationState?: 'verified' | 'pending_verification' | 'unverified' | 'demo';
  notificationDate?: string;
  verificationNote?: string;
  lastSyncedAt?: string;
  isDemo?: boolean;
  maxSelections?: number;
  createdBy?: string;
  updatedAt?: string;
}

export interface BallotTransaction {
  txHash: string;
  electionId: string;
  candidateId?: string; // Legacy seeded demo blocks may carry candidateId; privacy-hardened ballots omit plaintext choice on-chain
  ballotCommitment?: string; // SHA-256 commitment hiding choice & voter identity
  timestamp: number;
  blockNumber: number;
  receiptHash: string; // Cryptographic voter receipt hash (ZK nullifier based)
  signature: string; // Validator signature
  status: 'confirmed' | 'pending' | 'failed';
  isDemo?: boolean;
  constituency?: string;
}

export interface Block {
  blockNumber: number;
  timestamp: number;
  transactions: BallotTransaction[];
  previousHash: string;
  merkleRoot: string;
  nonce: number;
  hash: string;
  minedBy: string;
  difficulty: number;
}

export interface VotingReceiptRecord {
  receiptCode: string;
  receiptHash: string;
  electionId: string;
  electionTitle: string;
  constituency: string;
  txHash: string;
  blockNumber: number;
  status: 'confirmed' | 'pending' | 'failed';
  issuedAt: string;
  isDemo: boolean;
  verificationUrl?: string;
}

export interface NotificationRecord {
  id: string;
  voterId: string;
  channel: 'sms' | 'email';
  triggerType:
    | 'registration_completed'
    | 'mobile_verification'
    | 'email_verification'
    | 'election_scheduled'
    | 'schedule_changed'
    | 'voting_otp'
    | 'vote_accepted'
    | 'election_reminder';
  recipientMasked: string;
  subject?: string;
  summary: string;
  provider: string;
  providerMessageId?: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'retry_scheduled';
  failureCode?: string;
  failureMessage?: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderStatusSummary {
  sms: {
    provider: string;
    configured: boolean;
    requiredEnvVars: string[];
  };
  email: {
    provider: string;
    configured: boolean;
    requiredEnvVars: string[];
  };
  officialElectionFeed: {
    configured: boolean;
    requiredEnvVars: string[];
  };
  officialVoterVerify?: {
    configured: boolean;
    requiredEnvVars: string[];
  };
  adminPasscodeConfigured: boolean;
  adminSetupRequired: boolean;
  serverTimeIso: string;
}

export interface SecurityAlert {
  id: string;
  timestamp: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  type:
    | 'FAILED_LOGINS'
    | 'DUPLICATE_VOTE_ATTEMPT'
    | 'BLOCKCHAIN_TAMPER'
    | 'UNAUTHORIZED_ACCESS'
    | 'SUSPICIOUS_IP'
    | 'FACE_CHECK_RATE_LIMIT'
    | 'OTP_ABUSE'
    | 'OCR_MISMATCH';
  message: string;
  ipAddress: string;
  resolved: boolean;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  performedBy: string;
  details: string;
  txHash?: string;
}

export type SupportedLanguage =
  | 'en' // English
  | 'hi' // हिन्दी (Hindi)
  | 'bn' // বাংলা (Bengali)
  | 'te' // తెలుగు (Telugu)
  | 'mr' // मराठी (Marathi)
  | 'ta' // தமிழ் (Tamil)
  | 'gu' // ગુજરાતી (Gujarati)
  | 'kn' // ಕನ್ನಡ (Kannada)
  | 'ml' // മലയാളം (Malayalam)
  | 'pa' // ਪੰਜਾਬੀ (Punjabi)
  | 'ur' // اردو (Urdu)
  | 'or'; // ଓଡ଼ିଆ (Odia)

export interface NotificationTemplateConfig {
  reminderDaysBefore: number[];
  smsFooter: string;
  emailSignature: string;
  autoRetryEnabled: boolean;
  maxRetries: number;
}

export type ProjectStatus = 'Completed' | 'In Progress' | 'Pending' | 'Delayed' | 'Data Not Available';

export type PromiseCompletionStatus =
  | 'Completed'
  | 'Partially Completed'
  | 'Not Completed'
  | 'In Progress'
  | 'Verification Pending'
  | 'Data Not Available';

export interface CandidateElectionHistoryItem {
  id: string;
  electionYear: string;
  electionType: string;
  constituency: string;
  state: string;
  partyName: string;
  votesReceived: number | null;
  outcome: 'Won' | 'Lost' | 'Data Not Available';
  opponentDetails: string;
  marginVotes?: number | null;
  sourceName: string;
  sourceUrl: string;
  verificationDate: string;
}

export interface CandidateProjectRecord {
  id: string;
  category: 'development_project' | 'public_welfare';
  projectName: string;
  description: string;
  location: string;
  startDate: string;
  completionDate: string;
  status: ProjectStatus;
  sourceName: string;
  sourceUrl: string;
  verificationDate: string;
}

export interface CandidatePromiseRecord {
  id: string;
  electionYear: string;
  promiseText: string;
  completionStatus: PromiseCompletionStatus;
  evidenceNote: string;
  sourceName: string;
  sourceUrl: string;
  verificationDate: string;
}

export interface CandidateAttendanceRecord {
  houseName: string;
  termLabel: string;
  attendancePercent: number | null;
  debatesParticipated: number | null;
  questionsRaised: number | null;
  privateMemberBills: number | null;
  committeeParticipation: string;
  note?: string;
  sourceName: string;
  sourceUrl: string;
  verificationDate: string;
}

export interface CandidateSourceLink {
  sourceName: string;
  sourceUrl: string;
  recordScope: string;
  lastVerifiedDate: string;
}

export interface CandidatePublicHistoryRecord {
  id: string;
  name: string;
  photoUrl?: string | null;
  partyName: string;
  partySymbol: string;
  partySymbolIcon: string;
  state: string;
  constituency: string;
  electionType: string;
  previousElectionsContested: number | null;
  previousElectionsWon: number | null;
  previousElectionsLost: number | null;
  politicalExperience: string;
  educationalQualifications: string;
  criminalCasesSummary: string;
  declaredAssets: string;
  declaredLiabilities: string;
  verificationDate: string;
  isDemoData: boolean;
  attendance?: CandidateAttendanceRecord | null;
  electionHistory: CandidateElectionHistoryItem[];
  developmentProjects: CandidateProjectRecord[];
  publicWelfareWork: CandidateProjectRecord[];
  previousPromises: CandidatePromiseRecord[];
  sources: CandidateSourceLink[];
}
