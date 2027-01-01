import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  Account,
  ActivityEvent,
  AdminAuditEntry,
  Agent,
  AiIssueTier,
  AiSettings,
  ApprovalRequest,
  Attachment,
  AutomationRule,
  BlueprintTransition,
  CallLog,
  Customer,
  Department,
  InternalLogEntry,
  KnowledgeArticle,
  Macro,
  NavModule,
  PermissionKey,
  RolePermissionMap,
  SecuritySettings,
  SlaPolicy,
  Team,
  Ticket,
  TicketChannel,
  TicketClassification,
  TicketPriority,
  TicketStatus,
  TicketTask,
  TimeEntry,
  UserRole,
  WebhookConfig,
  WorkforceShift,
  WorkspaceState,
} from '../types';
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_SECURITY_SETTINGS,
  hasPermission,
  nextArticleKbId,
  playAlertSound,
  uid,
} from '../utils';
import { ConfirmDialog } from '../components/ui';

export interface AuthStatus {
  hasCredentials: boolean;
  workspaceInitialized: boolean;
  envSuperAdminConfigured?: boolean;
  envAdminConfigured: boolean;
  allowPublicPortal: boolean;
  setupContactEmail?: string;
}

export interface AdminAuthStatus {
  envConfigured: boolean;
  claimed: boolean;
  lockActive: boolean;
  sessionValid: boolean;
  expiresAt: string | null;
}

export interface AgentCreateInput {
  username: string;
  name: string;
  email: string;
  role: UserRole;
  initialPassword: string;
  departmentIds: string[];
  teamId?: string;
  hourlyRate?: number;
  maxConcurrentTickets?: number;
  skills?: string[];
  shiftLabel?: string;
  active?: boolean;
}

function createEmptyWorkspaceShell(): WorkspaceState {
  return {
    currentAgentId: '',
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
      emailSupportAddress: '',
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
      messengerEnabled: false,
      instagramEnabled: false,
    },
    departments: [],
    teams: [],
    agents: [],
    accounts: [],
    customers: [],
    tickets: [],
    articles: [],
    tasks: [],
    calls: [],
    events: [],
    slaPolicies: [],
    automations: [],
    macros: [],
    blueprint: [],
    savedViews: [],
    notifications: [],
    webhooks: [],
    rolePermissions: DEFAULT_ROLE_PERMISSIONS,
    shifts: [],
    security: DEFAULT_SECURITY_SETTINGS,
    adminAudit: [],
    aiSettings: DEFAULT_AI_SETTINGS,
    internalLogs: [],
    vectorIndex: [],
    nextTicketNumber: 1001,
  };
}

export interface ToastItem {
  id: string;
  message: string;
  kind: 'success' | 'info' | 'warning' | 'error';
  undoAction?: () => void;
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

interface NewTicketInput {
  subject: string;
  description: string;
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  departmentId: string;
  priority: TicketPriority;
  status?: TicketStatus;
  channel: TicketChannel;
  classification: TicketClassification;
  assigneeId: string | null;
  tags: string[];
  relatedArticleIds?: string[];
  parentTicketId?: string;
}

interface WorkspaceContextValue {
  state: WorkspaceState;
  currentAgent: Agent;
  activeModule: NavModule;
  setActiveModule: (module: NavModule) => void;
  selectedTicketId: string | null;
  setSelectedTicketId: (id: string | null) => void;
  openTicket: (id: string) => void;
  toasts: ToastItem[];
  notify: (message: string, kind?: ToastItem['kind'], undoAction?: () => void) => void;
  dismissToast: (id: string) => void;
  updateState: (updater: (prev: WorkspaceState) => WorkspaceState) => void;
  createTicket: (input: NewTicketInput) => Ticket;
  updateTicket: (id: string, patch: Partial<Ticket>, auditNote?: string) => void;
  deleteTickets: (ids: string[]) => void;
  restoreTickets: (ids: string[]) => void;
  mergeTickets: (targetId: string, sourceIds: string[]) => void;
  addMessage: (
    ticketId: string,
    payload: {
      authorType: 'agent' | 'note' | 'customer';
      body: string;
      cc?: string[];
      bcc?: string[];
      attachments?: Attachment[];
      setStatus?: TicketStatus;
    }
  ) => void;
  addTimeEntry: (ticketId: string, entry: Omit<TimeEntry, 'id' | 'createdAt' | 'agentId' | 'agentName'>) => void;
  addApproval: (ticketId: string, subject: string, approverId: string, reason: string) => void;
  resolveApproval: (ticketId: string, approvalId: string, status: 'Approved' | 'Rejected', comment?: string) => void;
  applyMacro: (ticketId: string, macro: Macro) => string;
  saveCustomer: (customer: Omit<Customer, 'id' | 'createdAt'> & { id?: string }) => Customer;
  saveAccount: (account: Omit<Account, 'id'> & { id?: string }) => Account;
  saveArticle: (article: Omit<KnowledgeArticle, 'id' | 'updatedAt' | 'views' | 'helpfulYes' | 'helpfulNo'> & { id?: string }) => KnowledgeArticle;
  voteArticle: (id: string, helpful: boolean) => void;
  incrementArticleViews: (id: string) => void;
  deleteArticle: (id: string) => void;
  saveTask: (task: Omit<TicketTask, 'id'> & { id?: string }) => void;
  toggleTaskComplete: (id: string) => void;
  deleteTask: (id: string) => void;
  addCallLog: (call: Omit<CallLog, 'id' | 'timestamp'>) => void;
  addEvent: (event: Omit<ActivityEvent, 'id'>) => void;
  saveSlaPolicy: (policy: SlaPolicy) => void;
  saveAutomation: (rule: AutomationRule) => void;
  deleteAutomation: (id: string) => void;
  saveMacro: (macro: Macro) => void;
  deleteMacro: (id: string) => void;
  saveDepartment: (dept: Department) => void;
  deleteDepartment: (id: string) => void;
  saveAgent: (agent: Agent) => void;
  deleteCustomer: (id: string) => void;
  deleteAccount: (id: string) => void;
  saveBlueprint: (transitions: BlueprintTransition[]) => void;
  runSlaCheck: () => Promise<{ breachedCount: number; checkedAt: string } | null>;
  saveWebhook: (hook: Omit<WebhookConfig, 'id' | 'lastStatus' | 'lastTriggeredAt'> & { id?: string }) => Promise<boolean>;
  deleteWebhook: (id: string) => Promise<void>;
  testWebhook: (id: string) => Promise<void>;
  importBackup: (json: unknown) => Promise<boolean>;
  refreshFromServer: () => Promise<void>;
  sendInboundMessage: (input: {
    channel: TicketChannel;
    senderName: string;
    senderEmail?: string;
    externalSenderId?: string;
    subject?: string;
    body: string;
    ticketId?: string;
    priority?: TicketPriority;
    departmentId?: string;
    forceNewTicket?: boolean;
  }) => Promise<{
    ticket?: Ticket;
    ticketId: string;
    ticketNumber: number;
    created: boolean;
    aiResult?: { tier?: AiIssueTier; confidence?: number; summary?: string } | null;
    aiError?: string | null;
    mergedIntoTicketId?: string | null;
  } | null>;
  sendOmnichannelReply: (payload: {
    ticketId: string;
    body: string;
    authorType: 'agent' | 'note';
    setStatus?: TicketStatus;
  }) => Promise<'sent_meta' | 'internal_note' | 'queued_local' | null>;
  resetDemoData: () => Promise<void>;
  isLoading: boolean;
  isSyncing: boolean;
  syncError: string | null;
  clearSyncError: () => void;
  retrySync: () => Promise<void>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  can: (permission: PermissionKey) => boolean;
  switchAgent: (agentId: string) => void;
  // Production Authentication
  authStatus: AuthStatus;
  authChecking: boolean;
  isAuthenticated: boolean;
  mustChangePassword: boolean;
  getAuthHeaders: (json?: boolean) => Record<string, string>;
  refreshAuthStatus: () => Promise<void>;
  loginWithPassword: (username: string, password: string) => Promise<{ ok: boolean; error?: string; mustChangePassword?: boolean }>;
  logoutUser: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  adminAuthStatus: AdminAuthStatus;
  refreshAdminAuthStatus: () => Promise<void>;
  setupAdminPasscode: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  unlockAdminSession: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  lockAdminSession: () => Promise<void>;
  saveRolePermissions: (map: RolePermissionMap) => Promise<boolean>;
  createAgentAccount: (input: AgentCreateInput) => Promise<{ ok: boolean; error?: string }>;
  updateAgentAccount: (id: string, patch: Partial<Agent> & { newPassword?: string }) => Promise<{ ok: boolean; error?: string }>;
  deleteAgentAccount: (id: string) => Promise<{ ok: boolean; error?: string }>;
  saveTeam: (team: Omit<Team, 'id'> & { id?: string }) => Promise<{ ok: boolean; error?: string }>;
  deleteTeam: (id: string) => Promise<{ ok: boolean; error?: string }>;
  saveShift: (shift: Omit<WorkforceShift, 'id'> & { id?: string }) => Promise<{ ok: boolean; error?: string }>;
  deleteShift: (id: string) => Promise<{ ok: boolean; error?: string }>;
  saveSecuritySettings: (patch: Partial<SecuritySettings>) => Promise<{ ok: boolean; error?: string }>;
  fetchAdminAudit: () => Promise<AdminAuditEntry[]>;
  fetchAiStatus: () => Promise<{
    settings: AiSettings;
    apiKeyConfigured: boolean;
    kbVectors: number;
    ticketVectors: number;
    totalVectors: number;
  } | null>;
  saveAiSettings: (patch: Partial<AiSettings>) => Promise<{ ok: boolean; error?: string }>;
  runAiVectorize: () => Promise<{
    ok: boolean;
    error?: string;
    kbCount?: number;
    ticketCount?: number;
    totalVectors?: number;
    lastVectorizedAt?: string;
  }>;
  analyzeTicketWithAi: (
    ticketId: string,
    options?: { applyAutomation?: boolean }
  ) => Promise<{
    ok: boolean;
    error?: string;
    ticket?: Ticket;
    analysis?: {
      tier: AiIssueTier;
      confidence: number;
      summary: string;
      recommendedResponse: string;
      matchedArticleIds: string[];
      canAutoResolve: boolean;
      shouldAutoMerge: boolean;
      mergeCandidateTicketId: string;
      reasoning: string;
    };
    similarTickets?: Array<{ ticket: Ticket; score: number; sameCustomer: boolean }>;
    mergedIntoTicketId?: string | null;
  }>;
  approveAiDraft: (
    ticketId: string,
    body?: string,
    setStatus?: TicketStatus
  ) => Promise<{ ok: boolean; error?: string }>;
  rejectAiDraft: (ticketId: string, reason?: string) => Promise<{ ok: boolean; error?: string }>;
  autoResolveTicketWithAi: (
    ticketId: string,
    body?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  findSimilarTickets: (
    ticketId: string,
    customerId?: string
  ) => Promise<{
    ok: boolean;
    indexed: boolean;
    error?: string;
    matches: Array<{
      ticketId: string;
      ticketNumber: number;
      subject: string;
      status: TicketStatus;
      channel: TicketChannel;
      customerId: string;
      score: number;
      aiTier?: AiIssueTier;
      aiResolved?: boolean;
    }>;
  }>;
  aiMergeTickets: (
    targetTicketId: string,
    sourceTicketIds: string[],
    reason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(() => createEmptyWorkspaceShell());
  const [activeModule, setActiveModule] = useState<NavModule>('dashboard');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Auth tokens live strictly in React memory (never persisted to localStorage or sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    hasCredentials: true,
    workspaceInitialized: false,
    envAdminConfigured: false,
    allowPublicPortal: false,
  });

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus>({
    envConfigured: false,
    claimed: false,
    lockActive: false,
    sessionValid: false,
    expiresAt: null,
  });
  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const authTokenRef = useRef<string | null>(authToken);
  authTokenRef.current = authToken;
  const adminTokenRef = useRef<string | null>(adminToken);
  adminTokenRef.current = adminToken;

  const isAuthenticated = Boolean(authToken && state.agents.length > 0);

  const getAuthHeaders = useCallback((json = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (json) headers['content-type'] = 'application/json';
    if (authTokenRef.current) headers['authorization'] = `Bearer ${authTokenRef.current}`;
    if (adminTokenRef.current) headers['x-admin-token'] = adminTokenRef.current;
    return headers;
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const handleConfirmResolve = useCallback((ok: boolean) => {
    setConfirmState((prev) => {
      if (prev) prev.resolve(ok);
      return null;
    });
  }, []);

  const clearSyncError = useCallback(() => setSyncError(null), []);

  const clearClientSession = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    hydratedRef.current = false;
    authTokenRef.current = null;
    adminTokenRef.current = null;
    setAuthToken(null);
    setAdminToken(null);
    setMustChangePassword(false);
    setAdminAuthStatus((prev) => ({ ...prev, sessionValid: false, expiresAt: null }));
    setState(createEmptyWorkspaceShell());
    setSelectedTicketId(null);
    setActiveModule('dashboard');
    setSyncError(null);
  }, []);

  const persistWorkspace = useCallback(
    async (snapshot: WorkspaceState): Promise<boolean> => {
      if (!authTokenRef.current) return false;
      setIsSyncing(true);
      try {
        const res = await fetch('/api/workspace', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(snapshot),
        });
        if (res.status === 401) {
          clearClientSession();
          return false;
        }
        if (!res.ok) {
          let errText = `Server returned HTTP ${res.status}`;
          try {
            const j = (await res.json()) as { error?: string };
            if (j?.error) errText = j.error;
          } catch {
            // ignore
          }
          setSyncError(`Changes could not be saved: ${errText}`);
          return false;
        }
        setSyncError(null);
        return true;
      } catch {
        setSyncError('Unable to reach the server. Changes are kept locally until connection is restored.');
        return false;
      } finally {
        setIsSyncing(false);
      }
    },
    [clearClientSession, getAuthHeaders]
  );

  const retrySync = useCallback(async () => {
    await persistWorkspace(stateRef.current);
  }, [persistWorkspace]);

  const currentAgent: Agent =
    state.agents.find((a) => a.id === state.currentAgentId) ||
    state.agents[0] || {
      id: '',
      name: '',
      email: '',
      role: 'Viewer',
      departmentIds: [],
      presence: 'Offline',
      hourlyRate: 0,
    };

  const can = useCallback(
    (permission: PermissionKey) => hasPermission(state, currentAgent, permission),
    [state, currentAgent]
  );

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      if (!res.ok) return;
      const json = (await res.json()) as { data?: AuthStatus };
      if (json?.data) setAuthStatus(json.data);
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshAdminAuthStatus = useCallback(async () => {
    if (!authTokenRef.current) return;
    try {
      const res = await fetch('/api/admin/auth/status', { headers: getAuthHeaders(false) });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: AdminAuthStatus };
      if (json?.data) setAdminAuthStatus(json.data);
    } catch {
      // ignore transient errors
    }
  }, [getAuthHeaders]);

  // Keep agent/admin ticket queues current when customers submit through the public portal.
  // Poll only the ticket collection so background refreshes do not overwrite unrelated local edits.
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const syncTickets = async () => {
      if (document.visibilityState === 'hidden' || !authTokenRef.current) return;
      try {
        const res = await fetch('/api/tickets?limit=200', { headers: getAuthHeaders(false) });
        if (!res.ok) return;
        const json = (await res.json()) as { data?: Ticket[] };
        if (!active || !Array.isArray(json.data)) return;
        setState((prev) => {
          if (JSON.stringify(prev.tickets) === JSON.stringify(json.data)) return prev;
          return { ...prev, tickets: json.data! };
        });
      } catch {
        // A transient polling failure must not interrupt agent work.
      }
    };
    void syncTickets();
    const timer = window.setInterval(() => void syncTickets(), 12000);
    const onVisible = () => { if (document.visibilityState === 'visible') void syncTickets(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, getAuthHeaders]);

  // Initial unauthenticated boot check: only inspects /api/auth/status (never leaks workspace data)
  useEffect(() => {
    let active = true;
    (async () => {
      setAuthChecking(true);
      setIsLoading(true);
      try {
        await refreshAuthStatus();
      } finally {
        if (active) {
          setAuthChecking(false);
          setIsLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshAuthStatus]);

  // Debounced background sync to Express server (strictly when authenticated & hydrated)
  useEffect(() => {
    if (!hydratedRef.current || !authTokenRef.current || state.agents.length === 0) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void persistWorkspace(state);
    }, 600);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [state, persistWorkspace]);

  // Apply theme, accent, and density classes to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', state.dark);
    root.classList.remove('accent-mono', 'accent-purple', 'accent-blue', 'accent-teal', 'accent-slate');
    root.classList.add(`accent-${state.accent || 'mono'}`);
    root.classList.remove('density-comfortable', 'density-compact');
    root.classList.add(`density-${state.density}`);
  }, [state.dark, state.accent, state.density]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, kind: ToastItem['kind'] = 'success', undoAction?: () => void) => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-2), { id, message, kind, undoAction }]);
      if (kind === 'warning' || kind === 'error') {
        playAlertSound('sla', state.sound);
      } else if (kind === 'info') {
        playAlertSound('reply', state.sound);
      } else {
        playAlertSound('success', state.sound);
      }
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [state.sound]
  );

  const updateState = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setState((prev) => updater(prev));
  }, []);

  const openTicket = useCallback((id: string) => {
    setSelectedTicketId(id);
    setActiveModule('tickets');
  }, []);

  const createTicket = useCallback(
    (input: NewTicketInput): Ticket => {
      let createdTicket!: Ticket;
      setState((prev) => {
        const nowIso = new Date().toISOString();
        let customerId = input.customerId;
        let customers = prev.customers;
        let accountId: string | undefined;

        if (!customerId && input.customerName && input.customerEmail) {
          const existing = prev.customers.find(
            (c) => c.email.toLowerCase() === input.customerEmail!.toLowerCase()
          );
          if (existing) {
            customerId = existing.id;
            accountId = existing.accountId;
          } else {
            const newCustomer: Customer = {
              id: uid('cus'),
              name: input.customerName.trim(),
              email: input.customerEmail.trim(),
              phone: '',
              title: 'Contact',
              accountId: prev.accounts[0]?.id || '',
              tier: 'Standard',
              location: 'Remote',
              timezone: 'UTC',
              notes: '',
              createdAt: nowIso,
            };
            customers = [newCustomer, ...customers];
            customerId = newCustomer.id;
            accountId = newCustomer.accountId;
          }
        } else if (customerId) {
          accountId = prev.customers.find((c) => c.id === customerId)?.accountId;
        }

        const policy =
          prev.slaPolicies.find((p) => p.active && p.name.toLowerCase().includes('enterprise')) ||
          prev.slaPolicies[0];
        const targets = policy?.targets[input.priority] ?? {
          firstResponseMins: 120,
          resolutionMins: 1440,
        };

        let status: TicketStatus = input.status ?? 'Open';
        let priority: TicketPriority = input.priority;
        let assigneeId = input.assigneeId;
        let tags = [...input.tags];
        let escalationLevel = 0;

        const history = [
          {
            id: uid('hist'),
            actor: currentAgent.name,
            action: `Ticket #${prev.nextTicketNumber} created via ${input.channel}`,
            timestamp: nowIso,
          },
        ];

        // Execute matching active automation rules on ticket create
        const updatedAutomations = prev.automations.map((rule) => {
          if (!rule.active || rule.trigger !== 'On Ticket Create') return rule;
          let matched = false;
          if (rule.conditionField === 'priority' && priority === rule.conditionValue) matched = true;
          if (rule.conditionField === 'channel' && input.channel === rule.conditionValue) matched = true;
          if (rule.conditionField === 'departmentId' && input.departmentId === rule.conditionValue) matched = true;
          if (
            rule.conditionField === 'keyword' &&
            `${input.subject} ${input.description}`.toLowerCase().includes(rule.conditionValue.toLowerCase())
          ) {
            matched = true;
          }
          if (!matched) return rule;

          if (rule.actionType === 'assignAgent') assigneeId = rule.actionValue;
          if (rule.actionType === 'setPriority') priority = rule.actionValue as TicketPriority;
          if (rule.actionType === 'setStatus') status = rule.actionValue as TicketStatus;
          if (rule.actionType === 'addTag' && !tags.includes(rule.actionValue)) {
            tags.push(rule.actionValue);
          }
          if (rule.actionType === 'escalate') {
            status = 'Escalated';
            escalationLevel = 1;
            if (rule.actionValue) assigneeId = rule.actionValue;
          }
          history.push({
            id: uid('hist'),
            actor: `Rule: ${rule.name}`,
            action: `Triggered ${rule.actionType} (${rule.actionValue})`,
            timestamp: nowIso,
          });
          return { ...rule, runCount: rule.runCount + 1 };
        });

        const attachedKbIds = Array.from(
          new Set(
            (input.relatedArticleIds || []).filter((id) =>
              prev.articles.some((a) => a.id === id)
            )
          )
        );
        const customer = customers.find((c) => c.id === customerId);
        createdTicket = {
          id: uid('tk'),
          ticketNumber: prev.nextTicketNumber,
          subject: input.subject.trim(),
          description: input.description.trim(),
          customerId: customerId || prev.customers[0].id,
          accountId,
          departmentId: input.departmentId,
          status,
          priority,
          channel: input.channel,
          classification: input.classification,
          assigneeId,
          tags,
          followers: [],
          createdAt: nowIso,
          updatedAt: nowIso,
          firstResponseDueAt: new Date(Date.now() + targets.firstResponseMins * 60000).toISOString(),
          resolutionDueAt: new Date(Date.now() + targets.resolutionMins * 60000).toISOString(),
          slaPolicyId: policy?.id || 'sla_std',
          escalationLevel,
          parentTicketId: input.parentTicketId,
          relatedArticleIds: attachedKbIds,
          messages: [
            {
              id: uid('msg'),
              authorType: 'customer',
              authorName: customer?.name || input.customerName || 'Customer',
              authorEmail: customer?.email || input.customerEmail,
              channel: input.channel,
              body: input.description.trim(),
              timestamp: nowIso,
            },
          ],
          timeEntries: [],
          approvals: [],
          history,
          internalLogs: [
            {
              id: uid('ilog'),
              ticketId: '',
              actorType: 'agent',
              actorId: currentAgent.id,
              actorName: currentAgent.name,
              action: `Created ticket via ${input.channel}`,
              details: `Opened with priority ${priority} in ${prev.departments.find((d) => d.id === input.departmentId)?.name || input.departmentId}${attachedKbIds.length > 0 ? ` · Attached ${attachedKbIds.length} KB article(s)` : ''}.`,
              matchedArticleIds: attachedKbIds.length > 0 ? attachedKbIds : undefined,
              timestamp: nowIso,
            },
          ],
        };
        createdTicket.internalLogs = createdTicket.internalLogs?.map((l) => ({
          ...l,
          ticketId: createdTicket.id,
        }));

        return {
          ...prev,
          customers,
          automations: updatedAutomations,
          tickets: [createdTicket, ...prev.tickets],
          internalLogs: [...(createdTicket.internalLogs || []), ...(prev.internalLogs || [])].slice(0, 400),
          nextTicketNumber: prev.nextTicketNumber + 1,
          notifications: [
            {
              id: uid('notif'),
              title: `New Ticket #${createdTicket.ticketNumber}`,
              body: createdTicket.subject,
              time: 'just now',
              group: 'Today',
              read: false,
              ticketId: createdTicket.id,
              kind: 'assigned',
            },
            ...prev.notifications,
          ],
        };
      });
      playAlertSound('ticket', state.sound);
      return createdTicket;
    },
    [currentAgent.id, currentAgent.name, state.sound]
  );

  const updateTicket = useCallback(
    (id: string, patch: Partial<Ticket>, auditNote?: string) => {
      setState((prev) => {
        const nowIso = new Date().toISOString();
        const addedLogs: InternalLogEntry[] = [];
        const nextTickets = prev.tickets.map((t) => {
          if (t.id !== id) return t;
          const nextStatus = patch.status ?? t.status;
          const resolvedAt =
            (nextStatus === 'Resolved' || nextStatus === 'Closed') && !t.resolvedAt
              ? nowIso
              : nextStatus === 'Open' || nextStatus === 'In Progress'
              ? undefined
              : t.resolvedAt;
          const changes: string[] = [];
          if (patch.status && patch.status !== t.status) changes.push(`status ${t.status} → ${patch.status}`);
          if (patch.priority && patch.priority !== t.priority) changes.push(`priority ${t.priority} → ${patch.priority}`);
          if (patch.assigneeId !== undefined && patch.assigneeId !== t.assigneeId) {
            const ownerName = prev.agents.find((a) => a.id === patch.assigneeId)?.name || 'Unassigned';
            changes.push(`owner → ${ownerName}`);
          }
          if (patch.departmentId && patch.departmentId !== t.departmentId) {
            const deptName = prev.departments.find((d) => d.id === patch.departmentId)?.name || patch.departmentId;
            changes.push(`department → ${deptName}`);
          }
          let nextInternalLogs = t.internalLogs || [];
          if (auditNote || changes.length > 0) {
            const log: InternalLogEntry = {
              id: uid('ilog'),
              ticketId: id,
              actorType: 'agent',
              actorId: currentAgent.id,
              actorName: currentAgent.name,
              action: auditNote || 'Updated ticket properties',
              details: changes.length ? changes.join(' · ') : 'Ticket updated manually by agent.',
              timestamp: nowIso,
            };
            addedLogs.push(log);
            nextInternalLogs = [log, ...nextInternalLogs].slice(0, 150);
          }
          return {
            ...t,
            ...patch,
            resolvedAt: patch.resolvedAt !== undefined ? patch.resolvedAt : resolvedAt,
            updatedAt: nowIso,
            history: auditNote
              ? [
                  ...t.history,
                  { id: uid('hist'), actor: currentAgent.name, action: auditNote, timestamp: nowIso },
                ]
              : t.history,
            internalLogs: nextInternalLogs,
          };
        });
        return {
          ...prev,
          tickets: nextTickets,
          internalLogs: addedLogs.length
            ? [...addedLogs, ...(prev.internalLogs || [])].slice(0, 400)
            : prev.internalLogs,
        };
      });
    },
    [currentAgent.id, currentAgent.name]
  );

  const deleteTickets = useCallback(
    (ids: string[]) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const addedLogs: InternalLogEntry[] = [];
        const tickets = prev.tickets.map((t) => {
          if (!ids.includes(t.id)) return t;
          const log: InternalLogEntry = {
            id: uid('ilog'),
            ticketId: t.id,
            actorType: 'agent',
            actorId: currentAgent.id,
            actorName: currentAgent.name,
            action: 'Moved ticket to Trash',
            details: `Ticket #${t.ticketNumber} soft-deleted by ${currentAgent.name}.`,
            timestamp: nowIso,
          };
          addedLogs.push(log);
          return { ...t, deleted: true, internalLogs: [log, ...(t.internalLogs || [])].slice(0, 150) };
        });
        return {
          ...prev,
          tickets,
          internalLogs: [...addedLogs, ...(prev.internalLogs || [])].slice(0, 400),
        };
      });
      notify(
        ids.length > 1 ? `${ids.length} tickets moved to Trash` : 'Ticket moved to Trash',
        'warning',
        () => {
          setState((prev) => ({
            ...prev,
            tickets: prev.tickets.map((t) => (ids.includes(t.id) ? { ...t, deleted: false } : t)),
          }));
        }
      );
    },
    [currentAgent.id, currentAgent.name, notify]
  );

  const restoreTickets = useCallback(
    (ids: string[]) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const addedLogs: InternalLogEntry[] = [];
        const tickets = prev.tickets.map((t) => {
          if (!ids.includes(t.id)) return t;
          const log: InternalLogEntry = {
            id: uid('ilog'),
            ticketId: t.id,
            actorType: 'agent',
            actorId: currentAgent.id,
            actorName: currentAgent.name,
            action: 'Restored ticket from Trash',
            details: `Ticket #${t.ticketNumber} restored by ${currentAgent.name}.`,
            timestamp: nowIso,
          };
          addedLogs.push(log);
          return {
            ...t,
            deleted: false,
            spam: false,
            internalLogs: [log, ...(t.internalLogs || [])].slice(0, 150),
          };
        });
        return {
          ...prev,
          tickets,
          internalLogs: [...addedLogs, ...(prev.internalLogs || [])].slice(0, 400),
        };
      });
      notify(ids.length > 1 ? `${ids.length} tickets restored` : 'Ticket restored', 'success');
    },
    [currentAgent.id, currentAgent.name, notify]
  );

  const mergeTickets = useCallback(
    (targetId: string, sourceIds: string[]) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const target = prev.tickets.find((t) => t.id === targetId);
        if (!target) return prev;
        const sources = prev.tickets.filter((t) => sourceIds.includes(t.id) && t.id !== targetId);
        if (!sources.length) return prev;
        const mergedMessages = sources.flatMap((s) => [
          {
            id: uid('msg'),
            authorType: 'system' as const,
            authorName: 'iDesk System',
            body: `Merged Ticket #${s.ticketNumber} ("${s.subject}") into this thread.`,
            timestamp: nowIso,
          },
          ...s.messages,
        ]);
        const targetLog: InternalLogEntry = {
          id: uid('ilog'),
          ticketId: targetId,
          actorType: 'agent',
          actorId: currentAgent.id,
          actorName: currentAgent.name,
          action: `Manually merged ${sources.length} ticket${sources.length === 1 ? '' : 's'}`,
          details: `Merged ${sources.map((s) => `#${s.ticketNumber}`).join(', ')} into #${target.ticketNumber}.`,
          relatedTicketIds: sources.map((s) => s.id),
          timestamp: nowIso,
        };
        const sourceLogs: InternalLogEntry[] = sources.map((s) => ({
          id: uid('ilog'),
          ticketId: s.id,
          actorType: 'agent',
          actorId: currentAgent.id,
          actorName: currentAgent.name,
          action: `Merged into #${target.ticketNumber}`,
          details: `Consolidated into primary ticket #${target.ticketNumber} by ${currentAgent.name}.`,
          relatedTicketIds: [targetId],
          timestamp: nowIso,
        }));
        return {
          ...prev,
          internalLogs: [targetLog, ...sourceLogs, ...(prev.internalLogs || [])].slice(0, 400),
          tickets: prev.tickets.map((t) => {
            if (t.id === targetId) {
              return {
                ...t,
                updatedAt: nowIso,
                tags: Array.from(new Set([...t.tags, ...sources.flatMap((s) => s.tags)])),
                messages: [...t.messages, ...mergedMessages],
                mergedFromTicketIds: Array.from(
                  new Set([...(t.mergedFromTicketIds || []), ...sources.map((s) => s.id)])
                ),
                internalLogs: [targetLog, ...(t.internalLogs || [])].slice(0, 150),
                history: [
                  ...t.history,
                  {
                    id: uid('hist'),
                    actor: currentAgent.name,
                    action: `Merged ${sources.map((s) => `#${s.ticketNumber}`).join(', ')} into this ticket`,
                    timestamp: nowIso,
                  },
                ],
              };
            }
            if (sourceIds.includes(t.id)) {
              const sLog = sourceLogs.find((l) => l.ticketId === t.id);
              return {
                ...t,
                status: 'Closed' as TicketStatus,
                mergedIntoId: targetId,
                aiStatus: 'merged',
                updatedAt: nowIso,
                internalLogs: sLog ? [sLog, ...(t.internalLogs || [])].slice(0, 150) : t.internalLogs,
                history: [
                  ...t.history,
                  {
                    id: uid('hist'),
                    actor: currentAgent.name,
                    action: `Merged into Ticket #${target.ticketNumber}`,
                    timestamp: nowIso,
                  },
                ],
              };
            }
            return t;
          }),
        };
      });
      notify('Tickets merged cleanly', 'success');
    },
    [currentAgent.id, currentAgent.name, notify]
  );

  const addMessage = useCallback(
    (
      ticketId: string,
      payload: {
        authorType: 'agent' | 'note' | 'customer';
        body: string;
        cc?: string[];
        bcc?: string[];
        attachments?: Attachment[];
        setStatus?: TicketStatus;
      }
    ) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const log: InternalLogEntry = {
          id: uid('ilog'),
          ticketId,
          actorType: payload.authorType === 'customer' ? 'system' : 'agent',
          actorId: currentAgent.id,
          actorName: currentAgent.name,
          action:
            payload.authorType === 'note'
              ? 'Added private internal note'
              : payload.setStatus
              ? `Replied & set status → ${payload.setStatus}`
              : 'Sent public reply',
          details: payload.body.slice(0, 160),
          timestamp: nowIso,
        };
        return {
          ...prev,
          internalLogs: [log, ...(prev.internalLogs || [])].slice(0, 400),
          tickets: prev.tickets.map((t) => {
            if (t.id !== ticketId) return t;
            const nextStatus = payload.setStatus ?? t.status;
            const isFirstAgentReply = payload.authorType === 'agent' && !t.firstRespondedAt;
            const resolvedAt =
              (nextStatus === 'Resolved' || nextStatus === 'Closed') && !t.resolvedAt
                ? nowIso
                : t.resolvedAt;
            return {
              ...t,
              status: nextStatus,
              updatedAt: nowIso,
              firstRespondedAt: isFirstAgentReply ? nowIso : t.firstRespondedAt,
              resolvedAt,
              internalLogs: [log, ...(t.internalLogs || [])].slice(0, 150),
              messages: [
                ...t.messages,
                {
                  id: uid('msg'),
                  authorType: payload.authorType,
                  authorName: currentAgent.name,
                  authorEmail: currentAgent.email,
                  channel: t.channel,
                  cc: payload.cc,
                  bcc: payload.bcc,
                  body: payload.body,
                  attachments: payload.attachments,
                  timestamp: nowIso,
                },
              ],
              history: [
                ...t.history,
                {
                  id: uid('hist'),
                  actor: currentAgent.name,
                  action:
                    payload.authorType === 'note'
                      ? 'Added internal note'
                      : payload.setStatus
                      ? `Replied and changed status to ${payload.setStatus}`
                      : 'Sent public reply',
                  timestamp: nowIso,
                },
              ],
            };
          }),
        };
      });
    },
    [currentAgent]
  );

  const addTimeEntry = useCallback(
    (ticketId: string, entry: Omit<TimeEntry, 'id' | 'createdAt' | 'agentId' | 'agentName'>) => {
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id !== ticketId
            ? t
            : {
                ...t,
                timeEntries: [
                  {
                    ...entry,
                    id: uid('te'),
                    agentId: currentAgent.id,
                    agentName: currentAgent.name,
                    createdAt: nowIso,
                  },
                  ...t.timeEntries,
                ],
                history: [
                  ...t.history,
                  {
                    id: uid('hist'),
                    actor: currentAgent.name,
                    action: `Logged ${entry.minutes}m (${entry.billable ? 'Billable' : 'Non-billable'})`,
                    timestamp: nowIso,
                  },
                ],
              }
        ),
      }));
      notify(`Logged ${entry.minutes}m to ticket`, 'success');
    },
    [currentAgent, notify]
  );

  const addApproval = useCallback(
    (ticketId: string, subject: string, approverId: string, reason: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const approver = prev.agents.find((a) => a.id === approverId);
        return {
          ...prev,
          tickets: prev.tickets.map((t) =>
            t.id !== ticketId
              ? t
              : {
                  ...t,
                  approvals: [
                    {
                      id: uid('ap'),
                      subject,
                      approverId,
                      requestedBy: currentAgent.name,
                      status: 'Pending',
                      reason,
                      createdAt: nowIso,
                    },
                    ...t.approvals,
                  ],
                  history: [
                    ...t.history,
                    {
                      id: uid('hist'),
                      actor: currentAgent.name,
                      action: `Requested approval from ${approver?.name || 'Manager'}: ${subject}`,
                      timestamp: nowIso,
                    },
                  ],
                }
          ),
        };
      });
      notify('Approval request submitted', 'info');
    },
    [currentAgent.name, notify]
  );

  const resolveApproval = useCallback(
    (ticketId: string, approvalId: string, status: 'Approved' | 'Rejected', comment?: string) => {
      const nowIso = new Date().toISOString();
      setState((prev) => {
        const log: InternalLogEntry = {
          id: uid('ilog'),
          ticketId,
          actorType: 'agent',
          actorId: currentAgent.id,
          actorName: currentAgent.name,
          action: `${status} approval request`,
          details: comment || `Approval ${approvalId} marked ${status} by ${currentAgent.name}.`,
          timestamp: nowIso,
        };
        return {
          ...prev,
          internalLogs: [log, ...(prev.internalLogs || [])].slice(0, 400),
          tickets: prev.tickets.map((t) =>
            t.id !== ticketId
              ? t
              : {
                  ...t,
                  internalLogs: [log, ...(t.internalLogs || [])].slice(0, 150),
                  approvals: t.approvals.map((ap) =>
                    ap.id === approvalId ? { ...ap, status, comment, resolvedAt: nowIso } : ap
                  ),
                  history: [
                    ...t.history,
                    {
                      id: uid('hist'),
                      actor: currentAgent.name,
                      action: `${status} request`,
                      timestamp: nowIso,
                    },
                  ],
                }
          ),
        };
      });
      notify(`Request ${status.toLowerCase()}`, status === 'Approved' ? 'success' : 'warning');
    },
    [currentAgent.name, notify]
  );

  const applyMacro = useCallback(
    (ticketId: string, macro: Macro): string => {
      const patch: Partial<Ticket> = {};
      if (macro.setStatus) patch.status = macro.setStatus;
      if (macro.setPriority) patch.priority = macro.setPriority;
      if (macro.assignAgentId) patch.assigneeId = macro.assignAgentId;

      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => {
          if (t.id !== ticketId) return t;
          const tags =
            macro.addTag && !t.tags.includes(macro.addTag) ? [...t.tags, macro.addTag] : t.tags;
          return {
            ...t,
            ...patch,
            tags,
            updatedAt: new Date().toISOString(),
            history: [
              ...t.history,
              {
                id: uid('hist'),
                actor: currentAgent.name,
                action: `Applied macro: ${macro.name}`,
                timestamp: new Date().toISOString(),
              },
            ],
          };
        }),
      }));
      notify(`Applied macro "${macro.name}"`, 'success');
      return macro.body;
    },
    [currentAgent.name, notify]
  );

  const saveCustomer = useCallback(
    (input: Omit<Customer, 'id' | 'createdAt'> & { id?: string }): Customer => {
      let result!: Customer;
      setState((prev) => {
        if (input.id) {
          const existing = prev.customers.find((c) => c.id === input.id)!;
          result = { ...existing, ...input };
          return {
            ...prev,
            customers: prev.customers.map((c) => (c.id === input.id ? result : c)),
          };
        }
        result = {
          ...input,
          id: uid('cus'),
          createdAt: new Date().toISOString(),
        };
        return { ...prev, customers: [result, ...prev.customers] };
      });
      notify(input.id ? 'Contact updated' : 'Contact created', 'success');
      return result;
    },
    [notify]
  );

  const saveAccount = useCallback(
    (input: Omit<Account, 'id'> & { id?: string }): Account => {
      let result!: Account;
      setState((prev) => {
        if (input.id) {
          result = { ...input, id: input.id };
          return {
            ...prev,
            accounts: prev.accounts.map((a) => (a.id === input.id ? result : a)),
          };
        }
        result = { ...input, id: uid('acc') };
        return { ...prev, accounts: [result, ...prev.accounts] };
      });
      notify(input.id ? 'Account updated' : 'Account created', 'success');
      return result;
    },
    [notify]
  );

  const saveArticle = useCallback(
    (
      input: Omit<KnowledgeArticle, 'id' | 'updatedAt' | 'views' | 'helpfulYes' | 'helpfulNo'> & {
        id?: string;
      }
    ): KnowledgeArticle => {
      let result!: KnowledgeArticle;
      const nowIso = new Date().toISOString();
      setState((prev) => {
        if (input.id) {
          const existing = prev.articles.find((a) => a.id === input.id)!;
          result = {
            ...existing,
            ...input,
            kbCode: input.kbCode?.trim() || existing.kbCode,
            updatedAt: nowIso,
          };
          return {
            ...prev,
            articles: prev.articles.map((a) => (a.id === input.id ? result : a)),
          };
        }
        result = {
          ...input,
          id: uid('kb'),
          kbCode: input.kbCode?.trim() || nextArticleKbId(prev.articles),
          views: 1,
          helpfulYes: 0,
          helpfulNo: 0,
          updatedAt: nowIso,
        };
        return { ...prev, articles: [result, ...prev.articles] };
      });
      notify(input.id ? 'Article saved' : 'Article published', 'success');
      return result;
    },
    [notify]
  );

  const voteArticle = useCallback(
    (id: string, helpful: boolean) => {
      setState((prev) => ({
        ...prev,
        articles: prev.articles.map((a) =>
          a.id !== id
            ? a
            : {
                ...a,
                helpfulYes: helpful ? a.helpfulYes + 1 : a.helpfulYes,
                helpfulNo: !helpful ? a.helpfulNo + 1 : a.helpfulNo,
              }
        ),
      }));
      notify('Thanks for the feedback', 'info');
    },
    [notify]
  );

  const incrementArticleViews = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      articles: prev.articles.map((a) => (a.id === id ? { ...a, views: a.views + 1 } : a)),
    }));
  }, []);

  const deleteArticle = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        articles: prev.articles.filter((a) => a.id !== id),
      }));
      notify('Article deleted', 'warning');
    },
    [notify]
  );

  const saveTask = useCallback(
    (input: Omit<TicketTask, 'id'> & { id?: string }) => {
      setState((prev) => {
        if (input.id) {
          return {
            ...prev,
            tasks: prev.tasks.map((t) => (t.id === input.id ? { ...input, id: input.id! } : t)),
          };
        }
        return { ...prev, tasks: [{ ...input, id: uid('tsk') }, ...prev.tasks] };
      });
      notify(input.id ? 'Task updated' : 'Task added', 'success');
    },
    [notify]
  );

  const toggleTaskComplete = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id ? { ...t, status: t.status === 'Completed' ? 'Open' : 'Completed' } : t
      ),
    }));
  }, []);

  const deleteTask = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
      notify('Task deleted', 'warning');
    },
    [notify]
  );

  const addCallLog = useCallback(
    (call: Omit<CallLog, 'id' | 'timestamp'>) => {
      setState((prev) => ({
        ...prev,
        calls: [{ ...call, id: uid('call'), timestamp: new Date().toISOString() }, ...prev.calls],
      }));
      notify('Call logged', 'success');
    },
    [notify]
  );

  const addEvent = useCallback(
    (event: Omit<ActivityEvent, 'id'>) => {
      setState((prev) => ({
        ...prev,
        events: [{ ...event, id: uid('ev') }, ...prev.events],
      }));
      notify('Event scheduled', 'success');
    },
    [notify]
  );

  const saveSlaPolicy = useCallback(
    (policy: SlaPolicy) => {
      setState((prev) => {
        const exists = prev.slaPolicies.some((p) => p.id === policy.id);
        return {
          ...prev,
          slaPolicies: exists
            ? prev.slaPolicies.map((p) => (p.id === policy.id ? policy : p))
            : [...prev.slaPolicies, policy],
        };
      });
      notify('SLA policy saved', 'success');
    },
    [notify]
  );

  const saveAutomation = useCallback(
    (rule: AutomationRule) => {
      setState((prev) => {
        const exists = prev.automations.some((r) => r.id === rule.id);
        return {
          ...prev,
          automations: exists
            ? prev.automations.map((r) => (r.id === rule.id ? rule : r))
            : [rule, ...prev.automations],
        };
      });
      notify('Workflow rule saved', 'success');
    },
    [notify]
  );

  const deleteAutomation = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        automations: prev.automations.filter((r) => r.id !== id),
      }));
      notify('Rule removed', 'warning');
    },
    [notify]
  );

  const saveMacro = useCallback(
    (macro: Macro) => {
      setState((prev) => {
        const exists = prev.macros.some((m) => m.id === macro.id);
        return {
          ...prev,
          macros: exists
            ? prev.macros.map((m) => (m.id === macro.id ? macro : m))
            : [macro, ...prev.macros],
        };
      });
      notify('Macro saved', 'success');
    },
    [notify]
  );

  const deleteMacro = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        macros: prev.macros.filter((m) => m.id !== id),
      }));
      notify('Macro deleted', 'warning');
    },
    [notify]
  );

  const saveDepartment = useCallback(
    (dept: Department) => {
      if (!hasPermission(stateRef.current, currentAgent, 'manageDepartments')) {
        notify('Only authorized admins can manage departments', 'warning');
        return;
      }
      setState((prev) => {
        const exists = prev.departments.some((d) => d.id === dept.id);
        return {
          ...prev,
          departments: exists
            ? prev.departments.map((d) => (d.id === dept.id ? dept : d))
            : [...prev.departments, dept],
        };
      });
      notify('Department saved', 'success');
    },
    [currentAgent, notify]
  );

  const saveAgent = useCallback(
    (agent: Agent) => {
      if (!hasPermission(stateRef.current, currentAgent, 'manageAgents')) {
        notify('Only Admins can create or modify agent accounts', 'warning');
        return;
      }
      setState((prev) => {
        const exists = prev.agents.some((a) => a.id === agent.id);
        return {
          ...prev,
          agents: exists
            ? prev.agents.map((a) => (a.id === agent.id ? agent : a))
            : [...prev.agents, agent],
        };
      });
      notify('Agent profile saved', 'success');
    },
    [currentAgent, notify]
  );

  const saveBlueprint = useCallback(
    (transitions: BlueprintTransition[]) => {
      if (!hasPermission(stateRef.current, currentAgent, 'manageAutomations')) {
        notify('You do not have permission to edit Blueprint transitions', 'warning');
        return;
      }
      setState((prev) => ({ ...prev, blueprint: transitions }));
      notify('Blueprint transitions updated', 'success');
    },
    [currentAgent, notify]
  );

  const deleteDepartment = useCallback(
    (id: string) => {
      if (!hasPermission(stateRef.current, currentAgent, 'manageDepartments')) {
        notify('Only authorized admins can remove departments', 'warning');
        return;
      }
      setState((prev) => ({
        ...prev,
        departments: prev.departments.filter((d) => d.id !== id),
      }));
      notify('Department removed', 'warning');
    },
    [currentAgent, notify]
  );

  const deleteCustomer = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        customers: prev.customers.filter((c) => c.id !== id),
      }));
      notify('Contact deleted', 'warning');
    },
    [notify]
  );

  const deleteAccount = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        accounts: prev.accounts.filter((a) => a.id !== id),
      }));
      notify('Account deleted', 'warning');
    },
    [notify]
  );

  const runSlaCheck = useCallback(async () => {
    try {
      const res = await fetch('/api/sla/check', { method: 'POST', headers: getAuthHeaders(false) });
      if (!res.ok) throw new Error('SLA check failed');
      const json = (await res.json()) as {
        data: { breachedCount: number; checkedAt: string };
      };
      const wsRes = await fetch('/api/workspace', { headers: getAuthHeaders(false) });
      if (wsRes.ok) {
        const wsJson = (await wsRes.json()) as { data?: WorkspaceState | null };
        if (wsJson?.data && Array.isArray(wsJson.data.tickets)) {
          setState(wsJson.data);
        }
      }
      notify(
        json.data.breachedCount > 0
          ? `SLA scan flagged ${json.data.breachedCount} overdue ticket${json.data.breachedCount === 1 ? '' : 's'}`
          : 'All open tickets are within SLA targets',
        json.data.breachedCount > 0 ? 'warning' : 'success'
      );
      return json.data;
    } catch {
      notify('Could not run SLA check', 'error');
      return null;
    }
  }, [getAuthHeaders, notify]);

  const saveWebhook = useCallback(
    async (hook: Omit<WebhookConfig, 'id' | 'lastStatus' | 'lastTriggeredAt'> & { id?: string }) => {
      try {
        const res = await fetch('/api/webhooks', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify(hook),
        });
        const json = (await res.json()) as { data?: WebhookConfig; error?: string };
        if (!res.ok || !json.data) {
          notify(json.error || 'Could not save webhook', 'error');
          return false;
        }
        const saved = json.data;
        setState((prev) => {
          const current = prev.webhooks || [];
          const exists = current.some((h) => h.id === saved.id);
          return {
            ...prev,
            webhooks: exists ? current.map((h) => (h.id === saved.id ? saved : h)) : [saved, ...current],
          };
        });
        notify('Webhook saved', 'success');
        return true;
      } catch {
        notify('Network error saving webhook', 'error');
        return false;
      }
    },
    [getAuthHeaders, notify]
  );

  const deleteWebhook = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/webhooks/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(false),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          notify(j.error || 'Failed to remove webhook', 'error');
          return;
        }
        setState((prev) => ({
          ...prev,
          webhooks: (prev.webhooks || []).filter((h) => h.id !== id),
        }));
        notify('Webhook removed', 'warning');
      } catch {
        notify('Failed to remove webhook', 'error');
      }
    },
    [getAuthHeaders, notify]
  );

  const testWebhook = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/webhooks/${encodeURIComponent(id)}/test`, {
          method: 'POST',
          headers: getAuthHeaders(false),
        });
        const json = (await res.json()) as { data?: { status: number; ok: boolean }; error?: string };
        if (!res.ok) {
          notify(json.error || 'Webhook ping failed', 'error');
          return;
        }
        notify(`Webhook test returned HTTP ${json.data?.status ?? 200}`, json.data?.ok ? 'success' : 'warning');
      } catch {
        notify('Unable to send test ping', 'error');
      }
    },
    [getAuthHeaders, notify]
  );

  const importBackup = useCallback(
    async (payload: unknown) => {
      try {
        const res = await fetch('/api/workspace/import', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify(payload),
        });
        const json = (await res.json()) as { data?: { workspace?: WorkspaceState }; error?: string };
        if (!res.ok || !json.data?.workspace) {
          notify(json.error || 'Invalid backup file', 'error');
          return false;
        }
        setState(json.data.workspace);
        notify('Backup restored successfully', 'success');
        return true;
      } catch {
        notify('Failed to import backup', 'error');
        return false;
      }
    },
    [getAuthHeaders, notify]
  );

  const refreshFromServer = useCallback(async () => {
    if (!authTokenRef.current) return;
    try {
      const wsRes = await fetch('/api/workspace', { headers: getAuthHeaders(false) });
      if (wsRes.status === 401) {
        clearClientSession();
        return;
      }
      if (!wsRes.ok) return;
      const wsJson = (await wsRes.json()) as { data?: WorkspaceState | null };
      if (wsJson?.data && Array.isArray(wsJson.data.tickets)) {
        setState(wsJson.data);
        setSelectedTicketId((prev) => prev || wsJson.data!.tickets[0]?.id || null);
      }
    } catch {
      // ignore transient network error
    }
  }, [clearClientSession, getAuthHeaders]);

  const loginWithPassword = useCallback(
    async (
      username: string,
      password: string
    ): Promise<{ ok: boolean; error?: string; mustChangePassword?: boolean }> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: { token: string; expiresAt: string; agent: Agent; mustChangePassword?: boolean };
          error?: string;
        };
        if (!res.ok || !json.data?.token) {
          return { ok: false, error: json.error || 'Sign-in failed. Check your username and password.' };
        }
        authTokenRef.current = json.data.token;
        setAuthToken(json.data.token);
        setMustChangePassword(Boolean(json.data.mustChangePassword));
        await refreshFromServer();
        await refreshAdminAuthStatus();
        hydratedRef.current = true;
        setAuthStatus((prev) => ({ ...prev, hasCredentials: true, workspaceInitialized: true }));
        notify(`Welcome back, ${json.data.agent.name}`, 'success');
        return { ok: true, mustChangePassword: Boolean(json.data.mustChangePassword) };
      } catch {
        return { ok: false, error: 'Unable to reach the server. Please try again.' };
      }
    },
    [notify, refreshAdminAuthStatus, refreshFromServer]
  );

  const logoutUser = useCallback(async () => {
    try {
      if (authTokenRef.current) {
        await fetch('/api/auth/logout', { method: 'POST', headers: getAuthHeaders(false) });
      }
    } catch {
      // ignore network error on logout
    }
    clearClientSession();
    await refreshAuthStatus();
    notify('You have been signed out', 'info');
  }, [clearClientSession, getAuthHeaders, notify, refreshAuthStatus]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: { changed: boolean }; error?: string };
        if (!res.ok) {
          return { ok: false, error: json.error || 'Could not update password.' };
        }
        setMustChangePassword(false);
        notify('Password updated successfully', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating password.' };
      }
    },
    [getAuthHeaders, notify]
  );

  const switchAgent = useCallback(
    (_agentId: string) => {
      notify('Account switching is disabled in production. Sign out to use another account.', 'info');
    },
    [notify]
  );

  const setupAdminPasscode = useCallback(
    async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/admin/auth/setup', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ passcode }),
        });
        const json = (await res.json()) as { data?: { token: string; expiresAt: string }; error?: string };
        if (!res.ok || !json.data?.token) {
          return { ok: false, error: json.error || 'Could not configure Admin passcode.' };
        }
        setAdminToken(json.data.token);
        adminTokenRef.current = json.data.token;
        setAdminAuthStatus({
          envConfigured: false,
          claimed: true,
          lockActive: true,
          sessionValid: true,
          expiresAt: json.data.expiresAt,
        });
        await refreshFromServer();
        notify('Admin passcode configured & session unlocked', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error configuring passcode.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const unlockAdminSession = useCallback(
    async (passcode: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/admin/auth/login', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ passcode }),
        });
        const json = (await res.json()) as { data?: { token: string; expiresAt: string }; error?: string };
        if (!res.ok || !json.data?.token) {
          return { ok: false, error: json.error || 'Invalid Admin passcode.' };
        }
        setAdminToken(json.data.token);
        adminTokenRef.current = json.data.token;
        setAdminAuthStatus((prev) => ({
          ...prev,
          lockActive: true,
          sessionValid: true,
          expiresAt: json.data!.expiresAt,
        }));
        notify('Admin session unlocked', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error unlocking session.' };
      }
    },
    [getAuthHeaders, notify]
  );

  const lockAdminSession = useCallback(async () => {
    try {
      await fetch('/api/admin/auth/logout', { method: 'POST', headers: getAuthHeaders(false) });
    } catch {
      // ignore
    }
    setAdminToken(null);
    adminTokenRef.current = null;
    setAdminAuthStatus((prev) => ({ ...prev, sessionValid: false, expiresAt: null }));
    notify('Admin session locked', 'info');
  }, [getAuthHeaders, notify]);

  const saveRolePermissions = useCallback(
    async (map: RolePermissionMap): Promise<boolean> => {
      try {
        const res = await fetch('/api/rbac/roles', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ rolePermissions: map }),
        });
        const json = (await res.json()) as { data?: RolePermissionMap; error?: string };
        if (!res.ok || !json.data) {
          notify(json.error || 'Failed to update RBAC policy', 'error');
          return false;
        }
        await refreshFromServer();
        notify('RBAC permissions saved', 'success');
        return true;
      } catch {
        notify('Network error saving RBAC permissions', 'error');
        return false;
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const createAgentAccount = useCallback(
    async (input: AgentCreateInput): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/agents', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify(input),
        });
        const json = (await res.json()) as { data?: Agent; error?: string };
        if (!res.ok || !json.data) {
          return { ok: false, error: json.error || 'Could not create agent account.' };
        }
        await refreshFromServer();
        notify(`Agent ${json.data.name} (${json.data.role}) provisioned`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error creating agent.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const updateAgentAccount = useCallback(
    async (id: string, patch: Partial<Agent> & { newPassword?: string }): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/agents/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: getAuthHeaders(true),
          body: JSON.stringify(patch),
        });
        const json = (await res.json()) as { data?: Agent; error?: string };
        if (!res.ok || !json.data) {
          return { ok: false, error: json.error || 'Could not update agent account.' };
        }
        await refreshFromServer();
        notify(`Updated ${json.data.name}`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error updating agent.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const deleteAgentAccount = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/agents/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(false),
        });
        const json = (await res.json()) as { data?: { deleted: boolean }; error?: string };
        if (!res.ok) {
          return { ok: false, error: json.error || 'Could not remove agent account.' };
        }
        await refreshFromServer();
        notify('Agent access revoked and removed', 'warning');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error deleting agent.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const saveTeam = useCallback(
    async (team: Omit<Team, 'id'> & { id?: string }): Promise<{ ok: boolean; error?: string }> => {
      try {
        const isEdit = Boolean(team.id);
        const res = await fetch(
          isEdit ? `/api/teams/${encodeURIComponent(team.id!)}` : '/api/teams',
          {
            method: isEdit ? 'PATCH' : 'POST',
            headers: getAuthHeaders(true),
            body: JSON.stringify(team),
          }
        );
        const json = (await res.json()) as { data?: Team; error?: string };
        if (!res.ok || !json.data) {
          return { ok: false, error: json.error || 'Could not save team.' };
        }
        await refreshFromServer();
        notify(isEdit ? `Team "${json.data.name}" updated` : `Team "${json.data.name}" created`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error saving team.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const deleteTeam = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/teams/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(false),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          return { ok: false, error: json.error || 'Could not delete team.' };
        }
        await refreshFromServer();
        notify('Workforce team removed', 'warning');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error removing team.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const saveShift = useCallback(
    async (shift: Omit<WorkforceShift, 'id'> & { id?: string }): Promise<{ ok: boolean; error?: string }> => {
      try {
        const isEdit = Boolean(shift.id);
        const res = await fetch(
          isEdit ? `/api/workforce/shifts/${encodeURIComponent(shift.id!)}` : '/api/workforce/shifts',
          {
            method: isEdit ? 'PATCH' : 'POST',
            headers: getAuthHeaders(true),
            body: JSON.stringify(shift),
          }
        );
        const json = (await res.json()) as { data?: WorkforceShift; error?: string };
        if (!res.ok || !json.data) {
          return { ok: false, error: json.error || 'Could not save shift.' };
        }
        await refreshFromServer();
        notify(isEdit ? `Shift "${json.data.label}" updated` : `Shift "${json.data.label}" scheduled`, 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error saving shift.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const deleteShift = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(`/api/workforce/shifts/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: getAuthHeaders(false),
        });
        const json = (await res.json()) as { error?: string };
        if (!res.ok) {
          return { ok: false, error: json.error || 'Could not remove shift.' };
        }
        await refreshFromServer();
        notify('Shift removed', 'warning');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error deleting shift.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const saveSecuritySettings = useCallback(
    async (patch: Partial<SecuritySettings>): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/admin/security', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(patch),
        });
        const json = (await res.json()) as { data?: SecuritySettings; error?: string };
        if (!res.ok || !json.data) {
          return { ok: false, error: json.error || 'Could not update security policy.' };
        }
        await refreshFromServer();
        notify('Security & access policies saved', 'success');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error saving security policies.' };
      }
    },
    [getAuthHeaders, notify, refreshFromServer]
  );

  const fetchAdminAudit = useCallback(async (): Promise<AdminAuditEntry[]> => {
    try {
      const res = await fetch('/api/admin/audit', { headers: getAuthHeaders(false) });
      if (!res.ok) return [];
      const json = (await res.json()) as { data?: AdminAuditEntry[] };
      return Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    }
  }, [getAuthHeaders]);

  const sendInboundMessage = useCallback(
    async (input: {
      channel: TicketChannel;
      senderName: string;
      senderEmail?: string;
      externalSenderId?: string;
      subject?: string;
      body: string;
      ticketId?: string;
      priority?: TicketPriority;
      departmentId?: string;
      forceNewTicket?: boolean;
    }) => {
      try {
        // Ensure latest workspace is flushed before server routes inbound message (when authenticated)
        if (authTokenRef.current) {
          await fetch('/api/workspace', {
            method: 'PUT',
            headers: getAuthHeaders(true),
            body: JSON.stringify(state),
          }).catch(() => {});
        }

        const res = await fetch('/api/omnichannel/inbound', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify(input),
        });
        const json = (await res.json()) as {
          data?: {
            ticket?: Ticket;
            ticketId: string;
            ticketNumber: number;
            created: boolean;
            aiResult?: { tier?: AiIssueTier; confidence?: number; summary?: string } | null;
            aiError?: string | null;
            mergedIntoTicketId?: string | null;
          };
          error?: string;
        };
        if (!res.ok || !json.data) {
          notify(json.error || 'Could not route message', 'error');
          return null;
        }
        if (authTokenRef.current) {
          await refreshFromServer();
        }
        playAlertSound('ticket', state.sound);
        return json.data;
      } catch {
        notify('Network error routing message', 'error');
        return null;
      }
    },
    [getAuthHeaders, notify, refreshFromServer, state]
  );

  const sendOmnichannelReply = useCallback(
    async (payload: {
      ticketId: string;
      body: string;
      authorType: 'agent' | 'note';
      setStatus?: TicketStatus;
    }) => {
      try {
        await fetch('/api/workspace', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(state),
        }).catch(() => {});

        const res = await fetch('/api/omnichannel/reply', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({
            ...payload,
            authorName: currentAgent.name,
            authorEmail: currentAgent.email,
          }),
        });
        const json = (await res.json()) as {
          data?: { delivery: 'sent_meta' | 'internal_note' | 'queued_local' };
          error?: string;
        };
        if (!res.ok || !json.data) {
          notify(json.error || 'Failed to send reply', 'error');
          return null;
        }
        await refreshFromServer();
        if (json.data.delivery === 'sent_meta') {
          notify('Reply delivered via external channel API', 'success');
        } else if (json.data.delivery === 'internal_note') {
          notify('Internal note added', 'info');
        } else {
          notify('Reply posted to unified thread', 'success');
        }
        return json.data.delivery;
      } catch {
        notify('Network error sending reply', 'error');
        return null;
      }
    },
    [currentAgent, getAuthHeaders, notify, refreshFromServer, state]
  );

  const resetDemoData = useCallback(async () => {
    setIsSyncing(true);
    try {
      const resetRes = await fetch('/api/workspace/reset', {
        method: 'POST',
        headers: getAuthHeaders(false),
      });
      const j = (await resetRes.json().catch(() => ({}))) as {
        data?: { reset: boolean; workspace?: WorkspaceState };
        error?: string;
      };
      if (!resetRes.ok) {
        throw new Error(j.error || `HTTP ${resetRes.status}`);
      }
      if (j.data?.workspace) {
        setState(j.data.workspace);
      }
      setSelectedTicketId(null);
      notify('Workspace records cleared to clean production state', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not reset workspace on server.';
      notify(msg, 'error');
      setSyncError(msg);
    } finally {
      setIsSyncing(false);
    }
  }, [getAuthHeaders, notify]);

  const fetchAiStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/ai/settings', { headers: getAuthHeaders(false) });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        data?: {
          settings: AiSettings;
          apiKeyConfigured: boolean;
          kbVectors: number;
          ticketVectors: number;
          totalVectors: number;
        };
      };
      return json.data || null;
    } catch {
      return null;
    }
  }, [getAuthHeaders]);

  const saveAiSettings = useCallback(
    async (patch: Partial<AiSettings>) => {
      try {
        const res = await fetch('/api/ai/settings', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(patch),
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: { settings: AiSettings };
          error?: string;
        };
        if (!res.ok || !json.data) {
          const error = json.error || `Failed to save AI settings (HTTP ${res.status})`;
          notify(error, 'error');
          return { ok: false, error };
        }
        setState((prev) => ({ ...prev, aiSettings: json.data!.settings }));
        notify('AI automation settings saved', 'success');
        return { ok: true };
      } catch {
        const error = 'Network error saving AI settings';
        notify(error, 'error');
        return { ok: false, error };
      }
    },
    [getAuthHeaders, notify]
  );

  const runAiVectorize = useCallback(async () => {
    try {
      await persistWorkspace(stateRef.current);
      const res = await fetch('/api/ai/vectorize', {
        method: 'POST',
        headers: getAuthHeaders(true),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: {
          kbCount: number;
          ticketCount: number;
          totalVectors: number;
          lastVectorizedAt: string;
        };
        error?: string;
      };
      if (!res.ok || !json.data) {
        const error = json.error || `Vector indexing failed (HTTP ${res.status})`;
        notify(error, 'error');
        return { ok: false, error };
      }
      await refreshFromServer();
      notify(`Indexed ${json.data.kbCount} KB articles and ${json.data.ticketCount} tickets`, 'success');
      return { ok: true, ...json.data };
    } catch {
      const error = 'Network error building vector index';
      notify(error, 'error');
      return { ok: false, error };
    }
  }, [getAuthHeaders, notify, persistWorkspace, refreshFromServer]);

  const analyzeTicketWithAi = useCallback(
    async (ticketId: string, options?: { applyAutomation?: boolean }) => {
      try {
        await persistWorkspace(stateRef.current);
        const res = await fetch('/api/ai/analyze', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ ticketId, applyAutomation: Boolean(options?.applyAutomation) }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: {
            ticket: Ticket;
            analysis: {
              tier: AiIssueTier;
              confidence: number;
              summary: string;
              recommendedResponse: string;
              matchedArticleIds: string[];
              canAutoResolve: boolean;
              shouldAutoMerge: boolean;
              mergeCandidateTicketId: string;
              reasoning: string;
            };
            similarTickets?: Array<{ ticket: Ticket; score: number; sameCustomer: boolean }>;
            mergedIntoTicketId?: string | null;
          };
          error?: string;
        };
        if (!res.ok || !json.data) {
          const error = json.error || `AI analysis failed (HTTP ${res.status})`;
          notify(error, 'error');
          return { ok: false, error };
        }
        await refreshFromServer();
        if (json.data.mergedIntoTicketId) {
          setSelectedTicketId(json.data.mergedIntoTicketId);
          notify('AI auto-merged duplicate same-customer case', 'info');
        } else {
          notify(`AI classified as ${json.data.analysis.tier}`, 'success');
        }
        return { ok: true, ...json.data };
      } catch {
        const error = 'Network error running AI analysis';
        notify(error, 'error');
        return { ok: false, error };
      }
    },
    [getAuthHeaders, notify, persistWorkspace, refreshFromServer]
  );

  const approveAiDraft = useCallback(
    async (ticketId: string, body?: string, setStatus?: TicketStatus) => {
      try {
        await persistWorkspace(stateRef.current);
        const res = await fetch(`/api/ai/tickets/${encodeURIComponent(ticketId)}/approve`, {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ body, setStatus }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          const error = json.error || `Approval failed (HTTP ${res.status})`;
          notify(error, 'error');
          return { ok: false, error };
        }
        await refreshFromServer();
        notify('AI draft approved and sent', 'success');
        return { ok: true };
      } catch {
        const error = 'Network error approving AI draft';
        notify(error, 'error');
        return { ok: false, error };
      }
    },
    [getAuthHeaders, notify, persistWorkspace, refreshFromServer]
  );

  const rejectAiDraft = useCallback(
    async (ticketId: string, reason?: string) => {
      try {
        await persistWorkspace(stateRef.current);
        const res = await fetch(`/api/ai/tickets/${encodeURIComponent(ticketId)}/reject`, {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ reason }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          const error = json.error || `Rejection failed (HTTP ${res.status})`;
          notify(error, 'error');
          return { ok: false, error };
        }
        await refreshFromServer();
        notify('Moved ticket to purely human handling (Tier 3)', 'info');
        return { ok: true };
      } catch {
        const error = 'Network error rejecting AI draft';
        notify(error, 'error');
        return { ok: false, error };
      }
    },
    [getAuthHeaders, notify, persistWorkspace, refreshFromServer]
  );

  const autoResolveTicketWithAi = useCallback(
    async (ticketId: string, body?: string) => {
      try {
        await persistWorkspace(stateRef.current);
        const res = await fetch(`/api/ai/tickets/${encodeURIComponent(ticketId)}/auto-resolve`, {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ body }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          const error = json.error || `Auto-resolve failed (HTTP ${res.status})`;
          notify(error, 'error');
          return { ok: false, error };
        }
        await refreshFromServer();
        notify('Ticket resolved by AI using KB response', 'success');
        return { ok: true };
      } catch {
        const error = 'Network error auto-resolving ticket';
        notify(error, 'error');
        return { ok: false, error };
      }
    },
    [getAuthHeaders, notify, persistWorkspace, refreshFromServer]
  );

  const findSimilarTickets = useCallback(
    async (ticketId: string, customerId?: string) => {
      try {
        const params = new URLSearchParams({ ticketId });
        if (customerId) params.set('customerId', customerId);
        const res = await fetch(`/api/ai/similar?${params.toString()}`, {
          headers: getAuthHeaders(false),
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: {
            indexed: boolean;
            matches: Array<{
              ticketId: string;
              ticketNumber: number;
              subject: string;
              status: TicketStatus;
              channel: TicketChannel;
              customerId: string;
              score: number;
              aiTier?: AiIssueTier;
              aiResolved?: boolean;
            }>;
          };
          error?: string;
        };
        if (!res.ok || !json.data) {
          return { ok: false, indexed: false, error: json.error || 'Similarity lookup failed', matches: [] };
        }
        return { ok: true, indexed: json.data.indexed, matches: json.data.matches };
      } catch {
        return { ok: false, indexed: false, error: 'Network error loading similar cases', matches: [] };
      }
    },
    [getAuthHeaders]
  );

  const aiMergeTickets = useCallback(
    async (targetTicketId: string, sourceTicketIds: string[], reason?: string) => {
      try {
        await persistWorkspace(stateRef.current);
        const res = await fetch('/api/ai/merge', {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify({ targetTicketId, sourceTicketIds, reason }),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          const error = json.error || `Merge failed (HTTP ${res.status})`;
          notify(error, 'error');
          return { ok: false, error };
        }
        await refreshFromServer();
        setSelectedTicketId(targetTicketId);
        notify('Merged matching case and recorded internal log', 'success');
        return { ok: true };
      } catch {
        const error = 'Network error merging tickets';
        notify(error, 'error');
        return { ok: false, error };
      }
    },
    [getAuthHeaders, notify, persistWorkspace, refreshFromServer]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        state,
        currentAgent,
        activeModule,
        setActiveModule,
        selectedTicketId,
        setSelectedTicketId,
        openTicket,
        toasts,
        notify,
        dismissToast,
        updateState,
        createTicket,
        updateTicket,
        deleteTickets,
        restoreTickets,
        mergeTickets,
        addMessage,
        addTimeEntry,
        addApproval,
        resolveApproval,
        applyMacro,
        saveCustomer,
        saveAccount,
        saveArticle,
        voteArticle,
        incrementArticleViews,
        deleteArticle,
        saveTask,
        toggleTaskComplete,
        deleteTask,
        addCallLog,
        addEvent,
        saveSlaPolicy,
        saveAutomation,
        deleteAutomation,
        saveMacro,
        deleteMacro,
        saveDepartment,
        deleteDepartment,
        saveAgent,
        deleteCustomer,
        deleteAccount,
        saveBlueprint,
        runSlaCheck,
        saveWebhook,
        deleteWebhook,
        testWebhook,
        importBackup,
        refreshFromServer,
        sendInboundMessage,
        sendOmnichannelReply,
        resetDemoData,
        isLoading,
        isSyncing,
        syncError,
        clearSyncError,
        retrySync,
        confirm,
        can,
        switchAgent,
        authStatus,
        authChecking,
        isAuthenticated,
        mustChangePassword,
        getAuthHeaders,
        refreshAuthStatus,
        loginWithPassword,
        logoutUser,
        changePassword,
        adminAuthStatus,
        refreshAdminAuthStatus,
        setupAdminPasscode,
        unlockAdminSession,
        lockAdminSession,
        saveRolePermissions,
        createAgentAccount,
        updateAgentAccount,
        deleteAgentAccount,
        saveTeam,
        deleteTeam,
        saveShift,
        deleteShift,
        saveSecuritySettings,
        fetchAdminAudit,
        fetchAiStatus,
        saveAiSettings,
        runAiVectorize,
        analyzeTicketWithAi,
        approveAiDraft,
        rejectAiDraft,
        autoResolveTicketWithAi,
        findSimilarTickets,
        aiMergeTickets,
      }}
    >
      {children}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.options.title || ''}
        description={confirmState?.options.description || ''}
        confirmLabel={confirmState?.options.confirmLabel}
        cancelLabel={confirmState?.options.cancelLabel}
        tone={confirmState?.options.tone}
        onConfirm={() => handleConfirmResolve(true)}
        onCancel={() => handleConfirmResolve(false)}
      />
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
