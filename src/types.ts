export type NavModule =
  | 'dashboard'
  | 'inbox'
  | 'tickets'
  | 'customers'
  | 'accounts'
  | 'kb'
  | 'activities'
  | 'reports'
  | 'settings';

export type TicketStatus =
  | 'Open'
  | 'In Progress'
  | 'On Hold'
  | 'Escalated'
  | 'Resolved'
  | 'Closed';

export type TicketPriority = 'Urgent' | 'High' | 'Normal' | 'Low';

export type TicketChannel =
  | 'Email'
  | 'Chat'
  | 'WhatsApp'
  | 'Messenger'
  | 'Instagram'
  | 'Phone'
  | 'Web'
  | 'Social';

export type TicketClassification =
  | 'Question'
  | 'Incident'
  | 'Problem'
  | 'Feature Request'
  | 'Billing'
  | 'Bug';

export type TicketViewMode = 'classic' | 'table' | 'kanban' | 'split';

export type AccentTheme = 'mono' | 'slate' | 'purple' | 'blue' | 'teal';
export type UiLanguage = 'English' | 'Filipino' | 'Spanish';
export type UiDensity = 'comfortable' | 'compact';

export interface Attachment {
  id: string;
  name: string;
  size: number;
  type: string;
}

export interface ThreadMessage {
  id: string;
  authorType: 'customer' | 'agent' | 'note' | 'system';
  authorName: string;
  authorEmail?: string;
  cc?: string[];
  bcc?: string[];
  channel?: TicketChannel;
  body: string;
  timestamp: string;
  attachments?: Attachment[];
}

export interface TimeEntry {
  id: string;
  agentId: string;
  agentName: string;
  minutes: number;
  billable: boolean;
  ratePerHour: number;
  description: string;
  createdAt: string;
}

export interface TicketTask {
  id: string;
  title: string;
  ticketId?: string;
  assigneeId: string;
  priority: TicketPriority;
  status: 'Open' | 'In Progress' | 'Completed';
  dueDate: string;
  notes?: string;
}

export interface ApprovalRequest {
  id: string;
  subject: string;
  approverId: string;
  requestedBy: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reason: string;
  comment?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface AuditEvent {
  id: string;
  actor: string;
  action: string;
  timestamp: string;
}

export interface Ticket {
  id: string;
  ticketNumber: number;
  subject: string;
  description: string;
  customerId: string;
  accountId?: string;
  departmentId: string;
  status: TicketStatus;
  priority: TicketPriority;
  channel: TicketChannel;
  classification: TicketClassification;
  assigneeId: string | null;
  teamId?: string;
  tags: string[];
  followers: string[];
  createdAt: string;
  updatedAt: string;
  firstResponseDueAt: string;
  firstRespondedAt?: string;
  resolutionDueAt: string;
  resolvedAt?: string;
  slaPolicyId: string;
  escalationLevel: number;
  resolutionNotes?: string;
  rootCause?: string;
  notifyOnResolve?: boolean;
  satisfaction?: 1 | 2 | 3 | 4 | 5;
  satisfactionComment?: string;
  spam?: boolean;
  deleted?: boolean;
  mergedIntoId?: string;
  parentTicketId?: string;
  externalSenderId?: string;
  externalThreadId?: string;
  messages: ThreadMessage[];
  timeEntries: TimeEntry[];
  approvals: ApprovalRequest[];
  history: AuditEvent[];
  aiTier?: AiIssueTier;
  aiStatus?: 'idle' | 'analyzed' | 'pending_approval' | 'auto_resolved' | 'human_handoff' | 'merged' | 'error';
  aiConfidence?: number;
  aiSummary?: string;
  aiReasoning?: string;
  aiRecommendedResponse?: string;
  aiMatchedArticleIds?: string[];
  relatedArticleIds?: string[];
  aiResolved?: boolean;
  aiResolvedAt?: string;
  aiPendingApproval?: boolean;
  aiLastAnalyzedAt?: string;
  aiSimilarityScore?: number;
  aiSimilarTicketIds?: string[];
  mergedFromTicketIds?: string[];
  internalLogs?: InternalLogEntry[];
}

export type AiIssueTier = 'Tier 1' | 'Tier 2' | 'Tier 3';

export type AiOperationMode = 'manual' | 'ai_powered';

export interface AiSettings {
  enabled: boolean;
  mode: AiOperationMode;
  enabledChannels: TicketChannel[];
  autoResolveTier1: boolean;
  minConfidenceTier1: number;
  autoCreateTier2Ticket: boolean;
  autoMergeEnabled: boolean;
  mergeSimilarityThreshold: number;
  autoVectorizeKb: boolean;
  autoVectorizeTickets: boolean;
  lastVectorizedAt?: string;
}

export interface InternalLogEntry {
  id: string;
  ticketId: string;
  actorType: 'ai' | 'agent' | 'system';
  actorId?: string;
  actorName: string;
  action: string;
  details: string;
  tier?: AiIssueTier;
  confidence?: number;
  similarityScore?: number;
  matchedArticleIds?: string[];
  relatedTicketIds?: string[];
  timestamp: string;
}

export interface VectorEntry {
  id: string;
  kind: 'kb' | 'ticket';
  refId: string;
  customerId?: string;
  title?: string;
  text: string;
  embedding: number[];
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  accountId: string;
  tier: 'VIP' | 'Standard' | 'At Risk';
  location: string;
  timezone: string;
  notes: string;
  whatsappPhone?: string;
  messengerHandle?: string;
  instagramHandle?: string;
  createdAt: string;
}

export interface Account {
  id: string;
  name: string;
  domain: string;
  industry: string;
  plan: 'Enterprise' | 'Growth' | 'Starter';
  ownerId: string;
  slaTier: string;
  renewalDate: string;
  phone: string;
  website: string;
  notes: string;
}

export interface Department {
  id: string;
  name: string;
  email: string;
  description: string;
  leadId: string;
}

export type UserRole = 'Super Admin' | 'Admin' | 'Support Lead' | 'Senior Agent' | 'Agent' | 'Viewer';

export type PermissionKey =
  | 'viewTickets'
  | 'createTickets'
  | 'replyTickets'
  | 'assignTickets'
  | 'mergeTickets'
  | 'deleteTickets'
  | 'bulkEditTickets'
  | 'viewCustomers'
  | 'manageCustomers'
  | 'deleteCustomers'
  | 'viewAccounts'
  | 'manageAccounts'
  | 'viewKb'
  | 'manageKb'
  | 'viewReports'
  | 'exportData'
  | 'manageSla'
  | 'manageAutomations'
  | 'manageChannels'
  | 'manageDepartments'
  | 'manageWorkforce'
  | 'manageAgents'
  | 'manageRbac'
  | 'manageApiWebhooks'
  | 'manageSecurity'
  | 'manageBackups'
  | 'viewAdminAudit';

export type RolePermissionMap = Record<UserRole, Record<PermissionKey, boolean>>;

export type RoutingStrategy = 'round_robin' | 'load_balanced' | 'skill_based' | 'manual';

export interface WorkforceShift {
  id: string;
  agentId: string;
  label: string;
  days: string[]; // e.g. ['Mon','Tue','Wed','Thu','Fri']
  startTime: string; // '09:00'
  endTime: string; // '17:00'
  timezone: string;
  shiftType: 'Primary' | 'Backup' | 'On-Call' | 'Weekend';
  maxTickets: number;
  active: boolean;
}

export interface SecuritySettings {
  sessionTimeoutMins: number;
  requireMfaForAdmins: boolean;
  enforceStrongPasswords: boolean;
  allowedEmailDomains: string;
  publicPortalEnabled: boolean;
  autoAssignStrategy: RoutingStrategy;
  defaultMaxConcurrentTickets: number;
  dataRetentionDays: number;
  auditLoggingEnabled: boolean;
  allowAgentExport: boolean;
}

export interface AdminAuditEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  category: 'RBAC' | 'Agents' | 'Workforce' | 'Security' | 'Departments' | 'System';
  timestamp: string;
}

export interface Team {
  id: string;
  name: string;
  departmentId: string;
  memberIds: string[];
  leadId?: string;
  description?: string;
  routingMode?: RoutingStrategy;
  maxCapacityPerAgent?: number;
}

export interface Agent {
  id: string;
  username?: string;
  name: string;
  email: string;
  role: UserRole;
  departmentIds: string[];
  avatarUrl?: string;
  presence: 'Online' | 'Away' | 'Offline';
  hourlyRate: number;
  active?: boolean;
  maxConcurrentTickets?: number;
  skills?: string[];
  teamId?: string;
  shiftLabel?: string;
  lastActiveAt?: string;
}

export interface KnowledgeArticle {
  id: string;
  kbCode?: string;
  title: string;
  category: string;
  summary: string;
  body: string;
  tags: string[];
  status: 'Published' | 'Draft' | 'Review' | 'Archived';
  visibility: 'All Users' | 'Agents Only';
  authorId: string;
  views: number;
  helpfulYes: number;
  helpfulNo: number;
  updatedAt: string;
}

export interface CallLog {
  id: string;
  ticketId?: string;
  customerId: string;
  agentId: string;
  direction: 'Inbound' | 'Outbound';
  durationMinutes: number;
  outcome: 'Completed' | 'Missed' | 'Voicemail' | 'Follow-up Required';
  summary: string;
  timestamp: string;
}

export interface ActivityEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  ownerId: string;
  customerId?: string;
  ticketId?: string;
  type: 'Meeting' | 'Follow-up' | 'Training' | 'Outage Review';
  notes: string;
}

export interface SlaPolicy {
  id: string;
  name: string;
  description: string;
  active: boolean;
  businessHoursOnly: boolean;
  targets: Record<
    TicketPriority,
    {
      firstResponseMins: number;
      nextResponseMins: number;
      resolutionMins: number;
    }
  >;
  escalateOnBreach: boolean;
}

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  active: boolean;
  trigger: 'On Ticket Create' | 'On Ticket Update' | 'Time-based SLA';
  conditionField: 'priority' | 'channel' | 'departmentId' | 'status' | 'keyword';
  conditionValue: string;
  actionType: 'assignAgent' | 'setPriority' | 'setStatus' | 'addTag' | 'escalate';
  actionValue: string;
  runCount: number;
}

export interface Macro {
  id: string;
  name: string;
  description: string;
  body: string;
  setStatus?: TicketStatus;
  setPriority?: TicketPriority;
  addTag?: string;
  assignAgentId?: string;
}

export interface BlueprintTransition {
  id: string;
  from: TicketStatus;
  to: TicketStatus;
  label: string;
  requireReason: boolean;
  reasonPrompt?: string;
}

export interface SavedView {
  id: string;
  name: string;
  filters: {
    status: string;
    priority: string;
    channel: string;
    departmentId: string;
    assigneeId: string;
  };
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  group: 'Today' | 'Earlier';
  read: boolean;
  ticketId?: string;
  kind: 'reply' | 'assigned' | 'sla' | 'approval' | 'system';
}

export interface SoundSettings {
  master: boolean;
  volume: number;
  newTicket: boolean;
  reply: boolean;
  slaAlert: boolean;
  uiClick: boolean;
}

export interface ChannelConfig {
  emailSupportAddress: string;
  emailAutoReply: boolean;
  webFormTitle: string;
  webFormEnabled: boolean;
  chatWidgetGreeting: string;
  chatWidgetEnabled: boolean;
  phoneNumber: string;
  phoneEnabled: boolean;
  socialHandle: string;
  socialEnabled: boolean;
  whatsappEnabled?: boolean;
  whatsappNumber?: string;
  whatsappBusinessId?: string;
  messengerEnabled?: boolean;
  messengerPageName?: string;
  messengerPageId?: string;
  instagramEnabled?: boolean;
  instagramHandle?: string;
  instagramAccountId?: string;
}

export interface WebhookConfig {
  id: string;
  name: string;
  url: string;
  events: Array<'ticket.created' | 'ticket.updated' | 'ticket.replied' | 'sla.breached'>;
  active: boolean;
  lastStatus?: number | null;
  lastTriggeredAt?: string;
}

export interface ApiLogEntry {
  id: string;
  method: string;
  path: string;
  status: number;
  summary: string;
  timestamp: string;
}

export interface WorkspaceState {
  currentAgentId: string;
  dark: boolean;
  accent: AccentTheme;
  density: UiDensity;
  language: UiLanguage;
  sound: SoundSettings;
  channels: ChannelConfig;
  departments: Department[];
  teams: Team[];
  agents: Agent[];
  accounts: Account[];
  customers: Customer[];
  tickets: Ticket[];
  articles: KnowledgeArticle[];
  tasks: TicketTask[];
  calls: CallLog[];
  events: ActivityEvent[];
  slaPolicies: SlaPolicy[];
  automations: AutomationRule[];
  macros: Macro[];
  blueprint: BlueprintTransition[];
  savedViews: SavedView[];
  notifications: NotificationItem[];
  webhooks?: WebhookConfig[];
  rolePermissions?: RolePermissionMap;
  shifts?: WorkforceShift[];
  security?: SecuritySettings;
  adminAudit?: AdminAuditEntry[];
  aiSettings?: AiSettings;
  internalLogs?: InternalLogEntry[];
  vectorIndex?: VectorEntry[];
  nextTicketNumber: number;
}
