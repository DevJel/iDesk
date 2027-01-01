import type {
  Agent,
  AiIssueTier,
  AiSettings,
  PermissionKey,
  RolePermissionMap,
  SecuritySettings,
  SoundSettings,
  Ticket,
  TicketChannel,
  TicketPriority,
  TicketStatus,
  UiLanguage,
  UserRole,
  WorkspaceState,
} from './types';

export const ALL_ROLES: UserRole[] = [
  'Super Admin',
  'Admin',
  'Support Lead',
  'Senior Agent',
  'Agent',
  'Viewer',
];

export const ROLE_META: Record<
  UserRole,
  { label: string; color: string; bg: string; summary: string }
> = {
  'Super Admin': {
    label: 'Super Admin',
    color: '#ffffff',
    bg: '#111111',
    summary: 'System owner. Exclusive authority to create and manage Admin accounts and full governance.',
  },
  Admin: {
    label: 'Admin',
    color: 'var(--text)',
    bg: 'var(--surface-2)',
    summary: 'Workspace administrator. Can create and manage agent/staff profiles, RBAC, and workforce.',
  },
  'Support Lead': {
    label: 'Support Lead',
    color: '#2563eb',
    bg: 'rgba(37,99,235,0.12)',
    summary: 'Manages ticket queue, escalations, KB, reports, and SLA policies.',
  },
  'Senior Agent': {
    label: 'Senior Agent',
    color: '#0d9488',
    bg: 'rgba(13,148,136,0.12)',
    summary: 'Handles complex tickets, merges, contacts, KB drafts, and live chat.',
  },
  Agent: {
    label: 'Agent',
    color: '#16a34a',
    bg: 'rgba(22,163,74,0.12)',
    summary: 'Replies to tickets and live chats, adds notes, logs time and tasks.',
  },
  Viewer: {
    label: 'Viewer',
    color: '#64748b',
    bg: 'rgba(100,116,139,0.12)',
    summary: 'Read-only access to dashboards, tickets, contacts, KB, and reports.',
  },
};

export const PERMISSION_DEFS: Array<{
  key: PermissionKey;
  label: string;
  group: 'Tickets & Chat' | 'Contacts & Accounts' | 'KB & Analytics' | 'Workforce & Admin' | 'Security & System';
  description: string;
}> = [
  { key: 'viewTickets', label: 'View Tickets & Chat', group: 'Tickets & Chat', description: 'Access ticket queue and live chat inbox' },
  { key: 'createTickets', label: 'Create Tickets', group: 'Tickets & Chat', description: 'Open new tickets on behalf of customers' },
  { key: 'replyTickets', label: 'Reply & Add Notes', group: 'Tickets & Chat', description: 'Send customer replies and internal notes' },
  { key: 'assignTickets', label: 'Assign & Reassign', group: 'Tickets & Chat', description: 'Change ticket owner, priority, and department' },
  { key: 'mergeTickets', label: 'Merge Tickets', group: 'Tickets & Chat', description: 'Combine duplicate tickets into a single thread' },
  { key: 'bulkEditTickets', label: 'Bulk Queue Actions', group: 'Tickets & Chat', description: 'Update status or owner for multiple tickets at once' },
  { key: 'deleteTickets', label: 'Delete Tickets', group: 'Tickets & Chat', description: 'Move tickets to Trash or remove items' },
  { key: 'viewCustomers', label: 'View Contacts', group: 'Contacts & Accounts', description: 'Browse customer directory and profiles' },
  { key: 'manageCustomers', label: 'Create & Edit Contacts', group: 'Contacts & Accounts', description: 'Add or update customer contact records' },
  { key: 'deleteCustomers', label: 'Delete Contacts', group: 'Contacts & Accounts', description: 'Remove contacts or accounts permanently' },
  { key: 'viewAccounts', label: 'View Accounts', group: 'Contacts & Accounts', description: 'Browse organization accounts and contracts' },
  { key: 'manageAccounts', label: 'Create & Edit Accounts', group: 'Contacts & Accounts', description: 'Add or update organization records' },
  { key: 'viewKb', label: 'Read Knowledge Base', group: 'KB & Analytics', description: 'View published and internal KB articles' },
  { key: 'manageKb', label: 'Manage Knowledge Base', group: 'KB & Analytics', description: 'Create, edit, publish, and delete articles' },
  { key: 'viewReports', label: 'View Analytics', group: 'KB & Analytics', description: 'Access dashboards, KPIs, and SLA reports' },
  { key: 'exportData', label: 'Export CSV Data', group: 'KB & Analytics', description: 'Download tickets, contacts, or accounts CSV' },
  { key: 'manageDepartments', label: 'Manage Departments', group: 'Workforce & Admin', description: 'Create or remove support departments' },
  { key: 'manageWorkforce', label: 'Manage Workforce & Shifts', group: 'Workforce & Admin', description: 'Configure teams, shifts, capacity, and routing' },
  { key: 'manageAgents', label: 'Create & Manage Agents', group: 'Workforce & Admin', description: 'Provision agent access, roles, and suspension (Admin)' },
  { key: 'manageRbac', label: 'Manage RBAC Matrix', group: 'Workforce & Admin', description: 'Edit role-based permission policies (Admin)' },
  { key: 'manageSla', label: 'Configure SLA Policies', group: 'Security & System', description: 'Edit SLA targets and trigger breach scans' },
  { key: 'manageAutomations', label: 'Manage Rules & Macros', group: 'Security & System', description: 'Configure workflow automations, macros & blueprint' },
  { key: 'manageChannels', label: 'Configure Channels', group: 'Security & System', description: 'Manage Chat, Email, WhatsApp, Messenger & IG' },
  { key: 'manageApiWebhooks', label: 'API & Webhooks', group: 'Security & System', description: 'Access REST API console and outbound webhooks' },
  { key: 'manageSecurity', label: 'Security & Access Policy', group: 'Security & System', description: 'Session timeout, MFA, domains & Admin passcode' },
  { key: 'manageBackups', label: 'Backup, Import & Clear', group: 'Security & System', description: 'Export/restore full workspace or clear workspace records' },
  { key: 'viewAdminAudit', label: 'View Admin Audit Log', group: 'Security & System', description: 'Inspect privileged RBAC, agent & security events' },
];

function buildRolePerms(allow: PermissionKey[]): Record<PermissionKey, boolean> {
  const set = new Set<PermissionKey>(allow);
  const out = {} as Record<PermissionKey, boolean>;
  for (const def of PERMISSION_DEFS) {
    out[def.key] = set.has(def.key);
  }
  return out;
}

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionMap = {
  'Super Admin': buildRolePerms(PERMISSION_DEFS.map((p) => p.key)),
  Admin: buildRolePerms(PERMISSION_DEFS.map((p) => p.key)),
  'Support Lead': buildRolePerms([
    'viewTickets',
    'createTickets',
    'replyTickets',
    'assignTickets',
    'mergeTickets',
    'bulkEditTickets',
    'deleteTickets',
    'viewCustomers',
    'manageCustomers',
    'viewAccounts',
    'manageAccounts',
    'viewKb',
    'manageKb',
    'viewReports',
    'exportData',
    'manageSla',
    'manageAutomations',
  ]),
  'Senior Agent': buildRolePerms([
    'viewTickets',
    'createTickets',
    'replyTickets',
    'assignTickets',
    'mergeTickets',
    'viewCustomers',
    'manageCustomers',
    'viewAccounts',
    'viewKb',
    'manageKb',
    'viewReports',
  ]),
  Agent: buildRolePerms([
    'viewTickets',
    'createTickets',
    'replyTickets',
    'viewCustomers',
    'viewAccounts',
    'viewKb',
  ]),
  Viewer: buildRolePerms([
    'viewTickets',
    'viewCustomers',
    'viewAccounts',
    'viewKb',
    'viewReports',
  ]),
};

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  sessionTimeoutMins: 480,
  requireMfaForAdmins: true,
  enforceStrongPasswords: true,
  allowedEmailDomains: 'idesk.app',
  publicPortalEnabled: true,
  autoAssignStrategy: 'load_balanced',
  defaultMaxConcurrentTickets: 12,
  dataRetentionDays: 365,
  auditLoggingEnabled: true,
  allowAgentExport: false,
};

export const DEFAULT_AI_SETTINGS: AiSettings = {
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

export const AI_TIER_META: Record<
  AiIssueTier,
  { label: string; short: string; color: string; bg: string; description: string }
> = {
  'Tier 1': {
    label: 'Tier 1 · AI Resolvable',
    short: 'T1 AI',
    color: '#059669',
    bg: 'rgba(5,150,105,0.12)',
    description: 'Routine issues fully resolvable by AI using verified Knowledge Base articles.',
  },
  'Tier 2': {
    label: 'Tier 2 · Human Approval',
    short: 'T2 Approval',
    color: '#d97706',
    bg: 'rgba(217,119,6,0.12)',
    description: 'AI drafts a KB-grounded response and creates a ticket awaiting human approval.',
  },
  'Tier 3': {
    label: 'Tier 3 · Human Handling',
    short: 'T3 Human',
    color: '#dc2626',
    bg: 'rgba(220,38,38,0.12)',
    description: 'Complex, sensitive, or escalated cases routed purely to human specialists.',
  },
};

export function hasPermission(
  state: Pick<WorkspaceState, 'rolePermissions'>,
  agent: Agent | undefined,
  permission: PermissionKey
): boolean {
  if (!agent) return false;
  if (agent.active === false) return false;
  if (agent.role === 'Super Admin') return true;
  // Admins always retain core RBAC & agent management lockout protection
  if (agent.role === 'Admin' && (permission === 'manageRbac' || permission === 'manageAgents' || permission === 'manageSecurity')) {
    return true;
  }
  const map = state.rolePermissions || DEFAULT_ROLE_PERMISSIONS;
  const roleMap = map[agent.role] || DEFAULT_ROLE_PERMISSIONS[agent.role];
  return Boolean(roleMap?.[permission]);
}

export const ALL_CHANNELS: TicketChannel[] = [
  'Chat',
  'Email',
  'WhatsApp',
  'Messenger',
  'Instagram',
  'Web',
  'Phone',
  'Social',
];

export const CHANNEL_META: Record<
  TicketChannel,
  { label: string; color: string; bg: string; short: string }
> = {
  Chat: { label: 'Live Chat', color: '#2563eb', bg: 'rgba(37,99,235,0.12)', short: 'Chat' },
  Email: { label: 'Email', color: '#475569', bg: 'rgba(71,85,105,0.12)', short: 'Email' },
  WhatsApp: { label: 'WhatsApp', color: '#16a34a', bg: 'rgba(22,163,74,0.12)', short: 'WA' },
  Messenger: { label: 'Messenger', color: '#0084ff', bg: 'rgba(0,132,255,0.12)', short: 'MSG' },
  Instagram: { label: 'Instagram', color: '#e1306c', bg: 'rgba(225,48,108,0.12)', short: 'IG' },
  Web: { label: 'Web Form', color: '#0d9488', bg: 'rgba(13,148,136,0.12)', short: 'Web' },
  Phone: { label: 'Phone', color: '#d97706', bg: 'rgba(217,119,6,0.12)', short: 'Phone' },
  Social: { label: 'Social', color: '#7c3aed', bg: 'rgba(124,58,237,0.12)', short: 'Social' },
};

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDurationMins(mins: number): string {
  const abs = Math.abs(Math.round(mins));
  if (abs < 60) return `${abs}m`;
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h < 24) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${d}d ${remH}h` : `${d}d`;
}

export interface SlaInfo {
  label: string;
  state: 'met' | 'ok' | 'warning' | 'breached';
  minsRemaining: number;
  percentElapsed: number;
}

export function getSlaInfo(ticket: Ticket): SlaInfo {
  if (ticket.status === 'Resolved' || ticket.status === 'Closed') {
    const resolvedTime = ticket.resolvedAt ? new Date(ticket.resolvedAt).getTime() : Date.now();
    const dueTime = new Date(ticket.resolutionDueAt).getTime();
    if (resolvedTime <= dueTime) {
      return { label: 'SLA Met', state: 'met', minsRemaining: 0, percentElapsed: 100 };
    }
    const over = Math.round((resolvedTime - dueTime) / 60000);
    return {
      label: `Resolved ${formatDurationMins(over)} late`,
      state: 'breached',
      minsRemaining: -over,
      percentElapsed: 100,
    };
  }

  const now = Date.now();
  const created = new Date(ticket.createdAt).getTime();
  const due = new Date(ticket.resolutionDueAt).getTime();
  const total = Math.max(60000, due - created);
  const minsRemaining = Math.round((due - now) / 60000);
  const percentElapsed = Math.min(100, Math.max(0, Math.round(((now - created) / total) * 100)));

  if (minsRemaining < 0) {
    return {
      label: `Overdue ${formatDurationMins(minsRemaining)}`,
      state: 'breached',
      minsRemaining,
      percentElapsed: 100,
    };
  }
  if (minsRemaining <= 120 || percentElapsed >= 75) {
    return {
      label: `Due in ${formatDurationMins(minsRemaining)}`,
      state: 'warning',
      minsRemaining,
      percentElapsed,
    };
  }
  return {
    label: `Due in ${formatDurationMins(minsRemaining)}`,
    state: 'ok',
    minsRemaining,
    percentElapsed,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const STATUS_COLORS: Record<TicketStatus, { text: string; bg: string; dot: string }> = {
  Open: { text: 'text-[var(--blue)]', bg: 'bg-[var(--blue-soft)]', dot: 'bg-[var(--blue)]' },
  'In Progress': {
    text: 'text-[var(--primary-ink)]',
    bg: 'bg-[var(--primary-soft)]',
    dot: 'bg-[var(--primary)]',
  },
  'On Hold': { text: 'text-[var(--amber)]', bg: 'bg-[var(--amber-soft)]', dot: 'bg-[var(--amber)]' },
  Escalated: { text: 'text-[var(--red)]', bg: 'bg-[var(--red-soft)]', dot: 'bg-[var(--red)]' },
  Resolved: { text: 'text-[var(--green)]', bg: 'bg-[var(--green-soft)]', dot: 'bg-[var(--green)]' },
  Closed: { text: 'text-[var(--ink-2)]', bg: 'bg-[var(--gray-soft)]', dot: 'bg-[var(--ink-3)]' },
};

export const PRIORITY_COLORS: Record<TicketPriority, { text: string; bg: string; rank: number }> = {
  Urgent: { text: 'text-[var(--red)]', bg: 'bg-[var(--red-soft)]', rank: 4 },
  High: { text: 'text-[var(--amber)]', bg: 'bg-[var(--amber-soft)]', rank: 3 },
  Normal: { text: 'text-[var(--blue)]', bg: 'bg-[var(--blue-soft)]', rank: 2 },
  Low: { text: 'text-[var(--ink-2)]', bg: 'bg-[var(--gray-soft)]', rank: 1 },
};

export const AVATAR_PALETTE = [
  '#2563eb',
  '#0d7a84',
  '#b45309',
  '#be185d',
  '#12805c',
  '#4f46e5',
  '#7c3aed',
  '#c2410c',
];

export function avatarColorFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_PALETTE.length;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function exportCsv(filename: string, rows: Array<Array<string | number | boolean>>): void {
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

let sharedAudioCtx: AudioContext | null = null;

export function playAlertSound(
  type: 'ticket' | 'reply' | 'sla' | 'click' | 'success',
  settings: SoundSettings
): void {
  if (!settings.master) return;
  if (type === 'ticket' && !settings.newTicket) return;
  if (type === 'reply' && !settings.reply) return;
  if (type === 'sla' && !settings.slaAlert) return;
  if (type === 'click' && !settings.uiClick) return;

  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const ctx = sharedAudioCtx;
    const tones: Record<typeof type, Array<[number, number, number]>> = {
      ticket: [
        [880, 0, 0.14],
        [1174.7, 0.11, 0.2],
      ],
      reply: [[1318.5, 0, 0.15]],
      sla: [
        [987.8, 0, 0.12],
        [987.8, 0.18, 0.12],
        [1318.5, 0.36, 0.22],
      ],
      click: [[720, 0, 0.04]],
      success: [
        [659.3, 0, 0.1],
        [880, 0.09, 0.16],
      ],
    };
    const gainLevel = Math.max(0.001, settings.volume * (type === 'click' ? 0.1 : 0.18));
    tones[type].forEach(([freq, delay, duration]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + delay;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainLevel, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.04);
    });
  } catch {
    // Ignore audio context blocks when user hasn't interacted yet
  }
}

export const I18N: Record<
  UiLanguage,
  {
    dashboard: string;
    inbox: string;
    tickets: string;
    customers: string;
    accounts: string;
    kb: string;
    activities: string;
    reports: string;
    settings: string;
    newTicket: string;
    searchPlaceholder: string;
  }
> = {
  English: {
    dashboard: 'Dashboard',
    inbox: 'Live Chat',
    tickets: 'Tickets',
    customers: 'Contacts',
    accounts: 'Accounts',
    kb: 'Knowledge Base',
    activities: 'Activities',
    reports: 'Analytics',
    settings: 'Setup',
    newTicket: 'New Ticket',
    searchPlaceholder: 'Search tickets, contacts, articles...',
  },
  Filipino: {
    dashboard: 'Dashboard',
    inbox: 'Live Chat',
    tickets: 'Mga Ticket',
    customers: 'Mga Contact',
    accounts: 'Mga Account',
    kb: 'Kaalaman',
    activities: 'Mga Gawain',
    reports: 'Ulat',
    settings: 'Settings',
    newTicket: 'Bagong Ticket',
    searchPlaceholder: 'Maghanap ng ticket, contact, artikulo...',
  },
  Spanish: {
    dashboard: 'Panel',
    inbox: 'Chat en Vivo',
    tickets: 'Tickets',
    customers: 'Contactos',
    accounts: 'Cuentas',
    kb: 'Base de Ayuda',
    activities: 'Actividades',
    reports: 'Informes',
    settings: 'Ajustes',
    newTicket: 'Nuevo Ticket',
    searchPlaceholder: 'Buscar tickets, contactos, artículos...',
  },
};

export function getArticleKbId(
  article: { id: string; kbCode?: string },
  index?: number
): string {
  if (article.kbCode && article.kbCode.trim()) {
    return article.kbCode.trim().toUpperCase();
  }
  const numMatch = article.id.match(/^kb_(\d+)$/i);
  if (numMatch) {
    return `KB-${1000 + Number(numMatch[1])}`;
  }
  if (typeof index === 'number' && index >= 0) {
    return `KB-${1001 + index}`;
  }
  const cleaned = article.id.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(-4) || '0001';
  return `KB-${cleaned}`;
}

export function nextArticleKbId(articles: Array<{ id: string; kbCode?: string }>): string {
  let maxNum = 1000;
  articles.forEach((article, idx) => {
    const code = getArticleKbId(article, idx);
    const match = code.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  });
  return `KB-${maxNum + 1}`;
}

