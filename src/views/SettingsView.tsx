import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Lock,
  Mail,
  MessageSquare,
  Palette,
  Phone,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Share2,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  Users,
  UsersRound,
  Volume2,
  Webhook,
  Zap,
} from 'lucide-react';
import {
  AccessLockedCard,
  AgentsAccessPanel,
  RbacMatrixPanel,
  RoleBadge,
  SecurityPoliciesPanel,
  WorkforcePanel,
} from '../components/AdminGovernancePanels';
import { AiSettingsPanel } from '../components/AiAssistantPanel';
import { useWorkspace } from '../context/WorkspaceContext';
import type {
  AccentTheme,
  Agent,
  ApiLogEntry,
  AutomationRule,
  Macro,
  TicketChannel,
  TicketPriority,
  UiDensity,
  UiLanguage,
  WebhookConfig,
} from '../types';
import { CHANNEL_META, formatDateTime, formatDurationMins, playAlertSound, uid } from '../utils';
import {
  Avatar,
  btnPrimary,
  btnSecondary,
  ChannelIcon,
  fieldClass,
  InlineAlert,
  InputLabel,
  LoadingButton,
  Modal,
  Spinner,
  ToggleSwitch,
} from '../components/ui';

type SetupTab =
  | 'general'
  | 'agents'
  | 'rbac'
  | 'workforce'
  | 'security'
  | 'ai'
  | 'sla'
  | 'automations'
  | 'macros'
  | 'blueprint'
  | 'departments'
  | 'channels'
  | 'api';

interface IntegrationChannelStatus {
  configured: boolean;
  inboundUrl?: string;
  webhookUrl?: string;
  verifyUrl?: string;
  secretProtected?: boolean;
  count: number;
}

interface IntegrationsStatusPayload {
  channels: {
    chat: IntegrationChannelStatus;
    email: IntegrationChannelStatus;
    whatsapp: IntegrationChannelStatus;
    messenger: IntegrationChannelStatus;
    instagram: IntegrationChannelStatus;
    web: IntegrationChannelStatus;
  };
  metaVerifyConfigured: boolean;
  metaSignatureEnforced: boolean;
}

export function SettingsView({
  onOpenPortal,
}: {
  onOpenPortal?: (channel?: 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram') => void;
}) {
  const {
    state,
    updateState,
    setActiveModule,
    setSelectedTicketId,
    saveSlaPolicy,
    saveAutomation,
    deleteAutomation,
    saveMacro,
    deleteMacro,
    saveBlueprint,
    saveDepartment,
    deleteDepartment,
    saveAgent,
    runSlaCheck,
    saveWebhook,
    deleteWebhook,
    testWebhook,
    importBackup,
    sendInboundMessage,
    createTicket,
    openTicket,
    resetDemoData,
    notify,
    confirm,
    currentAgent,
    can,
    getAuthHeaders,
  } = useWorkspace();

  const [tab, setTab] = useState<SetupTab>('general');
  const [webFormOpen, setWebFormOpen] = useState(false);
  const [wfModal, setWfModal] = useState(false);
  const [macModal, setMacModal] = useState(false);
  const [depModal, setDepModal] = useState(false);
  const [agentModal, setAgentModal] = useState(false);
  const [whModal, setWhModal] = useState(false);
  const [slaChecking, setSlaChecking] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [testingHookId, setTestingHookId] = useState<string | null>(null);
  const [runningEndpoint, setRunningEndpoint] = useState<string | null>(null);
  const [apiResponse, setApiResponse] = useState<{ endpoint: string; status: number; body: string; isError?: boolean } | null>(null);
  const [apiLogs, setApiLogs] = useState<ApiLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationsStatusPayload | null>(null);
  const [integrationsLoading, setIntegrationsLoading] = useState(false);
  const [integrationsError, setIntegrationsError] = useState<string | null>(null);
  const [testingChannel, setTestingChannel] = useState<TicketChannel | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [wfForm, setWfForm] = useState({
    name: '',
    description: '',
    conditionField: 'priority' as AutomationRule['conditionField'],
    conditionValue: 'High',
    actionType: 'addTag' as AutomationRule['actionType'],
    actionValue: 'priority-review',
  });

  const [macForm, setMacForm] = useState({
    name: '',
    description: '',
    body: '',
    addTag: '',
  });

  const [depForm, setDepForm] = useState({
    name: '',
    email: '',
    description: '',
    leadId: state.agents[0]?.id || 'ag_alex',
  });

  const [agentForm, setAgentForm] = useState({
    name: '',
    email: '',
    role: 'Agent' as Agent['role'],
    hourlyRate: 85,
  });

  const [whForm, setWhForm] = useState<{
    name: string;
    url: string;
    events: WebhookConfig['events'];
  }>({
    name: '',
    url: '',
    events: ['ticket.created', 'ticket.updated'],
  });

  // Live embeddable web form test state
  const [wfSubmit, setWfSubmit] = useState({
    name: '',
    email: '',
    subject: '',
    description: '',
    priority: 'Normal' as TicketPriority,
  });

  const loadIntegrations = async () => {
    setIntegrationsLoading(true);
    setIntegrationsError(null);
    try {
      const res = await fetch('/api/integrations/status', { headers: getAuthHeaders(false) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data?: IntegrationsStatusPayload };
      if (json.data) {
        setIntegrations(json.data);
      } else {
        throw new Error('Unexpected response format');
      }
    } catch {
      setIntegrationsError('Could not load live channel status from the server.');
    } finally {
      setIntegrationsLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'channels') {
      void loadIntegrations();
    }
  }, [tab]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      notify('URL copied to clipboard', 'success');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      notify('Could not copy automatically. Please copy the URL manually.', 'warning');
    }
  };

  const handleSendTestMessage = async (channel: TicketChannel) => {
    setTestingChannel(channel);
    const samples: Partial<Record<TicketChannel, { senderName: string; senderEmail?: string; externalSenderId?: string; body: string; subject: string }>> = {
      Chat: {
        senderName: 'Test Visitor',
        senderEmail: 'visitor@demo.idesk.test',
        externalSenderId: 'chat_test_visitor',
        subject: 'Live Chat test inquiry',
        body: 'Hi! Testing real-time public Live Chat routing into the unified iDesk inbox.',
      },
      Email: {
        senderName: 'Test Email Customer',
        senderEmail: 'email.customer@demo.idesk.test',
        subject: 'Email routing check',
        body: 'Hello support team, confirming that inbound email tickets route correctly.',
      },
      WhatsApp: {
        senderName: 'Marco Santos',
        externalSenderId: '+639170001122',
        subject: 'WhatsApp test message',
        body: 'Hi support! Testing WhatsApp Business webhook intake to iDesk.',
      },
      Messenger: {
        senderName: 'Sofia Cruz',
        externalSenderId: 'fb_psid_test_101',
        subject: 'Messenger DM test',
        body: 'Hey! Checking if Facebook Messenger messages land in Live Chat.',
      },
      Instagram: {
        senderName: 'Mia Reyes',
        externalSenderId: '@mia.reyes.test',
        subject: 'Instagram DM test',
        body: 'Hello! Testing Instagram Direct message routing into iDesk.',
      },
    };
    const sample = samples[channel] || samples.Chat!;
    const result = await sendInboundMessage({
      channel,
      senderName: sample.senderName,
      senderEmail: sample.senderEmail,
      externalSenderId: sample.externalSenderId,
      subject: sample.subject,
      body: sample.body,
      priority: 'Normal',
      departmentId: state.departments[0]?.id || 'dep_support',
      forceNewTicket: true,
    });
    setTestingChannel(null);
    if (result) {
      notify(`Test ${channel} message routed to ticket #${result.ticketNumber}`, 'success');
      setSelectedTicketId(result.ticketId);
      setActiveModule('inbox');
    }
  };

  const loadApiLogs = async () => {
    setLogsLoading(true);
    setLogsError(null);
    try {
      const res = await fetch('/api/activity-log', { headers: getAuthHeaders(false) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { data?: ApiLogEntry[] };
      if (Array.isArray(json.data)) setApiLogs(json.data);
    } catch {
      setLogsError('Could not load API activity logs.');
    } finally {
      setLogsLoading(false);
    }
  };

  const runApiPreview = async (method: 'GET' | 'POST', endpoint: string) => {
    setRunningEndpoint(endpoint);
    try {
      const res = await fetch(endpoint, { method, headers: getAuthHeaders(false) });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave raw
      }
      setApiResponse({
        endpoint: `${method} ${endpoint}`,
        status: res.status,
        body: pretty.slice(0, 6000),
        isError: !res.ok,
      });
      void loadApiLogs();
    } catch {
      setApiResponse({
        endpoint: `${method} ${endpoint}`,
        status: 0,
        body: 'Network error: Unable to reach the server.',
        isError: true,
      });
    } finally {
      setRunningEndpoint(null);
    }
  };

  const navItems: Array<{
    id: SetupTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    requiresPerm?: Parameters<typeof can>[0];
  }> = [
    { id: 'general', label: 'Appearance & Backup', icon: Palette },
    { id: 'agents', label: 'Agents & Access', icon: UserCog, requiresPerm: 'manageAgents' },
    { id: 'rbac', label: 'RBAC & Permissions', icon: Shield, requiresPerm: 'manageRbac' },
    { id: 'workforce', label: 'Workforce & Shifts', icon: UsersRound, requiresPerm: 'manageWorkforce' },
    { id: 'security', label: 'Security & Policies', icon: ShieldCheck, requiresPerm: 'manageSecurity' },
    { id: 'ai', label: 'AI Automation', icon: Bot, requiresPerm: 'manageAutomations' },
    { id: 'sla', label: 'SLA Policies', icon: Clock, requiresPerm: 'manageSla' },
    { id: 'automations', label: 'Workflow Rules', icon: Zap, requiresPerm: 'manageAutomations' },
    { id: 'macros', label: 'Macros', icon: Mail, requiresPerm: 'manageAutomations' },
    { id: 'blueprint', label: 'Blueprint Flow', icon: GitBranch, requiresPerm: 'manageAutomations' },
    { id: 'departments', label: 'Departments', icon: Users, requiresPerm: 'manageDepartments' },
    { id: 'channels', label: 'Channels & Web Form', icon: Globe, requiresPerm: 'manageChannels' },
    { id: 'api', label: 'API & Webhooks', icon: Code2, requiresPerm: 'manageApiWebhooks' },
  ];

  const isWideTab = tab === 'agents' || tab === 'rbac' || tab === 'workforce' || tab === 'security' || tab === 'ai';

  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      {/* Setup Sub-nav */}
      <aside className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-[var(--line)] bg-[var(--surface)] p-3 md:w-60 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="mb-1 hidden items-center justify-between gap-2 px-2.5 md:flex">
          <span className="text-[11px] font-semibold text-[var(--ink-3)]">Setup & Admin</span>
          <RoleBadge role={currentAgent.role} />
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const locked = item.requiresPerm ? !can(item.requiresPerm) : false;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                if (item.id === 'api') void loadApiLogs();
              }}
              className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
                  ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
              {locked && <Lock className="h-3 w-3 shrink-0 opacity-60" />}
            </button>
          );
        })}
      </aside>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className={`mx-auto space-y-6 ${isWideTab ? 'max-w-5xl' : 'max-w-3xl'}`}>
          {tab === 'agents' && <AgentsAccessPanel onOpenSecurity={() => setTab('security')} />}
          {tab === 'rbac' && <RbacMatrixPanel onOpenSecurity={() => setTab('security')} />}
          {tab === 'workforce' && <WorkforcePanel onOpenSecurity={() => setTab('security')} />}
          {tab === 'security' && <SecurityPoliciesPanel />}
          {tab === 'ai' && <AiSettingsPanel />}
          {tab === 'general' && (
            <>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">Appearance & Preferences</h2>
                <p className="text-xs text-[var(--ink-3)]">
                  Customize theme, accent colors, density, language, and audio alerts.
                </p>
              </div>

              <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="flex items-center justify-between p-4">
                  <div>
                    <div className="text-sm font-semibold text-[var(--ink)]">Dark Mode</div>
                    <div className="text-xs text-[var(--ink-3)]">Switch between crisp white light mode and deep black dark mode</div>
                  </div>
                  <ToggleSwitch
                    label="Toggle Dark Mode"
                    checked={state.dark}
                    onChange={(next) => updateState((prev) => ({ ...prev, dark: next }))}
                  />
                </div>

                <div className="p-4">
                  <div className="text-sm font-semibold text-[var(--ink)]">Color Theme</div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'mono', label: 'Black & White', color: '#0a0a0a' },
                        { id: 'slate', label: 'Cool Slate', color: '#334155' },
                        { id: 'purple', label: 'iDesk Purple', color: '#6d4bd8' },
                        { id: 'blue', label: 'Ocean Blue', color: '#1d5fc4' },
                        { id: 'teal', label: 'Support Teal', color: '#0d7a84' },
                      ] as Array<{ id: AccentTheme; label: string; color: string }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updateState((prev) => ({ ...prev, accent: item.id }))}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          state.accent === item.id
                            ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                            : 'border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        <span className="h-3 w-3 rounded-full border border-[var(--line-2)]" style={{ backgroundColor: item.color }} />
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                  <div>
                    <InputLabel>Interface Density</InputLabel>
                    <select
                      value={state.density}
                      onChange={(e) =>
                        updateState((prev) => ({ ...prev, density: e.target.value as UiDensity }))
                      }
                      className={fieldClass}
                    >
                      <option value="comfortable">Comfortable</option>
                      <option value="compact">Compact</option>
                    </select>
                  </div>
                  <div>
                    <InputLabel>Language</InputLabel>
                    <select
                      value={state.language}
                      onChange={(e) =>
                        updateState((prev) => ({ ...prev, language: e.target.value as UiLanguage }))
                      }
                      className={fieldClass}
                    >
                      <option value="English">English</option>
                      <option value="Filipino">Filipino</option>
                      <option value="Spanish">Spanish</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Volume2 className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--ink)]">Sound Alerts</div>
                      <div className="text-xs text-[var(--ink-3)]">Chimes for incoming tickets, replies, and SLA alerts</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => playAlertSound('ticket', { ...state.sound, master: true })}
                      className={btnSecondary}
                    >
                      Test Sound
                    </button>
                    <ToggleSwitch
                      label="Enable sound alerts"
                      checked={state.sound.master}
                      onChange={(next) =>
                        updateState((prev) => ({ ...prev, sound: { ...prev.sound, master: next } }))
                      }
                    />
                  </div>
                </div>
              </div>

              {can('manageBackups') ? (
                <>
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[var(--ink)]">Backup & Restore</div>
                        <div className="text-xs text-[var(--ink-3)]">Download or restore the full workspace stored on disk as JSON.</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await fetch('/api/workspace/export', { headers: getAuthHeaders(false) });
                              if (!res.ok) {
                                const j = (await res.json().catch(() => ({}))) as { error?: string };
                                notify(j.error || `Export failed (HTTP ${res.status})`, 'error');
                                return;
                              }
                              const blob = await res.blob();
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = 'idesk-backup.json';
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              URL.revokeObjectURL(url);
                              notify('Workspace backup exported', 'success');
                            } catch {
                              notify('Network error exporting backup', 'error');
                            }
                          }}
                          className={btnSecondary}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Export JSON
                        </button>
                        <LoadingButton
                          type="button"
                          loading={importing}
                          loadingText="Importing…"
                          onClick={() => fileInputRef.current?.click()}
                          className={btnSecondary}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Import JSON
                        </LoadingButton>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="application/json,.json"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              const text = await file.text();
                              const parsed = JSON.parse(text);
                              const ok = await confirm({
                                title: 'Replace workspace with backup?',
                                description: `Importing "${file.name}" will overwrite your current tickets, contacts, and settings.`,
                                confirmLabel: 'Import Backup',
                                tone: 'danger',
                              });
                              if (!ok) return;
                              setImporting(true);
                              await importBackup(parsed);
                            } catch {
                              notify('Could not parse JSON backup file. Ensure it is valid JSON.', 'error');
                            } finally {
                              setImporting(false);
                            }
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {currentAgent.role === 'Super Admin' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line-2)] bg-[var(--surface-2)]/60 p-4">
                      <div>
                        <div className="text-sm font-semibold text-[var(--ink)]">Clear Workspace Data</div>
                        <div className="text-xs text-[var(--ink-2)]">Remove all tickets, contacts, and articles while keeping Super Admin and Admin accounts.</div>
                      </div>
                      <LoadingButton
                        type="button"
                        loading={resetting}
                        loadingText="Clearing…"
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Clear all workspace records?',
                            description: 'All tickets, customers, articles, and logs will be permanently deleted. Existing Super Admin and Admin logins remain intact.',
                            confirmLabel: 'Clear Workspace',
                            tone: 'danger',
                          });
                          if (!ok) return;
                          setResetting(true);
                          await resetDemoData();
                          setResetting(false);
                        }}
                        className={btnSecondary}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Clear Data
                      </LoadingButton>
                    </div>
                  )}
                </>
              ) : (
                <AccessLockedCard
                  title="Backup & Reset Restricted"
                  description="Only Administrators with Backup management permission can export, import, or reset workspace data."
                />
              )}
            </>
          )}

          {tab === 'sla' && (
            !can('manageSla') ? (
              <AccessLockedCard
                title="SLA Policies Locked"
                description="Your current role cannot edit SLA targets or trigger breach scans."
                requiredLabel="Support Lead / Admin"
              />
            ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">SLA Policies</h2>
                  <p className="text-xs text-[var(--ink-3)]">
                    Target response and resolution windows enforced across ticket priorities (values in minutes).
                  </p>
                </div>
                <LoadingButton
                  type="button"
                  loading={slaChecking}
                  loadingText="Scanning…"
                  onClick={async () => {
                    setSlaChecking(true);
                    await runSlaCheck();
                    setSlaChecking(false);
                  }}
                  className={btnPrimary}
                >
                  <Play className="h-3.5 w-3.5" />
                  Run SLA Scan
                </LoadingButton>
              </div>
              <div className="space-y-4">
                {state.slaPolicies.map((policy) => (
                  <div
                    key={policy.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold text-[var(--ink)]">{policy.name}</h3>
                        <p className="text-xs text-[var(--ink-3)]">{policy.description}</p>
                      </div>
                      <ToggleSwitch
                        label={`Toggle ${policy.name}`}
                        checked={policy.active}
                        onChange={(next) => saveSlaPolicy({ ...policy, active: next })}
                      />
                    </div>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="border-b border-[var(--line)] text-[11px] text-[var(--ink-3)]">
                          <tr>
                            <th className="py-2">Priority</th>
                            <th className="py-2">First Response (min)</th>
                            <th className="py-2">Next Response (min)</th>
                            <th className="py-2">Resolution (min)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--line)] font-mono-num">
                          {(['Urgent', 'High', 'Normal', 'Low'] as TicketPriority[]).map((p) => (
                            <tr key={p}>
                              <td className="py-2 font-sans font-semibold text-[var(--ink)]">{p}</td>
                              {(['firstResponseMins', 'nextResponseMins', 'resolutionMins'] as const).map((field) => (
                                <td key={field} className="py-2 pr-3">
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="number"
                                      min={5}
                                      max={43200}
                                      value={policy.targets[p][field]}
                                      onChange={(e) => {
                                        const val = Math.max(5, Math.min(43200, Number(e.target.value) || 5));
                                        saveSlaPolicy({
                                          ...policy,
                                          targets: {
                                            ...policy.targets,
                                            [p]: { ...policy.targets[p], [field]: val },
                                          },
                                        });
                                      }}
                                      className="h-7 w-20 rounded border border-[var(--line)] bg-[var(--bg)] px-2 text-xs text-[var(--ink)]"
                                    />
                                    <span className="text-[11px] text-[var(--ink-3)]">
                                      {formatDurationMins(policy.targets[p][field])}
                                    </span>
                                  </div>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </>
            )
          )}

          {tab === 'automations' && (
            !can('manageAutomations') ? (
              <AccessLockedCard
                title="Workflow Rules Locked"
                description="Your current role cannot create or modify automated ticket rules."
                requiredLabel="Support Lead / Admin"
              />
            ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">Workflow Rules</h2>
                  <p className="text-xs text-[var(--ink-3)]">
                    Automated IF/THEN rules triggered whenever new tickets arrive.
                  </p>
                </div>
                <button type="button" onClick={() => setWfModal(true)} className={btnPrimary}>
                  <Plus className="h-3.5 w-3.5" />
                  New Rule
                </button>
              </div>

              <div className="space-y-3">
                {state.automations.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--ink)]">{rule.name}</div>
                      <p className="mt-0.5 text-xs text-[var(--ink-3)]">{rule.description}</p>
                      <div className="mt-1.5 text-[11px] font-medium text-[var(--primary-ink)]">
                        IF {rule.conditionField} = "{rule.conditionValue}" → THEN {rule.actionType}{' '}
                        ({rule.actionValue}) ·{' '}
                        <span className="font-mono-num text-[var(--ink-3)]">
                          {rule.runCount} runs
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <ToggleSwitch
                        label={`Toggle ${rule.name}`}
                        checked={rule.active}
                        onChange={(next) => saveAutomation({ ...rule, active: next })}
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Delete rule "${rule.name}"?`,
                            description: 'This automation rule will stop running for new tickets.',
                            confirmLabel: 'Delete Rule',
                            tone: 'danger',
                          });
                          if (ok) deleteAutomation(rule.id);
                        }}
                        aria-label="Delete rule"
                        className="text-[var(--ink-3)] hover:text-[var(--red)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
            )
          )}

          {tab === 'macros' && (
            !can('manageAutomations') ? (
              <AccessLockedCard
                title="Macros Locked"
                description="Your current role cannot create or delete shared macros."
                requiredLabel="Support Lead / Admin"
              />
            ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">Macros & Canned Responses</h2>
                  <p className="text-xs text-[var(--ink-3)]">
                    Reusable replies and one-click field updates available inside every ticket.
                  </p>
                </div>
                <button type="button" onClick={() => setMacModal(true)} className={btnPrimary}>
                  <Plus className="h-3.5 w-3.5" />
                  New Macro
                </button>
              </div>
              <div className="space-y-3">
                {state.macros.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[var(--ink)]">{m.name}</div>
                        <div className="text-xs text-[var(--ink-3)]">{m.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Delete macro "${m.name}"?`,
                            description: 'Agents will no longer be able to insert this canned response.',
                            confirmLabel: 'Delete Macro',
                            tone: 'danger',
                          });
                          if (ok) deleteMacro(m.id);
                        }}
                        aria-label="Delete macro"
                        className="text-[var(--ink-3)] hover:text-[var(--red)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--bg)] p-3 text-xs text-[var(--ink-2)]">
                      {m.body}
                    </p>
                  </div>
                ))}
              </div>
            </>
            )
          )}

          {tab === 'blueprint' && (
            !can('manageAutomations') ? (
              <AccessLockedCard
                title="Blueprint Flow Locked"
                description="Your current role cannot edit allowed status transition rules."
                requiredLabel="Support Lead / Admin"
              />
            ) : (
            <>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">Blueprint State Transitions</h2>
                <p className="text-xs text-[var(--ink-3)]">
                  Control allowed ticket status paths and require agent notes during key transitions.
                </p>
              </div>
              <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                {state.blueprint.map((bp) => (
                  <div key={bp.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                    <div>
                      <span className="font-semibold text-[var(--ink)]">{bp.label}</span>
                      <span className="ml-2 text-[var(--ink-3)]">
                        {bp.from} → {bp.to}
                      </span>
                    </div>
                    <label className="flex items-center gap-2 text-[var(--ink-2)]">
                      <span>Require reason note</span>
                      <ToggleSwitch
                        label={`Require reason for ${bp.label}`}
                        checked={bp.requireReason}
                        onChange={(next) =>
                          saveBlueprint(
                            state.blueprint.map((item) =>
                              item.id === bp.id ? { ...item, requireReason: next } : item
                            )
                          )
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>
            </>
            )
          )}

          {tab === 'departments' && (
            !can('manageDepartments') ? (
              <AccessLockedCard
                title="Departments Management Locked"
                description="Only Administrators can create or delete support departments."
                requiredLabel="Admin"
              />
            ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">Departments</h2>
                  <p className="text-xs text-[var(--ink-3)]">Organize support queues and routing addresses. Manage agent seats in Agents & Access.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {can('manageAgents') && (
                    <button type="button" onClick={() => setTab('agents')} className={btnSecondary}>
                      <UserCog className="h-3.5 w-3.5" />
                      Manage Agents
                    </button>
                  )}
                  <button type="button" onClick={() => setDepModal(true)} className={btnPrimary}>
                    <Plus className="h-3.5 w-3.5" />
                    Add Department
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {state.departments.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[var(--ink)]">{d.name}</div>
                      <div className="text-xs text-[var(--primary-ink)]">{d.email}</div>
                      <p className="mt-1 text-xs text-[var(--ink-3)]">{d.description}</p>
                    </div>
                    {state.departments.length > 1 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Remove department "${d.name}"?`,
                            description: 'Tickets assigned to this department will remain accessible.',
                            confirmLabel: 'Remove Department',
                            tone: 'danger',
                          });
                          if (ok) deleteDepartment(d.id);
                        }}
                        aria-label={`Remove ${d.name}`}
                        className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="border-b border-[var(--line)] px-4 py-3 text-xs font-semibold text-[var(--ink)]">
                  Support Agents ({state.agents.length})
                </div>
                <div className="divide-y divide-[var(--line)]">
                  {state.agents.map((ag) => (
                    <div key={ag.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={ag.name} src={ag.avatarUrl} size={32} />
                        <div>
                          <div className="text-sm font-semibold text-[var(--ink)]">{ag.name}</div>
                          <div className="text-xs text-[var(--ink-3)]">
                            {ag.email} · {ag.role}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-xs text-[var(--ink-2)]">
                        ${ag.hourlyRate}/hr · {ag.presence}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
            )
          )}

          {tab === 'channels' && (
            !can('manageChannels') ? (
              <AccessLockedCard
                title="Channel Integrations Locked"
                description="Only Administrators can configure Live Chat, Email, WhatsApp, Messenger, and Instagram channel bindings."
                requiredLabel="Admin"
              />
            ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">Omnichannel Integrations</h2>
                  <p className="text-xs text-[var(--ink-3)]">
                    Connect Public Live Chat, Email, WhatsApp Business, Facebook Messenger, and Instagram Direct into one unified queue.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadIntegrations()}
                    disabled={integrationsLoading}
                    className={btnSecondary}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${integrationsLoading ? 'animate-spin' : ''}`} />
                    Refresh Status
                  </button>
                  {onOpenPortal && (
                    <button type="button" onClick={() => onOpenPortal('Chat')} className={btnPrimary}>
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Public Portal
                    </button>
                  )}
                </div>
              </div>

              {integrationsError && (
                <InlineAlert
                  tone="error"
                  message={integrationsError}
                  onRetry={() => void loadIntegrations()}
                />
              )}

              {integrationsLoading && !integrations && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-44 animate-pulse rounded-xl border border-[var(--line)] bg-[var(--surface)]" />
                  ))}
                </div>
              )}

              {/* Primary Omnichannel Messaging & Social Cards */}
              <div className="grid grid-cols-1 gap-4">
                {/* Public Live Chat */}
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: CHANNEL_META.Chat.bg, color: CHANNEL_META.Chat.color }}
                      >
                        <MessageSquare className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[var(--ink)]">Public Live Chat</span>
                          <span className="rounded-md bg-[var(--green-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--green)]">
                            Ready
                          </span>
                          {integrations && (
                            <span className="font-mono-num text-[11px] text-[var(--ink-3)]">
                              {integrations.channels.chat.count} tickets
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-3)]">
                          Real-time customer chat portal routing straight to the unified Live Chat inbox.
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Enable Public Live Chat"
                      checked={state.channels.chatWidgetEnabled}
                      onChange={(next) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, chatWidgetEnabled: next },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <InputLabel>Welcome Greeting</InputLabel>
                    <input
                      value={state.channels.chatWidgetGreeting}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, chatWidgetGreeting: e.target.value },
                        }))
                      }
                      className={fieldClass}
                    />
                  </div>
                  {integrations?.channels.chat.inboundUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-[11px]">
                      <span className="shrink-0 font-semibold text-[var(--ink-3)]">API:</span>
                      <code className="min-w-0 flex-1 truncate font-mono-num text-[var(--ink)]">
                        {integrations.channels.chat.inboundUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('chat', integrations.channels.chat.inboundUrl!)}
                        className="shrink-0 rounded p-1 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                        aria-label="Copy Live Chat API URL"
                      >
                        {copiedKey === 'chat' ? <Check className="h-3.5 w-3.5 text-[var(--green)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenPortal && (
                      <button type="button" onClick={() => onOpenPortal('Chat')} className={btnSecondary}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Launch Chat Widget
                      </button>
                    )}
                    <LoadingButton
                      type="button"
                      loading={testingChannel === 'Chat'}
                      loadingText="Routing…"
                      onClick={() => void handleSendTestMessage('Chat')}
                      className={btnSecondary}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Test Message
                    </LoadingButton>
                  </div>
                </div>

                {/* Email Channel */}
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: CHANNEL_META.Email.bg, color: CHANNEL_META.Email.color }}
                      >
                        <Mail className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[var(--ink)]">Email Channel</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              integrations?.channels.email.configured
                                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                                : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            }`}
                          >
                            {integrations?.channels.email.configured ? 'Secret Configured' : 'Needs Env Secret'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--ink-3)]">
                          Accept inbound email webhooks and send threaded replies automatically.
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Email Auto Reply"
                      checked={state.channels.emailAutoReply}
                      onChange={(next) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, emailAutoReply: next },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <InputLabel>Support Email Address</InputLabel>
                    <input
                      type="email"
                      value={state.channels.emailSupportAddress}
                      onChange={(e) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, emailSupportAddress: e.target.value },
                        }))
                      }
                      className={fieldClass}
                    />
                  </div>
                  {integrations?.channels.email.webhookUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-[11px]">
                      <span className="shrink-0 font-semibold text-[var(--ink-3)]">Webhook:</span>
                      <code className="min-w-0 flex-1 truncate font-mono-num text-[var(--ink)]">
                        {integrations.channels.email.webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('email', integrations.channels.email.webhookUrl!)}
                        className="shrink-0 rounded p-1 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                        aria-label="Copy Email webhook URL"
                      >
                        {copiedKey === 'email' ? <Check className="h-3.5 w-3.5 text-[var(--green)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenPortal && (
                      <button type="button" onClick={() => onOpenPortal('Email')} className={btnSecondary}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Email Form
                      </button>
                    )}
                    <LoadingButton
                      type="button"
                      loading={testingChannel === 'Email'}
                      loadingText="Routing…"
                      onClick={() => void handleSendTestMessage('Email')}
                      className={btnSecondary}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Test Email
                    </LoadingButton>
                  </div>
                </div>

                {/* WhatsApp Business */}
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: CHANNEL_META.WhatsApp.bg, color: CHANNEL_META.WhatsApp.color }}
                      >
                        <ChannelIcon channel="WhatsApp" colored className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--ink)]">WhatsApp Business Cloud API</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              integrations?.channels.whatsapp.configured
                                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                                : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            }`}
                          >
                            {integrations?.channels.whatsapp.configured ? 'Connected' : 'Needs Env Token'}
                          </span>
                          {integrations && (
                            <span className="font-mono-num text-[11px] text-[var(--ink-3)]">
                              {integrations.channels.whatsapp.count} tickets
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-3)]">
                          Set <code className="font-mono-num">WHATSAPP_ACCESS_TOKEN</code> and <code className="font-mono-num">WHATSAPP_PHONE_NUMBER_ID</code> on the server for live outbound replies.
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Enable WhatsApp"
                      checked={Boolean(state.channels.whatsappEnabled)}
                      onChange={(next) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, whatsappEnabled: next },
                        }))
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <InputLabel>WhatsApp Number</InputLabel>
                      <input
                        value={state.channels.whatsappNumber || ''}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            channels: { ...p.channels, whatsappNumber: e.target.value },
                          }))
                        }
                        placeholder="+63 917 555 0100"
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <InputLabel>Business Account ID</InputLabel>
                      <input
                        value={state.channels.whatsappBusinessId || ''}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            channels: { ...p.channels, whatsappBusinessId: e.target.value },
                          }))
                        }
                        placeholder="Optional display ID"
                        className={fieldClass}
                      />
                    </div>
                  </div>
                  {integrations?.channels.whatsapp.webhookUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-[11px]">
                      <span className="shrink-0 font-semibold text-[var(--ink-3)]">Webhook:</span>
                      <code className="min-w-0 flex-1 truncate font-mono-num text-[var(--ink)]">
                        {integrations.channels.whatsapp.webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('wa', integrations.channels.whatsapp.webhookUrl!)}
                        className="shrink-0 rounded p-1 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                        aria-label="Copy WhatsApp webhook URL"
                      >
                        {copiedKey === 'wa' ? <Check className="h-3.5 w-3.5 text-[var(--green)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenPortal && (
                      <button type="button" onClick={() => onOpenPortal('WhatsApp')} className={btnSecondary}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Simulate in Portal
                      </button>
                    )}
                    <LoadingButton
                      type="button"
                      loading={testingChannel === 'WhatsApp'}
                      loadingText="Routing…"
                      onClick={() => void handleSendTestMessage('WhatsApp')}
                      className={btnSecondary}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Test Message
                    </LoadingButton>
                  </div>
                </div>

                {/* Facebook Messenger */}
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: CHANNEL_META.Messenger.bg, color: CHANNEL_META.Messenger.color }}
                      >
                        <ChannelIcon channel="Messenger" colored className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--ink)]">Facebook Messenger</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              integrations?.channels.messenger.configured
                                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                                : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            }`}
                          >
                            {integrations?.channels.messenger.configured ? 'Connected' : 'Needs Env Token'}
                          </span>
                          {integrations && (
                            <span className="font-mono-num text-[11px] text-[var(--ink-3)]">
                              {integrations.channels.messenger.count} tickets
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-3)]">
                          Set <code className="font-mono-num">MESSENGER_PAGE_ACCESS_TOKEN</code> on the server for live outbound replies.
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Enable Messenger"
                      checked={Boolean(state.channels.messengerEnabled)}
                      onChange={(next) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, messengerEnabled: next },
                        }))
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <InputLabel>Facebook Page Name</InputLabel>
                      <input
                        value={state.channels.messengerPageName || ''}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            channels: { ...p.channels, messengerPageName: e.target.value },
                          }))
                        }
                        placeholder="iDesk Support Page"
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <InputLabel>Page ID</InputLabel>
                      <input
                        value={state.channels.messengerPageId || ''}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            channels: { ...p.channels, messengerPageId: e.target.value },
                          }))
                        }
                        placeholder="Optional display ID"
                        className={fieldClass}
                      />
                    </div>
                  </div>
                  {integrations?.channels.messenger.webhookUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-[11px]">
                      <span className="shrink-0 font-semibold text-[var(--ink-3)]">Webhook:</span>
                      <code className="min-w-0 flex-1 truncate font-mono-num text-[var(--ink)]">
                        {integrations.channels.messenger.webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('msg', integrations.channels.messenger.webhookUrl!)}
                        className="shrink-0 rounded p-1 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                        aria-label="Copy Messenger webhook URL"
                      >
                        {copiedKey === 'msg' ? <Check className="h-3.5 w-3.5 text-[var(--green)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenPortal && (
                      <button type="button" onClick={() => onOpenPortal('Messenger')} className={btnSecondary}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Simulate in Portal
                      </button>
                    )}
                    <LoadingButton
                      type="button"
                      loading={testingChannel === 'Messenger'}
                      loadingText="Routing…"
                      onClick={() => void handleSendTestMessage('Messenger')}
                      className={btnSecondary}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Test Message
                    </LoadingButton>
                  </div>
                </div>

                {/* Instagram Direct */}
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: CHANNEL_META.Instagram.bg, color: CHANNEL_META.Instagram.color }}
                      >
                        <ChannelIcon channel="Instagram" colored className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--ink)]">Instagram Direct</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              integrations?.channels.instagram.configured
                                ? 'bg-[var(--green-soft)] text-[var(--green)]'
                                : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            }`}
                          >
                            {integrations?.channels.instagram.configured ? 'Connected' : 'Needs Env Token'}
                          </span>
                          {integrations && (
                            <span className="font-mono-num text-[11px] text-[var(--ink-3)]">
                              {integrations.channels.instagram.count} tickets
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--ink-3)]">
                          Set <code className="font-mono-num">INSTAGRAM_ACCESS_TOKEN</code> on the server for live outbound DM replies.
                        </div>
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Enable Instagram"
                      checked={Boolean(state.channels.instagramEnabled)}
                      onChange={(next) =>
                        updateState((p) => ({
                          ...p,
                          channels: { ...p.channels, instagramEnabled: next },
                        }))
                      }
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <InputLabel>Instagram Handle</InputLabel>
                      <input
                        value={state.channels.instagramHandle || ''}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            channels: { ...p.channels, instagramHandle: e.target.value },
                          }))
                        }
                        placeholder="@idesk.support"
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <InputLabel>Instagram Account ID</InputLabel>
                      <input
                        value={state.channels.instagramAccountId || ''}
                        onChange={(e) =>
                          updateState((p) => ({
                            ...p,
                            channels: { ...p.channels, instagramAccountId: e.target.value },
                          }))
                        }
                        placeholder="Optional display ID"
                        className={fieldClass}
                      />
                    </div>
                  </div>
                  {integrations?.channels.instagram.webhookUrl && (
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-[11px]">
                      <span className="shrink-0 font-semibold text-[var(--ink-3)]">Webhook:</span>
                      <code className="min-w-0 flex-1 truncate font-mono-num text-[var(--ink)]">
                        {integrations.channels.instagram.webhookUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText('ig', integrations.channels.instagram.webhookUrl!)}
                        className="shrink-0 rounded p-1 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                        aria-label="Copy Instagram webhook URL"
                      >
                        {copiedKey === 'ig' ? <Check className="h-3.5 w-3.5 text-[var(--green)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {onOpenPortal && (
                      <button type="button" onClick={() => onOpenPortal('Instagram')} className={btnSecondary}>
                        <ExternalLink className="h-3.5 w-3.5" />
                        Simulate in Portal
                      </button>
                    )}
                    <LoadingButton
                      type="button"
                      loading={testingChannel === 'Instagram'}
                      loadingText="Routing…"
                      onClick={() => void handleSendTestMessage('Instagram')}
                      className={btnSecondary}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send Test Message
                    </LoadingButton>
                  </div>
                </div>
              </div>

              {/* Meta Verification Security Note + Legacy Channels */}
              <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <Globe className="h-4 w-4 text-[var(--primary)]" />
                    <div>
                      <div className="text-sm font-semibold text-[var(--ink)]">Embeddable Web Form</div>
                      <div className="text-xs text-[var(--ink-3)]">Accept support requests directly from your site</div>
                    </div>
                  </div>
                  <button type="button" onClick={() => setWebFormOpen(true)} className={btnSecondary}>
                    Preview & Test Form
                  </button>
                </div>

                <div className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3">
                    <Phone className="h-4 w-4 text-[var(--primary)]" />
                    <div>
                      <div className="text-sm font-semibold text-[var(--ink)]">Phone Support</div>
                      <div className="font-mono-num text-xs text-[var(--ink-3)]">{state.channels.phoneNumber}</div>
                    </div>
                  </div>
                  <ToggleSwitch
                    label="Enable Phone"
                    checked={state.channels.phoneEnabled}
                    onChange={(next) =>
                      updateState((p) => ({
                        ...p,
                        channels: { ...p.channels, phoneEnabled: next },
                      }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between p-4">
                  <div className="flex items-center gap-3">
                    <Share2 className="h-4 w-4 text-[var(--primary)]" />
                    <div>
                      <div className="text-sm font-semibold text-[var(--ink)]">Social Desk</div>
                      <div className="text-xs text-[var(--ink-3)]">{state.channels.socialHandle}</div>
                    </div>
                  </div>
                  <ToggleSwitch
                    label="Enable Social"
                    checked={state.channels.socialEnabled}
                    onChange={(next) =>
                      updateState((p) => ({
                        ...p,
                        channels: { ...p.channels, socialEnabled: next },
                      }))
                    }
                  />
                </div>
              </div>
            </>
            )
          )}

          {tab === 'api' && (
            !can('manageApiWebhooks') ? (
              <AccessLockedCard
                title="API & Webhooks Locked"
                description="Only Administrators can inspect backend REST API endpoints or configure outbound webhooks."
                requiredLabel="Admin"
              />
            ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[var(--ink)]">REST API & Webhooks</h2>
                  <p className="text-xs text-[var(--ink-3)]">
                    Test live disk-persisted backend endpoints and configure outbound event webhooks.
                  </p>
                </div>
                <button type="button" onClick={() => setWhModal(true)} className={btnPrimary}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Webhook
                </button>
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="border-b border-[var(--line)] px-4 py-3 text-xs font-semibold text-[var(--ink)]">
                  Live REST Endpoints
                </div>
                <div className="divide-y divide-[var(--line)]">
                  {[
                    { method: 'GET' as const, path: '/api/health', desc: 'Server health & record counts' },
                    { method: 'GET' as const, path: '/api/stats', desc: 'Live KPI, SLA & revenue analytics' },
                    { method: 'GET' as const, path: '/api/tickets?limit=10', desc: 'List tickets with filtering & pagination' },
                    { method: 'GET' as const, path: '/api/customers', desc: 'List customer contacts' },
                    { method: 'GET' as const, path: '/api/articles', desc: 'List Knowledge Base articles' },
                    { method: 'POST' as const, path: '/api/sla/check', desc: 'Scan open tickets for SLA breaches' },
                  ].map((ep) => (
                    <div key={ep.path} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0 rounded border border-[var(--line)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--ink)]">
                          {ep.method}
                        </span>
                        <code className="truncate font-mono-num text-[var(--ink)]">{ep.path}</code>
                        <span className="hidden text-[var(--ink-3)] sm:inline">{ep.desc}</span>
                      </div>
                      <LoadingButton
                        type="button"
                        loading={runningEndpoint === ep.path}
                        loadingText="…"
                        onClick={() => void runApiPreview(ep.method, ep.path)}
                        className={btnSecondary}
                      >
                        <Play className="h-3 w-3" />
                        Run
                      </LoadingButton>
                    </div>
                  ))}
                </div>
                {apiResponse && (
                  <div className="border-t border-[var(--line)] bg-[var(--bg)] p-4">
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <span className="font-mono-num font-semibold text-[var(--ink)]">{apiResponse.endpoint}</span>
                      <span
                        className={`font-mono-num font-semibold ${
                          apiResponse.isError ? 'text-[var(--red)]' : 'text-[var(--green)]'
                        }`}
                      >
                        HTTP {apiResponse.status}
                      </span>
                    </div>
                    <pre className="max-h-64 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 font-mono-num text-[11px] leading-relaxed text-[var(--ink)]">
                      {apiResponse.body}
                    </pre>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                    <Webhook className="h-4 w-4" />
                    Outbound Webhooks ({(state.webhooks || []).length})
                  </div>
                </div>
                {(state.webhooks || []).length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-[var(--ink-3)]">
                    No webhooks configured yet. Add a public HTTPS URL to receive ticket events.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--line)]">
                    {(state.webhooks || []).map((hook) => (
                      <div key={hook.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[var(--ink)]">{hook.name}</div>
                          <div className="truncate font-mono-num text-[11px] text-[var(--ink-3)]">{hook.url}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--ink-2)]">
                            {hook.events.join(' · ')}
                            {hook.lastTriggeredAt && (
                              <span className="ml-2 font-mono-num text-[var(--ink-3)]">
                                Last HTTP {hook.lastStatus ?? 0}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <LoadingButton
                            type="button"
                            loading={testingHookId === hook.id}
                            loadingText="Pinging…"
                            onClick={async () => {
                              setTestingHookId(hook.id);
                              await testWebhook(hook.id);
                              setTestingHookId(null);
                            }}
                            className={btnSecondary}
                          >
                            Test Ping
                          </LoadingButton>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: `Delete webhook "${hook.name}"?`,
                                description: 'Events will no longer be delivered to this endpoint URL.',
                                confirmLabel: 'Delete Webhook',
                                tone: 'danger',
                              });
                              if (ok) await deleteWebhook(hook.id);
                            }}
                            aria-label="Delete webhook"
                            className="rounded p-1.5 text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
                  <span className="text-xs font-semibold text-[var(--ink)]">Recent API Activity</span>
                  <button
                    type="button"
                    disabled={logsLoading}
                    onClick={() => void loadApiLogs()}
                    className="inline-flex items-center gap-1 text-xs text-[var(--ink-2)] hover:underline disabled:opacity-50"
                  >
                    {logsLoading && <Spinner className="h-3 w-3" />}
                    Refresh
                  </button>
                </div>
                {logsError ? (
                  <div className="p-4">
                    <InlineAlert tone="error" message={logsError} onRetry={() => void loadApiLogs()} />
                  </div>
                ) : logsLoading && apiLogs.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-6 text-xs text-[var(--ink-3)]">
                    <Spinner className="h-3.5 w-3.5" />
                    Loading activity log…
                  </div>
                ) : apiLogs.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[var(--ink-3)]">
                    No API mutations logged yet.
                  </div>
                ) : (
                  <div className="max-h-60 divide-y divide-[var(--line)] overflow-y-auto">
                    {apiLogs.slice(0, 25).map((log) => (
                      <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono-num text-[10px] font-bold text-[var(--ink)]">{log.method}</span>
                          <code className="truncate font-mono-num text-[11px] text-[var(--ink-2)]">{log.path}</code>
                          <span className="truncate text-[var(--ink-3)]">{log.summary}</span>
                        </div>
                        <span className="shrink-0 font-mono-num text-[10px] text-[var(--ink-3)]">
                          {log.status} · {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
            )
          )}
        </div>
      </div>

      {/* Live Web Form Preview Modal */}
      <Modal
        open={webFormOpen}
        onClose={() => setWebFormOpen(false)}
        title={state.channels.webFormTitle}
        subtitle="Submitting this form creates a real ticket in the iDesk queue via the Web channel."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!wfSubmit.name.trim() || !wfSubmit.email.trim() || !wfSubmit.subject.trim()) return;
            const created = createTicket({
              subject: wfSubmit.subject,
              description: wfSubmit.description || wfSubmit.subject,
              customerName: wfSubmit.name,
              customerEmail: wfSubmit.email,
              departmentId: 'dep_support',
              priority: wfSubmit.priority,
              channel: 'Web',
              classification: 'Question',
              assigneeId: null,
              tags: ['web-form'],
            });
            notify(`Web ticket #${created.ticketNumber} submitted`, 'success');
            setWfSubmit({ name: '', email: '', subject: '', description: '', priority: 'Normal' });
            setWebFormOpen(false);
            openTicket(created.id);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>Your Name</InputLabel>
              <input
                required
                value={wfSubmit.name}
                onChange={(e) => setWfSubmit({ ...wfSubmit, name: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel required>Email</InputLabel>
              <input
                required
                type="email"
                value={wfSubmit.email}
                onChange={(e) => setWfSubmit({ ...wfSubmit, email: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <InputLabel required>Subject</InputLabel>
            <input
              required
              value={wfSubmit.subject}
              onChange={(e) => setWfSubmit({ ...wfSubmit, subject: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Urgency</InputLabel>
            <select
              value={wfSubmit.priority}
              onChange={(e) =>
                setWfSubmit({ ...wfSubmit, priority: e.target.value as TicketPriority })
              }
              className={fieldClass}
            >
              <option value="Low">Low</option>
              <option value="Normal">Normal</option>
              <option value="High">High</option>
              <option value="Urgent">Urgent</option>
            </select>
          </div>
          <div>
            <InputLabel>Details</InputLabel>
            <textarea
              rows={4}
              value={wfSubmit.description}
              onChange={(e) => setWfSubmit({ ...wfSubmit, description: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setWebFormOpen(false)} className={btnSecondary}>
              Close
            </button>
            <button type="submit" className={btnPrimary}>
              Submit Request
            </button>
          </div>
        </form>
      </Modal>

      {/* Workflow Rule Modal */}
      <Modal open={wfModal} onClose={() => setWfModal(false)} title="New Workflow Rule" maxWidth="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!wfForm.name.trim()) return;
            saveAutomation({
              id: uid('auto'),
              name: wfForm.name.trim(),
              description: wfForm.description.trim() || 'Custom routing rule',
              active: true,
              trigger: 'On Ticket Create',
              conditionField: wfForm.conditionField,
              conditionValue: wfForm.conditionValue,
              actionType: wfForm.actionType,
              actionValue: wfForm.actionValue,
              runCount: 0,
            });
            setWfModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Rule Name</InputLabel>
            <input
              required
              value={wfForm.name}
              onChange={(e) => setWfForm({ ...wfForm, name: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <InputLabel>Condition Field</InputLabel>
              <select
                value={wfForm.conditionField}
                onChange={(e) =>
                  setWfForm({
                    ...wfForm,
                    conditionField: e.target.value as AutomationRule['conditionField'],
                  })
                }
                className={fieldClass}
              >
                <option value="priority">Priority</option>
                <option value="channel">Channel</option>
                <option value="keyword">Keyword</option>
              </select>
            </div>
            <div>
              <InputLabel>Equals / Contains</InputLabel>
              <input
                value={wfForm.conditionValue}
                onChange={(e) => setWfForm({ ...wfForm, conditionValue: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Action</InputLabel>
              <select
                value={wfForm.actionType}
                onChange={(e) =>
                  setWfForm({
                    ...wfForm,
                    actionType: e.target.value as AutomationRule['actionType'],
                  })
                }
                className={fieldClass}
              >
                <option value="addTag">Add Tag</option>
                <option value="setPriority">Set Priority</option>
                <option value="escalate">Escalate</option>
              </select>
            </div>
            <div>
              <InputLabel>Value</InputLabel>
              <input
                value={wfForm.actionValue}
                onChange={(e) => setWfForm({ ...wfForm, actionValue: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setWfModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Create Rule
            </button>
          </div>
        </form>
      </Modal>

      {/* Macro Modal */}
      <Modal open={macModal} onClose={() => setMacModal(false)} title="New Macro" maxWidth="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!macForm.name.trim() || !macForm.body.trim()) return;
            const macro: Macro = {
              id: uid('mac'),
              name: macForm.name.trim(),
              description: macForm.description.trim() || 'Reusable response',
              body: macForm.body.trim(),
              addTag: macForm.addTag.trim() || undefined,
            };
            saveMacro(macro);
            setMacForm({ name: '', description: '', body: '', addTag: '' });
            setMacModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Macro Name</InputLabel>
            <input
              required
              value={macForm.name}
              onChange={(e) => setMacForm({ ...macForm, name: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Description</InputLabel>
            <input
              value={macForm.description}
              onChange={(e) => setMacForm({ ...macForm, description: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel required>Reply Body</InputLabel>
            <textarea
              required
              rows={5}
              value={macForm.body}
              onChange={(e) => setMacForm({ ...macForm, body: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMacModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save Macro
            </button>
          </div>
        </form>
      </Modal>

      {/* Department Modal */}
      <Modal open={depModal} onClose={() => setDepModal(false)} title="Add Department" maxWidth="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!depForm.name.trim()) return;
            saveDepartment({
              id: uid('dep'),
              name: depForm.name.trim(),
              email: depForm.email.trim() || `${depForm.name.toLowerCase().replace(/\s+/g, '')}@idesk.app`,
              description: depForm.description.trim(),
              leadId: depForm.leadId,
            });
            setDepForm({ name: '', email: '', description: '', leadId: state.agents[0]?.id || 'ag_alex' });
            setDepModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Department Name</InputLabel>
            <input
              required
              value={depForm.name}
              onChange={(e) => setDepForm({ ...depForm, name: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Support Email</InputLabel>
            <input
              type="email"
              value={depForm.email}
              onChange={(e) => setDepForm({ ...depForm, email: e.target.value })}
              placeholder="team@idesk.app"
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Description</InputLabel>
            <textarea
              rows={2}
              value={depForm.description}
              onChange={(e) => setDepForm({ ...depForm, description: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDepModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Create Department
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Agent Modal */}
      <Modal open={agentModal} onClose={() => setAgentModal(false)} title="Add Support Agent" maxWidth="max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!agentForm.name.trim() || !agentForm.email.trim()) return;
            saveAgent({
              id: uid('ag'),
              name: agentForm.name.trim(),
              email: agentForm.email.trim(),
              role: agentForm.role,
              departmentIds: [state.departments[0]?.id || 'dep_support'],
              presence: 'Online',
              hourlyRate: Math.max(0, Number(agentForm.hourlyRate) || 0),
            });
            setAgentForm({ name: '', email: '', role: 'Agent', hourlyRate: 85 });
            setAgentModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Full Name</InputLabel>
            <input
              required
              value={agentForm.name}
              onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel required>Email</InputLabel>
            <input
              required
              type="email"
              value={agentForm.email}
              onChange={(e) => setAgentForm({ ...agentForm, email: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel>Role</InputLabel>
              <select
                value={agentForm.role}
                onChange={(e) => setAgentForm({ ...agentForm, role: e.target.value as Agent['role'] })}
                className={fieldClass}
              >
                <option value="Agent">Agent</option>
                <option value="Senior Agent">Senior Agent</option>
                <option value="Support Lead">Support Lead</option>
                {currentAgent.role === 'Super Admin' && <option value="Admin">Admin</option>}
              </select>
            </div>
            <div>
              <InputLabel>Hourly Rate ($)</InputLabel>
              <input
                type="number"
                min={0}
                value={agentForm.hourlyRate}
                onChange={(e) => setAgentForm({ ...agentForm, hourlyRate: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAgentModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Add Agent
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Webhook Modal */}
      <Modal
        open={whModal}
        onClose={() => setWhModal(false)}
        title="Add Outbound Webhook"
        subtitle="Only public http:// or https:// endpoints are accepted."
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await saveWebhook({
              name: whForm.name.trim(),
              url: whForm.url.trim(),
              events: whForm.events,
              active: true,
            });
            if (ok) {
              setWhForm({ name: '', url: '', events: ['ticket.created', 'ticket.updated'] });
              setWhModal(false);
              void loadApiLogs();
            }
          }}
          className="space-y-3"
        >
          <div>
            <InputLabel required>Webhook Name</InputLabel>
            <input
              required
              value={whForm.name}
              onChange={(e) => setWhForm({ ...whForm, name: e.target.value })}
              placeholder="e.g. Ops Slack Relay"
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel required>Destination URL</InputLabel>
            <input
              required
              type="url"
              value={whForm.url}
              onChange={(e) => setWhForm({ ...whForm, url: e.target.value })}
              placeholder="https://example.com/webhooks/idesk"
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Subscribe Events</InputLabel>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {(['ticket.created', 'ticket.updated', 'ticket.replied', 'sla.breached'] as const).map((ev) => {
                const checked = whForm.events.includes(ev);
                return (
                  <label
                    key={ev}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--line)] px-2.5 py-2 text-xs text-[var(--ink)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setWhForm((prev) => ({
                          ...prev,
                          events: checked
                            ? prev.events.filter((item) => item !== ev)
                            : [...prev.events, ev],
                        }))
                      }
                    />
                    <span className="font-mono-num text-[11px]">{ev}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setWhModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              Save Webhook
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
