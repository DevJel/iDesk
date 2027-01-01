import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

// Safe disk persistence confined to <project>/data
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'idesk-store.json');

function assertConfinedPath(targetPath: string, baseDir: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Unsafe storage path');
  }
  return resolvedTarget;
}

const VALID_STATUSES = ['Open', 'In Progress', 'On Hold', 'Escalated', 'Resolved', 'Closed'] as const;
const VALID_PRIORITIES = ['Urgent', 'High', 'Normal', 'Low'] as const;
const VALID_CHANNELS = [
  'Email',
  'Chat',
  'WhatsApp',
  'Messenger',
  'Instagram',
  'Phone',
  'Web',
  'Social',
] as const;
const VALID_CLASSIFICATIONS = [
  'Question',
  'Incident',
  'Problem',
  'Feature Request',
  'Billing',
  'Bug',
] as const;

type GenericRecord = Record<string, unknown>;

interface ApiLogEntry {
  id: string;
  method: string;
  path: string;
  status: number;
  summary: string;
  timestamp: string;
}

interface WebhookConfig {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  lastStatus?: number | null;
  lastTriggeredAt?: string;
}

interface StoredCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

interface UserAuthCredential {
  agentId: string;
  username: string;
  email: string;
  salt: string;
  hash: string;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

interface AuthSessionRecord {
  agentId: string;
  createdAt: number;
  expiresAt: number;
  userAgent?: string;
}

interface DiskStore {
  workspace: GenericRecord | null;
  collections: Record<string, Record<string, unknown>>;
  activityLog: ApiLogEntry[];
  adminCredential?: StoredCredential | null;
  authUsers?: Record<string, UserAuthCredential>;
  authSessions?: Record<string, AuthSessionRecord>;
  savedAt: string;
}

const VALID_ROLES = ['Super Admin', 'Admin', 'Support Lead', 'Senior Agent', 'Agent', 'Viewer'] as const;
const VALID_ROUTING = ['round_robin', 'load_balanced', 'skill_based', 'manual'] as const;
const ALL_PERMISSION_KEYS = [
  'viewTickets',
  'createTickets',
  'replyTickets',
  'assignTickets',
  'mergeTickets',
  'deleteTickets',
  'bulkEditTickets',
  'viewCustomers',
  'manageCustomers',
  'deleteCustomers',
  'viewAccounts',
  'manageAccounts',
  'viewKb',
  'manageKb',
  'viewReports',
  'exportData',
  'manageDepartments',
  'manageWorkforce',
  'manageAgents',
  'manageRbac',
  'manageSla',
  'manageAutomations',
  'manageChannels',
  'manageApiWebhooks',
  'manageSecurity',
  'manageBackups',
  'viewAdminAudit',
] as const;

let workspaceSnapshot: GenericRecord | null = null;
const collections = new Map<string, Map<string, unknown>>();
let activityLog: ApiLogEntry[] = [];
let adminCredential: StoredCredential | null = null;
const authUsers = new Map<string, UserAuthCredential>(); // keyed by agentId
const authSessions = new Map<string, AuthSessionRecord>(); // keyed by sha256(token)
const adminSessions = new Map<string, { createdAt: number; expiresAt: number; agentId?: string }>();
const loginAttemptBuckets = new Map<string, { count: number; resetAt: number }>();
let persistTimer: NodeJS.Timeout | null = null;

function isSafeKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= 128 &&
    !['__proto__', 'constructor', 'prototype'].includes(key)
  );
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function cleanString(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (ipType === 6) {
    if (lower === '::' || lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

function validateWebhookUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrLoopbackHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function loadStoreFromDisk(): void {
  try {
    const safePath = assertConfinedPath(STORE_PATH, DATA_DIR);
    if (!fs.existsSync(safePath)) return;
    const raw = fs.readFileSync(safePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DiskStore>;
    if (parsed.workspace && typeof parsed.workspace === 'object') {
      workspaceSnapshot = parsed.workspace;
    }
    if (parsed.collections && typeof parsed.collections === 'object') {
      for (const [colName, entries] of Object.entries(parsed.collections)) {
        if (!isSafeKey(colName) || !entries || typeof entries !== 'object') continue;
        const map = new Map<string, unknown>();
        for (const [k, v] of Object.entries(entries)) {
          if (isSafeKey(k)) map.set(k, v);
        }
        collections.set(colName, map);
      }
    }
    if (Array.isArray(parsed.activityLog)) {
      activityLog = parsed.activityLog.slice(0, 200);
    }
    if (
      parsed.adminCredential &&
      typeof parsed.adminCredential === 'object' &&
      typeof parsed.adminCredential.salt === 'string' &&
      typeof parsed.adminCredential.hash === 'string'
    ) {
      adminCredential = parsed.adminCredential;
    }
    if (parsed.authUsers && typeof parsed.authUsers === 'object') {
      for (const [k, v] of Object.entries(parsed.authUsers)) {
        if (
          isSafeKey(k) &&
          v &&
          typeof v === 'object' &&
          typeof v.agentId === 'string' &&
          typeof v.email === 'string' &&
          typeof v.salt === 'string' &&
          typeof v.hash === 'string'
        ) {
          authUsers.set(k, v);
        }
      }
    }
    if (parsed.authSessions && typeof parsed.authSessions === 'object') {
      const nowMs = Date.now();
      for (const [tokenHash, rec] of Object.entries(parsed.authSessions)) {
        if (
          isSafeKey(tokenHash) &&
          rec &&
          typeof rec === 'object' &&
          typeof rec.agentId === 'string' &&
          typeof rec.expiresAt === 'number' &&
          rec.expiresAt > nowMs
        ) {
          authSessions.set(tokenHash, rec);
        }
      }
    }
  } catch (err) {
    console.warn('Could not load persisted store; starting fresh:', (err as Error).message);
  }
}

function writeStoreToDiskNow(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const safePath = assertConfinedPath(STORE_PATH, DATA_DIR);
    const tmpPath = assertConfinedPath(path.join(DATA_DIR, 'idesk-store.tmp.json'), DATA_DIR);

    const serializedCollections: Record<string, Record<string, unknown>> = {};
    for (const [colName, map] of collections.entries()) {
      if (!isSafeKey(colName)) continue;
      serializedCollections[colName] = Object.fromEntries(map.entries());
    }

    const nowMs = Date.now();
    for (const [k, v] of authSessions.entries()) {
      if (v.expiresAt <= nowMs) authSessions.delete(k);
    }

    const payload: DiskStore = {
      workspace: workspaceSnapshot,
      collections: serializedCollections,
      activityLog: activityLog.slice(0, 200),
      adminCredential,
      authUsers: Object.fromEntries(authUsers.entries()),
      authSessions: Object.fromEntries(authSessions.entries()),
      savedAt: new Date().toISOString(),
    };
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpPath, safePath);
  } catch (err) {
    console.warn('Failed to persist store to disk:', (err as Error).message);
  }
}

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    writeStoreToDiskNow();
  }, 150);
}

function recordLog(method: string, routePath: string, status: number, summary: string): void {
  activityLog.unshift({
    id: makeId('log'),
    method,
    path: routePath,
    status,
    summary: summary.slice(0, 180),
    timestamp: new Date().toISOString(),
  });
  if (activityLog.length > 200) activityLog = activityLog.slice(0, 200);
  schedulePersist();
}

function getArray(key: string): GenericRecord[] {
  if (!workspaceSnapshot) return [];
  const val = workspaceSnapshot[key];
  if (!Array.isArray(val)) {
    workspaceSnapshot[key] = [];
    return [];
  }
  return val as GenericRecord[];
}

function setArray(key: string, items: GenericRecord[]): void {
  if (!workspaceSnapshot) workspaceSnapshot = {};
  workspaceSnapshot[key] = items;
  schedulePersist();
}

function ensureWorkspaceInitialized(res: Response): GenericRecord | null {
  if (!workspaceSnapshot || typeof workspaceSnapshot !== 'object') {
    res.status(503).json({ error: 'Workspace not initialized yet. Load the app once to seed initial data.' });
    return null;
  }
  return workspaceSnapshot;
}

function hashPasscode(passcode: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPasscodeAgainstStore(passcode: string): boolean {
  const envPasscode = (process.env.ADMIN_ACCESS_PASSCODE || '').trim();
  if (envPasscode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  if (!adminCredential) return false;
  const candidate = hashPasscode(passcode, adminCredential.salt).hash;
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(adminCredential.hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAdminLockActive(): boolean {
  return Boolean((process.env.ADMIN_ACCESS_PASSCODE || '').trim()) || Boolean(adminCredential);
}

function getBearerToken(req: Request): string {
  const header = String(req.headers.authorization || '');
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyPasswordHash(password: string, cred: { salt: string; hash: string }): boolean {
  try {
    const candidate = hashPasscode(password, cred.salt).hash;
    const a = Buffer.from(candidate, 'hex');
    const b = Buffer.from(cred.hash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function validateNewPassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  const enforceStrong = (workspaceSnapshot?.security as GenericRecord | undefined)?.enforceStrongPasswords !== false;
  if (enforceStrong) {
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return 'Password must contain at least one letter and one number.';
    }
  }
  return null;
}

function getClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(bucketKey: string, maxAttempts: number, windowMs: number): { allowed: boolean; retryAfterSecs: number } {
  const nowMs = Date.now();
  const entry = loginAttemptBuckets.get(bucketKey);
  if (!entry || nowMs > entry.resetAt) {
    return { allowed: true, retryAfterSecs: 0 };
  }
  if (entry.count >= maxAttempts) {
    return { allowed: false, retryAfterSecs: Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000)) };
  }
  return { allowed: true, retryAfterSecs: 0 };
}

function recordFailedAttempt(bucketKey: string, windowMs: number): void {
  const nowMs = Date.now();
  const entry = loginAttemptBuckets.get(bucketKey);
  if (!entry || nowMs > entry.resetAt) {
    loginAttemptBuckets.set(bucketKey, { count: 1, resetAt: nowMs + windowMs });
    return;
  }
  entry.count += 1;
}

function clearRateLimit(bucketKey: string): void {
  loginAttemptBuckets.delete(bucketKey);
}

function createAuthSession(agentId: string, req: Request): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const timeoutMins = Number((workspaceSnapshot?.security as GenericRecord | undefined)?.sessionTimeoutMins) || 480;
  const expiresAt = Date.now() + Math.max(15, Math.min(1440, timeoutMins)) * 60000;
  authSessions.set(tokenHash, {
    agentId,
    createdAt: Date.now(),
    expiresAt,
    userAgent: cleanString(req.headers['user-agent'], 180) || undefined,
  });
  schedulePersist();
  return { token, expiresAt };
}

function revokeSessionsForAgent(agentId: string, exceptTokenHash?: string): void {
  let changed = false;
  for (const [k, v] of authSessions.entries()) {
    if (v.agentId === agentId && k !== exceptTokenHash) {
      authSessions.delete(k);
      changed = true;
    }
  }
  for (const [k, v] of adminSessions.entries()) {
    if (v.agentId === agentId) {
      adminSessions.delete(k);
    }
  }
  if (changed) schedulePersist();
}

function agentHasActiveSession(agentId: string): boolean {
  const nowMs = Date.now();
  for (const v of authSessions.values()) {
    if (v.agentId === agentId && v.expiresAt > nowMs) return true;
  }
  return false;
}

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

function isValidUsername(username: string): boolean {
  return /^[a-z0-9._-]{3,48}$/.test(username);
}

function isSuperAdminAgent(agent: GenericRecord | null): boolean {
  return Boolean(agent && agent.active !== false && String(agent.role || '') === 'Super Admin');
}

function syncEnvSuperAdmin(): void {
  const envUser = normalizeUsername(process.env.SUPER_ADMIN_USERNAME);
  const envPass = typeof process.env.SUPER_ADMIN_PASSWORD === 'string' ? process.env.SUPER_ADMIN_PASSWORD : '';
  if (!envUser || !envPass) return;
  if (!isValidUsername(envUser)) {
    console.warn('SUPER_ADMIN_USERNAME is invalid (use 3-48 chars: a-z, 0-9, ., _, -). Skipping sync.');
    return;
  }
  const envEmailRaw = cleanString(process.env.SUPER_ADMIN_EMAIL, 180).toLowerCase();
  const envEmail = isValidEmail(envEmailRaw) ? envEmailRaw : `${envUser}@work.jelvan.pro`;
  const envName = cleanString(process.env.SUPER_ADMIN_NAME, 100) || 'Super Admin';
  const nowIso = new Date().toISOString();

  let superAgent: GenericRecord | undefined;
  if (!workspaceSnapshot || !Array.isArray(workspaceSnapshot.agents) || workspaceSnapshot.agents.length === 0) {
    superAgent = {
      id: 'ag_super_admin',
      username: envUser,
      name: envName,
      email: envEmail,
      role: 'Super Admin',
      departmentIds: ['dep_support'],
      presence: 'Offline',
      hourlyRate: 0,
      active: true,
      maxConcurrentTickets: 50,
      skills: [],
      shiftLabel: 'Executive',
      lastActiveAt: nowIso,
    };
    workspaceSnapshot = createCleanProductionWorkspace(superAgent);
  } else {
    const agents = getArray('agents');
    superAgent = agents.find(
      (a) =>
        String(a.id) === 'ag_super_admin' ||
        normalizeUsername(a.username) === envUser ||
        (String(a.role) === 'Super Admin' && String(a.email || '').toLowerCase() === envEmail)
    );
    if (superAgent) {
      superAgent.username = envUser;
      superAgent.email = envEmail;
      superAgent.name = envName;
      superAgent.role = 'Super Admin';
      superAgent.active = true;
    } else {
      const validDepts = getArray('departments').map((d) => String(d.id));
      superAgent = {
        id: 'ag_super_admin',
        username: envUser,
        name: envName,
        email: envEmail,
        role: 'Super Admin',
        departmentIds: validDepts.slice(0, 1),
        presence: 'Offline',
        hourlyRate: 0,
        active: true,
        maxConcurrentTickets: 50,
        skills: [],
        shiftLabel: 'Executive',
        lastActiveAt: nowIso,
      };
      agents.unshift(superAgent);
    }
    setArray('agents', agents);
  }

  const existingCred = authUsers.get(String(superAgent.id));
  const passwordChanged = !existingCred || !verifyPasswordHash(envPass, existingCred);
  if (!existingCred || passwordChanged || existingCred.username !== envUser || existingCred.email !== envEmail) {
    const { salt, hash } = hashPasscode(envPass);
    authUsers.set(String(superAgent.id), {
      agentId: String(superAgent.id),
      username: envUser,
      email: envEmail,
      salt,
      hash,
      mustChangePassword: false,
      createdAt: existingCred?.createdAt || nowIso,
      updatedAt: nowIso,
    });
    writeStoreToDiskNow();
  }
}

function buildDefaultRolePermissions(): GenericRecord {
  const build = (allowed: string[]) => {
    const out: Record<string, boolean> = {};
    for (const key of ALL_PERMISSION_KEYS) out[key] = allowed.includes(key);
    return out;
  };
  return {
    'Super Admin': build([...ALL_PERMISSION_KEYS]),
    Admin: build([...ALL_PERMISSION_KEYS]),
    'Support Lead': build([
      'viewTickets', 'createTickets', 'replyTickets', 'assignTickets', 'mergeTickets',
      'bulkEditTickets', 'deleteTickets', 'viewCustomers', 'manageCustomers',
      'viewAccounts', 'manageAccounts', 'viewKb', 'manageKb', 'viewReports',
      'exportData', 'manageSla', 'manageAutomations',
    ]),
    'Senior Agent': build([
      'viewTickets', 'createTickets', 'replyTickets', 'assignTickets', 'mergeTickets',
      'viewCustomers', 'manageCustomers', 'viewAccounts', 'viewKb', 'manageKb', 'viewReports',
    ]),
    Agent: build(['viewTickets', 'createTickets', 'replyTickets', 'viewCustomers', 'viewAccounts', 'viewKb']),
    Viewer: build(['viewTickets', 'viewCustomers', 'viewAccounts', 'viewKb', 'viewReports']),
  };
}

function createCleanProductionWorkspace(adminAgent: GenericRecord): GenericRecord {
  const domain = String(adminAgent.email || '').split('@')[1] || '';
  return {
    currentAgentId: String(adminAgent.id),
    dark: false,
    accent: 'mono',
    density: 'comfortable',
    language: 'English',
    sound: {
      master: true,
      volume: 0.4,
      newTicket: true,
      reply: true,
      slaAlert: true,
      uiClick: false,
    },
    channels: {
      emailSupportAddress: domain ? `support@${domain}` : '',
      emailAutoReply: false,
      webFormTitle: 'Submit a Support Request',
      webFormEnabled: true,
      chatWidgetGreeting: 'Hi there! How can our support team help today?',
      chatWidgetEnabled: true,
      phoneNumber: '',
      phoneEnabled: false,
      socialHandle: '',
      socialEnabled: false,
      whatsappEnabled: false,
      whatsappNumber: '',
      whatsappBusinessId: '',
      messengerEnabled: false,
      messengerPageName: '',
      messengerPageId: '',
      instagramEnabled: false,
      instagramHandle: '',
      instagramAccountId: '',
    },
    departments: [
      {
        id: 'dep_support',
        name: 'General Support',
        email: domain ? `support@${domain}` : String(adminAgent.email || ''),
        description: 'Primary customer support queue.',
        leadId: String(adminAgent.id),
      },
    ],
    teams: [],
    agents: [adminAgent],
    accounts: [],
    customers: [],
    tickets: [],
    articles: [],
    tasks: [],
    calls: [],
    events: [],
    slaPolicies: [
      {
        id: 'sla_std',
        name: 'Standard SLA',
        description: 'Default response and resolution targets for all incoming tickets.',
        active: true,
        businessHoursOnly: false,
        escalateOnBreach: true,
        targets: {
          Urgent: { firstResponseMins: 30, nextResponseMins: 60, resolutionMins: 240 },
          High: { firstResponseMins: 120, nextResponseMins: 240, resolutionMins: 720 },
          Normal: { firstResponseMins: 240, nextResponseMins: 480, resolutionMins: 1440 },
          Low: { firstResponseMins: 480, nextResponseMins: 960, resolutionMins: 2880 },
        },
      },
    ],
    automations: [],
    macros: [],
    blueprint: [
      { id: 'bp_1', from: 'Open', to: 'In Progress', label: 'Start Work', requireReason: false },
      { id: 'bp_2', from: 'In Progress', to: 'On Hold', label: 'Put On Hold', requireReason: true, reasonPrompt: 'Why is this ticket on hold?' },
      { id: 'bp_3', from: 'In Progress', to: 'Escalated', label: 'Escalate', requireReason: true, reasonPrompt: 'Provide escalation context.' },
      { id: 'bp_4', from: 'In Progress', to: 'Resolved', label: 'Resolve', requireReason: false },
      { id: 'bp_5', from: 'On Hold', to: 'In Progress', label: 'Resume', requireReason: false },
      { id: 'bp_6', from: 'Resolved', to: 'Closed', label: 'Close', requireReason: false },
      { id: 'bp_7', from: 'Resolved', to: 'Open', label: 'Reopen', requireReason: true, reasonPrompt: 'Why is this ticket being reopened?' },
    ],
    savedViews: [],
    notifications: [],
    webhooks: [],
    rolePermissions: buildDefaultRolePermissions(),
    shifts: [],
    security: {
      sessionTimeoutMins: 480,
      requireMfaForAdmins: true,
      enforceStrongPasswords: true,
      allowedEmailDomains: domain,
      publicPortalEnabled: true,
      autoAssignStrategy: 'load_balanced',
      defaultMaxConcurrentTickets: 12,
      dataRetentionDays: 365,
      auditLoggingEnabled: true,
      allowAgentExport: false,
    },
    adminAudit: [],
    aiSettings: {
      enabled: false,
      mode: 'manual',
      enabledChannels: ['Chat', 'Email', 'WhatsApp', 'Messenger', 'Instagram', 'Web'],
      autoResolveTier1: true,
      minConfidenceTier1: 0.8,
      autoCreateTier2Ticket: true,
      autoMergeEnabled: true,
      mergeSimilarityThreshold: 0.84,
      autoVectorizeKb: true,
      autoVectorizeTickets: true,
    },
    internalLogs: [],
    vectorIndex: [],
    nextTicketNumber: 1001,
  };
}

function isValidAdminSession(req: Request): { valid: boolean; expiresAt?: number } {
  const token = getBearerToken(req);
  if (!token) return { valid: false };
  const adminSess = adminSessions.get(token);
  if (adminSess) {
    if (Date.now() > adminSess.expiresAt) {
      adminSessions.delete(token);
      return { valid: false };
    }
    return { valid: true, expiresAt: adminSess.expiresAt };
  }
  // Also accept an admin-elevated flag via header? No — strictly separate token in adminSessions
  const extraToken = cleanString(req.header('x-admin-token'), 200);
  if (extraToken) {
    const elevated = adminSessions.get(extraToken);
    if (elevated) {
      if (Date.now() > elevated.expiresAt) {
        adminSessions.delete(extraToken);
        return { valid: false };
      }
      return { valid: true, expiresAt: elevated.expiresAt };
    }
  }
  return { valid: false };
}

function getAuthenticatedSession(req: Request): { tokenHash: string; session: AuthSessionRecord; agent: GenericRecord } | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = authSessions.get(tokenHash);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    authSessions.delete(tokenHash);
    schedulePersist();
    return null;
  }
  const agents = getArray('agents');
  const agent = agents.find((a) => String(a.id) === session.agentId);
  if (!agent || agent.active === false) {
    authSessions.delete(tokenHash);
    schedulePersist();
    return null;
  }
  return { tokenHash, session, agent };
}

function getCallerAgent(req: Request): GenericRecord | null {
  const verified = getAuthenticatedSession(req);
  return verified ? verified.agent : null;
}

function requireAuth(req: Request, res: Response): GenericRecord | null {
  const agent = getCallerAgent(req);
  if (!agent) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  return agent;
}

function serverAgentHasPermission(agent: GenericRecord | null, perm: string): boolean {
  if (!agent) return false;
  if (agent.active === false) return false;
  const role = String(agent.role || 'Viewer');
  if (role === 'Super Admin') return true;
  if (role === 'Admin' && ['manageRbac', 'manageAgents', 'manageSecurity', 'manageWorkforce', 'manageBackups'].includes(perm)) {
    return true;
  }
  const rolePerms = workspaceSnapshot?.rolePermissions as GenericRecord | undefined;
  const roleMap = rolePerms?.[role] as GenericRecord | undefined;
  if (roleMap && typeof roleMap[perm] === 'boolean') {
    return Boolean(roleMap[perm]);
  }
  if (role === 'Admin') return true;
  if (role === 'Support Lead') {
    return [
      'viewTickets', 'createTickets', 'replyTickets', 'assignTickets', 'mergeTickets',
      'bulkEditTickets', 'deleteTickets', 'viewCustomers', 'manageCustomers',
      'viewAccounts', 'manageAccounts', 'viewKb', 'manageKb', 'viewReports',
      'exportData', 'manageSla', 'manageAutomations',
    ].includes(perm);
  }
  if (role === 'Senior Agent') {
    return [
      'viewTickets', 'createTickets', 'replyTickets', 'assignTickets', 'mergeTickets',
      'viewCustomers', 'manageCustomers', 'viewAccounts', 'viewKb', 'manageKb', 'viewReports',
    ].includes(perm);
  }
  if (role === 'Agent') {
    return ['viewTickets', 'createTickets', 'replyTickets', 'viewCustomers', 'viewAccounts', 'viewKb'].includes(perm);
  }
  return ['viewTickets', 'viewCustomers', 'viewAccounts', 'viewKb', 'viewReports'].includes(perm);
}

function requirePermission(req: Request, res: Response, permission: string, requireAdminLock = false): GenericRecord | null {
  if (!ensureWorkspaceInitialized(res)) return null;
  const agent = getCallerAgent(req);
  if (!agent) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  if (agent.active === false) {
    res.status(403).json({ error: 'Your account has been suspended.' });
    return null;
  }
  if (!serverAgentHasPermission(agent, permission)) {
    res.status(403).json({ error: `Permission denied: "${permission}" requires higher role access.` });
    return null;
  }
  if (requireAdminLock && isAdminLockActive() && !isValidAdminSession(req).valid) {
    res.status(401).json({ error: 'Admin passcode unlock required. Please unlock with your Admin passcode in Security settings.' });
    return null;
  }
  return agent;
}

function appendAdminAudit(
  actor: GenericRecord | null,
  action: string,
  target: string,
  category: 'RBAC' | 'Agents' | 'Workforce' | 'Security' | 'Departments' | 'System'
): void {
  if (!workspaceSnapshot) return;
  const security = (workspaceSnapshot.security || {}) as GenericRecord;
  if (security.auditLoggingEnabled === false) return;
  const list = getArray('adminAudit');
  list.unshift({
    id: makeId('aud'),
    actorId: String(actor?.id || 'system'),
    actorName: String(actor?.name || 'System'),
    actorRole: String(actor?.role || 'Admin'),
    action: action.slice(0, 220),
    target: target.slice(0, 140),
    category,
    timestamp: new Date().toISOString(),
  });
  if (list.length > 250) list.length = 250;
  setArray('adminAudit', list);
}

function getSlaStateForTicket(ticket: GenericRecord): {
  state: 'met' | 'ok' | 'warning' | 'breached';
  minsRemaining: number;
  label: string;
} {
  const status = String(ticket.status || 'Open');
  const due = new Date(String(ticket.resolutionDueAt || Date.now())).getTime();
  if (status === 'Resolved' || status === 'Closed') {
    const resolved = ticket.resolvedAt ? new Date(String(ticket.resolvedAt)).getTime() : Date.now();
    if (resolved <= due) return { state: 'met', minsRemaining: 0, label: 'SLA Met' };
    const over = Math.round((resolved - due) / 60000);
    return { state: 'breached', minsRemaining: -over, label: `Resolved ${over}m late` };
  }
  const minsRemaining = Math.round((due - Date.now()) / 60000);
  if (minsRemaining < 0) return { state: 'breached', minsRemaining, label: `Overdue ${Math.abs(minsRemaining)}m` };
  if (minsRemaining <= 120) return { state: 'warning', minsRemaining, label: `Due in ${minsRemaining}m` };
  return { state: 'ok', minsRemaining, label: `Due in ${minsRemaining}m` };
}

async function dispatchWebhooks(event: string, payload: GenericRecord): Promise<void> {
  if (!workspaceSnapshot) return;
  const hooks = getArray('webhooks') as unknown as WebhookConfig[];
  const matching = hooks.filter(
    (h) => h && h.active && Array.isArray(h.events) && h.events.includes(event)
  );
  if (!matching.length) return;

  await Promise.allSettled(
    matching.map(async (hook) => {
      const safeUrl = validateWebhookUrl(hook.url);
      if (!safeUrl) return;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const resp = await fetch(safeUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-idesk-event': event },
          body: JSON.stringify({ event, timestamp: new Date().toISOString(), data: payload }),
          signal: controller.signal,
          redirect: 'manual',
        });
        clearTimeout(timeout);
        hook.lastStatus = resp.status;
        hook.lastTriggeredAt = new Date().toISOString();
      } catch {
        hook.lastStatus = 0;
        hook.lastTriggeredAt = new Date().toISOString();
      }
      schedulePersist();
    })
  );
}

function createServerTicket(ws: GenericRecord, input: GenericRecord, sourceLabel: string): GenericRecord {
  const nowIso = new Date().toISOString();
  const customers = getArray('customers');
  const accounts = getArray('accounts');
  const tickets = getArray('tickets');
  const automations = getArray('automations');
  const slaPolicies = getArray('slaPolicies');
  const notifications = getArray('notifications');

  const subject = cleanString(input.subject, 240);
  const description = cleanString(input.description, 8000) || subject;
  const departmentId = cleanString(input.departmentId, 80) || 'dep_support';
  let priority = VALID_PRIORITIES.includes(input.priority as (typeof VALID_PRIORITIES)[number])
    ? String(input.priority)
    : 'Normal';
  let status = VALID_STATUSES.includes(input.status as (typeof VALID_STATUSES)[number])
    ? String(input.status)
    : 'Open';
  const channel = VALID_CHANNELS.includes(input.channel as (typeof VALID_CHANNELS)[number])
    ? String(input.channel)
    : 'Web';
  const classification = VALID_CLASSIFICATIONS.includes(
    input.classification as (typeof VALID_CLASSIFICATIONS)[number]
  )
    ? String(input.classification)
    : 'Question';

  let assigneeId = input.assigneeId ? cleanString(input.assigneeId, 80) : null;
  let tags = Array.isArray(input.tags)
    ? input.tags
        .map((t) => cleanString(t, 40).toLowerCase())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  let customerId = cleanString(input.customerId, 80);
  let accountId: string | undefined;
  const customerEmail = cleanString(input.customerEmail, 254);
  const customerName = cleanString(input.customerName, 140);

  if (!customerId && customerEmail && isValidEmail(customerEmail)) {
    const existing = customers.find(
      (c) => String(c.email || '').toLowerCase() === customerEmail.toLowerCase()
    );
    if (existing) {
      customerId = String(existing.id);
      accountId = existing.accountId ? String(existing.accountId) : undefined;
    } else {
      const newCustomer: GenericRecord = {
        id: makeId('cus'),
        name: customerName || customerEmail.split('@')[0],
        email: customerEmail,
        phone: '',
        title: 'Contact',
        accountId: accounts[0]?.id || '',
        tier: 'Standard',
        location: 'Remote',
        timezone: 'UTC',
        notes: 'Created via API intake',
        createdAt: nowIso,
      };
      customers.unshift(newCustomer);
      customerId = String(newCustomer.id);
      accountId = newCustomer.accountId ? String(newCustomer.accountId) : undefined;
      setArray('customers', customers);
    }
  } else if (customerId) {
    const found = customers.find((c) => c.id === customerId);
    if (found?.accountId) accountId = String(found.accountId);
  }

  if (!customerId && customers[0]) {
    customerId = String(customers[0].id);
    accountId = customers[0].accountId ? String(customers[0].accountId) : undefined;
  }

  const nextNum =
    typeof ws.nextTicketNumber === 'number' && Number.isFinite(ws.nextTicketNumber)
      ? ws.nextTicketNumber
      : 1050;
  ws.nextTicketNumber = nextNum + 1;

  const policy = slaPolicies.find((p) => Boolean(p.active)) || slaPolicies[0];
  const targets =
    (policy?.targets as Record<string, { firstResponseMins?: number; resolutionMins?: number }> | undefined)?.[
      priority
    ] || {};
  const firstResponseMins = Number(targets.firstResponseMins) || 120;
  const resolutionMins = Number(targets.resolutionMins) || 1440;

  let escalationLevel = 0;
  const history: GenericRecord[] = [
    {
      id: makeId('hist'),
      actor: sourceLabel,
      action: `Ticket #${nextNum} created via ${channel}`,
      timestamp: nowIso,
    },
  ];

  // Apply active workflow automations
  const updatedAutomations = automations.map((rule) => {
    if (!rule.active || rule.trigger !== 'On Ticket Create') return rule;
    let matched = false;
    const condField = String(rule.conditionField || '');
    const condVal = String(rule.conditionValue || '');
    if (condField === 'priority' && priority === condVal) matched = true;
    if (condField === 'channel' && channel === condVal) matched = true;
    if (condField === 'departmentId' && departmentId === condVal) matched = true;
    if (
      condField === 'keyword' &&
      condVal &&
      `${subject} ${description}`.toLowerCase().includes(condVal.toLowerCase())
    ) {
      matched = true;
    }
    if (!matched) return rule;

    const actionType = String(rule.actionType || '');
    const actionVal = String(rule.actionValue || '');
    if (actionType === 'assignAgent' && actionVal) assigneeId = actionVal;
    if (actionType === 'setPriority' && VALID_PRIORITIES.includes(actionVal as (typeof VALID_PRIORITIES)[number])) {
      priority = actionVal;
    }
    if (actionType === 'setStatus' && VALID_STATUSES.includes(actionVal as (typeof VALID_STATUSES)[number])) {
      status = actionVal;
    }
    if (actionType === 'addTag' && actionVal && !tags.includes(actionVal.toLowerCase())) {
      tags = [...tags, actionVal.toLowerCase()];
    }
    if (actionType === 'escalate') {
      status = 'Escalated';
      escalationLevel = 1;
      if (actionVal) assigneeId = actionVal;
    }
    history.push({
      id: makeId('hist'),
      actor: `Rule: ${String(rule.name || 'Automation')}`,
      action: `Triggered ${actionType} (${actionVal})`,
      timestamp: nowIso,
    });
    return { ...rule, runCount: (Number(rule.runCount) || 0) + 1 };
  });
  setArray('automations', updatedAutomations);

  const validArticleIds = new Set(getArray('articles').map((a) => String(a.id)));
  const relatedArticleIds = Array.isArray(input.relatedArticleIds)
    ? Array.from(
        new Set(
          input.relatedArticleIds
            .map((id) => cleanString(id, 100))
            .filter((id) => validArticleIds.has(id))
        )
      ).slice(0, 12)
    : [];

  const customer = customers.find((c) => c.id === customerId);
  const ticket: GenericRecord = {
    id: makeId('tk'),
    ticketNumber: nextNum,
    subject,
    description,
    customerId,
    accountId,
    departmentId,
    status,
    priority,
    channel,
    classification,
    assigneeId,
    tags,
    relatedArticleIds,
    followers: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    firstResponseDueAt: new Date(Date.now() + firstResponseMins * 60000).toISOString(),
    resolutionDueAt: new Date(Date.now() + resolutionMins * 60000).toISOString(),
    slaPolicyId: policy?.id || 'sla_std',
    escalationLevel,
    messages: [
      {
        id: makeId('msg'),
        authorType: 'customer',
        authorName: customer?.name || customerName || 'Customer',
        authorEmail: customer?.email || customerEmail || undefined,
        channel,
        body: description,
        timestamp: nowIso,
      },
    ],
    timeEntries: [],
    approvals: [],
    history,
  };

  tickets.unshift(ticket);
  setArray('tickets', tickets);

  notifications.unshift({
    id: makeId('notif'),
    title: `New Ticket #${nextNum}`,
    body: subject,
    time: 'just now',
    group: 'Today',
    read: false,
    ticketId: ticket.id,
    kind: 'assigned',
  });
  setArray('notifications', notifications.slice(0, 100));

  schedulePersist();
  void dispatchWebhooks('ticket.created', {
    id: ticket.id,
    ticketNumber: ticket.ticketNumber,
    subject: ticket.subject,
    priority: ticket.priority,
    channel: ticket.channel,
    status: ticket.status,
  });

  return ticket;
}

function getCollection(name: unknown): Map<string, unknown> | null {
  if (!isSafeKey(name)) return null;
  if (!collections.has(name)) {
    collections.set(name, new Map());
  }
  return collections.get(name)!;
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined): boolean {
  const secret = process.env.META_APP_SECRET;
  if (!secret) return true; // Optional in local preview when unconfigured
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return safeCompareStrings(expected, signatureHeader);
}

function routeInboundOmnichannelMessage(
  ws: GenericRecord,
  input: {
    channel: string;
    senderName?: string;
    senderEmail?: string;
    externalSenderId?: string;
    subject?: string;
    body: string;
    ticketId?: string;
    priority?: string;
    departmentId?: string;
    forceNewTicket?: boolean;
  },
  sourceLabel: string
): { ticket: GenericRecord; created: boolean } {
  const nowIso = new Date().toISOString();
  const channel = VALID_CHANNELS.includes(input.channel as (typeof VALID_CHANNELS)[number])
    ? input.channel
    : 'Chat';
  const body = cleanString(input.body, 8000);
  const senderEmail = cleanString(input.senderEmail, 254);
  const externalSenderId = cleanString(input.externalSenderId, 160);
  const senderName = cleanString(input.senderName, 140) || (externalSenderId || senderEmail.split('@')[0] || 'Visitor');

  const tickets = getArray('tickets');
  const customers = getArray('customers');
  const accounts = getArray('accounts');
  const notifications = getArray('notifications');

  // Check if message belongs to an existing open ticket on this channel
  let existingIdx = -1;
  if (!input.forceNewTicket) {
    if (input.ticketId) {
      existingIdx = tickets.findIndex((t) => t.id === input.ticketId && !t.deleted);
    }
    if (existingIdx === -1 && externalSenderId) {
      existingIdx = tickets.findIndex(
        (t) =>
          !t.deleted &&
          t.status !== 'Closed' &&
          t.channel === channel &&
          t.externalSenderId === externalSenderId
      );
    }
    if (existingIdx === -1 && senderEmail && isValidEmail(senderEmail)) {
      const cust = customers.find(
        (c) => String(c.email || '').toLowerCase() === senderEmail.toLowerCase()
      );
      if (cust) {
        existingIdx = tickets.findIndex(
          (t) =>
            !t.deleted &&
            t.status !== 'Closed' &&
            t.status !== 'Resolved' &&
            t.customerId === cust.id &&
            t.channel === channel
        );
      }
    }
  }

  if (existingIdx >= 0) {
    const ticket = tickets[existingIdx];
    const messages = Array.isArray(ticket.messages) ? [...(ticket.messages as GenericRecord[])] : [];
    messages.push({
      id: makeId('msg'),
      authorType: 'customer',
      authorName: senderName,
      authorEmail: senderEmail || undefined,
      channel,
      body,
      timestamp: nowIso,
    });
    const hist = Array.isArray(ticket.history) ? [...(ticket.history as GenericRecord[])] : [];
    hist.push({
      id: makeId('hist'),
      actor: sourceLabel,
      action: `Received inbound ${channel} message from ${senderName}`,
      timestamp: nowIso,
    });
    const updated: GenericRecord = {
      ...ticket,
      status: ticket.status === 'Resolved' ? 'Open' : ticket.status,
      updatedAt: nowIso,
      externalSenderId: externalSenderId || ticket.externalSenderId,
      messages,
      history: hist,
    };
    tickets[existingIdx] = updated;
    setArray('tickets', tickets);

    notifications.unshift({
      id: makeId('notif'),
      title: `New ${channel} message on #${String(ticket.ticketNumber)}`,
      body: `${senderName}: ${body.slice(0, 90)}`,
      time: 'just now',
      group: 'Today',
      read: false,
      ticketId: ticket.id,
      kind: 'reply',
    });
    setArray('notifications', notifications.slice(0, 100));
    schedulePersist();
    void dispatchWebhooks('ticket.replied', {
      ticketId: updated.id,
      ticketNumber: updated.ticketNumber,
      channel,
      senderName,
    });
    return { ticket: updated, created: false };
  }

  // Ensure customer record exists with channel handle
  let customer = customers.find(
    (c) =>
      (senderEmail && String(c.email || '').toLowerCase() === senderEmail.toLowerCase()) ||
      (channel === 'WhatsApp' && externalSenderId && c.whatsappPhone === externalSenderId) ||
      (channel === 'Messenger' && externalSenderId && c.messengerHandle === externalSenderId) ||
      (channel === 'Instagram' && externalSenderId && c.instagramHandle === externalSenderId)
  );
  if (!customer) {
    customer = {
      id: makeId('cus'),
      name: senderName,
      email:
        senderEmail && isValidEmail(senderEmail)
          ? senderEmail
          : `${channel.toLowerCase()}.${crypto.randomBytes(3).toString('hex')}@inbound.idesk.local`,
      phone: channel === 'WhatsApp' ? externalSenderId : '',
      title: `${channel} Customer`,
      accountId: accounts[0]?.id || '',
      tier: 'Standard',
      location: 'Remote',
      timezone: 'UTC',
      notes: `Created automatically via ${channel}`,
      whatsappPhone: channel === 'WhatsApp' ? externalSenderId : undefined,
      messengerHandle: channel === 'Messenger' ? externalSenderId : undefined,
      instagramHandle: channel === 'Instagram' ? externalSenderId : undefined,
      createdAt: nowIso,
    };
    customers.unshift(customer);
    setArray('customers', customers);
  }

  const defaultSubject = `${channel}: ${body.slice(0, 64)}${body.length > 64 ? '…' : ''}`;
  const createdTicket = createServerTicket(
    ws,
    {
      subject: cleanString(input.subject, 240) || defaultSubject,
      description: body,
      customerId: String(customer.id),
      customerName: String(customer.name),
      customerEmail: String(customer.email),
      departmentId: cleanString(input.departmentId, 80) || 'dep_support',
      priority: input.priority || 'Normal',
      channel,
      classification: 'Question',
      tags: [channel.toLowerCase(), 'omnichannel'],
    },
    sourceLabel
  );
  if (externalSenderId) {
    const tks = getArray('tickets');
    const idx = tks.findIndex((t) => t.id === createdTicket.id);
    if (idx >= 0) {
      tks[idx] = { ...tks[idx], externalSenderId };
      setArray('tickets', tks);
      return { ticket: tks[idx], created: true };
    }
  }
  return { ticket: createdTicket, created: true };
}

// ---- Server-Side Gemini AI Automation, Tiering & Vector Engine ----
const DEFAULT_AI_SETTINGS_SERVER: GenericRecord = {
  enabled: false,
  mode: 'manual',
  enabledChannels: ['Chat', 'Email', 'WhatsApp', 'Messenger', 'Instagram', 'Web'],
  autoResolveTier1: true,
  minConfidenceTier1: 0.8,
  autoCreateTier2Ticket: true,
  autoMergeEnabled: true,
  mergeSimilarityThreshold: 0.84,
  autoVectorizeKb: true,
  autoVectorizeTickets: true,
};

const VALID_AI_TIERS = ['Tier 1', 'Tier 2', 'Tier 3'] as const;

let cachedAiClient: GoogleGenAI | null = null;
let cachedAiKey = '';

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings → Secrets to enable AI automation.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedAiKey = apiKey;
  }
  return cachedAiClient;
}

function getAiSettings(ws: GenericRecord | null): GenericRecord {
  const stored =
    ws && ws.aiSettings && typeof ws.aiSettings === 'object' && !Array.isArray(ws.aiSettings)
      ? (ws.aiSettings as GenericRecord)
      : {};
  return {
    ...DEFAULT_AI_SETTINGS_SERVER,
    ...stored,
    enabledChannels: Array.isArray(stored.enabledChannels)
      ? stored.enabledChannels.filter((c) => VALID_CHANNELS.includes(String(c) as (typeof VALID_CHANNELS)[number]))
      : [...(DEFAULT_AI_SETTINGS_SERVER.enabledChannels as string[])],
  };
}

function isAiActiveForChannel(ws: GenericRecord | null, channel: string): boolean {
  const settings = getAiSettings(ws);
  if (!settings.enabled || settings.mode !== 'ai_powered') return false;
  const channels = Array.isArray(settings.enabledChannels) ? settings.enabledChannels.map(String) : [];
  return channels.includes(channel);
}

function appendInternalLog(
  ticketId: string,
  entry: {
    actorType: 'ai' | 'agent' | 'system';
    actorId?: string;
    actorName: string;
    action: string;
    details: string;
    tier?: string;
    confidence?: number;
    similarityScore?: number;
    matchedArticleIds?: string[];
    relatedTicketIds?: string[];
  }
): GenericRecord | null {
  if (!workspaceSnapshot) return null;
  const nowIso = new Date().toISOString();
  const logEntry: GenericRecord = {
    id: makeId('ilog'),
    ticketId,
    actorType: entry.actorType,
    actorId: entry.actorId,
    actorName: entry.actorName,
    action: cleanString(entry.action, 200),
    details: cleanString(entry.details, 2000),
    tier: entry.tier && VALID_AI_TIERS.includes(entry.tier as (typeof VALID_AI_TIERS)[number]) ? entry.tier : undefined,
    confidence: typeof entry.confidence === 'number' ? Number(entry.confidence.toFixed(3)) : undefined,
    similarityScore: typeof entry.similarityScore === 'number' ? Number(entry.similarityScore.toFixed(3)) : undefined,
    matchedArticleIds: entry.matchedArticleIds?.slice(0, 10),
    relatedTicketIds: entry.relatedTicketIds?.slice(0, 10),
    timestamp: nowIso,
  };
  const globalLogs = getArray('internalLogs');
  globalLogs.unshift(logEntry);
  setArray('internalLogs', globalLogs.slice(0, 400));

  const tickets = getArray('tickets');
  const idx = tickets.findIndex((t) => t.id === ticketId);
  if (idx >= 0) {
    const existing = Array.isArray(tickets[idx].internalLogs) ? (tickets[idx].internalLogs as GenericRecord[]) : [];
    tickets[idx] = {
      ...tickets[idx],
      internalLogs: [logEntry, ...existing].slice(0, 150),
    };
    setArray('tickets', tickets);
  }
  schedulePersist();
  return logEntry;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    magA += av * av;
    magB += bv * bv;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (!denom) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function buildKbVectorText(article: GenericRecord): string {
  const tags = Array.isArray(article.tags) ? article.tags.join(', ') : '';
  return cleanString(
    `Knowledge Article: ${String(article.title || '')}\nCategory: ${String(article.category || '')}\nTags: ${tags}\nSummary: ${String(article.summary || '')}\nContent: ${String(article.body || '')}`,
    3500
  );
}

function buildTicketVectorText(ticket: GenericRecord, customer?: GenericRecord): string {
  const msgs = Array.isArray(ticket.messages) ? (ticket.messages as GenericRecord[]) : [];
  const snippet = msgs
    .filter((m) => m.authorType !== 'system')
    .slice(-6)
    .map((m) => `${String(m.authorType || '')}: ${String(m.body || '').slice(0, 350)}`)
    .join('\n');
  const tags = Array.isArray(ticket.tags) ? ticket.tags.join(', ') : '';
  return cleanString(
    `Ticket #${String(ticket.ticketNumber || '')} [${String(ticket.channel || '')}] Customer: ${String(customer?.name || ticket.customerId || '')}\nSubject: ${String(ticket.subject || '')}\nTags: ${tags}\nDescription: ${String(ticket.description || '')}\nConversation:\n${snippet}`,
    3500
  );
}

async function embedTextsBatch(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  const ai = getAiClient();
  const vectors: number[][] = [];
  const batchSize = 20;
  for (let i = 0; i < texts.length; i += batchSize) {
    const chunk = texts.slice(i, i + batchSize);
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: chunk,
    });
    const embeddings = result.embeddings || [];
    if (embeddings.length !== chunk.length) {
      throw new Error(`Embedding response mismatch: expected ${chunk.length}, got ${embeddings.length}`);
    }
    for (const emb of embeddings) {
      if (!emb?.values || !Array.isArray(emb.values) || emb.values.length === 0) {
        throw new Error('Gemini returned an empty embedding vector');
      }
      vectors.push(emb.values.map(Number));
    }
  }
  return vectors;
}

async function vectorizeWorkspace(ws: GenericRecord): Promise<{
  kbCount: number;
  ticketCount: number;
  totalVectors: number;
  lastVectorizedAt: string;
}> {
  const settings = getAiSettings(ws);
  const articles = getArray('articles').filter((a) => a.status !== 'Archived');
  const tickets = getArray('tickets').filter((t) => !t.deleted);
  const customers = getArray('customers');
  const nowIso = new Date().toISOString();
  const nextIndex: GenericRecord[] = [];
  let kbCount = 0;
  let ticketCount = 0;

  if (settings.autoVectorizeKb !== false && articles.length > 0) {
    const texts = articles.map(buildKbVectorText);
    const embeddings = await embedTextsBatch(texts);
    for (let i = 0; i < articles.length; i++) {
      nextIndex.push({
        id: `vec_kb_${String(articles[i].id)}`,
        kind: 'kb',
        refId: String(articles[i].id),
        title: String(articles[i].title || ''),
        text: texts[i].slice(0, 500),
        embedding: embeddings[i],
        updatedAt: nowIso,
      });
      kbCount++;
    }
  }

  if (settings.autoVectorizeTickets !== false && tickets.length > 0) {
    const texts = tickets.map((t) => {
      const cust = customers.find((c) => c.id === t.customerId);
      return buildTicketVectorText(t, cust);
    });
    const embeddings = await embedTextsBatch(texts);
    for (let i = 0; i < tickets.length; i++) {
      nextIndex.push({
        id: `vec_tk_${String(tickets[i].id)}`,
        kind: 'ticket',
        refId: String(tickets[i].id),
        customerId: String(tickets[i].customerId || ''),
        title: `#${String(tickets[i].ticketNumber || '')} ${String(tickets[i].subject || '')}`,
        text: texts[i].slice(0, 500),
        embedding: embeddings[i],
        updatedAt: nowIso,
      });
      ticketCount++;
    }
  }

  setArray('vectorIndex', nextIndex);
  const updatedSettings = {
    ...settings,
    lastVectorizedAt: nowIso,
  };
  ws.aiSettings = updatedSettings;
  schedulePersist();
  return {
    kbCount,
    ticketCount,
    totalVectors: nextIndex.length,
    lastVectorizedAt: nowIso,
  };
}

function getRankedVectorMatches(
  queryEmbedding: number[],
  kind: 'kb' | 'ticket',
  options: { excludeRefId?: string; customerId?: string; topK?: number } = {}
): Array<{ refId: string; score: number; customerId?: string; title?: string }> {
  const index = getArray('vectorIndex');
  const topK = options.topK ?? 5;
  return index
    .filter((v) => v.kind === kind && Array.isArray(v.embedding) && v.refId !== options.excludeRefId)
    .filter((v) => (!options.customerId ? true : v.customerId === options.customerId))
    .map((v) => ({
      refId: String(v.refId),
      score: cosineSimilarity(queryEmbedding, v.embedding as number[]),
      customerId: v.customerId ? String(v.customerId) : undefined,
      title: v.title ? String(v.title) : undefined,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

function mergeTicketsServer(
  targetId: string,
  sourceIds: string[],
  actor: { actorType: 'ai' | 'agent' | 'system'; actorId?: string; actorName: string; reason?: string }
): GenericRecord {
  const tickets = getArray('tickets');
  const targetIdx = tickets.findIndex((t) => t.id === targetId && !t.deleted);
  if (targetIdx === -1) {
    const err = new Error('Target ticket not found') as Error & { status?: number };
    err.status = 404;
    throw err;
  }
  const uniqueSources = Array.from(new Set(sourceIds.filter((id) => id && id !== targetId)));
  const sourceTickets = uniqueSources
    .map((id) => tickets.find((t) => t.id === id && !t.deleted))
    .filter((t): t is GenericRecord => Boolean(t));
  if (sourceTickets.length === 0) {
    const err = new Error('No valid source tickets to merge') as Error & { status?: number };
    err.status = 400;
    throw err;
  }
  const nowIso = new Date().toISOString();
  const target = tickets[targetIdx];
  const mergedMessages = [...(Array.isArray(target.messages) ? (target.messages as GenericRecord[]) : [])];
  const mergedHistory = [...(Array.isArray(target.history) ? (target.history as GenericRecord[]) : [])];
  const mergedFromIds = Array.isArray(target.mergedFromTicketIds)
    ? [...(target.mergedFromTicketIds as string[])]
    : [];

  for (const src of sourceTickets) {
    const srcMsgs = Array.isArray(src.messages) ? (src.messages as GenericRecord[]) : [];
    mergedMessages.push({
      id: makeId('msg'),
      authorType: 'system',
      authorName: actor.actorName,
      body: `Merged from #${String(src.ticketNumber)} (${String(src.subject)})${actor.reason ? ` — ${actor.reason}` : ''}`,
      timestamp: nowIso,
    });
    for (const m of srcMsgs) {
      mergedMessages.push({ ...m, id: String(m.id || makeId('msg')) });
    }
    mergedHistory.push({
      id: makeId('hist'),
      actor: actor.actorName,
      action: `Merged #${String(src.ticketNumber)} into this ticket`,
      timestamp: nowIso,
    });
    mergedFromIds.push(String(src.id));
  }

  const nextTickets = tickets.map((t) => {
    if (t.id === targetId) {
      return {
        ...t,
        updatedAt: nowIso,
        messages: mergedMessages,
        history: mergedHistory,
        mergedFromTicketIds: Array.from(new Set(mergedFromIds)),
      };
    }
    if (uniqueSources.includes(String(t.id))) {
      const srcHist = Array.isArray(t.history) ? [...(t.history as GenericRecord[])] : [];
      srcHist.push({
        id: makeId('hist'),
        actor: actor.actorName,
        action: `Merged into #${String(target.ticketNumber)}`,
        timestamp: nowIso,
      });
      return {
        ...t,
        status: 'Closed',
        deleted: true,
        mergedIntoId: targetId,
        aiStatus: 'merged',
        updatedAt: nowIso,
        history: srcHist,
      };
    }
    return t;
  });
  setArray('tickets', nextTickets);

  appendInternalLog(targetId, {
    actorType: actor.actorType,
    actorId: actor.actorId,
    actorName: actor.actorName,
    action: `Merged ${sourceTickets.length} duplicate case${sourceTickets.length === 1 ? '' : 's'}`,
    details: `Combined ${sourceTickets.map((s) => `#${String(s.ticketNumber)}`).join(', ')} into #${String(target.ticketNumber)}.${actor.reason ? ` Reason: ${actor.reason}` : ''}`,
    relatedTicketIds: sourceTickets.map((s) => String(s.id)),
  });
  for (const src of sourceTickets) {
    appendInternalLog(String(src.id), {
      actorType: actor.actorType,
      actorId: actor.actorId,
      actorName: actor.actorName,
      action: `Case merged into #${String(target.ticketNumber)}`,
      details: actor.reason || 'Consolidated matching customer issue to prevent duplicate handling.',
      relatedTicketIds: [targetId],
    });
  }

  schedulePersist();
  return getArray('tickets').find((t) => t.id === targetId) as GenericRecord;
}

function upsertTicketVector(ticket: GenericRecord, customer: GenericRecord | undefined, embedding: number[]): void {
  const index = getArray('vectorIndex');
  const vecId = `vec_tk_${String(ticket.id)}`;
  const entry: GenericRecord = {
    id: vecId,
    kind: 'ticket',
    refId: String(ticket.id),
    customerId: String(ticket.customerId || ''),
    title: `#${String(ticket.ticketNumber || '')} ${String(ticket.subject || '')}`,
    text: buildTicketVectorText(ticket, customer).slice(0, 500),
    embedding,
    updatedAt: new Date().toISOString(),
  };
  const existingIdx = index.findIndex((v) => v.id === vecId);
  if (existingIdx >= 0) index[existingIdx] = entry;
  else index.push(entry);
  setArray('vectorIndex', index);
}

async function analyzeTicketWithGemini(
  ws: GenericRecord,
  ticketId: string,
  options: { applyAutomation?: boolean; actorName?: string; actorId?: string } = {}
): Promise<{
  ticket: GenericRecord;
  analysis: GenericRecord;
  matchedArticles: GenericRecord[];
  similarTickets: Array<{ ticket: GenericRecord; score: number; sameCustomer: boolean }>;
  mergedIntoTicketId: string | null;
}> {
  const settings = getAiSettings(ws);
  const tickets = getArray('tickets');
  const tIdx = tickets.findIndex((t) => t.id === ticketId && !t.deleted);
  if (tIdx === -1) {
    const err = new Error('Ticket not found') as Error & { status?: number };
    err.status = 404;
    throw err;
  }
  const ticket = tickets[tIdx];
  const customers = getArray('customers');
  const customer = customers.find((c) => c.id === ticket.customerId);
  const allArticles = getArray('articles').filter((a) => a.status === 'Published' || a.status === 'Review');

  // 1. Vectorize current ticket with gemini-embedding-2
  const ticketText = buildTicketVectorText(ticket, customer);
  const [queryEmbedding] = await embedTextsBatch([ticketText]);
  upsertTicketVector(ticket, customer, queryEmbedding);

  // 2. Vector match KB articles (fall back to including published KB context if index not built yet)
  const kbVectorMatches = getRankedVectorMatches(queryEmbedding, 'kb', { topK: 5 });
  const rankedArticles: GenericRecord[] =
    kbVectorMatches.length > 0
      ? kbVectorMatches
          .map((m) => allArticles.find((a) => a.id === m.refId))
          .filter((a): a is GenericRecord => Boolean(a))
      : allArticles.slice(0, 15);

  // 3. Vector match similar tickets (same-customer open + general historical)
  const sameCustMatches = getRankedVectorMatches(queryEmbedding, 'ticket', {
    excludeRefId: ticketId,
    customerId: String(ticket.customerId || ''),
    topK: 4,
  });
  const globalMatches = getRankedVectorMatches(queryEmbedding, 'ticket', {
    excludeRefId: ticketId,
    topK: 6,
  });
  const combinedMap = new Map<string, { score: number; sameCustomer: boolean }>();
  for (const m of sameCustMatches) {
    combinedMap.set(m.refId, { score: m.score, sameCustomer: true });
  }
  for (const m of globalMatches) {
    if (!combinedMap.has(m.refId)) {
      combinedMap.set(m.refId, { score: m.score, sameCustomer: m.customerId === String(ticket.customerId || '') });
    }
  }
  const similarTickets = Array.from(combinedMap.entries())
    .map(([refId, meta]) => {
      const found = tickets.find((t) => t.id === refId && !t.deleted);
      return found ? { ticket: found, score: meta.score, sameCustomer: meta.sameCustomer } : null;
    })
    .filter((x): x is { ticket: GenericRecord; score: number; sameCustomer: boolean } => Boolean(x))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const openMergeCandidates = similarTickets.filter(
    (s) => s.sameCustomer && s.ticket.status !== 'Closed' && s.ticket.status !== 'Resolved'
  );
  const topSimilarityScore = similarTickets[0]?.score ?? 0;

  const getKbCode = (article: GenericRecord, idx?: number): string => {
    const existing = cleanString(article.kbCode, 32);
    if (existing) return existing.toUpperCase();
    const m = String(article.id || '').match(/^kb_(\d+)$/i);
    if (m) return `KB-${1000 + Number(m[1])}`;
    if (typeof idx === 'number' && idx >= 0) return `KB-${1001 + idx}`;
    const tail = String(article.id || '').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(-4) || '0001';
    return `KB-${tail}`;
  };

  // 4. Structured Gemini triage & KB-grounded response generation
  const ai = getAiClient();
  const kbContextText =
    rankedArticles.length > 0
      ? rankedArticles
          .map(
            (a, i) =>
              `[${getKbCode(a, i)} | id=${String(a.id)}] ${String(a.title)} (${String(a.category || 'General')})\nSummary: ${String(a.summary || '')}\nBody: ${String(a.body || '').slice(0, 900)}`
          )
          .join('\n\n---\n\n')
      : 'No Knowledge Base articles available.';

  const historyContextText =
    similarTickets.length > 0
      ? similarTickets
          .map(
            (s) =>
              `[Ticket ${String(s.ticket.id)} | #${String(s.ticket.ticketNumber)} | ${s.sameCustomer ? 'SAME CUSTOMER' : 'OTHER CUSTOMER'} | Status: ${String(s.ticket.status)} | Similarity: ${(s.score * 100).toFixed(1)}%]\nSubject: ${String(s.ticket.subject)}\nResolution/Last: ${String(s.ticket.resolutionNotes || s.ticket.description || '').slice(0, 350)}`
          )
          .join('\n\n')
      : 'No similar past tickets found in vector index.';

  const schema = {
    type: 'object',
    properties: {
      tier: {
        type: 'string',
        enum: ['Tier 1', 'Tier 2', 'Tier 3'],
        description:
          'Tier 1 = purely AI resolvable routine issue clearly covered by KB. Tier 2 = needs human approval & ticket tracking before replying. Tier 3 = purely human handling (urgent outage, security, refund dispute, legal, VIP escalation, complex bug).',
      },
      confidence: {
        type: 'number',
        description: 'Confidence score between 0 and 1.',
      },
      summary: {
        type: 'string',
        description: 'Concise 1-2 sentence summary of the customer issue.',
      },
      recommendedResponse: {
        type: 'string',
        description: 'Helpful, accurate customer-facing reply grounded strictly in the provided KB articles.',
      },
      matchedArticleIds: {
        type: 'array',
        items: { type: 'string' },
        description: 'IDs of the KB articles referenced.',
      },
      canAutoResolve: {
        type: 'boolean',
        description: 'True only if Tier 1 and safe for autonomous resolution.',
      },
      shouldAutoMerge: {
        type: 'boolean',
        description: 'True only if this is clearly the exact same ongoing issue from the SAME CUSTOMER as an open candidate ticket.',
      },
      mergeCandidateTicketId: {
        type: 'string',
        description: 'Ticket ID of the open same-customer ticket to merge into, or empty string.',
      },
      reasoning: {
        type: 'string',
        description: 'Brief internal reasoning explaining tier choice, KB grounding, and merge decision.',
      },
    },
    required: [
      'tier',
      'confidence',
      'summary',
      'recommendedResponse',
      'matchedArticleIds',
      'canAutoResolve',
      'shouldAutoMerge',
      'mergeCandidateTicketId',
      'reasoning',
    ],
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    store: false,
    system_instruction:
      'You are an enterprise customer support AI triage engine for iDesk. Classify each ticket strictly into Tier 1 (purely AI resolvable using the provided KB), Tier 2 (requires human approval before sending and ticket tracking), or Tier 3 (purely human handling for complex/sensitive/escalated issues). Never invent policies not present in the KB. Only recommend auto-merge when a SAME CUSTOMER open ticket represents the exact same issue.',
    input: `ANALYZE THIS SUPPORT TICKET:\n${ticketText}\n\nRELEVANT KNOWLEDGE BASE ARTICLES:\n${kbContextText}\n\nVECTOR-SIMILAR TICKET HISTORY:\n${historyContextText}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const rawText = (interaction.output_text || '').trim();
  if (!rawText) {
    const err = new Error('Gemini returned an empty triage response.') as Error & { status?: number };
    err.status = 502;
    throw err;
  }

  let parsed: GenericRecord;
  try {
    parsed = JSON.parse(rawText) as GenericRecord;
  } catch {
    const err = new Error('Gemini returned invalid JSON for triage analysis.') as Error & { status?: number };
    err.status = 502;
    throw err;
  }

  const tier = VALID_AI_TIERS.includes(String(parsed.tier) as (typeof VALID_AI_TIERS)[number])
    ? String(parsed.tier)
    : 'Tier 2';
  const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5));
  const summary = cleanString(parsed.summary, 600);
  const recommendedResponse = cleanString(parsed.recommendedResponse, 4000);
  const reasoning = cleanString(parsed.reasoning, 1000);
  const kbLookupMap = new Map<string, string>();
  allArticles.forEach((a, i) => {
    const canonicalId = String(a.id);
    kbLookupMap.set(canonicalId.toLowerCase(), canonicalId);
    kbLookupMap.set(getKbCode(a, i).toLowerCase(), canonicalId);
  });
  const matchedArticleIds = Array.isArray(parsed.matchedArticleIds)
    ? Array.from(
        new Set(
          parsed.matchedArticleIds
            .map((val) => kbLookupMap.get(String(val).trim().toLowerCase()) || '')
            .filter(Boolean)
        )
      )
    : [];
  const validOpenMergeIds = new Set(openMergeCandidates.map((c) => String(c.ticket.id)));
  const mergeCandidateTicketId =
    parsed.mergeCandidateTicketId && validOpenMergeIds.has(String(parsed.mergeCandidateTicketId))
      ? String(parsed.mergeCandidateTicketId)
      : '';
  const shouldAutoMerge = Boolean(parsed.shouldAutoMerge && mergeCandidateTicketId);
  const canAutoResolve = Boolean(parsed.canAutoResolve && tier === 'Tier 1' && recommendedResponse);

  const nowIso = new Date().toISOString();
  const matchedArticles = allArticles.filter((a) => matchedArticleIds.includes(String(a.id)));

  // Check auto-merge first when automation is enabled
  const mergeThreshold = Number(settings.mergeSimilarityThreshold ?? 0.84);
  const mergeCandidateObj = openMergeCandidates.find((c) => String(c.ticket.id) === mergeCandidateTicketId);
  const autoMergeTrigger =
    Boolean(options.applyAutomation) &&
    Boolean(settings.autoMergeEnabled) &&
    Boolean(mergeCandidateObj) &&
    (mergeCandidateObj!.score >= mergeThreshold ||
      (shouldAutoMerge && mergeCandidateObj!.score >= Math.max(0.68, mergeThreshold - 0.12)));

  if (autoMergeTrigger && mergeCandidateObj) {
    const mergedTarget = mergeTicketsServer(String(mergeCandidateObj.ticket.id), [ticketId], {
      actorType: 'ai',
      actorName: 'iDesk AI Assistant',
      reason: `Auto-merged duplicate same-customer case (${(mergeCandidateObj.score * 100).toFixed(0)}% vector similarity). ${reasoning}`,
    });
    return {
      ticket: mergedTarget,
      analysis: {
        tier,
        confidence,
        summary,
        recommendedResponse,
        matchedArticleIds,
        canAutoResolve,
        shouldAutoMerge: true,
        mergeCandidateTicketId,
        reasoning,
      },
      matchedArticles,
      similarTickets,
      mergedIntoTicketId: String(mergeCandidateObj.ticket.id),
    };
  }

  // Update ticket with AI triage output & apply tier automation when requested
  const freshTickets = getArray('tickets');
  const freshIdx = freshTickets.findIndex((t) => t.id === ticketId);
  if (freshIdx === -1) {
    const err = new Error('Ticket disappeared during AI analysis') as Error & { status?: number };
    err.status = 404;
    throw err;
  }
  const current = freshTickets[freshIdx];
  const tags = Array.isArray(current.tags) ? [...(current.tags as string[])] : [];
  const addTag = (tag: string) => {
    if (!tags.includes(tag)) tags.push(tag);
  };
  const messages = Array.isArray(current.messages) ? [...(current.messages as GenericRecord[])] : [];
  const hist = Array.isArray(current.history) ? [...(current.history as GenericRecord[])] : [];

  let nextStatus = String(current.status);
  let aiStatus: string = 'analyzed';
  let aiResolved = Boolean(current.aiResolved);
  let aiResolvedAt = current.aiResolvedAt as string | undefined;
  let aiPendingApproval = false;
  let resolvedAt = current.resolvedAt as string | undefined;
  let firstRespondedAt = current.firstRespondedAt as string | undefined;

  const minConfT1 = Number(settings.minConfidenceTier1 ?? 0.8);
  let logAction = `AI triaged as ${tier}`;

  if (options.applyAutomation) {
    if (tier === 'Tier 1' && settings.autoResolveTier1 && canAutoResolve && confidence >= minConfT1) {
      messages.push({
        id: makeId('msg'),
        authorType: 'agent',
        authorName: 'iDesk AI Assistant',
        channel: current.channel,
        body: recommendedResponse,
        timestamp: nowIso,
      });
      nextStatus = 'Resolved';
      aiStatus = 'auto_resolved';
      aiResolved = true;
      aiResolvedAt = nowIso;
      resolvedAt = resolvedAt || nowIso;
      firstRespondedAt = firstRespondedAt || nowIso;
      addTag('ai-resolved');
      addTag('tier-1-ai');
      hist.push({
        id: makeId('hist'),
        actor: 'iDesk AI Assistant',
        action: `Auto-resolved Tier 1 issue using KB (${(confidence * 100).toFixed(0)}% confidence)`,
        timestamp: nowIso,
      });
      logAction = 'AI Auto-Resolved (Tier 1)';
    } else if (tier === 'Tier 2' && settings.autoCreateTier2Ticket !== false) {
      aiStatus = 'pending_approval';
      aiPendingApproval = true;
      addTag('ai-approval');
      addTag('tier-2-approval');
      hist.push({
        id: makeId('hist'),
        actor: 'iDesk AI Assistant',
        action: 'Created Tier 2 ticket with AI draft awaiting human approval',
        timestamp: nowIso,
      });
      logAction = 'Tier 2 Draft Queued for Human Approval';
      const notifications = getArray('notifications');
      notifications.unshift({
        id: makeId('notif'),
        title: `AI Approval Needed on #${String(current.ticketNumber)}`,
        body: `${tier} (${(confidence * 100).toFixed(0)}%): ${summary.slice(0, 80)}`,
        time: 'just now',
        group: 'Today',
        read: false,
        ticketId: current.id,
        kind: 'approval',
      });
      setArray('notifications', notifications.slice(0, 100));
    } else if (tier === 'Tier 3') {
      aiStatus = 'human_handoff';
      addTag('tier-3-human');
      hist.push({
        id: makeId('hist'),
        actor: 'iDesk AI Assistant',
        action: 'Flagged as Tier 3 — purely human handling required',
        timestamp: nowIso,
      });
      logAction = 'Escalated to Human Handling (Tier 3)';
    }
  } else {
    if (tier === 'Tier 2') {
      aiPendingApproval = true;
      aiStatus = 'pending_approval';
    } else if (tier === 'Tier 3') {
      aiStatus = 'human_handoff';
    }
  }

  const updatedTicket: GenericRecord = {
    ...current,
    status: nextStatus,
    tags,
    messages,
    history: hist,
    updatedAt: nowIso,
    resolvedAt,
    firstRespondedAt,
    aiTier: tier,
    aiStatus,
    aiConfidence: Number(confidence.toFixed(3)),
    aiSummary: summary,
    aiReasoning: reasoning,
    aiRecommendedResponse: recommendedResponse,
    aiMatchedArticleIds: matchedArticleIds,
    aiResolved,
    aiResolvedAt,
    aiPendingApproval,
    aiLastAnalyzedAt: nowIso,
    aiSimilarityScore: Number(topSimilarityScore.toFixed(3)),
    aiSimilarTicketIds: similarTickets.map((s) => String(s.ticket.id)),
  };
  freshTickets[freshIdx] = updatedTicket;
  setArray('tickets', freshTickets);

  appendInternalLog(ticketId, {
    actorType: options.actorId ? 'agent' : 'ai',
    actorId: options.actorId,
    actorName: options.actorName || 'iDesk AI Assistant',
    action: logAction,
    details: `${reasoning}${matchedArticles.length ? ` Matched KB: ${matchedArticles.map((a) => a.title).join(', ')}.` : ''}${shouldAutoMerge && mergeCandidateObj ? ` Candidate duplicate: #${String(mergeCandidateObj.ticket.ticketNumber)} (${(mergeCandidateObj.score * 100).toFixed(0)}%).` : ''}`,
    tier,
    confidence,
    similarityScore: topSimilarityScore,
    matchedArticleIds,
    relatedTicketIds: similarTickets.map((s) => String(s.ticket.id)),
  });

  schedulePersist();
  return {
    ticket: getArray('tickets').find((t) => t.id === ticketId) as GenericRecord,
    analysis: {
      tier,
      confidence,
      summary,
      recommendedResponse,
      matchedArticleIds,
      canAutoResolve,
      shouldAutoMerge,
      mergeCandidateTicketId,
      reasoning,
    },
    matchedArticles,
    similarTickets,
    mergedIntoTicketId: null,
  };
}

async function dispatchExternalChannelReply(
  ticket: GenericRecord,
  text: string
): Promise<'sent_meta' | 'queued_local'> {
  if (!ticket.externalSenderId) return 'queued_local';
  const recipient = String(ticket.externalSenderId);
  try {
    if (ticket.channel === 'WhatsApp' && process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
      const waRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID)}/messages`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: recipient.replace(/[^\d]/g, ''),
            type: 'text',
            text: { body: text },
          }),
        }
      );
      if (waRes.ok) return 'sent_meta';
    } else if (ticket.channel === 'Messenger' && process.env.MESSENGER_PAGE_ACCESS_TOKEN) {
      const fbRes = await fetch(
        `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(process.env.MESSENGER_PAGE_ACCESS_TOKEN)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: recipient },
            message: { text },
          }),
        }
      );
      if (fbRes.ok) return 'sent_meta';
    } else if (ticket.channel === 'Instagram' && process.env.INSTAGRAM_ACCESS_TOKEN) {
      const igRes = await fetch(
        `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(process.env.INSTAGRAM_ACCESS_TOKEN)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            recipient: { id: recipient },
            message: { text },
          }),
        }
      );
      if (igRes.ok) return 'sent_meta';
    }
  } catch {
    // Keep message saved cleanly in unified ticket thread
  }
  return 'queued_local';
}

async function upsertKbVectorSafe(ws: GenericRecord, article: GenericRecord): Promise<void> {
  const settings = getAiSettings(ws);
  if (!settings.enabled || settings.mode !== 'ai_powered' || settings.autoVectorizeKb === false) return;
  if (!(process.env.GEMINI_API_KEY || '').trim()) return;
  try {
    if (article.status === 'Archived') {
      const filtered = getArray('vectorIndex').filter((v) => v.id !== `vec_kb_${String(article.id)}`);
      setArray('vectorIndex', filtered);
      schedulePersist();
      return;
    }
    const text = buildKbVectorText(article);
    const [embedding] = await embedTextsBatch([text]);
    const index = getArray('vectorIndex');
    const vecId = `vec_kb_${String(article.id)}`;
    const entry: GenericRecord = {
      id: vecId,
      kind: 'kb',
      refId: String(article.id),
      title: String(article.title || ''),
      text: text.slice(0, 500),
      embedding,
      updatedAt: new Date().toISOString(),
    };
    const existingIdx = index.findIndex((v) => v.id === vecId);
    if (existingIdx >= 0) index[existingIdx] = entry;
    else index.push(entry);
    setArray('vectorIndex', index);
    ws.aiSettings = { ...settings, lastVectorizedAt: new Date().toISOString() };
    schedulePersist();
  } catch {
    // Non-blocking auto-indexing on article save; explicit /api/ai/vectorize reports full errors
  }
}

async function runInboundAiSafely(ws: GenericRecord, ticket: GenericRecord, channel: string): Promise<{
  ticket: GenericRecord;
  aiResult?: GenericRecord;
  aiError?: string;
  mergedIntoTicketId?: string | null;
}> {
  if (!isAiActiveForChannel(ws, channel)) {
    const latest = getArray('tickets').find((t) => t.id === ticket.id) || ticket;
    return { ticket: latest };
  }
  try {
    const res = await analyzeTicketWithGemini(ws, String(ticket.id), {
      applyAutomation: true,
      actorName: 'iDesk AI Assistant',
    });
    if (res.ticket.aiResolved && res.analysis.recommendedResponse) {
      void dispatchExternalChannelReply(res.ticket, String(res.analysis.recommendedResponse));
    }
    return {
      ticket: res.ticket,
      aiResult: res.analysis,
      mergedIntoTicketId: res.mergedIntoTicketId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI processing failed';
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === ticket.id);
    if (idx >= 0) {
      tickets[idx] = { ...tickets[idx], aiStatus: 'error' };
      setArray('tickets', tickets);
    }
    appendInternalLog(String(ticket.id), {
      actorType: 'system',
      actorName: 'AI Automation Engine',
      action: 'AI triage unavailable',
      details: `Ticket remained in manual queue. Error: ${message}`,
    });
    return { ticket: getArray('tickets').find((t) => t.id === ticket.id) || ticket, aiError: message };
  }
}

loadStoreFromDisk();
syncEnvSuperAdmin();

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '10mb',
      verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
        if (req.originalUrl.startsWith('/api/webhooks/')) {
          req.rawBody = buf;
        }
      },
    })
  );

  // Basic security headers for API responses (avoid X-Frame-Options for iframe embedding)
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // ---- Health (public liveness only; record counts require auth) ----
  app.get('/api/health', (req: Request, res: Response) => {
    const authed = Boolean(getCallerAgent(req));
    const base = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      initialized: Boolean(workspaceSnapshot),
      authConfigured: authUsers.size > 0,
    };
    if (!authed) {
      res.json(base);
      return;
    }
    const tickets = getArray('tickets').filter((t) => !t.deleted);
    res.json({
      ...base,
      storage: 'disk-json',
      counts: {
        tickets: tickets.length,
        customers: getArray('customers').length,
        articles: getArray('articles').length,
        accounts: getArray('accounts').length,
        tasks: getArray('tasks').length,
        webhooks: getArray('webhooks').length,
      },
    });
  });

  // ---- Production Authentication APIs ----
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const security = (workspaceSnapshot?.security || {}) as GenericRecord;
    const publicPortalEnabled = workspaceSnapshot ? security.publicPortalEnabled !== false : false;
    res.json({
      data: {
        hasCredentials: authUsers.size > 0,
        workspaceInitialized: Boolean(workspaceSnapshot && Array.isArray(workspaceSnapshot.agents) && workspaceSnapshot.agents.length > 0),
        envSuperAdminConfigured: Boolean(normalizeUsername(process.env.SUPER_ADMIN_USERNAME) && process.env.SUPER_ADMIN_PASSWORD),
        envAdminConfigured: Boolean((process.env.ADMIN_ACCESS_PASSCODE || '').trim()),
        allowPublicPortal: publicPortalEnabled,
        setupContactEmail: 'hello@work.jelvan.pro',
      },
    });
  });

  // Public self-signup is permanently disabled. Accounts are provisioned strictly by Super Admin / Admin.
  app.post('/api/auth/setup', (_req: Request, res: Response) => {
    res.status(403).json({
      error: 'Self-signup is disabled. Email hello@work.jelvan.pro for setup or a customized ticketing system.',
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body || {}) as GenericRecord;
    const identifier = normalizeUsername(body.username || body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const ipKey = `login:ip:${getClientIp(req)}`;
    const userKey = `login:user:${identifier}`;
    const windowMs = 15 * 60000;

    const ipRate = checkRateLimit(ipKey, 20, windowMs);
    if (!ipRate.allowed) {
      res.setHeader('Retry-After', String(ipRate.retryAfterSecs));
      res.status(429).json({ error: `Too many sign-in attempts. Try again in ${ipRate.retryAfterSecs}s.` });
      return;
    }
    if (identifier) {
      const userRate = checkRateLimit(userKey, 8, windowMs);
      if (!userRate.allowed) {
        res.setHeader('Retry-After', String(userRate.retryAfterSecs));
        res.status(429).json({ error: `Account temporarily throttled. Try again in ${userRate.retryAfterSecs}s.` });
        return;
      }
    }

    if (!identifier || !password) {
      recordFailedAttempt(ipKey, windowMs);
      res.status(400).json({ error: 'Please enter your username and password.' });
      return;
    }

    if (authUsers.size === 0) {
      res.status(503).json({
        error: 'System credentials are not configured yet. Email hello@work.jelvan.pro for setup.',
      });
      return;
    }

    // Look up agent strictly by username (also allows matching exact email if an account uses email as login)
    const agents = getArray('agents');
    let agent = agents.find((a) => normalizeUsername(a.username) === identifier);
    if (!agent && isValidEmail(identifier)) {
      agent = agents.find((a) => String(a.email || '').toLowerCase() === identifier);
    }
    let cred = agent ? authUsers.get(String(agent.id)) : undefined;
    if (!cred) {
      for (const c of authUsers.values()) {
        if (normalizeUsername(c.username) === identifier) {
          cred = c;
          agent = agents.find((a) => String(a.id) === c.agentId);
          break;
        }
      }
    }

    if (!agent || !cred || !verifyPasswordHash(password, cred)) {
      recordFailedAttempt(ipKey, windowMs);
      recordFailedAttempt(userKey, windowMs);
      recordLog('POST', '/api/auth/login', 401, `Failed sign-in attempt for ${identifier}`);
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (agent.active === false) {
      recordLog('POST', '/api/auth/login', 403, `Suspended account login blocked (${identifier})`);
      res.status(403).json({ error: 'This account has been suspended. Please contact your administrator.' });
      return;
    }

    clearRateLimit(userKey);
    agent.presence = 'Online';
    agent.lastActiveAt = new Date().toISOString();
    setArray('agents', agents);

    const { token, expiresAt } = createAuthSession(String(agent.id), req);
    appendAdminAudit(agent, 'Signed in to iDesk', String(agent.username || agent.email), 'Security');
    recordLog('POST', '/api/auth/login', 200, `${String(agent.name)} signed in`);
    writeStoreToDiskNow();

    res.json({
      data: {
        token,
        expiresAt: new Date(expiresAt).toISOString(),
        agent,
        mustChangePassword: Boolean(cred.mustChangePassword),
      },
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const verified = getAuthenticatedSession(req);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const cred = authUsers.get(String(verified.agent.id));
    res.json({
      data: {
        agent: verified.agent,
        expiresAt: new Date(verified.session.expiresAt).toISOString(),
        mustChangePassword: Boolean(cred?.mustChangePassword),
        adminSessionValid: isValidAdminSession(req).valid,
      },
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const verified = getAuthenticatedSession(req);
    if (verified) {
      authSessions.delete(verified.tokenHash);
      const extraAdminToken = cleanString(req.header('x-admin-token'), 200);
      if (extraAdminToken) adminSessions.delete(extraAdminToken);
      if (!agentHasActiveSession(String(verified.agent.id))) {
        const agents = getArray('agents');
        const target = agents.find((a) => String(a.id) === String(verified.agent.id));
        if (target) {
          target.presence = 'Offline';
          setArray('agents', agents);
        }
      }
      recordLog('POST', '/api/auth/logout', 200, `${String(verified.agent.name)} signed out`);
      writeStoreToDiskNow();
    }
    res.json({ data: { loggedOut: true } });
  });

  app.post('/api/auth/change-password', (req: Request, res: Response) => {
    const verified = getAuthenticatedSession(req);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const cred = authUsers.get(String(verified.agent.id));
    if (!cred) {
      res.status(400).json({ error: 'No password credential found for this account.' });
      return;
    }
    if (!cred.mustChangePassword && !verifyPasswordHash(currentPassword, cred)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const pwErr = validateNewPassword(newPassword);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    if (currentPassword && currentPassword === newPassword) {
      res.status(400).json({ error: 'New password must be different from your current password.' });
      return;
    }
    const { salt, hash } = hashPasscode(newPassword);
    cred.salt = salt;
    cred.hash = hash;
    cred.mustChangePassword = false;
    cred.updatedAt = new Date().toISOString();
    authUsers.set(String(verified.agent.id), cred);
    revokeSessionsForAgent(String(verified.agent.id), verified.tokenHash);
    appendAdminAudit(verified.agent, 'Changed account password', String(verified.agent.email), 'Security');
    recordLog('POST', '/api/auth/change-password', 200, `${String(verified.agent.name)} updated password`);
    writeStoreToDiskNow();
    res.json({ data: { changed: true } });
  });

  // ---- Default-deny API authentication gate (public allowlist only) ----
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const p = req.path;
    const m = req.method.toUpperCase();
    // Explicitly public endpoints
    if (
      (m === 'GET' && p === '/health') ||
      (m === 'GET' && p === '/auth/status') ||
      (m === 'POST' && p === '/auth/setup') ||
      (m === 'POST' && p === '/auth/login') ||
      (m === 'POST' && p === '/public/tickets') ||
      (m === 'GET' && p.startsWith('/public/chat/')) ||
      (m === 'POST' && p === '/omnichannel/inbound') ||
      (m === 'GET' && p === '/webhooks/meta') ||
      (m === 'POST' && (p === '/webhooks/whatsapp' || p === '/webhooks/messenger' || p === '/webhooks/instagram' || p === '/webhooks/email'))
    ) {
      next();
      return;
    }
    const verified = getAuthenticatedSession(req);
    if (!verified) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  });

  // ---- Workspace Snapshot Sync ----
  app.get('/api/workspace', (req: Request, res: Response) => {
    const caller = getCallerAgent(req);
    if (!workspaceSnapshot) {
      res.json({ data: null });
      return;
    }
    res.json({
      data: {
        ...workspaceSnapshot,
        currentAgentId: caller ? String(caller.id) : workspaceSnapshot.currentAgentId,
      },
    });
  });

  app.put('/api/workspace', (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Invalid workspace payload' });
      return;
    }
    const body = req.body as GenericRecord;
    if (!Array.isArray(body.tickets) || !Array.isArray(body.customers)) {
      res.status(400).json({ error: 'Workspace payload missing required arrays' });
      return;
    }
    // Preserve server-managed webhooks & vectorIndex if client omitted them
    if (!Array.isArray(body.webhooks) && Array.isArray(workspaceSnapshot?.webhooks)) {
      body.webhooks = workspaceSnapshot!.webhooks;
    }
    if (!Array.isArray(body.vectorIndex) && Array.isArray(workspaceSnapshot?.vectorIndex)) {
      body.vectorIndex = workspaceSnapshot!.vectorIndex;
    }
    if (!body.aiSettings && workspaceSnapshot?.aiSettings) {
      body.aiSettings = workspaceSnapshot.aiSettings;
    }
    // Always keep agents roster server-authoritative (accounts mutate only via /api/agents)
    // and protect RBAC, teams, shifts, security policies, AI policy, vectors, webhooks, and audit logs.
    if (workspaceSnapshot && Array.isArray(workspaceSnapshot.agents) && workspaceSnapshot.agents.length > 0) {
      const caller = getCallerAgent(req);
      body.agents = workspaceSnapshot.agents;
      const canAdminSync =
        Boolean(caller) &&
        (caller!.role === 'Super Admin' || caller!.role === 'Admin') &&
        caller!.active !== false &&
        (!isAdminLockActive() || isValidAdminSession(req).valid);
      if (!canAdminSync) {
        body.rolePermissions = workspaceSnapshot.rolePermissions;
        body.teams = workspaceSnapshot.teams;
        body.shifts = workspaceSnapshot.shifts;
        body.security = workspaceSnapshot.security;
        body.adminAudit = workspaceSnapshot.adminAudit;
        body.webhooks = workspaceSnapshot.webhooks;
        body.aiSettings = workspaceSnapshot.aiSettings;
        body.vectorIndex = workspaceSnapshot.vectorIndex;
      }
      body.currentAgentId = caller ? String(caller.id) : workspaceSnapshot.currentAgentId;
    }
    workspaceSnapshot = body;
    schedulePersist();
    res.json({ data: { savedAt: new Date().toISOString() } });
  });

  app.post('/api/workspace/reset', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageBackups', true);
    if (!caller) return;
    if (!isSuperAdminAgent(caller)) {
      res.status(403).json({ error: 'Only the Super Admin can clear the entire workspace.' });
      return;
    }
    const existingPrivileged = getArray('agents').filter(
      (a) => a.role === 'Super Admin' || a.role === 'Admin'
    );
    workspaceSnapshot = createCleanProductionWorkspace(caller);
    if (existingPrivileged.length > 1) {
      workspaceSnapshot.agents = existingPrivileged;
    }
    collections.clear();
    activityLog = [];
    writeStoreToDiskNow();
    appendAdminAudit(caller, 'Cleared workspace records to clean production state', 'Workspace', 'System');
    recordLog('POST', '/api/workspace/reset', 200, 'Workspace data cleared');
    res.json({ data: { reset: true, workspace: workspaceSnapshot } });
  });

  app.get('/api/workspace/export', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const caller = requirePermission(req, res, 'manageBackups', true);
    if (!caller) return;
    recordLog('GET', '/api/workspace/export', 200, 'Exported JSON workspace backup');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="idesk-backup.json"');
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), workspace: workspaceSnapshot }, null, 2));
  });

  app.post('/api/workspace/import', (req: Request, res: Response) => {
    if (workspaceSnapshot && Array.isArray(workspaceSnapshot.agents) && workspaceSnapshot.agents.length > 0) {
      const caller = requirePermission(req, res, 'manageBackups', true);
      if (!caller) return;
    }
    const incoming = (req.body as { workspace?: GenericRecord } | GenericRecord)?.workspace ?? req.body;
    if (
      !incoming ||
      typeof incoming !== 'object' ||
      Array.isArray(incoming) ||
      !Array.isArray((incoming as GenericRecord).tickets) ||
      !Array.isArray((incoming as GenericRecord).customers)
    ) {
      res.status(400).json({ error: 'Invalid backup JSON. Expected workspace with tickets and customers arrays.' });
      return;
    }
    workspaceSnapshot = incoming as GenericRecord;
    writeStoreToDiskNow();
    recordLog('POST', '/api/workspace/import', 200, `Imported ${(workspaceSnapshot.tickets as unknown[]).length} tickets`);
    res.json({ data: { imported: true, workspace: workspaceSnapshot } });
  });

  // ---- Server-computed Analytics Stats ----
  app.get('/api/stats', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const active = getArray('tickets').filter((t) => !t.deleted && !t.spam);
    const open = active.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed');
    const unassigned = open.filter((t) => !t.assigneeId);
    const overdue = open.filter((t) => getSlaStateForTicket(t).state === 'breached');
    const resolved = active.filter((t) => t.status === 'Resolved' || t.status === 'Closed');
    const slaMet = active.filter((t) => {
      const s = getSlaStateForTicket(t).state;
      return s === 'met' || s === 'ok';
    });

    const billableRevenue = active.reduce((sum, t) => {
      const entries = Array.isArray(t.timeEntries) ? (t.timeEntries as GenericRecord[]) : [];
      return (
        sum +
        entries
          .filter((e) => Boolean(e.billable))
          .reduce((s, e) => s + ((Number(e.minutes) || 0) / 60) * (Number(e.ratePerHour) || 0), 0)
      );
    }, 0);

    const byStatus: Record<string, number> = {};
    for (const st of VALID_STATUSES) byStatus[st] = active.filter((t) => t.status === st).length;

    const byPriority: Record<string, number> = {};
    for (const pr of VALID_PRIORITIES) byPriority[pr] = active.filter((t) => t.priority === pr).length;

    const byChannel: Record<string, number> = {};
    for (const ch of VALID_CHANNELS) byChannel[ch] = active.filter((t) => t.channel === ch).length;

    const rated = active.filter((t) => typeof t.satisfaction === 'number');
    const avgCsat = rated.length
      ? Number((rated.reduce((s, t) => s + Number(t.satisfaction), 0) / rated.length).toFixed(2))
      : null;

    res.json({
      data: {
        totalTickets: active.length,
        openTickets: open.length,
        unassignedTickets: unassigned.length,
        overdueSlaTickets: overdue.length,
        resolvedTickets: resolved.length,
        slaCompliancePct: active.length ? Math.round((slaMet.length / active.length) * 100) : 100,
        billableRevenue: Math.round(billableRevenue * 100) / 100,
        avgCsat,
        byStatus,
        byPriority,
        byChannel,
        customersCount: getArray('customers').length,
        accountsCount: getArray('accounts').length,
        articlesCount: getArray('articles').length,
        openTasksCount: getArray('tasks').filter((tsk) => tsk.status !== 'Completed').length,
      },
    });
  });

  // ---- Unified Search ----
  app.get('/api/search', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const q = cleanString(req.query.q, 120).toLowerCase();
    if (!q) {
      res.json({ data: { tickets: [], customers: [], accounts: [], articles: [] } });
      return;
    }
    const tickets = getArray('tickets')
      .filter(
        (t) =>
          !t.deleted &&
          (`${t.subject} #${t.ticketNumber} ${t.description} ${Array.isArray(t.tags) ? t.tags.join(' ') : ''}`
            .toLowerCase()
            .includes(q))
      )
      .slice(0, 10)
      .map((t) => ({ id: t.id, ticketNumber: t.ticketNumber, subject: t.subject, status: t.status, priority: t.priority }));

    const customers = getArray('customers')
      .filter((c) => `${c.name} ${c.email} ${c.location}`.toLowerCase().includes(q))
      .slice(0, 10);

    const accounts = getArray('accounts')
      .filter((a) => `${a.name} ${a.domain} ${a.industry}`.toLowerCase().includes(q))
      .slice(0, 10);

    const articles = getArray('articles')
      .filter((a) => `${a.title} ${a.category} ${a.summary}`.toLowerCase().includes(q))
      .slice(0, 10)
      .map((a) => ({ id: a.id, title: a.title, category: a.category, status: a.status }));

    res.json({ data: { tickets, customers, accounts, articles } });
  });

  // ---- Tickets CRUD & Actions ----
  app.get('/api/tickets', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const includeDeleted = req.query.includeDeleted === 'true';
    const status = cleanString(req.query.status, 40);
    const priority = cleanString(req.query.priority, 40);
    const channel = cleanString(req.query.channel, 40);
    const departmentId = cleanString(req.query.departmentId, 80);
    const assigneeId = cleanString(req.query.assigneeId, 80);
    const q = cleanString(req.query.q, 120).toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    let items = getArray('tickets').filter((t) => (includeDeleted ? true : !t.deleted));
    if (status) items = items.filter((t) => t.status === status);
    if (priority) items = items.filter((t) => t.priority === priority);
    if (channel) items = items.filter((t) => t.channel === channel);
    if (departmentId) items = items.filter((t) => t.departmentId === departmentId);
    if (assigneeId === 'unassigned') items = items.filter((t) => !t.assigneeId);
    else if (assigneeId) items = items.filter((t) => t.assigneeId === assigneeId);
    if (q) {
      items = items.filter((t) =>
        `${t.subject} #${t.ticketNumber} ${t.description}`.toLowerCase().includes(q)
      );
    }

    const total = items.length;
    res.json({
      data: items.slice(offset, offset + limit),
      pagination: { total, limit, offset },
    });
  });

  app.get('/api/tickets/:id', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const ticket = getArray('tickets').find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    res.json({ data: ticket });
  });

  app.post('/api/tickets', async (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const body = (req.body || {}) as GenericRecord;
    const subject = cleanString(body.subject, 240);
    if (!subject) {
      res.status(400).json({ error: 'Ticket subject is required' });
      return;
    }
    const actor = cleanString(body.actor, 80) || 'API';
    const ticket = createServerTicket(ws, body, actor);
    appendInternalLog(String(ticket.id), {
      actorType: 'agent',
      actorName: actor,
      action: 'Created ticket',
      details: `Opened via ${String(ticket.channel || 'Email')} with priority ${String(ticket.priority || 'Normal')}.`,
    });
    const freshTicket = getArray('tickets').find((t) => t.id === ticket.id) || ticket;
    const aiOutcome = await runInboundAiSafely(ws, freshTicket, String(freshTicket.channel || 'Email'));
    recordLog('POST', '/api/tickets', 201, `Created ticket #${String(aiOutcome.ticket.ticketNumber)}`);
    res.status(201).json({
      data: aiOutcome.ticket,
      aiResult: aiOutcome.aiResult || null,
      aiError: aiOutcome.aiError || null,
      mergedIntoTicketId: aiOutcome.mergedIntoTicketId || null,
    });
  });

  // Public Web Form intake endpoint
  app.post('/api/public/tickets', async (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    if ((ws.security as GenericRecord | undefined)?.publicPortalEnabled === false) {
      res.status(403).json({ error: 'Public support portal is currently disabled by administrator policy.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const name = cleanString(body.name, 140);
    const email = cleanString(body.email, 254);
    const subject = cleanString(body.subject, 240);
    if (!name || !isValidEmail(email) || !subject) {
      res.status(400).json({ error: 'Valid name, email, and subject are required' });
      return;
    }
    const ticket = createServerTicket(
      ws,
      {
        subject,
        description: cleanString(body.description, 4000) || subject,
        customerName: name,
        customerEmail: email,
        channel: 'Web',
        priority: body.priority || 'Normal',
        classification: body.classification || 'Question',
        departmentId: 'dep_support',
        tags: ['web-form'],
      },
      'Web Form'
    );
    appendInternalLog(String(ticket.id), {
      actorType: 'system',
      actorName: 'Web Form Intake',
      action: 'Submitted via public Web Form',
      details: `From ${name} (${email})`,
    });
    const aiOutcome = await runInboundAiSafely(ws, ticket, 'Web');
    const finalTicket = aiOutcome.ticket;
    recordLog('POST', '/api/public/tickets', 201, `Web intake ticket #${String(finalTicket.ticketNumber)}`);
    res.status(201).json({
      data: {
        id: finalTicket.id,
        ticketNumber: finalTicket.ticketNumber,
        status: finalTicket.status,
        aiTier: finalTicket.aiTier || null,
        aiResolved: Boolean(finalTicket.aiResolved),
        aiPendingApproval: Boolean(finalTicket.aiPendingApproval),
        mergedIntoTicketId: aiOutcome.mergedIntoTicketId || null,
        aiError: aiOutcome.aiError || null,
      },
    });
  });

  app.patch('/api/tickets/:id', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const patch = (req.body || {}) as GenericRecord;
    const allowed = [
      'subject',
      'description',
      'departmentId',
      'status',
      'priority',
      'channel',
      'classification',
      'assigneeId',
      'tags',
      'relatedArticleIds',
      'resolutionNotes',
      'rootCause',
      'spam',
      'deleted',
      'satisfaction',
      'satisfactionComment',
    ];
    const nowIso = new Date().toISOString();
    const current = tickets[idx];
    const next: GenericRecord = { ...current, updatedAt: nowIso };
    for (const key of allowed) {
      if (patch[key] !== undefined) next[key] = patch[key];
    }
    if (patch.relatedArticleIds !== undefined) {
      const validArticleIds = new Set(getArray('articles').map((a) => String(a.id)));
      next.relatedArticleIds = Array.isArray(patch.relatedArticleIds)
        ? Array.from(
            new Set(
              patch.relatedArticleIds
                .map((id) => cleanString(id, 100))
                .filter((id) => validArticleIds.has(id))
            )
          ).slice(0, 12)
        : [];
    }
    if (next.status && !VALID_STATUSES.includes(next.status as (typeof VALID_STATUSES)[number])) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    if (next.priority && !VALID_PRIORITIES.includes(next.priority as (typeof VALID_PRIORITIES)[number])) {
      res.status(400).json({ error: 'Invalid priority' });
      return;
    }
    if ((next.status === 'Resolved' || next.status === 'Closed') && !next.resolvedAt) {
      next.resolvedAt = nowIso;
    }
    const hist = Array.isArray(current.history) ? [...(current.history as GenericRecord[])] : [];
    hist.push({
      id: makeId('hist'),
      actor: cleanString(patch.actor, 80) || 'API',
      action: cleanString(patch.auditNote, 200) || `Updated ticket via API`,
      timestamp: nowIso,
    });
    next.history = hist;
    tickets[idx] = next;
    setArray('tickets', tickets);
    const changes: string[] = [];
    if (patch.status && patch.status !== current.status) changes.push(`status ${String(current.status)} → ${String(patch.status)}`);
    if (patch.priority && patch.priority !== current.priority) changes.push(`priority ${String(current.priority)} → ${String(patch.priority)}`);
    if (patch.assigneeId !== undefined && patch.assigneeId !== current.assigneeId) {
      const agents = getArray('agents');
      const nextOwner = agents.find((a) => a.id === patch.assigneeId)?.name || 'Unassigned';
      changes.push(`owner → ${String(nextOwner)}`);
    }
    if (patch.departmentId && patch.departmentId !== current.departmentId) changes.push(`department → ${String(patch.departmentId)}`);
    appendInternalLog(String(next.id), {
      actorType: 'agent',
      actorName: cleanString(patch.actor, 80) || 'API',
      action: cleanString(patch.auditNote, 200) || 'Updated ticket properties',
      details: changes.length ? changes.join(' · ') : 'Ticket fields updated via API.',
    });
    recordLog('PATCH', `/api/tickets/${String(req.params.id)}`, 200, `Updated #${String(next.ticketNumber)}`);
    void dispatchWebhooks('ticket.updated', { id: next.id, ticketNumber: next.ticketNumber, status: next.status, priority: next.priority });
    res.json({ data: getArray('tickets').find((t) => t.id === next.id) || next });
  });

  app.delete('/api/tickets/:id', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    if (req.query.permanent === 'true') {
      const removed = tickets.splice(idx, 1)[0];
      setArray('tickets', tickets);
      recordLog('DELETE', `/api/tickets/${req.params.id}`, 200, `Permanently deleted #${String(removed.ticketNumber)}`);
      res.json({ data: { deleted: true, permanent: true } });
      return;
    }
    tickets[idx] = { ...tickets[idx], deleted: true, updatedAt: new Date().toISOString() };
    setArray('tickets', tickets);
    recordLog('DELETE', `/api/tickets/${req.params.id}`, 200, `Moved #${String(tickets[idx].ticketNumber)} to Trash`);
    res.json({ data: { deleted: true, permanent: false } });
  });

  app.post('/api/tickets/:id/restore', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    tickets[idx] = { ...tickets[idx], deleted: false, spam: false, updatedAt: new Date().toISOString() };
    setArray('tickets', tickets);
    recordLog('POST', `/api/tickets/${req.params.id}/restore`, 200, `Restored #${String(tickets[idx].ticketNumber)}`);
    res.json({ data: tickets[idx] });
  });

  app.post('/api/tickets/:id/messages', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const text = cleanString(body.body, 10000);
    if (!text) {
      res.status(400).json({ error: 'Message body is required' });
      return;
    }
    const authorType = ['customer', 'agent', 'note', 'system'].includes(String(body.authorType))
      ? String(body.authorType)
      : 'agent';
    const nowIso = new Date().toISOString();
    const ticket = tickets[idx];
    const messages = Array.isArray(ticket.messages) ? [...(ticket.messages as GenericRecord[])] : [];
    const message: GenericRecord = {
      id: makeId('msg'),
      authorType,
      authorName: cleanString(body.authorName, 120) || 'Support Agent',
      authorEmail: cleanString(body.authorEmail, 254) || undefined,
      channel: ticket.channel,
      body: text,
      timestamp: nowIso,
    };
    messages.push(message);
    const nextStatus =
      body.setStatus && VALID_STATUSES.includes(body.setStatus as (typeof VALID_STATUSES)[number])
        ? String(body.setStatus)
        : String(ticket.status);

    tickets[idx] = {
      ...ticket,
      status: nextStatus,
      updatedAt: nowIso,
      firstRespondedAt: authorType === 'agent' && !ticket.firstRespondedAt ? nowIso : ticket.firstRespondedAt,
      resolvedAt:
        (nextStatus === 'Resolved' || nextStatus === 'Closed') && !ticket.resolvedAt
          ? nowIso
          : ticket.resolvedAt,
      messages,
    };
    setArray('tickets', tickets);
    appendInternalLog(String(ticket.id), {
      actorType: authorType === 'agent' ? 'agent' : 'system',
      actorName: cleanString(body.authorName, 120) || 'Support Agent',
      action: authorType === 'note' ? 'Added internal note' : `Posted ${authorType} message`,
      details: `${text.slice(0, 140)}${nextStatus !== ticket.status ? ` (status → ${nextStatus})` : ''}`,
    });
    recordLog('POST', `/api/tickets/${String(req.params.id)}/messages`, 201, `Added ${authorType} message`);
    void dispatchWebhooks('ticket.replied', { ticketId: ticket.id, ticketNumber: ticket.ticketNumber, authorType });
    res.status(201).json({ data: message });
  });

  app.post('/api/tickets/:id/time-entries', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const minutes = Math.max(1, Math.min(1440, Math.round(Number(body.minutes) || 0)));
    if (!minutes) {
      res.status(400).json({ error: 'Valid minutes (> 0) required' });
      return;
    }
    const entry: GenericRecord = {
      id: makeId('te'),
      agentId: cleanString(body.agentId, 80) || 'ag_alex',
      agentName: cleanString(body.agentName, 120) || 'Support Agent',
      minutes,
      billable: Boolean(body.billable),
      ratePerHour: Math.max(0, Number(body.ratePerHour) || 0),
      description: cleanString(body.description, 400) || 'Ticket work',
      createdAt: new Date().toISOString(),
    };
    const existingEntries = Array.isArray(tickets[idx].timeEntries)
      ? (tickets[idx].timeEntries as GenericRecord[])
      : [];
    tickets[idx] = { ...tickets[idx], timeEntries: [entry, ...existingEntries] };
    setArray('tickets', tickets);
    recordLog('POST', `/api/tickets/${req.params.id}/time-entries`, 201, `Logged ${minutes}m`);
    res.status(201).json({ data: entry });
  });

  app.post('/api/tickets/bulk', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const { ids, action, value } = (req.body || {}) as {
      ids?: string[];
      action?: string;
      value?: string;
    };
    if (!Array.isArray(ids) || !ids.length || !action) {
      res.status(400).json({ error: 'ids array and action are required' });
      return;
    }
    const idSet = new Set(ids.filter((x) => typeof x === 'string'));
    const nowIso = new Date().toISOString();
    const updated = getArray('tickets').map((t) => {
      if (!idSet.has(String(t.id))) return t;
      if (action === 'delete') return { ...t, deleted: true, updatedAt: nowIso };
      if (action === 'restore') return { ...t, deleted: false, spam: false, updatedAt: nowIso };
      if (action === 'status' && value && VALID_STATUSES.includes(value as (typeof VALID_STATUSES)[number])) {
        return { ...t, status: value, updatedAt: nowIso };
      }
      if (action === 'priority' && value && VALID_PRIORITIES.includes(value as (typeof VALID_PRIORITIES)[number])) {
        return { ...t, priority: value, updatedAt: nowIso };
      }
      if (action === 'assign') return { ...t, assigneeId: value || null, updatedAt: nowIso };
      return t;
    });
    setArray('tickets', updated);
    recordLog('POST', '/api/tickets/bulk', 200, `Bulk ${action} on ${idSet.size} tickets`);
    res.json({ data: { affected: idSet.size } });
  });

  // ---- Omnichannel Live Chat, Email, WhatsApp, Messenger & Instagram APIs ----
  app.get('/api/integrations/status', (req: Request, res: Response) => {
    const host = req.get('host') || `localhost:${PORT}`;
    const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
    const baseUrl = `${proto}://${host}`;
    const activeTickets = getArray('tickets').filter((t) => !t.deleted && !t.spam);
    const countByChannel: Record<string, number> = {};
    for (const ch of VALID_CHANNELS) {
      countByChannel[ch] = activeTickets.filter((t) => t.channel === ch).length;
    }

    res.json({
      data: {
        channels: {
          chat: {
            configured: true,
            inboundUrl: `${baseUrl}/api/omnichannel/inbound`,
            count: countByChannel.Chat || 0,
          },
          email: {
            configured: Boolean(process.env.EMAIL_WEBHOOK_SECRET),
            secretProtected: Boolean(process.env.EMAIL_WEBHOOK_SECRET),
            webhookUrl: `${baseUrl}/api/webhooks/email`,
            count: countByChannel.Email || 0,
          },
          whatsapp: {
            configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
            webhookUrl: `${baseUrl}/api/webhooks/whatsapp`,
            verifyUrl: `${baseUrl}/api/webhooks/meta`,
            count: countByChannel.WhatsApp || 0,
          },
          messenger: {
            configured: Boolean(process.env.MESSENGER_PAGE_ACCESS_TOKEN),
            webhookUrl: `${baseUrl}/api/webhooks/messenger`,
            verifyUrl: `${baseUrl}/api/webhooks/meta`,
            count: countByChannel.Messenger || 0,
          },
          instagram: {
            configured: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
            webhookUrl: `${baseUrl}/api/webhooks/instagram`,
            verifyUrl: `${baseUrl}/api/webhooks/meta`,
            count: countByChannel.Instagram || 0,
          },
          web: {
            configured: true,
            webhookUrl: `${baseUrl}/api/public/tickets`,
            count: countByChannel.Web || 0,
          },
        },
        metaVerifyConfigured: Boolean(process.env.META_VERIFY_TOKEN),
        metaSignatureEnforced: Boolean(process.env.META_APP_SECRET),
      },
    });
  });

  app.post('/api/omnichannel/inbound', async (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const caller = getCallerAgent(req);
    if (!caller && (ws.security as GenericRecord | undefined)?.publicPortalEnabled === false) {
      res.status(403).json({ error: 'Public support portal is currently disabled by administrator policy.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const message = cleanString(body.body || body.message, 8000);
    const channel = cleanString(body.channel, 40) || 'Chat';
    if (!message) {
      res.status(400).json({ error: 'Message text is required' });
      return;
    }
    if (!VALID_CHANNELS.includes(channel as (typeof VALID_CHANNELS)[number])) {
      res.status(400).json({ error: `Unsupported channel: ${channel}` });
      return;
    }
    const { ticket, created } = routeInboundOmnichannelMessage(
      ws,
      {
        channel,
        senderName: cleanString(body.senderName || body.name, 140),
        senderEmail: cleanString(body.senderEmail || body.email, 254),
        externalSenderId: cleanString(body.externalSenderId || body.handle || body.phone, 160),
        subject: cleanString(body.subject, 240),
        body: message,
        ticketId: cleanString(body.ticketId, 100) || undefined,
        priority: cleanString(body.priority, 40) || 'Normal',
        departmentId: cleanString(body.departmentId, 80) || 'dep_support',
        forceNewTicket: Boolean(body.forceNewTicket),
      },
      `${channel} Intake`
    );
    const aiOutcome = await runInboundAiSafely(ws, ticket, channel);
    const finalTicket = aiOutcome.ticket;
    recordLog(
      'POST',
      '/api/omnichannel/inbound',
      created ? 201 : 200,
      `${channel} -> #${String(finalTicket.ticketNumber)} (${created ? 'new' : 'threaded'}${aiOutcome.aiResult ? `, AI ${String(aiOutcome.aiResult.tier)}` : ''})`
    );
    res.status(created ? 201 : 200).json({
      data: {
        created,
        ticket: finalTicket,
        ticketId: finalTicket.id,
        ticketNumber: finalTicket.ticketNumber,
        aiResult: aiOutcome.aiResult || null,
        aiError: aiOutcome.aiError || null,
        mergedIntoTicketId: aiOutcome.mergedIntoTicketId || null,
      },
    });
  });

  // Public customer live chat thread polling (scoped to ticketId + matching sender email/id)
  app.get('/api/public/chat/:ticketId', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const ticket = getArray('tickets').find((t) => t.id === req.params.ticketId && !t.deleted);
    if (!ticket) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }
    const emailQuery = cleanString(req.query.email, 254).toLowerCase();
    const senderQuery = cleanString(req.query.senderId, 160);
    const customer = getArray('customers').find((c) => c.id === ticket.customerId);
    const emailMatches = Boolean(emailQuery && customer && String(customer.email || '').toLowerCase() === emailQuery);
    const senderMatches = Boolean(senderQuery && ticket.externalSenderId === senderQuery);
    if (!emailMatches && !senderMatches) {
      res.status(403).json({ error: 'Verification required to view this conversation' });
      return;
    }
    const publicMessages = (Array.isArray(ticket.messages) ? (ticket.messages as GenericRecord[]) : []).filter(
      (m) => m.authorType !== 'note'
    );
    res.json({
      data: {
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        status: ticket.status,
        channel: ticket.channel,
        aiTier: ticket.aiTier || null,
        aiResolved: Boolean(ticket.aiResolved),
        aiPendingApproval: Boolean(ticket.aiPendingApproval),
        messages: publicMessages,
      },
    });
  });

  // Unified outbound reply dispatcher (dispatches to Meta Graph API when tokens are set)
  app.post('/api/omnichannel/reply', async (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const body = (req.body || {}) as GenericRecord;
    const ticketId = cleanString(body.ticketId, 100);
    const text = cleanString(body.body, 8000);
    const authorType = body.authorType === 'note' ? 'note' : 'agent';
    if (!ticketId || !text) {
      res.status(400).json({ error: 'ticketId and message body are required' });
      return;
    }
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === ticketId && !t.deleted);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const ticket = tickets[idx];
    const nowIso = new Date().toISOString();
    const msg: GenericRecord = {
      id: makeId('msg'),
      authorType,
      authorName: cleanString(body.authorName, 120) || 'Support Agent',
      authorEmail: cleanString(body.authorEmail, 254) || undefined,
      channel: ticket.channel,
      body: text,
      timestamp: nowIso,
    };
    const nextStatus =
      body.setStatus && VALID_STATUSES.includes(body.setStatus as (typeof VALID_STATUSES)[number])
        ? String(body.setStatus)
        : String(ticket.status);

    tickets[idx] = {
      ...ticket,
      status: nextStatus,
      updatedAt: nowIso,
      firstRespondedAt: authorType === 'agent' && !ticket.firstRespondedAt ? nowIso : ticket.firstRespondedAt,
      resolvedAt:
        (nextStatus === 'Resolved' || nextStatus === 'Closed') && !ticket.resolvedAt
          ? nowIso
          : ticket.resolvedAt,
      messages: [...(Array.isArray(ticket.messages) ? (ticket.messages as GenericRecord[]) : []), msg],
    };
    setArray('tickets', tickets);

    let delivery: 'sent_meta' | 'internal_note' | 'queued_local' = authorType === 'note' ? 'internal_note' : 'queued_local';
    if (authorType === 'agent') {
      delivery = await dispatchExternalChannelReply(ticket, text);
    }

    appendInternalLog(ticketId, {
      actorType: 'agent',
      actorName: cleanString(body.authorName, 120) || 'Support Agent',
      action:
        authorType === 'note'
          ? 'Added internal note'
          : `Sent ${String(ticket.channel || 'Chat')} reply (${delivery})`,
      details: `${text.slice(0, 140)}${nextStatus !== ticket.status ? ` (status → ${nextStatus})` : ''}`,
    });
    recordLog('POST', '/api/omnichannel/reply', 201, `Reply on #${String(ticket.ticketNumber)} (${delivery})`);
    res.status(201).json({ data: { message: msg, delivery } });
  });

  // Meta Webhook Verification Handshake (WhatsApp, Messenger, Instagram)
  app.get('/api/webhooks/meta', (req: Request, res: Response) => {
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    const expected = process.env.META_VERIFY_TOKEN || '';
    if (mode === 'subscribe' && expected && safeCompareStrings(token, expected)) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).json({ error: 'Webhook verification token mismatch or META_VERIFY_TOKEN not configured' });
  });

  // WhatsApp Business Cloud API Webhook
  app.post('/api/webhooks/whatsapp', (req: Request & { rawBody?: Buffer }, res: Response) => {
    if (!verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'))) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const payload = (req.body || {}) as GenericRecord;
    const entries = Array.isArray(payload.entry) ? (payload.entry as GenericRecord[]) : [];
    let processed = 0;

    for (const entry of entries) {
      const changes = Array.isArray(entry.changes) ? (entry.changes as GenericRecord[]) : [];
      for (const ch of changes) {
        const value = (ch.value || {}) as GenericRecord;
        const contacts = Array.isArray(value.contacts) ? (value.contacts as GenericRecord[]) : [];
        const messages = Array.isArray(value.messages) ? (value.messages as GenericRecord[]) : [];
        for (const msg of messages) {
          const from = cleanString(msg.from, 80);
          const textBody = cleanString((msg.text as GenericRecord | undefined)?.body, 8000);
          if (!textBody) continue;
          const contact = contacts.find((c) => c.wa_id === from);
          const profileName = cleanString((contact?.profile as GenericRecord | undefined)?.name, 140) || from;
          const routed = routeInboundOmnichannelMessage(
            ws,
            {
              channel: 'WhatsApp',
              senderName: profileName,
              externalSenderId: from,
              body: textBody,
            },
            'WhatsApp Webhook'
          );
          if (isAiActiveForChannel(ws, 'WhatsApp')) {
            void runInboundAiSafely(ws, routed.ticket, 'WhatsApp');
          }
          processed++;
        }
      }
    }
    recordLog('POST', '/api/webhooks/whatsapp', 200, `Processed ${processed} WhatsApp message(s)`);
    res.json({ data: { processed } });
  });

  // Facebook Messenger Webhook
  app.post('/api/webhooks/messenger', (req: Request & { rawBody?: Buffer }, res: Response) => {
    if (!verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'))) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const payload = (req.body || {}) as GenericRecord;
    const entries = Array.isArray(payload.entry) ? (payload.entry as GenericRecord[]) : [];
    let processed = 0;

    for (const entry of entries) {
      const events = Array.isArray(entry.messaging) ? (entry.messaging as GenericRecord[]) : [];
      for (const ev of events) {
        const senderId = cleanString((ev.sender as GenericRecord | undefined)?.id, 120);
        const textBody = cleanString((ev.message as GenericRecord | undefined)?.text, 8000);
        if (!textBody) continue;
        const routed = routeInboundOmnichannelMessage(
          ws,
          {
            channel: 'Messenger',
            senderName: cleanString((ev.sender as GenericRecord | undefined)?.name, 140) || `Messenger User ${senderId.slice(-4)}`,
            externalSenderId: senderId,
            body: textBody,
          },
          'Messenger Webhook'
        );
        if (isAiActiveForChannel(ws, 'Messenger')) {
          void runInboundAiSafely(ws, routed.ticket, 'Messenger');
        }
        processed++;
      }
    }
    recordLog('POST', '/api/webhooks/messenger', 200, `Processed ${processed} Messenger message(s)`);
    res.json({ data: { processed } });
  });

  // Instagram Direct Messaging Webhook
  app.post('/api/webhooks/instagram', (req: Request & { rawBody?: Buffer }, res: Response) => {
    if (!verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'))) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const payload = (req.body || {}) as GenericRecord;
    const entries = Array.isArray(payload.entry) ? (payload.entry as GenericRecord[]) : [];
    let processed = 0;

    for (const entry of entries) {
      const events = Array.isArray(entry.messaging) ? (entry.messaging as GenericRecord[]) : [];
      for (const ev of events) {
        const senderId = cleanString((ev.sender as GenericRecord | undefined)?.id, 120);
        const textBody = cleanString((ev.message as GenericRecord | undefined)?.text, 8000);
        if (!textBody) continue;
        const routed = routeInboundOmnichannelMessage(
          ws,
          {
            channel: 'Instagram',
            senderName: cleanString((ev.sender as GenericRecord | undefined)?.username, 140) || `IG @${senderId.slice(-5)}`,
            externalSenderId: senderId,
            body: textBody,
          },
          'Instagram Webhook'
        );
        if (isAiActiveForChannel(ws, 'Instagram')) {
          void runInboundAiSafely(ws, routed.ticket, 'Instagram');
        }
        processed++;
      }
    }
    recordLog('POST', '/api/webhooks/instagram', 200, `Processed ${processed} Instagram DM(s)`);
    res.json({ data: { processed } });
  });

  // Inbound Email Webhook
  app.post('/api/webhooks/email', (req: Request, res: Response) => {
    const secret = process.env.EMAIL_WEBHOOK_SECRET;
    if (secret) {
      const provided = req.get('x-email-webhook-secret') || '';
      if (!safeCompareStrings(provided, secret)) {
        res.status(401).json({ error: 'Invalid email webhook secret' });
        return;
      }
    }
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const body = (req.body || {}) as GenericRecord;
    const fromEmail = cleanString(body.from || body.senderEmail, 254);
    const textBody = cleanString(body.text || body.body, 10000);
    if (!isValidEmail(fromEmail) || !textBody) {
      res.status(400).json({ error: 'Valid sender email and body text are required' });
      return;
    }
    const { ticket, created } = routeInboundOmnichannelMessage(
      ws,
      {
        channel: 'Email',
        senderName: cleanString(body.fromName || body.name, 140) || fromEmail.split('@')[0],
        senderEmail: fromEmail,
        subject: cleanString(body.subject, 240),
        body: textBody,
        priority: cleanString(body.priority, 40) || 'Normal',
      },
      'Email Webhook'
    );
    if (isAiActiveForChannel(ws, 'Email')) {
      void runInboundAiSafely(ws, ticket, 'Email');
    }
    recordLog('POST', '/api/webhooks/email', created ? 201 : 200, `Email -> #${String(ticket.ticketNumber)}`);
    res.status(created ? 201 : 200).json({
      data: { created, ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
    });
  });

  // ---- Server-side SLA Breach Check ----
  app.post('/api/sla/check', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const tickets = getArray('tickets');
    const notifications = getArray('notifications');
    const breached: GenericRecord[] = [];
    const nowIso = new Date().toISOString();

    const nextTickets = tickets.map((t) => {
      if (t.deleted || t.spam || t.status === 'Resolved' || t.status === 'Closed') return t;
      const sla = getSlaStateForTicket(t);
      if (sla.state === 'breached') {
        breached.push({ id: t.id, ticketNumber: t.ticketNumber, subject: t.subject, label: sla.label });
        if (t.status !== 'Escalated' && Number(t.escalationLevel || 0) < 1) {
          const hist = Array.isArray(t.history) ? [...(t.history as GenericRecord[])] : [];
          hist.push({
            id: makeId('hist'),
            actor: 'SLA Monitor',
            action: `Flagged overdue (${sla.label})`,
            timestamp: nowIso,
          });
          notifications.unshift({
            id: makeId('notif'),
            title: `SLA Breached: #${String(t.ticketNumber)}`,
            body: String(t.subject),
            time: 'just now',
            group: 'Today',
            read: false,
            ticketId: t.id,
            kind: 'sla',
          });
          return { ...t, escalationLevel: 1, history: hist, updatedAt: nowIso };
        }
      }
      return t;
    });

    setArray('tickets', nextTickets);
    setArray('notifications', notifications.slice(0, 100));
    recordLog('POST', '/api/sla/check', 200, `Checked SLA; ${breached.length} overdue`);
    if (breached.length > 0) {
      void dispatchWebhooks('sla.breached', { count: breached.length, tickets: breached.slice(0, 10) });
    }
    res.json({ data: { checkedAt: nowIso, breachedCount: breached.length, breached } });
  });

  // ---- Generic REST helper for workspace entity arrays ----
  function registerEntityCrud(
    basePath: string,
    key: string,
    prefix: string,
    requiredField: string,
    writePermission?: string
  ) {
    app.get(basePath, (_req: Request, res: Response) => {
      if (!ensureWorkspaceInitialized(res)) return;
      res.json({ data: getArray(key) });
    });

    app.post(basePath, (req: Request, res: Response) => {
      if (!ensureWorkspaceInitialized(res)) return;
      if (writePermission && !requirePermission(req, res, writePermission, false)) return;
      const body = (req.body || {}) as GenericRecord;
      if (!cleanString(body[requiredField], 240)) {
        res.status(400).json({ error: `${requiredField} is required` });
        return;
      }
      const items = getArray(key);
      const id = isSafeKey(body.id) ? String(body.id) : makeId(prefix);
      let extraArticleFields: GenericRecord = {};
      if (key === 'articles') {
        const existingCode = cleanString(body.kbCode, 32).toUpperCase();
        if (existingCode) {
          extraArticleFields = { kbCode: existingCode };
        } else {
          let maxNum = 1000;
          items.forEach((item, idx) => {
            const raw = cleanString(item.kbCode, 32);
            const code = raw
              ? raw.toUpperCase()
              : (() => {
                  const m = String(item.id || '').match(/^kb_(\d+)$/i);
                  return m ? `KB-${1000 + Number(m[1])}` : `KB-${1001 + idx}`;
                })();
            const nm = code.match(/(\d+)$/);
            if (nm && Number(nm[1]) > maxNum) maxNum = Number(nm[1]);
          });
          extraArticleFields = { kbCode: `KB-${maxNum + 1}` };
        }
      }
      const record: GenericRecord = {
        ...body,
        ...extraArticleFields,
        id,
        createdAt: body.createdAt || new Date().toISOString(),
      };
      const existingIdx = items.findIndex((i) => i.id === id);
      if (existingIdx >= 0) items[existingIdx] = record;
      else items.unshift(record);
      setArray(key, items);
      if (key === 'articles' && workspaceSnapshot) {
        void upsertKbVectorSafe(workspaceSnapshot, record);
      }
      recordLog('POST', basePath, 201, `Saved ${key} record ${id}`);
      res.status(201).json({ data: record });
    });

    app.patch(`${basePath}/:id`, (req: Request, res: Response) => {
      if (!ensureWorkspaceInitialized(res)) return;
      if (writePermission && !requirePermission(req, res, writePermission, false)) return;
      const items = getArray(key);
      const idx = items.findIndex((i) => i.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: `${key} record not found` });
        return;
      }
      const body = (req.body || {}) as GenericRecord;
      delete body.id;
      items[idx] = { ...items[idx], ...body, updatedAt: new Date().toISOString() };
      setArray(key, items);
      if (key === 'articles' && workspaceSnapshot) {
        void upsertKbVectorSafe(workspaceSnapshot, items[idx]);
      }
      recordLog('PATCH', `${basePath}/${String(req.params.id)}`, 200, `Updated ${key} record`);
      res.json({ data: items[idx] });
    });

    app.delete(`${basePath}/:id`, (req: Request, res: Response) => {
      if (!ensureWorkspaceInitialized(res)) return;
      if (writePermission && !requirePermission(req, res, writePermission, false)) return;
      const items = getArray(key);
      const next = items.filter((i) => i.id !== req.params.id);
      if (next.length === items.length) {
        res.status(404).json({ error: `${key} record not found` });
        return;
      }
      setArray(key, next);
      if (key === 'articles') {
        const filteredVecs = getArray('vectorIndex').filter((v) => v.id !== `vec_kb_${String(req.params.id)}`);
        setArray('vectorIndex', filteredVecs);
      }
      recordLog('DELETE', `${basePath}/${String(req.params.id)}`, 200, `Deleted ${key} record`);
      res.json({ data: { deleted: true } });
    });
  }

  registerEntityCrud('/api/customers', 'customers', 'cus', 'name');
  registerEntityCrud('/api/accounts', 'accounts', 'acc', 'name');
  registerEntityCrud('/api/articles', 'articles', 'kb', 'title');
  registerEntityCrud('/api/tasks', 'tasks', 'tsk', 'title');
  registerEntityCrud('/api/calls', 'calls', 'call', 'customerId');
  registerEntityCrud('/api/events', 'events', 'ev', 'title');
  registerEntityCrud('/api/departments', 'departments', 'dep', 'name', 'manageDepartments');
  // /api/agents is handled below with strict Admin-only RBAC, email uniqueness & last-admin guards
  registerEntityCrud('/api/sla-policies', 'slaPolicies', 'sla', 'name', 'manageSla');
  registerEntityCrud('/api/automations', 'automations', 'auto', 'name', 'manageAutomations');
  registerEntityCrud('/api/macros', 'macros', 'mac', 'name', 'manageAutomations');
  registerEntityCrud('/api/views', 'savedViews', 'view', 'name');

  app.post('/api/articles/:id/vote', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const articles = getArray('articles');
    const idx = articles.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Article not found' });
      return;
    }
    const helpful = Boolean((req.body as { helpful?: boolean })?.helpful);
    articles[idx] = {
      ...articles[idx],
      helpfulYes: (Number(articles[idx].helpfulYes) || 0) + (helpful ? 1 : 0),
      helpfulNo: (Number(articles[idx].helpfulNo) || 0) + (!helpful ? 1 : 0),
    };
    setArray('articles', articles);
    res.json({ data: articles[idx] });
  });

  app.get('/api/blueprint', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: getArray('blueprint') });
  });

  app.put('/api/blueprint', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    if (!Array.isArray(req.body)) {
      res.status(400).json({ error: 'Expected array of blueprint transitions' });
      return;
    }
    setArray('blueprint', req.body as GenericRecord[]);
    recordLog('PUT', '/api/blueprint', 200, `Saved ${req.body.length} transitions`);
    res.json({ data: getArray('blueprint') });
  });

  // ---- Webhooks (SSRF-safe URL validation) ----
  app.get('/api/webhooks', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: getArray('webhooks') });
  });

  app.post('/api/webhooks', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    if (!requirePermission(req, res, 'manageApiWebhooks', true)) return;
    const body = (req.body || {}) as GenericRecord;
    const name = cleanString(body.name, 100);
    const safeUrl = validateWebhookUrl(body.url);
    if (!name || !safeUrl) {
      res.status(400).json({
        error: 'Provide a webhook name and a valid public http(s) URL (localhost/private IPs are blocked).',
      });
      return;
    }
    const allowedEvents = ['ticket.created', 'ticket.updated', 'ticket.replied', 'sla.breached'];
    const events = Array.isArray(body.events)
      ? body.events.map(String).filter((e) => allowedEvents.includes(e))
      : ['ticket.created'];
    const hooks = getArray('webhooks');
    const hook: GenericRecord = {
      id: isSafeKey(body.id) ? String(body.id) : makeId('wh'),
      name,
      url: safeUrl,
      events: events.length ? events : ['ticket.created'],
      active: body.active !== false,
      lastStatus: null,
    };
    const idx = hooks.findIndex((h) => h.id === hook.id);
    if (idx >= 0) hooks[idx] = hook;
    else hooks.unshift(hook);
    setArray('webhooks', hooks);
    recordLog('POST', '/api/webhooks', 201, `Configured webhook ${name}`);
    res.status(201).json({ data: hook });
  });

  app.delete('/api/webhooks/:id', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    if (!requirePermission(req, res, 'manageApiWebhooks', true)) return;
    const hooks = getArray('webhooks');
    setArray(
      'webhooks',
      hooks.filter((h) => h.id !== req.params.id)
    );
    recordLog('DELETE', `/api/webhooks/${req.params.id}`, 200, 'Deleted webhook');
    res.json({ data: { deleted: true } });
  });

  app.post('/api/webhooks/:id/test', async (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    if (!requirePermission(req, res, 'manageApiWebhooks', true)) return;
    const hooks = getArray('webhooks') as unknown as WebhookConfig[];
    const hook = hooks.find((h) => h.id === req.params.id);
    if (!hook) {
      res.status(404).json({ error: 'Webhook not found' });
      return;
    }
    const safeUrl = validateWebhookUrl(hook.url);
    if (!safeUrl) {
      res.status(400).json({ error: 'Webhook URL is invalid or blocked by security policy' });
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(safeUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-idesk-event': 'webhook.test' },
        body: JSON.stringify({ event: 'webhook.test', timestamp: new Date().toISOString() }),
        signal: controller.signal,
        redirect: 'manual',
      });
      clearTimeout(timer);
      hook.lastStatus = resp.status;
      hook.lastTriggeredAt = new Date().toISOString();
      schedulePersist();
      recordLog('POST', `/api/webhooks/${req.params.id}/test`, resp.status, `Test ping -> HTTP ${resp.status}`);
      res.json({ data: { status: resp.status, ok: resp.ok } });
    } catch {
      hook.lastStatus = 0;
      hook.lastTriggeredAt = new Date().toISOString();
      schedulePersist();
      res.status(502).json({ error: 'Unable to reach webhook endpoint' });
    }
  });

  // ---- Admin Auth, RBAC, Agent Provisioning, Workforce & Security APIs ----
  app.get('/api/admin/auth/status', (req: Request, res: Response) => {
    const envConfigured = Boolean((process.env.ADMIN_ACCESS_PASSCODE || '').trim());
    const claimed = Boolean(adminCredential);
    const session = isValidAdminSession(req);
    res.json({
      data: {
        envConfigured,
        claimed,
        lockActive: envConfigured || claimed,
        sessionValid: session.valid,
        expiresAt: session.expiresAt ? new Date(session.expiresAt).toISOString() : null,
      },
    });
  });

  app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
    if ((process.env.ADMIN_ACCESS_PASSCODE || '').trim()) {
      res.status(409).json({ error: 'Admin passcode is managed via server environment configuration.' });
      return;
    }
    if (adminCredential) {
      res.status(409).json({ error: 'Admin passcode has already been configured.' });
      return;
    }
    const caller = requirePermission(req, res, 'manageSecurity', false);
    if (!caller) return;
    const passcode = cleanString((req.body as GenericRecord)?.passcode, 128);
    if (passcode.length < 8) {
      res.status(400).json({ error: 'Admin passcode must be at least 8 characters long.' });
      return;
    }
    const { salt, hash } = hashPasscode(passcode);
    adminCredential = { salt, hash, createdAt: new Date().toISOString() };
    writeStoreToDiskNow();

    const token = crypto.randomBytes(32).toString('hex');
    const timeoutMins = Number((workspaceSnapshot?.security as GenericRecord | undefined)?.sessionTimeoutMins) || 480;
    const expiresAt = Date.now() + Math.max(15, Math.min(1440, timeoutMins)) * 60000;
    adminSessions.set(token, { createdAt: Date.now(), expiresAt, agentId: String(caller.id) });
    appendAdminAudit(caller, 'Enabled Admin Passcode protection', 'Admin Security', 'Security');
    recordLog('POST', '/api/admin/auth/setup', 201, 'Admin passcode claimed');
    res.status(201).json({
      data: { token, expiresAt: new Date(expiresAt).toISOString() },
    });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageSecurity', false);
    if (!caller) return;
    const ipKey = `admin-lock:${getClientIp(req)}:${String(caller.id)}`;
    const rate = checkRateLimit(ipKey, 8, 15 * 60000);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSecs));
      res.status(429).json({ error: `Too many passcode attempts. Try again in ${rate.retryAfterSecs}s.` });
      return;
    }
    if (!isAdminLockActive()) {
      res.status(400).json({ error: 'No Admin passcode is configured yet.' });
      return;
    }
    const passcode = cleanString((req.body as GenericRecord)?.passcode, 128);
    if (!passcode || !verifyPasscodeAgainstStore(passcode)) {
      recordFailedAttempt(ipKey, 15 * 60000);
      res.status(401).json({ error: 'Invalid Admin passcode.' });
      return;
    }
    clearRateLimit(ipKey);
    const token = crypto.randomBytes(32).toString('hex');
    const timeoutMins = Number((workspaceSnapshot?.security as GenericRecord | undefined)?.sessionTimeoutMins) || 480;
    const expiresAt = Date.now() + Math.max(15, Math.min(1440, timeoutMins)) * 60000;
    adminSessions.set(token, { createdAt: Date.now(), expiresAt, agentId: String(caller.id) });
    recordLog('POST', '/api/admin/auth/login', 200, 'Admin session unlocked');
    res.json({
      data: { token, expiresAt: new Date(expiresAt).toISOString() },
    });
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
    const extraToken = cleanString(req.header('x-admin-token'), 200);
    if (extraToken) adminSessions.delete(extraToken);
    const token = getBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ data: { loggedOut: true } });
  });

  app.get('/api/admin/overview', (req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    const agents = getArray('agents');
    const teams = getArray('teams');
    const shifts = getArray('shifts');
    const audit = getArray('adminAudit');
    res.json({
      data: {
        totalAgents: agents.length,
        activeAgents: agents.filter((a) => a.active !== false).length,
        suspendedAgents: agents.filter((a) => a.active === false).length,
        adminCount: agents.filter((a) => (a.role === 'Admin' || a.role === 'Super Admin') && a.active !== false).length,
        totalTeams: teams.length,
        activeShifts: shifts.filter((s) => s.active !== false).length,
        auditCount: audit.length,
        lockActive: isAdminLockActive(),
      },
    });
  });

  app.get('/api/rbac/roles', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: workspaceSnapshot!.rolePermissions || {} });
  });

  app.put('/api/rbac/roles', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageRbac', true);
    if (!caller) return;
    const incoming = (req.body as { rolePermissions?: GenericRecord } | GenericRecord)?.rolePermissions ?? req.body;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      res.status(400).json({ error: 'Invalid RBAC permissions payload.' });
      return;
    }
    const sanitized: GenericRecord = {};
    for (const role of VALID_ROLES) {
      const src = (incoming as GenericRecord)[role];
      if (!src || typeof src !== 'object') {
        if (role === 'Super Admin') {
          const saMap: GenericRecord = {};
          for (const perm of ALL_PERMISSION_KEYS) saMap[perm] = true;
          sanitized[role] = saMap;
          continue;
        }
        res.status(400).json({ error: `Missing permission map for role "${role}".` });
        return;
      }
      const roleMap: GenericRecord = {};
      for (const perm of ALL_PERMISSION_KEYS) {
        roleMap[perm] = Boolean((src as GenericRecord)[perm]);
      }
      // Lockout protection: Super Admin always has all rights; Admin keeps core admin governance rights
      if (role === 'Super Admin') {
        for (const perm of ALL_PERMISSION_KEYS) roleMap[perm] = true;
      }
      if (role === 'Admin') {
        roleMap.manageRbac = true;
        roleMap.manageAgents = true;
        roleMap.manageSecurity = true;
        roleMap.manageWorkforce = true;
      }
      sanitized[role] = roleMap;
    }
    workspaceSnapshot!.rolePermissions = sanitized;
    appendAdminAudit(caller, 'Updated RBAC permissions matrix', 'All Roles', 'RBAC');
    recordLog('PUT', '/api/rbac/roles', 200, `RBAC updated by ${String(caller.name)}`);
    schedulePersist();
    res.json({ data: sanitized });
  });

  app.get('/api/agents', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: getArray('agents') });
  });

  app.post('/api/agents', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAgents', true);
    if (!caller) return;
    const body = (req.body || {}) as GenericRecord;
    const name = cleanString(body.name, 100);
    const email = cleanString(body.email, 180).toLowerCase();
    const rawUsername = normalizeUsername(body.username);
    const username = rawUsername || (email ? normalizeUsername(email.split('@')[0]) : '');
    const role = cleanString(body.role, 40) as (typeof VALID_ROLES)[number];
    const initialPassword = typeof body.initialPassword === 'string' ? body.initialPassword : '';
    if (!name || !isValidEmail(email)) {
      res.status(400).json({ error: 'Valid full name and email address are required.' });
      return;
    }
    if (!isValidUsername(username)) {
      res.status(400).json({ error: 'Username must be 3–48 characters using letters, numbers, dots, underscores, or hyphens.' });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    // Strict hierarchy enforcement:
    // - Nobody creates extra Super Admin accounts via API
    // - Only Super Admin can create Admin accounts
    // - Admins can only create agent/staff profiles (Support Lead, Senior Agent, Agent, Viewer)
    if (role === 'Super Admin') {
      res.status(403).json({ error: 'Super Admin accounts can only be configured on the server.' });
      return;
    }
    if (role === 'Admin' && !isSuperAdminAgent(caller)) {
      res.status(403).json({ error: 'Only the Super Admin can create Admin accounts. Admins can only create agent profiles.' });
      return;
    }
    const pwErr = validateNewPassword(initialPassword);
    if (pwErr) {
      res.status(400).json({ error: `Initial password invalid: ${pwErr}` });
      return;
    }
    const agents = getArray('agents');
    if (agents.some((a) => normalizeUsername(a.username) === username)) {
      res.status(409).json({ error: `Username "${username}" is already taken.` });
      return;
    }
    if (agents.some((a) => String(a.email).toLowerCase() === email)) {
      res.status(409).json({ error: `An account with email "${email}" already exists.` });
      return;
    }
    const validDepts = new Set(getArray('departments').map((d) => String(d.id)));
    const departmentIds = Array.isArray(body.departmentIds)
      ? body.departmentIds.map((x) => String(x)).filter((id) => validDepts.has(id))
      : [];
    const skills = Array.isArray(body.skills)
      ? body.skills.map((s) => cleanString(s, 40)).filter(Boolean).slice(0, 12)
      : [];
    const hourlyRate = Math.max(0, Math.min(1000, Number(body.hourlyRate) || 85));
    const maxConcurrentTickets = Math.max(1, Math.min(200, Number(body.maxConcurrentTickets) || 12));
    const nowIso = new Date().toISOString();
    const newAgent: GenericRecord = {
      id: makeId('ag'),
      username,
      name,
      email,
      role,
      departmentIds: departmentIds.length ? departmentIds : Array.from(validDepts).slice(0, 1),
      presence: 'Offline',
      hourlyRate,
      active: body.active !== false,
      maxConcurrentTickets,
      skills,
      teamId: cleanString(body.teamId, 80) || undefined,
      shiftLabel: cleanString(body.shiftLabel, 80) || 'Day (09:00–17:00)',
      lastActiveAt: nowIso,
    };
    const { salt, hash } = hashPasscode(initialPassword);
    authUsers.set(String(newAgent.id), {
      agentId: String(newAgent.id),
      username,
      email,
      salt,
      hash,
      mustChangePassword: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setArray('agents', [...agents, newAgent]);
    writeStoreToDiskNow();
    appendAdminAudit(caller, `Provisioned ${role} account for ${name} (@${username})`, email, 'Agents');
    recordLog('POST', '/api/agents', 201, `Created ${role} ${name} (@${username})`);
    res.status(201).json({ data: newAgent });
  });

  app.patch('/api/agents/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAgents', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const agents = getArray('agents');
    const target = agents.find((a) => String(a.id) === id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const callerIsSuper = isSuperAdminAgent(caller);
    const targetIsSuper = String(target.role) === 'Super Admin';
    const targetIsAdmin = String(target.role) === 'Admin';
    const nextRole = body.role ? (cleanString(body.role, 40) as (typeof VALID_ROLES)[number]) : (String(target.role) as (typeof VALID_ROLES)[number]);
    if (!VALID_ROLES.includes(nextRole)) {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    // Strict hierarchy checks
    if (targetIsSuper && !callerIsSuper) {
      res.status(403).json({ error: 'Only the Super Admin can modify a Super Admin account.' });
      return;
    }
    if (targetIsAdmin && !callerIsSuper && String(target.id) !== String(caller.id)) {
      res.status(403).json({ error: 'Only the Super Admin can modify Admin accounts.' });
      return;
    }
    if (nextRole === 'Super Admin' && !targetIsSuper) {
      res.status(403).json({ error: 'Super Admin role cannot be assigned through this panel.' });
      return;
    }
    if (nextRole === 'Admin' && !targetIsAdmin && !callerIsSuper) {
      res.status(403).json({ error: 'Only the Super Admin can promote accounts to Admin.' });
      return;
    }
    if (targetIsAdmin && nextRole !== 'Admin' && !callerIsSuper) {
      res.status(403).json({ error: 'Only the Super Admin can change an Admin account role.' });
      return;
    }
    const nextActive = typeof body.active === 'boolean' ? body.active : target.active !== false;
    if (targetIsSuper && (!nextActive || nextRole !== 'Super Admin')) {
      res.status(400).json({ error: 'The Super Admin account cannot be demoted or suspended.' });
      return;
    }
    let validatedUsername: string | null = null;
    if (typeof body.username === 'string' && body.username.trim()) {
      const nextUsername = normalizeUsername(body.username);
      if (!isValidUsername(nextUsername)) {
        res.status(400).json({ error: 'Username must be 3–48 characters using letters, numbers, dots, underscores, or hyphens.' });
        return;
      }
      if (agents.some((a) => String(a.id) !== id && normalizeUsername(a.username) === nextUsername)) {
        res.status(409).json({ error: `Username "${nextUsername}" is already taken.` });
        return;
      }
      validatedUsername = nextUsername;
    }
    let validatedEmail: string | null = null;
    if (typeof body.email === 'string') {
      const nextEmail = cleanString(body.email, 180).toLowerCase();
      if (!isValidEmail(nextEmail)) {
        res.status(400).json({ error: 'Invalid email address.' });
        return;
      }
      if (agents.some((a) => String(a.id) !== id && String(a.email).toLowerCase() === nextEmail)) {
        res.status(409).json({ error: 'Another account already uses that email address.' });
        return;
      }
      validatedEmail = nextEmail;
    }
    if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
      const pwErr = validateNewPassword(body.newPassword);
      if (pwErr) {
        res.status(400).json({ error: `New password invalid: ${pwErr}` });
        return;
      }
    }
    if (validatedUsername) {
      target.username = validatedUsername;
      const existingCred = authUsers.get(id);
      if (existingCred) {
        existingCred.username = validatedUsername;
        existingCred.updatedAt = new Date().toISOString();
      }
    }
    if (typeof body.name === 'string' && body.name.trim()) target.name = cleanString(body.name, 100);
    if (validatedEmail) {
      target.email = validatedEmail;
      const existingCred = authUsers.get(id);
      if (existingCred) {
        existingCred.email = validatedEmail;
        existingCred.updatedAt = new Date().toISOString();
      }
    }
    if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
      const nowIso = new Date().toISOString();
      const { salt, hash } = hashPasscode(body.newPassword);
      authUsers.set(id, {
        agentId: id,
        username: normalizeUsername(target.username || String(target.email).split('@')[0]),
        email: String(target.email).toLowerCase(),
        salt,
        hash,
        mustChangePassword: true,
        createdAt: authUsers.get(id)?.createdAt || nowIso,
        updatedAt: nowIso,
      });
      revokeSessionsForAgent(id);
    }
    target.role = nextRole;
    target.active = nextActive;
    if (typeof body.hourlyRate === 'number' && Number.isFinite(body.hourlyRate)) {
      target.hourlyRate = Math.max(0, Math.min(1000, body.hourlyRate));
    }
    if (typeof body.maxConcurrentTickets === 'number' && Number.isFinite(body.maxConcurrentTickets)) {
      target.maxConcurrentTickets = Math.max(1, Math.min(200, Math.round(body.maxConcurrentTickets)));
    }
    if (Array.isArray(body.departmentIds)) {
      const validDepts = new Set(getArray('departments').map((d) => String(d.id)));
      target.departmentIds = body.departmentIds.map((x) => String(x)).filter((d) => validDepts.has(d));
    }
    if (Array.isArray(body.skills)) {
      target.skills = body.skills.map((s) => cleanString(s, 40)).filter(Boolean).slice(0, 12);
    }
    if (typeof body.teamId === 'string') target.teamId = cleanString(body.teamId, 80) || undefined;
    if (typeof body.shiftLabel === 'string') target.shiftLabel = cleanString(body.shiftLabel, 80);
    if (!nextActive) {
      target.presence = 'Offline';
      revokeSessionsForAgent(id);
    }

    setArray('agents', [...agents]);
    writeStoreToDiskNow();
    appendAdminAudit(
      caller,
      `Updated account ${String(target.name)} (Role: ${nextRole}, Status: ${nextActive ? 'Active' : 'Suspended'}${body.newPassword ? ', Password reset' : ''})`,
      String(target.email),
      'Agents'
    );
    recordLog('PATCH', `/api/agents/${id}`, 200, `Updated account ${String(target.name)}`);
    res.json({ data: target });
  });

  app.delete('/api/agents/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAgents', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const agents = getArray('agents');
    const target = agents.find((a) => String(a.id) === id);
    if (!target) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (String(target.role) === 'Super Admin') {
      res.status(403).json({ error: 'The Super Admin account cannot be deleted.' });
      return;
    }
    if (String(target.role) === 'Admin' && !isSuperAdminAgent(caller)) {
      res.status(403).json({ error: 'Only the Super Admin can delete Admin accounts.' });
      return;
    }
    if (String(target.id) === String(caller.id)) {
      res.status(400).json({ error: 'You cannot delete the currently signed-in account.' });
      return;
    }
    authUsers.delete(id);
    revokeSessionsForAgent(id);
    setArray('agents', agents.filter((a) => String(a.id) !== id));
    writeStoreToDiskNow();
    appendAdminAudit(caller, `Removed account access for ${String(target.name)}`, String(target.email), 'Agents');
    recordLog('DELETE', `/api/agents/${id}`, 200, `Deleted account ${String(target.name)}`);
    res.json({ data: { deleted: true, id } });
  });

  app.get('/api/teams', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: getArray('teams') });
  });

  app.post('/api/teams', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageWorkforce', true);
    if (!caller) return;
    const body = (req.body || {}) as GenericRecord;
    const name = cleanString(body.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Team name is required.' });
      return;
    }
    const routingMode = VALID_ROUTING.includes(cleanString(body.routingMode, 30) as (typeof VALID_ROUTING)[number])
      ? cleanString(body.routingMode, 30)
      : 'load_balanced';
    const team: GenericRecord = {
      id: makeId('team'),
      name,
      departmentId: cleanString(body.departmentId, 80) || String(getArray('departments')[0]?.id || 'dep_support'),
      leadId: cleanString(body.leadId, 80) || undefined,
      description: cleanString(body.description, 240),
      memberIds: Array.isArray(body.memberIds) ? body.memberIds.map((x) => String(x)).filter(Boolean) : [],
      routingMode,
      maxCapacityPerAgent: Math.max(1, Math.min(200, Number(body.maxCapacityPerAgent) || 12)),
    };
    const teams = getArray('teams');
    setArray('teams', [...teams, team]);
    appendAdminAudit(caller, `Created workforce team "${name}"`, name, 'Workforce');
    recordLog('POST', '/api/teams', 201, `Created team ${name}`);
    res.status(201).json({ data: team });
  });

  app.patch('/api/teams/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageWorkforce', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const teams = getArray('teams');
    const team = teams.find((t) => String(t.id) === id);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    if (typeof body.name === 'string' && body.name.trim()) team.name = cleanString(body.name, 100);
    if (typeof body.description === 'string') team.description = cleanString(body.description, 240);
    if (typeof body.departmentId === 'string') team.departmentId = cleanString(body.departmentId, 80);
    if (typeof body.leadId === 'string') team.leadId = cleanString(body.leadId, 80) || undefined;
    if (Array.isArray(body.memberIds)) team.memberIds = body.memberIds.map((x) => String(x)).filter(Boolean);
    if (VALID_ROUTING.includes(cleanString(body.routingMode, 30) as (typeof VALID_ROUTING)[number])) {
      team.routingMode = cleanString(body.routingMode, 30);
    }
    if (typeof body.maxCapacityPerAgent === 'number' && Number.isFinite(body.maxCapacityPerAgent)) {
      team.maxCapacityPerAgent = Math.max(1, Math.min(200, Math.round(body.maxCapacityPerAgent)));
    }
    setArray('teams', [...teams]);
    appendAdminAudit(caller, `Updated workforce team "${String(team.name)}"`, String(team.name), 'Workforce');
    res.json({ data: team });
  });

  app.delete('/api/teams/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageWorkforce', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const teams = getArray('teams');
    const target = teams.find((t) => String(t.id) === id);
    if (!target) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    setArray('teams', teams.filter((t) => String(t.id) !== id));
    appendAdminAudit(caller, `Deleted workforce team "${String(target.name)}"`, String(target.name), 'Workforce');
    res.json({ data: { deleted: true, id } });
  });

  app.get('/api/workforce/shifts', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: getArray('shifts') });
  });

  app.post('/api/workforce/shifts', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageWorkforce', true);
    if (!caller) return;
    const body = (req.body || {}) as GenericRecord;
    const label = cleanString(body.label, 100);
    const agentId = cleanString(body.agentId, 80);
    if (!label || !agentId) {
      res.status(400).json({ error: 'Shift label and assigned agent are required.' });
      return;
    }
    const shift: GenericRecord = {
      id: makeId('sh'),
      agentId,
      label,
      days: Array.isArray(body.days) && body.days.length ? body.days.map((d) => cleanString(d, 10)) : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      startTime: cleanString(body.startTime, 10) || '09:00',
      endTime: cleanString(body.endTime, 10) || '17:00',
      timezone: cleanString(body.timezone, 60) || 'UTC',
      shiftType: ['Primary', 'Backup', 'On-Call', 'Weekend'].includes(cleanString(body.shiftType, 20))
        ? cleanString(body.shiftType, 20)
        : 'Primary',
      maxTickets: Math.max(1, Math.min(200, Number(body.maxTickets) || 12)),
      active: body.active !== false,
    };
    const shifts = getArray('shifts');
    setArray('shifts', [...shifts, shift]);
    appendAdminAudit(caller, `Added shift "${label}"`, agentId, 'Workforce');
    res.status(201).json({ data: shift });
  });

  app.patch('/api/workforce/shifts/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageWorkforce', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const shifts = getArray('shifts');
    const shift = shifts.find((s) => String(s.id) === id);
    if (!shift) {
      res.status(404).json({ error: 'Shift not found.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    if (typeof body.active === 'boolean') shift.active = body.active;
    if (typeof body.agentId === 'string' && body.agentId.trim()) shift.agentId = cleanString(body.agentId, 80);
    if (typeof body.label === 'string' && body.label.trim()) shift.label = cleanString(body.label, 100);
    if (Array.isArray(body.days) && body.days.length) {
      shift.days = body.days.map((d) => cleanString(d, 10)).filter(Boolean);
    }
    if (typeof body.startTime === 'string') shift.startTime = cleanString(body.startTime, 10);
    if (typeof body.endTime === 'string') shift.endTime = cleanString(body.endTime, 10);
    if (typeof body.timezone === 'string' && body.timezone.trim()) shift.timezone = cleanString(body.timezone, 60);
    if (['Primary', 'Backup', 'On-Call', 'Weekend'].includes(cleanString(body.shiftType, 20))) {
      shift.shiftType = cleanString(body.shiftType, 20);
    }
    if (typeof body.maxTickets === 'number' && Number.isFinite(body.maxTickets)) {
      shift.maxTickets = Math.max(1, Math.min(200, Math.round(body.maxTickets)));
    }
    setArray('shifts', [...shifts]);
    appendAdminAudit(caller, `Updated shift "${String(shift.label)}"`, String(shift.agentId), 'Workforce');
    res.json({ data: shift });
  });

  app.delete('/api/workforce/shifts/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageWorkforce', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const shifts = getArray('shifts');
    const target = shifts.find((s) => String(s.id) === id);
    if (!target) {
      res.status(404).json({ error: 'Shift not found.' });
      return;
    }
    setArray('shifts', shifts.filter((s) => String(s.id) !== id));
    appendAdminAudit(caller, `Removed shift "${String(target.label)}"`, String(target.agentId), 'Workforce');
    res.json({ data: { deleted: true, id } });
  });

  app.get('/api/admin/security', (_req: Request, res: Response) => {
    if (!ensureWorkspaceInitialized(res)) return;
    res.json({ data: workspaceSnapshot!.security || {} });
  });

  app.put('/api/admin/security', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageSecurity', true);
    if (!caller) return;
    const body = (req.body || {}) as GenericRecord;
    const current = (workspaceSnapshot!.security || {}) as GenericRecord;
    const next: GenericRecord = {
      sessionTimeoutMins: Math.max(15, Math.min(1440, Number(body.sessionTimeoutMins ?? current.sessionTimeoutMins) || 480)),
      requireMfaForAdmins: typeof body.requireMfaForAdmins === 'boolean' ? body.requireMfaForAdmins : Boolean(current.requireMfaForAdmins),
      enforceStrongPasswords: typeof body.enforceStrongPasswords === 'boolean' ? body.enforceStrongPasswords : Boolean(current.enforceStrongPasswords),
      allowedEmailDomains: cleanString(body.allowedEmailDomains ?? current.allowedEmailDomains, 300),
      publicPortalEnabled: typeof body.publicPortalEnabled === 'boolean' ? body.publicPortalEnabled : current.publicPortalEnabled !== false,
      autoAssignStrategy: VALID_ROUTING.includes(cleanString(body.autoAssignStrategy, 30) as (typeof VALID_ROUTING)[number])
        ? cleanString(body.autoAssignStrategy, 30)
        : (current.autoAssignStrategy || 'load_balanced'),
      defaultMaxConcurrentTickets: Math.max(1, Math.min(200, Number(body.defaultMaxConcurrentTickets ?? current.defaultMaxConcurrentTickets) || 12)),
      dataRetentionDays: Math.max(30, Math.min(3650, Number(body.dataRetentionDays ?? current.dataRetentionDays) || 365)),
      auditLoggingEnabled: typeof body.auditLoggingEnabled === 'boolean' ? body.auditLoggingEnabled : current.auditLoggingEnabled !== false,
      allowAgentExport: typeof body.allowAgentExport === 'boolean' ? body.allowAgentExport : Boolean(current.allowAgentExport),
    };
    workspaceSnapshot!.security = next;
    appendAdminAudit(caller, 'Updated workspace security & access policies', 'Security Settings', 'Security');
    recordLog('PUT', '/api/admin/security', 200, 'Security policies updated');
    schedulePersist();
    res.json({ data: next });
  });

  app.get('/api/admin/audit', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'viewAdminAudit', false);
    if (!caller) return;
    res.json({ data: getArray('adminAudit').slice(0, 120) });
  });

  // ---- AI Automation, Tiering, Vector Search & Internal Logs ----
  app.get('/api/ai/settings', (_req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const vectorIndex = getArray('vectorIndex');
    const kbVectors = vectorIndex.filter((v) => v.kind === 'kb').length;
    const ticketVectors = vectorIndex.filter((v) => v.kind === 'ticket').length;
    res.json({
      data: {
        settings: getAiSettings(ws),
        apiKeyConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
        kbVectors,
        ticketVectors,
        totalVectors: vectorIndex.length,
      },
    });
  });

  app.put('/api/ai/settings', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAutomations', false);
    if (!caller) return;
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const body = (req.body || {}) as GenericRecord;
    const current = getAiSettings(ws);
    const mode = body.mode === 'ai_powered' || body.mode === 'manual' ? body.mode : current.mode;
    const enabledChannels = Array.isArray(body.enabledChannels)
      ? body.enabledChannels
          .map(String)
          .filter((c) => VALID_CHANNELS.includes(c as (typeof VALID_CHANNELS)[number]))
      : (current.enabledChannels as string[]);

    const next: GenericRecord = {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : Boolean(current.enabled),
      mode,
      enabledChannels,
      autoResolveTier1:
        typeof body.autoResolveTier1 === 'boolean' ? body.autoResolveTier1 : Boolean(current.autoResolveTier1),
      minConfidenceTier1: Math.max(
        0.5,
        Math.min(0.99, Number(body.minConfidenceTier1 ?? current.minConfidenceTier1) || 0.8)
      ),
      autoCreateTier2Ticket:
        typeof body.autoCreateTier2Ticket === 'boolean'
          ? body.autoCreateTier2Ticket
          : current.autoCreateTier2Ticket !== false,
      autoMergeEnabled:
        typeof body.autoMergeEnabled === 'boolean' ? body.autoMergeEnabled : current.autoMergeEnabled !== false,
      mergeSimilarityThreshold: Math.max(
        0.65,
        Math.min(0.98, Number(body.mergeSimilarityThreshold ?? current.mergeSimilarityThreshold) || 0.84)
      ),
      autoVectorizeKb:
        typeof body.autoVectorizeKb === 'boolean' ? body.autoVectorizeKb : current.autoVectorizeKb !== false,
      autoVectorizeTickets:
        typeof body.autoVectorizeTickets === 'boolean'
          ? body.autoVectorizeTickets
          : current.autoVectorizeTickets !== false,
      lastVectorizedAt: current.lastVectorizedAt,
    };
    ws.aiSettings = next;
    appendAdminAudit(
      caller,
      `Updated AI Automation (${next.enabled ? String(next.mode) : 'disabled'})`,
      'AI Automation Settings',
      'System'
    );
    recordLog('PUT', '/api/ai/settings', 200, `AI mode: ${next.enabled ? String(next.mode) : 'off'}`);
    schedulePersist();
    res.json({ data: { settings: next, apiKeyConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()) } });
  });

  app.post('/api/ai/vectorize', async (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAutomations', false);
    if (!caller) return;
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    try {
      const stats = await vectorizeWorkspace(ws);
      recordLog('POST', '/api/ai/vectorize', 200, `Indexed ${stats.kbCount} KB & ${stats.ticketCount} tickets`);
      res.json({ data: stats });
    } catch (err) {
      const status = (err as { status?: number })?.status || 502;
      const message = err instanceof Error ? err.message : 'Failed to build vector index';
      recordLog('POST', '/api/ai/vectorize', status, `Vectorize failed: ${message.slice(0, 80)}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'viewTickets', false);
    if (!caller) return;
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const body = (req.body || {}) as GenericRecord;
    const ticketId = cleanString(body.ticketId, 100);
    if (!ticketId) {
      res.status(400).json({ error: 'ticketId is required' });
      return;
    }
    try {
      const result = await analyzeTicketWithGemini(ws, ticketId, {
        applyAutomation: Boolean(body.applyAutomation),
        actorName: String(caller.name || 'Support Agent'),
        actorId: String(caller.id || ''),
      });
      recordLog(
        'POST',
        '/api/ai/analyze',
        200,
        `AI analyzed ${ticketId} -> ${String(result.analysis.tier)}${result.mergedIntoTicketId ? ' (auto-merged)' : ''}`
      );
      res.json({ data: result });
    } catch (err) {
      const status = (err as { status?: number })?.status || 502;
      const message = err instanceof Error ? err.message : 'AI analysis failed';
      recordLog('POST', '/api/ai/analyze', status, `AI analyze failed: ${message.slice(0, 80)}`);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/tickets/:id/approve', async (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'replyTickets', false);
    if (!caller) return;
    if (!ensureWorkspaceInitialized(res)) return;
    const ticketId = cleanString(req.params.id, 120);
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === ticketId && !t.deleted);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const ticket = tickets[idx];
    const replyText = cleanString(body.body || ticket.aiRecommendedResponse, 8000);
    if (!replyText) {
      res.status(400).json({ error: 'No recommended response text available to approve' });
      return;
    }
    const nowIso = new Date().toISOString();
    const nextStatus =
      body.setStatus && VALID_STATUSES.includes(String(body.setStatus) as (typeof VALID_STATUSES)[number])
        ? String(body.setStatus)
        : String(ticket.status);
    const messages = Array.isArray(ticket.messages) ? [...(ticket.messages as GenericRecord[])] : [];
    messages.push({
      id: makeId('msg'),
      authorType: 'agent',
      authorName: String(caller.name || 'Support Agent'),
      authorEmail: cleanString(caller.email, 254) || undefined,
      channel: ticket.channel,
      body: replyText,
      timestamp: nowIso,
    });
    const hist = Array.isArray(ticket.history) ? [...(ticket.history as GenericRecord[])] : [];
    hist.push({
      id: makeId('hist'),
      actor: String(caller.name || 'Support Agent'),
      action: `Approved & sent AI ${String(ticket.aiTier || 'Tier 2')} draft response`,
      timestamp: nowIso,
    });
    tickets[idx] = {
      ...ticket,
      status: nextStatus,
      messages,
      history: hist,
      updatedAt: nowIso,
      firstRespondedAt: ticket.firstRespondedAt || nowIso,
      resolvedAt:
        (nextStatus === 'Resolved' || nextStatus === 'Closed') && !ticket.resolvedAt ? nowIso : ticket.resolvedAt,
      aiPendingApproval: false,
      aiStatus: 'analyzed',
      aiResolved: nextStatus === 'Resolved' ? true : Boolean(ticket.aiResolved),
      aiResolvedAt: nextStatus === 'Resolved' && !ticket.aiResolvedAt ? nowIso : ticket.aiResolvedAt,
    };
    setArray('tickets', tickets);
    const delivery = await dispatchExternalChannelReply(tickets[idx], replyText);
    appendInternalLog(ticketId, {
      actorType: 'agent',
      actorId: String(caller.id || ''),
      actorName: String(caller.name || 'Support Agent'),
      action: `Approved & sent AI draft (${delivery})`,
      details: `Reviewed and approved ${String(ticket.aiTier || 'Tier 2')} KB-grounded reply via ${String(ticket.channel || 'Chat')}${nextStatus !== ticket.status ? ` (status → ${nextStatus})` : ''}.`,
      tier: ticket.aiTier ? String(ticket.aiTier) : undefined,
      confidence: typeof ticket.aiConfidence === 'number' ? ticket.aiConfidence : undefined,
    });
    recordLog('POST', `/api/ai/tickets/${ticketId}/approve`, 200, `Approved AI draft on #${String(ticket.ticketNumber)} (${delivery})`);
    schedulePersist();
    res.json({ data: getArray('tickets').find((t) => t.id === ticketId), delivery });
  });

  app.post('/api/ai/tickets/:id/reject', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'replyTickets', false);
    if (!caller) return;
    if (!ensureWorkspaceInitialized(res)) return;
    const ticketId = cleanString(req.params.id, 120);
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === ticketId && !t.deleted);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const reason = cleanString(body.reason, 500) || 'Rejected AI draft and handed off to human handling.';
    const nowIso = new Date().toISOString();
    const ticket = tickets[idx];
    const hist = Array.isArray(ticket.history) ? [...(ticket.history as GenericRecord[])] : [];
    hist.push({
      id: makeId('hist'),
      actor: String(caller.name || 'Support Agent'),
      action: `Rejected AI draft — moved to human handling`,
      timestamp: nowIso,
    });
    tickets[idx] = {
      ...ticket,
      aiPendingApproval: false,
      aiStatus: 'human_handoff',
      aiTier: 'Tier 3',
      updatedAt: nowIso,
      history: hist,
    };
    setArray('tickets', tickets);
    appendInternalLog(ticketId, {
      actorType: 'agent',
      actorId: String(caller.id || ''),
      actorName: String(caller.name || 'Support Agent'),
      action: 'Rejected AI draft → Human Handling',
      details: reason,
      tier: 'Tier 3',
    });
    recordLog('POST', `/api/ai/tickets/${ticketId}/reject`, 200, `Rejected AI draft on #${String(ticket.ticketNumber)}`);
    schedulePersist();
    res.json({ data: getArray('tickets').find((t) => t.id === ticketId) });
  });

  app.post('/api/ai/tickets/:id/auto-resolve', async (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'replyTickets', false);
    if (!caller) return;
    if (!ensureWorkspaceInitialized(res)) return;
    const ticketId = cleanString(req.params.id, 120);
    const tickets = getArray('tickets');
    const idx = tickets.findIndex((t) => t.id === ticketId && !t.deleted);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const ticket = tickets[idx];
    const body = (req.body || {}) as GenericRecord;
    const replyText = cleanString(body.body || ticket.aiRecommendedResponse, 8000);
    if (!replyText) {
      res.status(400).json({ error: 'Run AI analysis first so a KB-grounded response is available.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const messages = Array.isArray(ticket.messages) ? [...(ticket.messages as GenericRecord[])] : [];
    messages.push({
      id: makeId('msg'),
      authorType: 'agent',
      authorName: 'iDesk AI Assistant',
      channel: ticket.channel,
      body: replyText,
      timestamp: nowIso,
    });
    const hist = Array.isArray(ticket.history) ? [...(ticket.history as GenericRecord[])] : [];
    hist.push({
      id: makeId('hist'),
      actor: 'iDesk AI Assistant',
      action: `AI auto-resolved ticket (triggered by ${String(caller.name || 'Agent')})`,
      timestamp: nowIso,
    });
    const tags = Array.isArray(ticket.tags) ? [...(ticket.tags as string[])] : [];
    if (!tags.includes('ai-resolved')) tags.push('ai-resolved');
    tickets[idx] = {
      ...ticket,
      status: 'Resolved',
      tags,
      messages,
      history: hist,
      updatedAt: nowIso,
      firstRespondedAt: ticket.firstRespondedAt || nowIso,
      resolvedAt: ticket.resolvedAt || nowIso,
      aiTier: ticket.aiTier || 'Tier 1',
      aiStatus: 'auto_resolved',
      aiResolved: true,
      aiResolvedAt: nowIso,
      aiPendingApproval: false,
    };
    setArray('tickets', tickets);
    const delivery = await dispatchExternalChannelReply(tickets[idx], replyText);
    appendInternalLog(ticketId, {
      actorType: 'ai',
      actorId: String(caller.id || ''),
      actorName: 'iDesk AI Assistant',
      action: `AI Auto-Resolved ticket (${delivery})`,
      details: `KB-grounded response sent and ticket resolved. Initiated by ${String(caller.name || 'Support Agent')}.`,
      tier: String(ticket.aiTier || 'Tier 1'),
      confidence: typeof ticket.aiConfidence === 'number' ? ticket.aiConfidence : undefined,
    });
    recordLog('POST', `/api/ai/tickets/${ticketId}/auto-resolve`, 200, `AI resolved #${String(ticket.ticketNumber)} (${delivery})`);
    schedulePersist();
    res.json({ data: getArray('tickets').find((t) => t.id === ticketId), delivery });
  });

  app.get('/api/ai/stats', (_req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const allTickets = getArray('tickets');
    const live = allTickets.filter((t) => !t.deleted && !t.spam);
    const vectorIndex = getArray('vectorIndex');
    const internalLogs = getArray('internalLogs');
    res.json({
      data: {
        settings: getAiSettings(ws),
        apiKeyConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
        totalLiveTickets: live.length,
        triagedCount: live.filter((t) => Boolean(t.aiTier)).length,
        tier1Count: live.filter((t) => t.aiTier === 'Tier 1').length,
        tier2Count: live.filter((t) => t.aiTier === 'Tier 2').length,
        tier3Count: live.filter((t) => t.aiTier === 'Tier 3').length,
        aiResolvedCount: live.filter((t) => Boolean(t.aiResolved)).length,
        pendingApprovalCount: live.filter(
          (t) => Boolean(t.aiPendingApproval) && t.status !== 'Resolved' && t.status !== 'Closed'
        ).length,
        mergedCasesCount: allTickets.filter((t) => Boolean(t.mergedIntoId)).length,
        kbVectors: vectorIndex.filter((v) => v.kind === 'kb').length,
        ticketVectors: vectorIndex.filter((v) => v.kind === 'ticket').length,
        recentLogs: internalLogs.slice(0, 20),
      },
    });
  });

  app.post('/api/ai/kb/organize', async (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const caller = getCallerAgent(req);
    if (!caller || caller.active === false) {
      res.status(403).json({ error: 'Active agent account required for this action.' });
      return;
    }
    if (
      !serverAgentHasPermission(caller, 'manageKb') &&
      !serverAgentHasPermission(caller, 'manageAutomations')
    ) {
      res.status(403).json({
        error: 'Permission denied: managing Knowledge Base or AI automations is required.',
      });
      return;
    }

    const body = (req.body || {}) as GenericRecord;
    const rawText = cleanString(body.rawText, 60000);
    const instructions = cleanString(body.instructions, 1000);
    const defaultCategory = cleanString(body.defaultCategory, 80);
    const defaultStatus = ['Published', 'Review', 'Draft'].includes(String(body.defaultStatus))
      ? String(body.defaultStatus)
      : 'Draft';
    const defaultVisibility =
      body.defaultVisibility === 'Agents Only' ? 'Agents Only' : 'All Users';
    const allowedStyles: Record<string, string> = {
      auto: 'Auto-Organize: determine the clearest structure and split long documents into multiple focused, self-contained Knowledge Base articles.',
      sop: 'Standard SOP Template: structure each article with sections for Overview, Prerequisites, Step-by-Step Procedure, Verification, and Escalation.',
      troubleshooting:
        'Troubleshooting Runbook Template: structure each article with Symptom, Likely Root Cause, Quick Fix, Advanced Resolution, and Prevention.',
      faq: 'FAQ Collection Template: split content into concise, standalone Q&A articles optimized for Tier 1 AI auto-resolution.',
      help_guide:
        'Customer Help Guide Template: clear, friendly step-by-step instructions written for end users.',
    };
    const styleKey = allowedStyles[String(body.templateStyle)] ? String(body.templateStyle) : 'auto';

    const fileObj =
      body.file && typeof body.file === 'object' && !Array.isArray(body.file)
        ? (body.file as GenericRecord)
        : null;

    const ALLOWED_MIME_TYPES = new Set([
      'application/pdf',
      'text/plain',
      'text/markdown',
      'text/csv',
      'application/json',
      'text/html',
    ]);

    let fileName = '';
    let mimeType = '';
    let pdfBase64 = '';
    let decodedFileText = '';

    if (fileObj) {
      fileName = cleanString(fileObj.name, 160) || 'uploaded-document';
      const rawMime = cleanString(fileObj.mimeType, 100).toLowerCase();
      // Normalize common file extension fallbacks cleanly
      if (rawMime && ALLOWED_MIME_TYPES.has(rawMime)) {
        mimeType = rawMime;
      } else if (/\.pdf$/i.test(fileName)) {
        mimeType = 'application/pdf';
      } else if (/\.md$/i.test(fileName)) {
        mimeType = 'text/markdown';
      } else if (/\.csv$/i.test(fileName)) {
        mimeType = 'text/csv';
      } else if (/\.json$/i.test(fileName)) {
        mimeType = 'application/json';
      } else if (/\.html?$/i.test(fileName)) {
        mimeType = 'text/html';
      } else if (/\.txt$/i.test(fileName)) {
        mimeType = 'text/plain';
      } else {
        res.status(400).json({
          error:
            'Unsupported file type. Upload PDF, TXT, Markdown (.md), CSV, JSON, or HTML files.',
        });
        return;
      }

      const rawBase64 = cleanString(fileObj.base64, 12_000_000);
      const base64Clean = rawBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      if (!base64Clean) {
        res.status(400).json({ error: 'Uploaded file appears to be empty.' });
        return;
      }
      const buffer = Buffer.from(base64Clean, 'base64');
      const MAX_BYTES = 6 * 1024 * 1024;
      if (buffer.length === 0) {
        res.status(400).json({ error: 'Uploaded file content could not be decoded.' });
        return;
      }
      if (buffer.length > MAX_BYTES) {
        res.status(413).json({ error: 'File exceeds the 6 MB maximum size.' });
        return;
      }
      if (mimeType === 'application/pdf') {
        if (buffer.slice(0, 5).toString('ascii') !== '%PDF-') {
          res.status(400).json({ error: 'Invalid PDF file header.' });
          return;
        }
        pdfBase64 = buffer.toString('base64');
      } else {
        decodedFileText = buffer.toString('utf8').slice(0, 60000);
      }
    }

    if (!rawText && !pdfBase64 && !decodedFileText) {
      res.status(400).json({
        error: 'Upload a file (PDF, TXT, MD, CSV, JSON, HTML) or paste source text to organize.',
      });
      return;
    }

    const existingArticles = getArray('articles');
    const existingCategories = Array.from(
      new Set(existingArticles.map((a) => cleanString(a.category, 80)).filter(Boolean))
    );
    const existingSummary =
      existingArticles
        .slice(0, 20)
        .map((a) => `- ${cleanString(a.kbCode, 20) || String(a.id)}: ${cleanString(a.title, 120)} (${cleanString(a.category, 60)})`)
        .join('\n') || 'None yet.';

    const promptLines = [
      `TEMPLATE STYLE:\n${allowedStyles[styleKey]}`,
      defaultCategory ? `DEFAULT CATEGORY PREFERENCE: ${defaultCategory}` : '',
      `DEFAULT STATUS: ${defaultStatus}`,
      `DEFAULT VISIBILITY: ${defaultVisibility}`,
      instructions ? `ADDITIONAL ORGANIZER INSTRUCTIONS:\n${instructions}` : '',
      `EXISTING KB CATEGORIES:\n${existingCategories.join(', ') || 'General, Account, Billing, Technical, Security & Access, Integrations & API'}`,
      `EXISTING KB ARTICLES (avoid duplicating identical titles):\n${existingSummary}`,
      fileName ? `SOURCE FILE NAME: ${fileName} (${mimeType})` : '',
      decodedFileText ? `UPLOADED FILE CONTENT:\n${decodedFileText}` : '',
      rawText ? `PASTED SOURCE TEXT:\n${rawText}` : '',
      'Extract, clean up, and organize the content into 1 to 8 well-structured, ready-to-publish Knowledge Base article templates. Use clean plain-text formatting with clear numbered steps and section headings (no raw HTML).',
    ]
      .filter(Boolean)
      .join('\n\n');

    const schema = {
      type: 'object',
      properties: {
        sourceSummary: {
          type: 'string',
          description: 'Short 1-2 sentence summary of what was parsed and how it was organized.',
        },
        detectedTopic: {
          type: 'string',
          description: 'Main topic or product area detected from the source.',
        },
        articles: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Clear, searchable article title (max 110 chars).' },
              category: { type: 'string', description: 'Best matching Knowledge Base category.' },
              summary: { type: 'string', description: 'Concise 1-2 sentence summary for search and AI retrieval.' },
              body: { type: 'string', description: 'Structured, clean plain-text KB body following the requested template style.' },
              tags: {
                type: 'array',
                items: { type: 'string' },
                description: '3 to 6 concise lowercase keyword tags.',
              },
              visibility: {
                type: 'string',
                enum: ['All Users', 'Agents Only'],
                description: 'All Users for public help guides; Agents Only for internal runbooks or escalations.',
              },
              templateType: {
                type: 'string',
                description: 'Short label like SOP, Runbook, FAQ, or Help Guide.',
              },
              recommendedTier: {
                type: 'string',
                enum: ['Tier 1', 'Tier 2', 'Tier 3'],
                description: 'Which support tier this article best supports.',
              },
            },
            required: ['title', 'category', 'summary', 'body', 'tags', 'visibility', 'templateType', 'recommendedTier'],
          },
        },
      },
      required: ['sourceSummary', 'detectedTopic', 'articles'],
    };

    try {
      const ai = getAiClient();
      const inputBlocks: Array<Record<string, unknown>> = [];
      if (pdfBase64) {
        inputBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: pdfBase64,
        });
      }
      inputBlocks.push({ type: 'text', text: promptLines });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an enterprise Knowledge Base architect for iDesk. Parse uploaded files, PDFs, SOPs, FAQs, and raw notes accurately. Never invent facts, credentials, URLs, or policies absent from the source material. Produce clean, well-organized, ready-to-preview Knowledge Base article templates.',
        input: inputBlocks as never,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const outText = (interaction.output_text || '').trim();
      if (!outText) {
        res.status(502).json({ error: 'AI parser returned an empty response.' });
        return;
      }
      let parsed: GenericRecord;
      try {
        parsed = JSON.parse(outText) as GenericRecord;
      } catch {
        res.status(502).json({ error: 'AI parser returned invalid JSON. Please try again.' });
        return;
      }

      const rawArticles = Array.isArray(parsed.articles) ? parsed.articles : [];
      if (rawArticles.length === 0) {
        res.status(422).json({
          error: 'Could not extract any Knowledge Base templates from that source. Try adding clearer text.',
        });
        return;
      }

      const normalized = rawArticles.slice(0, 12).map((item) => {
        const rec = (item || {}) as GenericRecord;
        const vis =
          rec.visibility === 'Agents Only' || rec.visibility === 'All Users'
            ? String(rec.visibility)
            : defaultVisibility;
        const tier = VALID_AI_TIERS.includes(String(rec.recommendedTier) as (typeof VALID_AI_TIERS)[number])
          ? String(rec.recommendedTier)
          : 'Tier 1';
        const tags = Array.isArray(rec.tags)
          ? Array.from(
              new Set(
                rec.tags
                  .map((t) => cleanString(t, 40).toLowerCase())
                  .filter(Boolean)
                  .slice(0, 8)
              )
            )
          : [];
        return {
          title: cleanString(rec.title, 180) || 'Untitled KB Template',
          category: cleanString(rec.category, 80) || defaultCategory || 'General',
          summary: cleanString(rec.summary, 400) || '',
          body: cleanString(rec.body, 20000) || '',
          tags,
          status: defaultStatus,
          visibility: vis,
          templateType: cleanString(rec.templateType, 40) || 'Template',
          recommendedTier: tier,
        };
      });

      recordLog(
        'POST',
        '/api/ai/kb/organize',
        200,
        `Organized ${normalized.length} KB template(s)${fileName ? ` from ${fileName}` : ''}`
      );
      res.json({
        data: {
          sourceSummary: cleanString(parsed.sourceSummary, 500) || 'Source content parsed into KB templates.',
          detectedTopic: cleanString(parsed.detectedTopic, 100) || 'General',
          articles: normalized,
        },
      });
    } catch (err) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 502;
      const message =
        err instanceof Error ? err.message : 'Could not organize KB templates with AI right now.';
      recordLog('POST', '/api/ai/kb/organize', status, message);
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/ai/similar', async (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const ticketId = cleanString(req.query.ticketId, 100);
    const queryText = cleanString(req.query.q, 2000);
    const customerId = cleanString(req.query.customerId, 100) || undefined;
    const vectorIndex = getArray('vectorIndex');
    if (vectorIndex.length === 0) {
      res.json({ data: { indexed: false, matches: [] } });
      return;
    }
    try {
      let queryVec: number[] | null = null;
      if (ticketId) {
        const stored = vectorIndex.find((v) => v.kind === 'ticket' && v.refId === ticketId);
        if (stored && Array.isArray(stored.embedding)) {
          queryVec = stored.embedding as number[];
        }
      }
      if (!queryVec && queryText) {
        const [embedded] = await embedTextsBatch([queryText]);
        queryVec = embedded;
      } else if (!queryVec && ticketId) {
        const tk = getArray('tickets').find((t) => t.id === ticketId);
        if (tk) {
          const cust = getArray('customers').find((c) => c.id === tk.customerId);
          const [embedded] = await embedTextsBatch([buildTicketVectorText(tk, cust)]);
          queryVec = embedded;
          upsertTicketVector(tk, cust, embedded);
        }
      }
      if (!queryVec) {
        res.status(400).json({ error: 'Provide ticketId or q query text' });
        return;
      }
      const tickets = getArray('tickets');
      const ranked = getRankedVectorMatches(queryVec, 'ticket', {
        excludeRefId: ticketId || undefined,
        customerId,
        topK: 8,
      });
      const matches = ranked
        .map((m) => {
          const t = tickets.find((tk) => tk.id === m.refId && !tk.deleted);
          if (!t) return null;
          return {
            ticketId: t.id,
            ticketNumber: t.ticketNumber,
            subject: t.subject,
            status: t.status,
            channel: t.channel,
            customerId: t.customerId,
            score: Number(m.score.toFixed(3)),
            aiTier: t.aiTier,
            aiResolved: Boolean(t.aiResolved),
          };
        })
        .filter(Boolean);
      res.json({ data: { indexed: true, matches } });
    } catch (err) {
      const status = (err as { status?: number })?.status || 502;
      const message = err instanceof Error ? err.message : 'Similarity lookup failed';
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/merge', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'mergeTickets', false);
    if (!caller) return;
    if (!ensureWorkspaceInitialized(res)) return;
    const body = (req.body || {}) as GenericRecord;
    const targetTicketId = cleanString(body.targetTicketId, 100);
    const sourceTicketIds = Array.isArray(body.sourceTicketIds) ? body.sourceTicketIds.map(String) : [];
    const reason = cleanString(body.reason, 400);
    if (!targetTicketId || sourceTicketIds.length === 0) {
      res.status(400).json({ error: 'targetTicketId and sourceTicketIds are required' });
      return;
    }
    try {
      const merged = mergeTicketsServer(targetTicketId, sourceTicketIds, {
        actorType: 'agent',
        actorId: String(caller.id || ''),
        actorName: String(caller.name || 'Support Agent'),
        reason: reason || 'Merged matching vector-detected duplicate case',
      });
      recordLog('POST', '/api/ai/merge', 200, `Merged ${sourceTicketIds.length} ticket(s) into #${String(merged.ticketNumber)}`);
      res.json({ data: merged });
    } catch (err) {
      const status = (err as { status?: number })?.status || 400;
      const message = err instanceof Error ? err.message : 'Merge failed';
      res.status(status).json({ error: message });
    }
  });

  // ---- Server Activity Log ----
  app.get('/api/activity-log', (_req: Request, res: Response) => {
    res.json({ data: activityLog.slice(0, 60) });
  });

  // Backwards-compatible record action API (requires authenticated session)
  app.post('/actions', (req: Request, res: Response) => {
    if (!requireAuth(req, res)) return;
    const { action, args = {} } = (req.body || {}) as {
      action?: string;
      args?: Record<string, unknown>;
    };

    if (!action || typeof action !== 'string') {
      res.status(400).json({ error: 'Missing action' });
      return;
    }

    const col = getCollection(args.collection);
    if (!col) {
      res.status(400).json({ error: 'Missing or invalid collection name' });
      return;
    }

    switch (action) {
      case 'records.list': {
        const rawLimit = Number(args.limit);
        const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 100;
        const records = Array.from(col.entries())
          .slice(0, limit)
          .map(([id, value]) => ({ id, value }));
        res.json({ data: { records } });
        return;
      }
      case 'records.create': {
        const id = crypto.randomUUID();
        const value = args.value ?? {};
        col.set(id, value);
        schedulePersist();
        res.json({ data: { id, value } });
        return;
      }
      case 'records.replace': {
        const id = args.id;
        if (!isSafeKey(id)) {
          res.status(400).json({ error: 'Missing or invalid record id' });
          return;
        }
        const value = args.value ?? {};
        col.set(id, value);
        schedulePersist();
        res.json({ data: { id, value } });
        return;
      }
      case 'records.delete': {
        const id = args.id;
        if (!isSafeKey(id)) {
          res.status(400).json({ error: 'Missing or invalid record id' });
          return;
        }
        const deleted = col.delete(id);
        schedulePersist();
        res.json({ data: { deleted } });
        return;
      }
      default:
        res.status(400).json({ error: `Unsupported action: ${action}` });
    }
  });

  // Safe JSON error handler for malformed request bodies / unexpected errors
  app.use((err: Error & { status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({
      error: status === 400 ? 'Invalid JSON request payload' : 'Internal server error',
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.use((_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`iDesk Ticketing System running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
