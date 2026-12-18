import {
  Voter,
  Election,
  Block,
  SecurityAlert,
  AuditLog,
  SupportedLanguage,
  ConstituencyRecord,
  ProviderStatusSummary
} from '../types';
import {
  INITIAL_VOTERS,
  INITIAL_ELECTIONS,
  INITIAL_BLOCKS,
  INITIAL_ALERTS,
  INITIAL_AUDIT_LOGS
} from '../data/mockData';
import { apiRequest, setAuthToken } from './api';

const PREF_KEYS = {
  LANGUAGE: 'electrachain_language',
  THEME: 'electrachain_theme_v2'
};

interface IntegrityState {
  isValid: boolean;
  tamperedBlockIndex: number | null;
  errorReason: string | null;
}

export class ElectraChainStore {
  private static listeners: Array<() => void> = [];

  // In-memory state hydrated from the real Express + SQLite backend
  private static currentUser: Voter | null = null;
  private static demoPersonas: Voter[] = INITIAL_VOTERS;
  private static elections: Election[] = INITIAL_ELECTIONS;
  private static constituencies: ConstituencyRecord[] = [
    {
      id: 'const-42',
      officialCode: 'PC-42-DEMO',
      name: 'South Central Parliamentary',
      district: 'Mumbai South Central',
      state: 'Maharashtra',
      sourceReference: 'DEMO Electoral Roll Seed',
      verificationStatus: 'demo',
      updatedAt: new Date().toISOString()
    },
    {
      id: 'const-18',
      officialCode: 'AC-18-DEMO',
      name: 'Metropolitan Sector West',
      district: 'Mumbai Suburban',
      state: 'Maharashtra',
      sourceReference: 'DEMO Electoral Roll Seed',
      verificationStatus: 'demo',
      updatedAt: new Date().toISOString()
    },
    {
      id: 'const-univ-01',
      officialCode: 'UNIV-01-DEMO',
      name: 'Campus Central Electoral District',
      district: 'Pune',
      state: 'Maharashtra',
      sourceReference: 'University Academic Demo Registry',
      verificationStatus: 'demo',
      updatedAt: new Date().toISOString()
    },
    {
      id: 'const-north-09',
      officialCode: 'MC-09-DEMO',
      name: 'North Suburban District',
      district: 'Bengaluru North',
      state: 'Karnataka',
      sourceReference: 'DEMO Electoral Roll Seed',
      verificationStatus: 'demo',
      updatedAt: new Date().toISOString()
    },
    {
      id: 'const-delhi-04',
      officialCode: 'PC-04-DEMO',
      name: 'New Delhi Central',
      district: 'New Delhi',
      state: 'Delhi',
      sourceReference: 'DEMO Electoral Roll Seed',
      verificationStatus: 'demo',
      updatedAt: new Date().toISOString()
    }
  ];
  private static blocks: Block[] = INITIAL_BLOCKS;
  private static integrity: IntegrityState = {
    isValid: true,
    tamperedBlockIndex: null,
    errorReason: null
  };
  private static alerts: SecurityAlert[] = INITIAL_ALERTS;
  private static auditLogs: AuditLog[] = INITIAL_AUDIT_LOGS;
  private static talliesByElection: Record<string, Record<string, number>> = {};
  private static providerStatus: ProviderStatusSummary = {
    sms: {
      provider: 'Twilio SMS API',
      configured: false,
      requiredEnvVars: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']
    },
    email: {
      provider: 'SMTP (Nodemailer)',
      configured: false,
      requiredEnvVars: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']
    },
    officialElectionFeed: {
      configured: false,
      requiredEnvVars: ['OFFICIAL_ELECTION_API_URL', 'OFFICIAL_ELECTION_API_KEY']
    },
    adminPasscodeConfigured: false,
    adminSetupRequired: false,
    serverTimeIso: new Date().toISOString()
  };

  public static subscribe(listener: () => void) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private static notify() {
    this.listeners.forEach(l => l());
  }

  // Hydrate all state from real backend server
  public static async hydrateFromServer(): Promise<void> {
    try {
      const { ok, data } = await apiRequest<any>('/api/bootstrap');
      if (!ok || !data?.success) return;

      if (data.currentUser !== undefined) this.currentUser = data.currentUser;
      if (Array.isArray(data.elections)) this.elections = data.elections;
      if (Array.isArray(data.constituencies)) this.constituencies = data.constituencies;
      if (Array.isArray(data.blocks)) this.blocks = data.blocks;
      if (data.integrity) this.integrity = data.integrity;
      if (Array.isArray(data.alerts)) this.alerts = data.alerts;
      if (Array.isArray(data.auditLogs)) this.auditLogs = data.auditLogs;
      if (Array.isArray(data.demoPersonas)) this.demoPersonas = data.demoPersonas;
      if (data.talliesByElection) this.talliesByElection = data.talliesByElection;
      if (data.providerStatus) this.providerStatus = data.providerStatus;

      this.notify();
    } catch {
      // Keep current cached state if network temporarily unavailable
    }
  }

  // UI Preferences (safe for localStorage)
  public static getLanguage(): SupportedLanguage {
    try {
      const saved = localStorage.getItem(PREF_KEYS.LANGUAGE);
      return (saved as SupportedLanguage) || 'en';
    } catch {
      return 'en';
    }
  }

  public static setLanguage(lang: SupportedLanguage) {
    try {
      localStorage.setItem(PREF_KEYS.LANGUAGE, lang);
    } catch {
      // ignore
    }
    this.notify();
  }

  public static getTheme(): 'dark' | 'light' {
    try {
      const saved = localStorage.getItem(PREF_KEYS.THEME);
      return (saved as 'dark' | 'light') || 'light';
    } catch {
      return 'light';
    }
  }

  public static setTheme(theme: 'dark' | 'light') {
    try {
      localStorage.setItem(PREF_KEYS.THEME, theme);
    } catch {
      // ignore
    }
    this.notify();
  }

  // Current Authenticated Session (kept strictly in JS memory, never localStorage)
  public static getCurrentUser(): Voter | null {
    return this.currentUser;
  }

  public static setCurrentUser(user: Voter | null, token?: string | null) {
    if (token !== undefined) {
      setAuthToken(token);
    } else if (user === null) {
      setAuthToken(null);
    }
    this.currentUser = user;
    this.notify();
  }

  public static async switchDemoPersona(voter: Voter | null): Promise<void> {
    const { ok, data } = await apiRequest<any>('/api/auth/demo-switch', {
      method: 'POST',
      body: { voterId: voter ? voter.id : null }
    });
    if (ok && data?.success) {
      setAuthToken(data.token || null);
      this.currentUser = data.user || null;
      this.notify();
      await this.hydrateFromServer();
    } else if (!voter) {
      setAuthToken(null);
      this.currentUser = null;
      this.notify();
    }
  }

  public static async logout(): Promise<void> {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    this.currentUser = null;
    this.notify();
  }

  // Getters preserving full backwards compatibility across all existing components
  public static getVoters(): Voter[] {
    return this.demoPersonas;
  }

  public static getConstituencies(): ConstituencyRecord[] {
    return this.constituencies;
  }

  public static getElections(): Election[] {
    return this.elections;
  }

  public static getBlocks(): Block[] {
    return this.blocks;
  }

  public static getAlerts(): SecurityAlert[] {
    return this.alerts;
  }

  public static getAuditLogs(): AuditLog[] {
    return this.auditLogs;
  }

  public static getTalliesByElection(): Record<string, Record<string, number>> {
    return this.talliesByElection;
  }

  public static getProviderStatus(): ProviderStatusSummary {
    return this.providerStatus;
  }

  public static checkBlockchainIntegrity(): IntegrityState {
    return this.integrity;
  }

  // Server-backed Auth Login
  public static async loginAsync(
    identifier: string,
    password: string
  ): Promise<{ success: boolean; message: string; user?: Voter; attemptsRemaining?: number }> {
    const { data } = await apiRequest<any>('/api/auth/login', {
      method: 'POST',
      body: { identifier, password }
    });

    if (data?.success && data?.user) {
      setAuthToken(data.token || null);
      this.currentUser = data.user;
      this.notify();
      await this.hydrateFromServer();
      return { success: true, message: data.message || 'Login successful.', user: data.user };
    }

    await this.hydrateFromServer();
    return {
      success: false,
      message: data?.message || 'Login failed.',
      attemptsRemaining: data?.attemptsRemaining
    };
  }

  // Server-backed Voter Identity Lookup
  public static async verifyVoterIdentityAsync(epicNumber: string): Promise<{
    found: boolean;
    voter?: Voter;
    isEligible: boolean;
    status: string;
    notes: string;
  }> {
    const { data } = await apiRequest<any>(`/api/voters/lookup/${encodeURIComponent(epicNumber)}`);
    return {
      found: Boolean(data?.found),
      voter: data?.voter,
      isEligible: Boolean(data?.isEligible),
      status: data?.status || 'NOT_FOUND',
      notes: data?.notes || 'Unable to check electoral roll.'
    };
  }

  // Server-backed Receipt Verification
  public static async verifyReceiptAsync(receiptQuery: string): Promise<any> {
    const { data } = await apiRequest<any>(`/api/receipts/${encodeURIComponent(receiptQuery.trim())}`);
    return data;
  }

  // Preserved Blockchain Tamper Simulation & Restore (persisted on server SQLite ledger)
  public static async simulateTamper(blockNumber: number): Promise<void> {
    const { ok, data } = await apiRequest<any>('/api/blockchain/tamper', {
      method: 'POST',
      body: { blockNumber }
    });
    if (ok && data?.success) {
      if (Array.isArray(data.blocks)) this.blocks = data.blocks;
      if (data.integrity) this.integrity = data.integrity;
      this.notify();
      await this.hydrateFromServer();
    }
  }

  public static async restoreBlockchain(): Promise<void> {
    const { ok, data } = await apiRequest<any>('/api/blockchain/restore', {
      method: 'POST'
    });
    if (ok && data?.success) {
      if (Array.isArray(data.blocks)) this.blocks = data.blocks;
      if (data.integrity) this.integrity = data.integrity;
      this.notify();
      await this.hydrateFromServer();
    }
  }

  public static logAudit(action: string, performedBy: string, details: string, txHash?: string): void {
    this.auditLogs = [
      {
        id: `audit-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action,
        performedBy,
        details,
        txHash
      },
      ...this.auditLogs
    ];
    this.notify();
  }

  public static async resetDemoData(): Promise<{ ok: boolean; message?: string }> {
    const { ok, data } = await apiRequest<any>('/api/admin/reset-demo', { method: 'POST' });
    if (!ok || !data?.success) {
      return { ok: false, message: data?.message || 'Officer or Admin authorization is required to reset demo data.' };
    }
    setAuthToken(null);
    this.currentUser = null;
    await this.hydrateFromServer();
    return { ok: true, message: data.message };
  }
}
