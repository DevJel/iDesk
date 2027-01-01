import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

interface DiskStore {
  workspace: GenericRecord | null;
  collections: Record<string, Record<string, unknown>>;
  activityLog: ApiLogEntry[];
  adminCredential?: StoredCredential | null;
  savedAt: string;
}

const VALID_ROLES = ['Admin', 'Support Lead', 'Senior Agent', 'Agent', 'Viewer'] as const;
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
const adminSessions = new Map<string, { createdAt: number; expiresAt: number }>();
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

    const payload: DiskStore = {
      workspace: workspaceSnapshot,
      collections: serializedCollections,
      activityLog: activityLog.slice(0, 200),
      adminCredential,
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

function isValidAdminSession(req: Request): { valid: boolean; expiresAt?: number } {
  const token = getBearerToken(req);
  if (!token) return { valid: false };
  const session = adminSessions.get(token);
  if (!session) return { valid: false };
  if (Date.now() > session.expiresAt) {
    adminSessions.delete(token);
    return { valid: false };
  }
  return { valid: true, expiresAt: session.expiresAt };
}

function getCallerAgent(req: Request): GenericRecord | null {
  const agents = getArray('agents');
  if (!agents.length) return null;
  const requestedId = cleanString(req.header('x-agent-id'), 120);
  if (requestedId) {
    return agents.find((a) => String(a.id) === requestedId) || null;
  }
  // Default to workspace currentAgentId only when header is omitted by trusted local CLI checks
  const fallbackId = cleanString(workspaceSnapshot?.currentAgentId, 120);
  if (fallbackId) {
    return agents.find((a) => String(a.id) === fallbackId) || null;
  }
  return agents.find((a) => a.role === 'Admin' && a.active !== false) || null;
}

function serverAgentHasPermission(agent: GenericRecord | null, perm: string): boolean {
  if (!agent) return false;
  if (agent.active === false) return false;
  const role = String(agent.role || 'Viewer');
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
  if (!agent || agent.active === false) {
    res.status(403).json({ error: 'Active agent account required for this action.' });
    return null;
  }
  if (!serverAgentHasPermission(agent, permission)) {
    res.status(403).json({ error: `Permission denied: "${permission}" requires higher role access.` });
    return null;
  }
  if (requireAdminLock && isAdminLockActive() && !isValidAdminSession(req).valid) {
    res.status(401).json({ error: 'Admin unlock session required. Please unlock with your Admin passcode.' });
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

loadStoreFromDisk();

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '5mb',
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

  // ---- Health ----
  app.get('/api/health', (_req: Request, res: Response) => {
    const tickets = getArray('tickets').filter((t) => !t.deleted);
    const customers = getArray('customers');
    const articles = getArray('articles');
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      storage: 'disk-json',
      initialized: Boolean(workspaceSnapshot),
      counts: {
        tickets: tickets.length,
        customers: customers.length,
        articles: articles.length,
        accounts: getArray('accounts').length,
        tasks: getArray('tasks').length,
        webhooks: getArray('webhooks').length,
      },
    });
  });

  // ---- Workspace Snapshot Sync ----
  app.get('/api/workspace', (_req: Request, res: Response) => {
    res.json({ data: workspaceSnapshot });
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
    // Preserve server-managed webhooks list if client omitted it
    if (!Array.isArray(body.webhooks) && Array.isArray(workspaceSnapshot?.webhooks)) {
      body.webhooks = workspaceSnapshot!.webhooks;
    }
    // Privilege escalation guard: if workspace already exists, non-admins (or locked admin sessions)
    // cannot overwrite authoritative RBAC, agent roster, teams, shifts, security policies, or audit logs.
    if (workspaceSnapshot && Array.isArray(workspaceSnapshot.agents) && workspaceSnapshot.agents.length > 0) {
      const caller = getCallerAgent(req);
      const canAdminSync =
        Boolean(caller) &&
        caller!.role === 'Admin' &&
        caller!.active !== false &&
        (!isAdminLockActive() || isValidAdminSession(req).valid);
      if (!canAdminSync) {
        body.agents = workspaceSnapshot.agents;
        body.rolePermissions = workspaceSnapshot.rolePermissions;
        body.teams = workspaceSnapshot.teams;
        body.shifts = workspaceSnapshot.shifts;
        body.security = workspaceSnapshot.security;
        body.adminAudit = workspaceSnapshot.adminAudit;
        body.webhooks = workspaceSnapshot.webhooks;
      }
    }
    workspaceSnapshot = body;
    schedulePersist();
    res.json({ data: { savedAt: new Date().toISOString() } });
  });

  app.post('/api/workspace/reset', (req: Request, res: Response) => {
    if (workspaceSnapshot && Array.isArray(workspaceSnapshot.agents) && workspaceSnapshot.agents.length > 0) {
      const caller = requirePermission(req, res, 'manageBackups', true);
      if (!caller) return;
    }
    workspaceSnapshot = null;
    collections.clear();
    activityLog = [];
    writeStoreToDiskNow();
    recordLog('POST', '/api/workspace/reset', 200, 'Workspace reset to defaults');
    res.json({ data: { reset: true } });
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

  app.post('/api/tickets', (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
    const body = (req.body || {}) as GenericRecord;
    const subject = cleanString(body.subject, 240);
    if (!subject) {
      res.status(400).json({ error: 'Ticket subject is required' });
      return;
    }
    const ticket = createServerTicket(ws, body, cleanString(body.actor, 80) || 'API');
    recordLog('POST', '/api/tickets', 201, `Created ticket #${String(ticket.ticketNumber)}`);
    res.status(201).json({ data: ticket });
  });

  // Public Web Form intake endpoint
  app.post('/api/public/tickets', (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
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
    recordLog('POST', '/api/public/tickets', 201, `Web intake ticket #${String(ticket.ticketNumber)}`);
    res.status(201).json({
      data: { id: ticket.id, ticketNumber: ticket.ticketNumber, status: ticket.status },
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
    recordLog('PATCH', `/api/tickets/${req.params.id}`, 200, `Updated #${String(next.ticketNumber)}`);
    void dispatchWebhooks('ticket.updated', { id: next.id, ticketNumber: next.ticketNumber, status: next.status, priority: next.priority });
    res.json({ data: next });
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
    recordLog('POST', `/api/tickets/${req.params.id}/messages`, 201, `Added ${authorType} message`);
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

  app.post('/api/omnichannel/inbound', (req: Request, res: Response) => {
    const ws = ensureWorkspaceInitialized(res);
    if (!ws) return;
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
    recordLog(
      'POST',
      '/api/omnichannel/inbound',
      created ? 201 : 200,
      `${channel} -> #${String(ticket.ticketNumber)} (${created ? 'new' : 'threaded'})`
    );
    res.status(created ? 201 : 200).json({
      data: {
        created,
        ticket,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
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
    if (authorType === 'agent' && ticket.externalSenderId) {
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
          if (waRes.ok) delivery = 'sent_meta';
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
          if (fbRes.ok) delivery = 'sent_meta';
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
          if (igRes.ok) delivery = 'sent_meta';
        }
      } catch {
        // Keep message saved cleanly in unified ticket thread
      }
    }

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
          routeInboundOmnichannelMessage(
            ws,
            {
              channel: 'WhatsApp',
              senderName: profileName,
              externalSenderId: from,
              body: textBody,
            },
            'WhatsApp Webhook'
          );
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
        routeInboundOmnichannelMessage(
          ws,
          {
            channel: 'Messenger',
            senderName: cleanString((ev.sender as GenericRecord | undefined)?.name, 140) || `Messenger User ${senderId.slice(-4)}`,
            externalSenderId: senderId,
            body: textBody,
          },
          'Messenger Webhook'
        );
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
        routeInboundOmnichannelMessage(
          ws,
          {
            channel: 'Instagram',
            senderName: cleanString((ev.sender as GenericRecord | undefined)?.username, 140) || `IG @${senderId.slice(-5)}`,
            externalSenderId: senderId,
            body: textBody,
          },
          'Instagram Webhook'
        );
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
      const record: GenericRecord = { ...body, id, createdAt: body.createdAt || new Date().toISOString() };
      const existingIdx = items.findIndex((i) => i.id === id);
      if (existingIdx >= 0) items[existingIdx] = record;
      else items.unshift(record);
      setArray(key, items);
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
      recordLog('PATCH', `${basePath}/${req.params.id}`, 200, `Updated ${key} record`);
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
      recordLog('DELETE', `${basePath}/${req.params.id}`, 200, `Deleted ${key} record`);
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
    adminSessions.set(token, { createdAt: Date.now(), expiresAt });
    appendAdminAudit(caller, 'Enabled Admin Passcode protection', 'Admin Security', 'Security');
    recordLog('POST', '/api/admin/auth/setup', 201, 'Admin passcode claimed');
    res.status(201).json({
      data: { token, expiresAt: new Date(expiresAt).toISOString() },
    });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    if (!isAdminLockActive()) {
      res.status(400).json({ error: 'No Admin passcode is configured yet.' });
      return;
    }
    const passcode = cleanString((req.body as GenericRecord)?.passcode, 128);
    if (!passcode || !verifyPasscodeAgainstStore(passcode)) {
      res.status(401).json({ error: 'Invalid Admin passcode.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    const timeoutMins = Number((workspaceSnapshot?.security as GenericRecord | undefined)?.sessionTimeoutMins) || 480;
    const expiresAt = Date.now() + Math.max(15, Math.min(1440, timeoutMins)) * 60000;
    adminSessions.set(token, { createdAt: Date.now(), expiresAt });
    recordLog('POST', '/api/admin/auth/login', 200, 'Admin session unlocked');
    res.json({
      data: { token, expiresAt: new Date(expiresAt).toISOString() },
    });
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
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
        adminCount: agents.filter((a) => a.role === 'Admin' && a.active !== false).length,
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
        res.status(400).json({ error: `Missing permission map for role "${role}".` });
        return;
      }
      const roleMap: GenericRecord = {};
      for (const perm of ALL_PERMISSION_KEYS) {
        roleMap[perm] = Boolean((src as GenericRecord)[perm]);
      }
      // Lockout protection: Admin always keeps core admin governance rights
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
    const role = cleanString(body.role, 40) as (typeof VALID_ROLES)[number];
    if (!name || !isValidEmail(email)) {
      res.status(400).json({ error: 'Valid name and email address are required.' });
      return;
    }
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    const agents = getArray('agents');
    if (agents.some((a) => String(a.email).toLowerCase() === email)) {
      res.status(409).json({ error: `An agent with email "${email}" already exists.` });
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
    const newAgent: GenericRecord = {
      id: makeId('ag'),
      name,
      email,
      role,
      departmentIds: departmentIds.length ? departmentIds : Array.from(validDepts).slice(0, 1),
      presence: 'Online',
      hourlyRate,
      active: body.active !== false,
      maxConcurrentTickets,
      skills,
      teamId: cleanString(body.teamId, 80) || undefined,
      shiftLabel: cleanString(body.shiftLabel, 80) || 'Day (09:00–17:00)',
      lastActiveAt: new Date().toISOString(),
    };
    setArray('agents', [...agents, newAgent]);
    appendAdminAudit(caller, `Provisioned ${role} access for ${name}`, email, 'Agents');
    recordLog('POST', '/api/agents', 201, `Created agent ${name} (${role})`);
    res.status(201).json({ data: newAgent });
  });

  app.patch('/api/agents/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAgents', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const agents = getArray('agents');
    const target = agents.find((a) => String(a.id) === id);
    if (!target) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    const body = (req.body || {}) as GenericRecord;
    const nextRole = body.role ? (cleanString(body.role, 40) as (typeof VALID_ROLES)[number]) : (String(target.role) as (typeof VALID_ROLES)[number]);
    if (!VALID_ROLES.includes(nextRole)) {
      res.status(400).json({ error: 'Invalid role specified.' });
      return;
    }
    const nextActive = typeof body.active === 'boolean' ? body.active : target.active !== false;
    const activeAdmins = agents.filter((a) => a.role === 'Admin' && a.active !== false);
    if (
      target.role === 'Admin' &&
      target.active !== false &&
      activeAdmins.length <= 1 &&
      (nextRole !== 'Admin' || !nextActive)
    ) {
      res.status(400).json({ error: 'Cannot demote or suspend the last active Admin.' });
      return;
    }
    if (typeof body.name === 'string' && body.name.trim()) target.name = cleanString(body.name, 100);
    if (typeof body.email === 'string') {
      const nextEmail = cleanString(body.email, 180).toLowerCase();
      if (!isValidEmail(nextEmail)) {
        res.status(400).json({ error: 'Invalid email address.' });
        return;
      }
      if (agents.some((a) => String(a.id) !== id && String(a.email).toLowerCase() === nextEmail)) {
        res.status(409).json({ error: 'Another agent already uses that email address.' });
        return;
      }
      target.email = nextEmail;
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
    if (!nextActive) target.presence = 'Offline';

    setArray('agents', [...agents]);
    appendAdminAudit(
      caller,
      `Updated agent ${String(target.name)} (Role: ${nextRole}, Status: ${nextActive ? 'Active' : 'Suspended'})`,
      String(target.email),
      'Agents'
    );
    recordLog('PATCH', `/api/agents/${id}`, 200, `Updated agent ${String(target.name)}`);
    res.json({ data: target });
  });

  app.delete('/api/agents/:id', (req: Request, res: Response) => {
    const caller = requirePermission(req, res, 'manageAgents', true);
    if (!caller) return;
    const id = cleanString(req.params.id, 100);
    const agents = getArray('agents');
    const target = agents.find((a) => String(a.id) === id);
    if (!target) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    const activeAdmins = agents.filter((a) => a.role === 'Admin' && a.active !== false);
    if (target.role === 'Admin' && target.active !== false && activeAdmins.length <= 1) {
      res.status(400).json({ error: 'Cannot delete the last active Admin account.' });
      return;
    }
    if (String(target.id) === String(caller.id)) {
      res.status(400).json({ error: 'You cannot delete the currently active agent account.' });
      return;
    }
    setArray('agents', agents.filter((a) => String(a.id) !== id));
    appendAdminAudit(caller, `Removed agent access for ${String(target.name)}`, String(target.email), 'Agents');
    recordLog('DELETE', `/api/agents/${id}`, 200, `Deleted agent ${String(target.name)}`);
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

  // ---- Server Activity Log ----
  app.get('/api/activity-log', (_req: Request, res: Response) => {
    res.json({ data: activityLog.slice(0, 60) });
  });

  // Backwards-compatible record action API from the original iDesk artifact
  app.post('/actions', (req: Request, res: Response) => {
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
