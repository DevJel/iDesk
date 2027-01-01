import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createSeedWorkspace } from '../seed';
import type {
  Account,
  ActivityEvent,
  AdminAuditEntry,
  Agent,
  ApprovalRequest,
  Attachment,
  AutomationRule,
  BlueprintTransition,
  CallLog,
  Customer,
  Department,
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
import { hasPermission, playAlertSound, uid } from '../utils';
import { ConfirmDialog } from '../components/ui';

export interface AdminAuthStatus {
  envConfigured: boolean;
  claimed: boolean;
  lockActive: boolean;
  sessionValid: boolean;
  expiresAt: string | null;
}

export interface AgentCreateInput {
  name: string;
  email: string;
  role: UserRole;
  departmentIds: string[];
  teamId?: string;
  hourlyRate?: number;
  maxConcurrentTickets?: number;
  skills?: string[];
  shiftLabel?: string;
  active?: boolean;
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
  }) => Promise<{ ticketId: string; ticketNumber: number; created: boolean } | null>;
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
  adminAuthStatus: AdminAuthStatus;
  refreshAdminAuthStatus: () => Promise<void>;
  setupAdminPasscode: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  unlockAdminSession: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  lockAdminSession: () => Promise<void>;
  saveRolePermissions: (map: RolePermissionMap) => Promise<boolean>;
  createAgentAccount: (input: AgentCreateInput) => Promise<{ ok: boolean; error?: string }>;
  updateAgentAccount: (id: string, patch: Partial<Agent>) => Promise<{ ok: boolean; error?: string }>;
  deleteAgentAccount: (id: string) => Promise<{ ok: boolean; error?: string }>;
  saveTeam: (team: Omit<Team, 'id'> & { id?: string }) => Promise<{ ok: boolean; error?: string }>;
  deleteTeam: (id: string) => Promise<{ ok: boolean; error?: string }>;
  saveShift: (shift: Omit<WorkforceShift, 'id'> & { id?: string }) => Promise<{ ok: boolean; error?: string }>;
  deleteShift: (id: string) => Promise<{ ok: boolean; error?: string }>;
  saveSecuritySettings: (patch: Partial<SecuritySettings>) => Promise<{ ok: boolean; error?: string }>;
  fetchAdminAudit: () => Promise<AdminAuditEntry[]>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState>(() => createSeedWorkspace());
  const [activeModule, setActiveModule] = useState<NavModule>('dashboard');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>('tk_1041');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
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
  const adminTokenRef = useRef<string | null>(adminToken);
  adminTokenRef.current = adminToken;

  const getAuthHeaders = useCallback((json = false): Record<string, string> => {
    const headers: Record<string, string> = {};
    if (json) headers['content-type'] = 'application/json';
    const activeId = stateRef.current.currentAgentId;
    if (activeId) headers['x-agent-id'] = activeId;
    if (adminTokenRef.current) headers['authorization'] = `Bearer ${adminTokenRef.current}`;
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

  const persistWorkspace = useCallback(
    async (snapshot: WorkspaceState): Promise<boolean> => {
      setIsSyncing(true);
      try {
        const res = await fetch('/api/workspace', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(snapshot),
        });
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
    [getAuthHeaders]
  );

  const retrySync = useCallback(async () => {
    await persistWorkspace(stateRef.current);
  }, [persistWorkspace]);

  const currentAgent =
    state.agents.find((a) => a.id === state.currentAgentId) || state.agents[0];

  const can = useCallback(
    (permission: PermissionKey) => hasPermission(state, currentAgent, permission),
    [state, currentAgent]
  );

  const refreshAdminAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/auth/status', { headers: getAuthHeaders(false) });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: AdminAuthStatus };
      if (json?.data) setAdminAuthStatus(json.data);
    } catch {
      // ignore transient errors
    }
  }, [getAuthHeaders]);

  // Hydrate saved state from Express server; seed server immediately if empty
  useEffect(() => {
    let active = true;
    (async () => {
      setIsLoading(true);
      try {
        const res = await fetch('/api/workspace');
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as { data?: WorkspaceState | null };
        if (active && json?.data && Array.isArray(json.data.tickets)) {
          setState(json.data);
          setSyncError(null);
        } else if (active) {
          // Push initial seeded workspace so REST API routes immediately serve real data
          await persistWorkspace(stateRef.current);
        }
        if (active) {
          await refreshAdminAuthStatus();
        }
      } catch {
        if (active) {
          setSyncError('Could not load saved data from server. Running with local starter data.');
        }
      } finally {
        hydratedRef.current = true;
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [persistWorkspace, refreshAdminAuthStatus]);

  // Debounced background sync to Express server
  useEffect(() => {
    if (!hydratedRef.current) return;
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
        };

        return {
          ...prev,
          customers,
          automations: updatedAutomations,
          tickets: [createdTicket, ...prev.tickets],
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
    [currentAgent.name, state.sound]
  );

  const updateTicket = useCallback(
    (id: string, patch: Partial<Ticket>, auditNote?: string) => {
      setState((prev) => {
        const nowIso = new Date().toISOString();
        return {
          ...prev,
          tickets: prev.tickets.map((t) => {
            if (t.id !== id) return t;
            const nextStatus = patch.status ?? t.status;
            const resolvedAt =
              (nextStatus === 'Resolved' || nextStatus === 'Closed') && !t.resolvedAt
                ? nowIso
                : nextStatus === 'Open' || nextStatus === 'In Progress'
                ? undefined
                : t.resolvedAt;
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
            };
          }),
        };
      });
    },
    [currentAgent.name]
  );

  const deleteTickets = useCallback(
    (ids: string[]) => {
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => (ids.includes(t.id) ? { ...t, deleted: true } : t)),
      }));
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
    [notify]
  );

  const restoreTickets = useCallback(
    (ids: string[]) => {
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => (ids.includes(t.id) ? { ...t, deleted: false, spam: false } : t)),
      }));
      notify(ids.length > 1 ? `${ids.length} tickets restored` : 'Ticket restored', 'success');
    },
    [notify]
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
        return {
          ...prev,
          tickets: prev.tickets.map((t) => {
            if (t.id === targetId) {
              return {
                ...t,
                updatedAt: nowIso,
                tags: Array.from(new Set([...t.tags, ...sources.flatMap((s) => s.tags)])),
                messages: [...t.messages, ...mergedMessages],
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
              return {
                ...t,
                status: 'Closed' as TicketStatus,
                mergedIntoId: targetId,
                updatedAt: nowIso,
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
    [currentAgent.name, notify]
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
      setState((prev) => ({
        ...prev,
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
      }));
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
      setState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id !== ticketId
            ? t
            : {
                ...t,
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
      }));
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
          result = { ...existing, ...input, updatedAt: nowIso };
          return {
            ...prev,
            articles: prev.articles.map((a) => (a.id === input.id ? result : a)),
          };
        }
        result = {
          ...input,
          id: uid('kb'),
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
      const wsRes = await fetch('/api/workspace');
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
    try {
      const wsRes = await fetch('/api/workspace');
      if (!wsRes.ok) return;
      const wsJson = (await wsRes.json()) as { data?: WorkspaceState | null };
      if (wsJson?.data && Array.isArray(wsJson.data.tickets)) {
        setState(wsJson.data);
      }
    } catch {
      // ignore transient network error
    }
  }, []);

  const switchAgent = useCallback(
    (agentId: string) => {
      const target = stateRef.current.agents.find((a) => a.id === agentId);
      if (!target) return;
      if (target.active === false) {
        notify(`${target.name}'s account is suspended and cannot sign in.`, 'warning');
        return;
      }
      if (target.role !== 'Admin' && adminTokenRef.current) {
        setAdminToken(null);
      }
      setState((prev) => ({ ...prev, currentAgentId: agentId }));
      notify(`Active profile switched to ${target.name} (${target.role})`, 'info');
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
    async (id: string, patch: Partial<Agent>): Promise<{ ok: boolean; error?: string }> => {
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
        // Ensure latest workspace is flushed before server routes inbound message
        await fetch('/api/workspace', {
          method: 'PUT',
          headers: getAuthHeaders(true),
          body: JSON.stringify(state),
        }).catch(() => {});

        const res = await fetch('/api/omnichannel/inbound', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        });
        const json = (await res.json()) as {
          data?: { ticketId: string; ticketNumber: number; created: boolean };
          error?: string;
        };
        if (!res.ok || !json.data) {
          notify(json.error || 'Could not route message', 'error');
          return null;
        }
        await refreshFromServer();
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
    const fresh = createSeedWorkspace();
    setIsSyncing(true);
    try {
      const resetRes = await fetch('/api/workspace/reset', {
        method: 'POST',
        headers: getAuthHeaders(false),
      });
      if (!resetRes.ok) {
        const j = (await resetRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || `HTTP ${resetRes.status}`);
      }
      setState(fresh);
      setSelectedTicketId('tk_1041');
      await persistWorkspace(fresh);
      notify('Workspace reset to default demo data', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not reset workspace on server.';
      notify(msg, 'error');
      setSyncError(msg);
    } finally {
      setIsSyncing(false);
    }
  }, [getAuthHeaders, notify, persistWorkspace]);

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
