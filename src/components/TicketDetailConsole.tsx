import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  GitMerge,
  History,
  Lock,
  Paperclip,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Star,
  Tag,
  Trash2,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type {
  Attachment,
  BlueprintTransition,
  Ticket,
  TicketChannel,
  TicketClassification,
  TicketPriority,
  TicketStatus,
} from '../types';
import {
  formatBytes,
  formatDateTime,
  formatDurationMins,
  formatRelativeTime,
  getArticleKbId,
  getSlaInfo,
  uid,
} from '../utils';
import {
  Avatar,
  btnPrimary,
  btnSecondary,
  ChannelIcon,
  fieldClass,
  InputLabel,
  Modal,
  PriorityLabel,
  StatusIndicator,
} from './ui';
import {
  AiTierBadge,
  TicketAiTriageCard,
  TicketInternalLogsPanel,
} from './AiAssistantPanel';

type CenterTab = 'conversations' | 'internal_logs' | 'resolution' | 'time' | 'tasks' | 'approval' | 'history';
type RightTab = 'blueprint' | 'sla' | 'history' | 'kb';

export function TicketDetailConsole({
  ticket,
  onBack,
  compact = false,
}: {
  ticket: Ticket;
  onBack?: () => void;
  compact?: boolean;
}) {
  const {
    state,
    currentAgent,
    setActiveModule,
    openTicket,
    updateTicket,
    deleteTickets,
    restoreTickets,
    mergeTickets,
    addMessage,
    addTimeEntry,
    addApproval,
    resolveApproval,
    applyMacro,
    saveArticle,
    saveTask,
    toggleTaskComplete,
    createTicket,
    notify,
    confirm,
    can,
  } = useWorkspace();

  const [centerTab, setCenterTab] = useState<CenterTab>('conversations');
  const [rightTab, setRightTab] = useState<RightTab>('blueprint');
  const [propsDrawerOpen, setPropsDrawerOpen] = useState(false);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);

  const [replyMode, setReplyMode] = useState<'agent' | 'note'>('agent');
  const [replyBody, setReplyBody] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [ccText, setCcText] = useState('');
  const [bccText, setBccText] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sendStatus, setSendStatus] = useState<TicketStatus | ''>('');
  const [newTag, setNewTag] = useState('');
  const [kbAttachQuery, setKbAttachQuery] = useState('');
  const [showMacros, setShowMacros] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [transitionModal, setTransitionModal] = useState<BlueprintTransition | null>(null);
  const [transitionReason, setTransitionReason] = useState('');

  // Resolution state
  const [resNotes, setResNotes] = useState(ticket.resolutionNotes || '');
  const [rootCause, setRootCause] = useState(ticket.rootCause || '');
  const [notifyOnResolve, setNotifyOnResolve] = useState(ticket.notifyOnResolve ?? true);

  // Time entry & Stopwatch state
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [teMinutes, setTeMinutes] = useState('30');
  const [teBillable, setTeBillable] = useState(true);
  const [teDesc, setTeDesc] = useState('');

  // Task state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState(currentAgent.id);

  // Approval state
  const [apSubject, setApSubject] = useState('');
  const [apApprover, setApApprover] = useState(state.agents[0]?.id || 'ag_alex');
  const [apReason, setApReason] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setResNotes(ticket.resolutionNotes || '');
    setRootCause(ticket.rootCause || '');
    setNotifyOnResolve(ticket.notifyOnResolve ?? true);
    setCenterTab('conversations');
    setReplyBody('');
    setAttachments([]);
    setPropsDrawerOpen(false);
    setContextDrawerOpen(false);
  }, [ticket.id]);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = window.setInterval(() => setElapsedSecs((s) => s + 1), 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning]);

  const customer = state.customers.find((c) => c.id === ticket.customerId);
  const account = state.accounts.find((a) => a.id === (ticket.accountId || customer?.accountId));
  const slaPolicy = state.slaPolicies.find((p) => p.id === ticket.slaPolicyId);
  const slaInfo = getSlaInfo(ticket);

  const relatedTickets = useMemo(
    () =>
      state.tickets.filter(
        (t) => t.customerId === ticket.customerId && t.id !== ticket.id && !t.deleted
      ),
    [state.tickets, ticket.customerId, ticket.id]
  );

  const suggestedArticles = useMemo(() => {
    const terms = `${ticket.subject} ${ticket.tags.join(' ')}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3);
    const scored = state.articles
      .filter((a) => a.status === 'Published')
      .map((article) => {
        const hay = `${article.title} ${article.summary} ${article.tags.join(' ')}`.toLowerCase();
        const score = terms.reduce((s, term) => (hay.includes(term) ? s + 1 : s), 0);
        return { article, score };
      })
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map((x) => x.article);
  }, [state.articles, ticket.subject, ticket.tags]);

  const ticketTasks = state.tasks.filter((t) => t.ticketId === ticket.id);
  const availableTransitions = state.blueprint.filter((bp) => bp.from === ticket.status);
  const mergeCandidates = state.tickets.filter(
    (t) => t.id !== ticket.id && !t.deleted && !t.mergedIntoId
  );

  const totalBillable = ticket.timeEntries
    .filter((e) => e.billable)
    .reduce((sum, e) => sum + (e.minutes / 60) * e.ratePerHour, 0);
  const totalLoggedMins = ticket.timeEntries.reduce((sum, e) => sum + e.minutes, 0);

  const handleSendReply = (overrideStatus?: TicketStatus) => {
    if (!replyBody.trim()) {
      notify('Write a message before sending', 'warning');
      return;
    }
    const targetStatus = overrideStatus || (sendStatus ? sendStatus : undefined);
    addMessage(ticket.id, {
      authorType: replyMode,
      body: replyBody.trim(),
      cc: ccText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      bcc: bccText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      attachments: attachments.length ? attachments : undefined,
      setStatus: replyMode === 'agent' ? targetStatus : undefined,
    });
    notify(
      replyMode === 'note'
        ? 'Internal note added'
        : targetStatus
        ? `Reply sent · Marked ${targetStatus}`
        : 'Reply sent to contact',
      'success'
    );
    setReplyBody('');
    setCcText('');
    setBccText('');
    setAttachments([]);
    setSendStatus('');
  };

  const handleAttach = (files: FileList | null) => {
    if (!files) return;
    const next: Attachment[] = Array.from(files).map((f) => ({
      id: uid('att'),
      name: f.name,
      size: f.size,
      type: f.type || 'application/octet-stream',
    }));
    setAttachments((prev) => [...prev, ...next]);
  };

  const handleSaveResolution = () => {
    updateTicket(
      ticket.id,
      { resolutionNotes: resNotes, rootCause, notifyOnResolve },
      'Updated resolution details'
    );
    notify('Resolution notes saved', 'success');
  };

  const handleConvertToKb = () => {
    if (!resNotes.trim()) {
      notify('Add resolution notes first before converting to KB', 'warning');
      return;
    }
    saveArticle({
      title: `Fix: ${ticket.subject}`,
      category: state.departments.find((d) => d.id === ticket.departmentId)?.name || 'General',
      summary: rootCause || ticket.description.slice(0, 120),
      body: `${rootCause ? `Root Cause:\n${rootCause}\n\n` : ''}Resolution:\n${resNotes}`,
      tags: ticket.tags,
      status: 'Draft',
      visibility: 'All Users',
      authorId: currentAgent.id,
    });
  };

  const handleBlueprintClick = (bp: BlueprintTransition) => {
    if (bp.requireReason) {
      setTransitionModal(bp);
      setTransitionReason('');
    } else {
      updateTicket(ticket.id, { status: bp.to }, `Blueprint: ${bp.label} (${bp.from} → ${bp.to})`);
      notify(`Moved to ${bp.to}`, 'success');
    }
  };

  const handleConfirmTransition = () => {
    if (!transitionModal) return;
    if (!transitionReason.trim()) {
      notify('Please enter a reason to complete this transition', 'warning');
      return;
    }
    updateTicket(
      ticket.id,
      {
        status: transitionModal.to,
        resolutionNotes:
          transitionModal.to === 'Resolved'
            ? transitionReason.trim()
            : ticket.resolutionNotes,
      },
      `Blueprint: ${transitionModal.label} — ${transitionReason.trim()}`
    );
    addMessage(ticket.id, {
      authorType: 'note',
      body: `Status transition (${transitionModal.from} → ${transitionModal.to}): ${transitionReason.trim()}`,
    });
    notify(`Ticket moved to ${transitionModal.to}`, 'success');
    setTransitionModal(null);
    setTransitionReason('');
  };

  const handleStopAndLog = () => {
    setTimerRunning(false);
    const mins = Math.max(1, Math.round(elapsedSecs / 60));
    addTimeEntry(ticket.id, {
      minutes: mins,
      billable: teBillable,
      ratePerHour: currentAgent.hourlyRate,
      description: teDesc.trim() || `Support session on #${ticket.ticketNumber}`,
    });
    setElapsedSecs(0);
    setTeDesc('');
  };

  const handleCloneTicket = () => {
    const cloned = createTicket({
      subject: `[Copy] ${ticket.subject}`,
      description: ticket.description,
      customerId: ticket.customerId,
      departmentId: ticket.departmentId,
      priority: ticket.priority,
      channel: ticket.channel,
      classification: ticket.classification,
      assigneeId: ticket.assigneeId,
      tags: ticket.tags,
      parentTicketId: ticket.id,
    });
    notify(`Cloned as #${cloned.ticketNumber}`, 'success');
    openTicket(cloned.id);
  };

  const formatTimer = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const isFollower = ticket.followers.includes(currentAgent.id);

  const propertiesContent = (
    <div className="space-y-4">
      {customer && (
        <div className="border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-2.5">
            <Avatar name={customer.name} size={36} />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--ink)]">{customer.name}</div>
              <div className="truncate text-[11px] text-[var(--ink-3)]">
                {customer.tier} · {account?.name || 'Individual'}
              </div>
            </div>
          </div>
          <div className="mt-2.5 space-y-1 text-xs text-[var(--ink-2)]">
            <div className="truncate">{customer.email}</div>
            {customer.phone && <div className="font-mono-num">{customer.phone}</div>}
            <div className="text-[11px] text-[var(--ink-3)]">{customer.timezone}</div>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <InputLabel>Status</InputLabel>
          <select
            value={ticket.status}
            onChange={(e) => {
              const next = e.target.value as TicketStatus;
              updateTicket(ticket.id, { status: next }, `Status changed to ${next}`);
              notify(`Status updated to ${next}`, 'success');
            }}
            className={fieldClass}
          >
            {(['Open', 'In Progress', 'On Hold', 'Escalated', 'Resolved', 'Closed'] as TicketStatus[]).map(
              (s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              )
            )}
          </select>
        </div>

        <div>
          <InputLabel>Priority</InputLabel>
          <select
            value={ticket.priority}
            onChange={(e) => {
              const next = e.target.value as TicketPriority;
              updateTicket(ticket.id, { priority: next }, `Priority changed to ${next}`);
            }}
            className={fieldClass}
          >
            {(['Urgent', 'High', 'Normal', 'Low'] as TicketPriority[]).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <InputLabel>Ticket Owner</InputLabel>
          <select
            value={ticket.assigneeId || 'unassigned'}
            onChange={(e) => {
              const val = e.target.value === 'unassigned' ? null : e.target.value;
              const agName = state.agents.find((a) => a.id === val)?.name || 'Unassigned';
              updateTicket(ticket.id, { assigneeId: val }, `Assigned to ${agName}`);
              notify(`Assigned to ${agName}`, 'info');
            }}
            className={fieldClass}
          >
            <option value="unassigned">Unassigned</option>
            {state.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <InputLabel>Department</InputLabel>
          <select
            value={ticket.departmentId}
            onChange={(e) => {
              const depName = state.departments.find((d) => d.id === e.target.value)?.name;
              updateTicket(ticket.id, { departmentId: e.target.value }, `Moved to ${depName}`);
            }}
            className={fieldClass}
          >
            {state.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <InputLabel>Classification</InputLabel>
          <select
            value={ticket.classification}
            onChange={(e) =>
              updateTicket(
                ticket.id,
                { classification: e.target.value as TicketClassification },
                `Classification set to ${e.target.value}`
              )
            }
            className={fieldClass}
          >
            {(['Question', 'Incident', 'Problem', 'Feature Request', 'Billing', 'Bug'] as TicketClassification[]).map(
              (c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              )
            )}
          </select>
        </div>

        <div>
          <InputLabel>Channel</InputLabel>
          <select
            value={ticket.channel}
            onChange={(e) =>
              updateTicket(ticket.id, { channel: e.target.value as TicketChannel })
            }
            className={fieldClass}
          >
            {(['Email', 'Chat', 'Phone', 'Web', 'Social'] as TicketChannel[]).map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        </div>

        <div>
          <InputLabel>Tags</InputLabel>
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            {ticket.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-2)]"
              >
                #{tag}
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() =>
                    updateTicket(ticket.id, {
                      tags: ticket.tags.filter((t) => t !== tag),
                    })
                  }
                  className="hover:text-[var(--red)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleaned = newTag.trim().toLowerCase();
              if (!cleaned || ticket.tags.includes(cleaned)) return;
              updateTicket(ticket.id, { tags: [...ticket.tags, cleaned] });
              setNewTag('');
            }}
            className="flex gap-1"
          >
            <input
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="Add tag..."
              className="min-w-0 flex-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-1.5 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Add tag"
              className="rounded-md border border-[var(--line)] px-2.5 py-1.5 text-xs text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
            >
              <Tag className="h-3 w-3" />
            </button>
          </form>
        </div>

        {ticket.satisfaction && (
          <div className="border-t border-[var(--line)] pt-3">
            <div className="text-[11px] font-semibold text-[var(--ink-3)]">Customer Rating</div>
            <div className="mt-1 flex items-center gap-0.5 text-[var(--amber)]">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={`h-3.5 w-3.5 ${
                    i < (ticket.satisfaction || 0) ? 'fill-current' : 'opacity-25'
                  }`}
                />
              ))}
            </div>
            {ticket.satisfactionComment && (
              <p className="mt-1 text-xs text-[var(--ink-2)]">{ticket.satisfactionComment}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  const contextContent = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid shrink-0 grid-cols-4 border-b border-[var(--line)]">
        {(
          [
            { id: 'blueprint', label: 'Flow', icon: Zap },
            { id: 'sla', label: 'SLA', icon: Clock },
            { id: 'history', label: 'Past', icon: History },
            { id: 'kb', label: 'KB', icon: BookOpen },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const kbCount = (ticket.relatedArticleIds || []).length;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRightTab(tab.id)}
              className={`flex flex-col items-center gap-0.5 border-b-2 py-2.5 text-[10px] font-semibold transition-colors ${
                rightTab === tab.id
                  ? 'border-[var(--primary)] text-[var(--primary-ink)]'
                  : 'border-transparent text-[var(--ink-3)] hover:text-[var(--ink)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>
                {tab.label}
                {tab.id === 'kb' && kbCount > 0 ? ` (${kbCount})` : ''}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {rightTab === 'blueprint' && (
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-[var(--ink)]">Blueprint Transitions</h3>
              <p className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                Guided next steps from <strong>{ticket.status}</strong>.
              </p>
            </div>
            {availableTransitions.length === 0 ? (
              <p className="text-xs text-[var(--ink-3)]">No transitions defined for this status.</p>
            ) : (
              <div className="space-y-2">
                {availableTransitions.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      setContextDrawerOpen(false);
                      handleBlueprintClick(bp);
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-left text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]/50"
                  >
                    <span>{bp.label}</span>
                    <span className="text-[11px] text-[var(--ink-3)]">→ {bp.to}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="border-t border-[var(--line)] pt-3">
              <div className="mb-2 text-xs font-semibold text-[var(--ink)]">Quick Macros</div>
              <div className="space-y-1.5">
                {state.macros.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const body = applyMacro(ticket.id, m);
                      setReplyMode('agent');
                      setCenterTab('conversations');
                      setReplyBody((prev) => (prev ? `${prev}\n\n${body}` : body));
                      setContextDrawerOpen(false);
                    }}
                    className="w-full rounded-lg border border-[var(--line)] px-3 py-2 text-left text-xs hover:bg-[var(--surface-2)]"
                  >
                    <div className="font-medium text-[var(--ink)]">{m.name}</div>
                    <div className="text-[10px] text-[var(--ink-3)]">{m.description}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {rightTab === 'sla' && (
          <div className="space-y-4">
            <div>
              <div className="text-xs font-semibold text-[var(--ink)]">
                {slaPolicy?.name || 'Standard Policy'}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                {slaPolicy?.businessHoursOnly ? 'Business hours' : '24/7 coverage'} · Escalation
                Level {ticket.escalationLevel}
              </div>
            </div>

            <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--ink-2)]">Resolution Target</span>
                <span
                  className={`font-mono-num font-semibold ${
                    slaInfo.state === 'breached'
                      ? 'text-[var(--red)]'
                      : slaInfo.state === 'warning'
                      ? 'text-[var(--amber)]'
                      : 'text-[var(--green)]'
                  }`}
                >
                  {slaInfo.label}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line)]">
                <div
                  className={`h-full transition-all ${
                    slaInfo.state === 'breached'
                      ? 'bg-[var(--red)]'
                      : slaInfo.state === 'warning'
                      ? 'bg-[var(--amber)]'
                      : 'bg-[var(--green)]'
                  }`}
                  style={{ width: `${slaInfo.percentElapsed}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-[var(--ink-3)]">
                Due {formatDateTime(ticket.resolutionDueAt)}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ink-3)]">First Response</span>
                <span className="font-mono-num text-[var(--ink)]">
                  {ticket.firstRespondedAt ? 'Completed' : formatDateTime(ticket.firstResponseDueAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-3)]">Priority</span>
                <PriorityLabel priority={ticket.priority} />
              </div>
            </div>
          </div>
        )}

        {rightTab === 'history' && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ink)]">
              Customer Past Tickets ({relatedTickets.length})
            </h3>
            {relatedTickets.length === 0 ? (
              <p className="text-xs text-[var(--ink-3)]">First ticket from this contact.</p>
            ) : (
              relatedTickets.map((rt) => (
                <button
                  key={rt.id}
                  type="button"
                  onClick={() => {
                    setContextDrawerOpen(false);
                    openTicket(rt.id);
                  }}
                  className="block w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left hover:border-[var(--primary)]"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono-num font-semibold text-[var(--primary-ink)]">
                      #{rt.ticketNumber}
                    </span>
                    <span className="text-[var(--ink-3)]">{rt.status}</span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-xs font-medium text-[var(--ink)]">
                    {rt.subject}
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {rightTab === 'kb' && (() => {
          const attachedIds = ticket.relatedArticleIds || [];
          const attachedArticles = attachedIds
            .map((id) => state.articles.find((a) => a.id === id))
            .filter((a): a is NonNullable<typeof a> => Boolean(a));
          const q = kbAttachQuery.trim().toLowerCase();
          const attachableArticles = state.articles
            .filter((a) => a.status !== 'Archived' && !attachedIds.includes(a.id))
            .filter((a) => {
              if (!q) return true;
              const idx = state.articles.findIndex((x) => x.id === a.id);
              const code = getArticleKbId(a, idx);
              return `${code} ${a.title} ${a.category} ${a.tags.join(' ')}`.toLowerCase().includes(q);
            })
            .slice(0, 6);

          const openKb = (articleId: string) => {
            try {
              window.sessionStorage.setItem('idesk_open_kb_id', articleId);
            } catch {
              // ignore storage error
            }
            setActiveModule('kb');
          };

          const attachKb = (articleId: string, kbLabel: string, title: string) => {
            const next = Array.from(new Set([...attachedIds, articleId]));
            updateTicket(
              ticket.id,
              { relatedArticleIds: next },
              `Attached KB ${kbLabel} (${title})`
            );
            notify(`Attached ${kbLabel} to #${ticket.ticketNumber}`, 'success');
          };

          const detachKb = async (articleId: string, kbLabel: string, title: string) => {
            const ok = await confirm({
              title: `Detach ${kbLabel} from #${ticket.ticketNumber}?`,
              description: `"${title}" will be unlinked from this ticket. The article stays in the Knowledge Base.`,
              confirmLabel: 'Yes, Detach',
              cancelLabel: 'No',
              tone: 'danger',
            });
            if (!ok) return;
            const next = attachedIds.filter((id) => id !== articleId);
            updateTicket(
              ticket.id,
              { relatedArticleIds: next },
              `Detached KB ${kbLabel} (${title})`
            );
            notify(`Detached ${kbLabel} from #${ticket.ticketNumber}`, 'info');
          };

          return (
            <div className="space-y-4">
              {/* Attached KB Articles */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[var(--ink)]">
                    Attached KB ({attachedArticles.length})
                  </h3>
                </div>
                {attachedArticles.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--bg)] p-3 text-[11px] text-[var(--ink-3)]">
                    No KB articles attached yet. Search below to link one.
                  </p>
                ) : (
                  attachedArticles.map((article) => {
                    const idx = state.articles.findIndex((x) => x.id === article.id);
                    const kbId = getArticleKbId(article, idx);
                    return (
                      <div
                        key={article.id}
                        className="rounded-lg border border-[var(--primary)]/30 bg-[var(--primary-soft)]/25 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-block rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--ink)]">
                              {kbId}
                            </span>
                            <div className="mt-1 text-xs font-semibold text-[var(--ink)]">
                              {article.title}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Detach ${kbId}`}
                            onClick={() => void detachKb(article.id, kbId, article.title)}
                            className="shrink-0 rounded p-1 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                          <button
                            type="button"
                            onClick={() => openKb(article.id)}
                            className="inline-flex items-center gap-1 font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCenterTab('conversations');
                              setReplyMode('agent');
                              setReplyBody((prev) =>
                                prev
                                  ? `${prev}\n\nHelpful guide — [${kbId}] ${article.title}:\n${article.body}`
                                  : `Here is a helpful guide for this issue — [${kbId}] ${article.title}:\n\n${article.body}`
                              );
                              setContextDrawerOpen(false);
                              notify(`Inserted ${kbId} into reply`, 'info');
                            }}
                            className="font-semibold text-[var(--primary)] hover:underline"
                          >
                            Insert into Reply
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Search & Attach KB Picker */}
              <div className="space-y-2 border-t border-[var(--line)] pt-3">
                <h3 className="text-xs font-semibold text-[var(--ink)]">Attach KB Article</h3>
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
                  <input
                    value={kbAttachQuery}
                    onChange={(e) => setKbAttachQuery(e.target.value)}
                    placeholder="Search KB ID or title..."
                    className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-8 pr-2.5 text-xs focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  {attachableArticles.length === 0 ? (
                    <div className="text-[11px] text-[var(--ink-3)]">No matching KB articles.</div>
                  ) : (
                    attachableArticles.map((article) => {
                      const idx = state.articles.findIndex((x) => x.id === article.id);
                      const kbId = getArticleKbId(article, idx);
                      return (
                        <div
                          key={article.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-3)]">
                              {kbId}
                            </span>
                            <div className="truncate text-[11px] font-medium text-[var(--ink)]">
                              {article.title}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => attachKb(article.id, kbId, article.title)}
                            className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[var(--primary-ink)] hover:border-[var(--primary)]"
                          >
                            <Plus className="h-2.5 w-2.5" />
                            Attach
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Suggested Articles */}
              <div className="space-y-2 border-t border-[var(--line)] pt-3">
                <h3 className="text-xs font-semibold text-[var(--ink)]">Suggested Articles</h3>
                {suggestedArticles.map((article) => {
                  const idx = state.articles.findIndex((x) => x.id === article.id);
                  const kbId = getArticleKbId(article, idx);
                  const alreadyAttached = attachedIds.includes(article.id);
                  return (
                    <div
                      key={article.id}
                      className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3"
                    >
                      <div className="flex items-start gap-2">
                        <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                        <div className="min-w-0">
                          <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--ink-2)]">
                            {kbId}
                          </span>
                          <div className="mt-1 text-xs font-semibold text-[var(--ink)]">
                            {article.title}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--ink-3)]">
                            {article.summary}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
                        {!alreadyAttached && (
                          <button
                            type="button"
                            onClick={() => attachKb(article.id, kbId, article.title)}
                            className="inline-flex items-center gap-0.5 font-semibold text-[var(--ink)] hover:underline"
                          >
                            <Plus className="h-3 w-3" />
                            Attach
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCenterTab('conversations');
                            setReplyMode('agent');
                            setReplyBody((prev) =>
                              prev
                                ? `${prev}\n\nHelpful guide — [${kbId}] ${article.title}:\n${article.body}`
                                : `Here is a helpful guide for this issue — [${kbId}] ${article.title}:\n\n${article.body}`
                            );
                            setContextDrawerOpen(false);
                            notify(`Inserted ${kbId} into reply`, 'info');
                          }}
                          className="font-semibold text-[var(--primary)] hover:underline"
                        >
                          Insert into Reply
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--bg)]">
      {/* Ticket Detail Top Bar */}
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-[var(--line)] bg-[var(--surface)] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center sm:gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mt-0.5 rounded-lg p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)] sm:mt-0"
              aria-label="Back to ticket list"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-xs font-semibold text-[var(--primary-ink)]">
                #{ticket.ticketNumber}
              </span>
              <h2 className="truncate text-sm font-bold text-[var(--ink)] sm:text-base">
                {ticket.subject}
              </h2>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-3)]">
              <ChannelIcon channel={ticket.channel} className="h-3 w-3 shrink-0" />
              <span className="truncate">{customer?.name || 'Contact'}</span>
              {account && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{account.name}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">{formatRelativeTime(ticket.createdAt)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:gap-2">
          <AiTierBadge
            tier={ticket.aiTier}
            aiResolved={ticket.aiResolved}
            aiPendingApproval={ticket.aiPendingApproval}
            compact
          />
          <StatusIndicator status={ticket.status} />

          {/* Responsive Drawer Triggers for Properties & Context */}
          <button
            type="button"
            onClick={() => setPropsDrawerOpen(true)}
            className={`${btnSecondary} px-2.5 py-1.5 ${compact ? '' : 'lg:hidden'}`}
            title="Ticket properties"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="text-[11px]">Details</span>
          </button>

          <button
            type="button"
            onClick={() => setContextDrawerOpen(true)}
            className={`${btnSecondary} px-2.5 py-1.5 xl:hidden`}
            title="Blueprint, SLA & KB"
          >
            <Zap className="h-3.5 w-3.5" />
            <span className="text-[11px]">Flow</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = isFollower
                ? ticket.followers.filter((id) => id !== currentAgent.id)
                : [...ticket.followers, currentAgent.id];
              updateTicket(ticket.id, { followers: next });
              notify(isFollower ? 'Unfollowed ticket' : 'Following ticket', 'info');
            }}
            className={`${btnSecondary} px-2.5 py-1.5`}
            aria-label={isFollower ? 'Unfollow ticket' : 'Follow ticket'}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">{isFollower ? 'Following' : 'Follow'}</span>
          </button>
          {can('mergeTickets') && (
            <button
              type="button"
              onClick={() => setMergeOpen(true)}
              className={`${btnSecondary} px-2.5 py-1.5`}
              title="Merge ticket"
              aria-label="Merge ticket"
            >
              <GitMerge className="h-3.5 w-3.5" />
            </button>
          )}
          {can('createTickets') && (
            <button
              type="button"
              onClick={handleCloneTicket}
              className={`${btnSecondary} px-2.5 py-1.5`}
              title="Clone ticket"
              aria-label="Clone ticket"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}
          {ticket.deleted ? (
            can('deleteTickets') && (
              <button
                type="button"
                onClick={() => restoreTickets([ticket.id])}
                className={`${btnPrimary} px-2.5 py-1.5`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore
              </button>
            )
          ) : (
            can('deleteTickets') && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirm({
                    title: `Move ticket #${ticket.ticketNumber} to Trash?`,
                    description: `"${ticket.subject}" will be moved to Trash. You can restore it later from the Trash view.`,
                    confirmLabel: 'Move to Trash',
                    tone: 'danger',
                  });
                  if (!ok) return;
                  deleteTickets([ticket.id]);
                  onBack?.();
                }}
                aria-label="Delete ticket"
                className="rounded-lg border border-[var(--line)] p-1.5 text-[var(--ink-3)] transition-colors hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Responsive 3-Column Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Docked Properties (full-screen mode lg+) */}
        {!compact && (
          <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-[var(--line)] bg-[var(--surface)] p-4 lg:block">
            {propertiesContent}
          </aside>
        )}

        {/* Center Workspace */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[var(--line)] bg-[var(--surface)] px-3 sm:px-4">
            {(
              [
                { id: 'conversations', label: 'Conversations', count: ticket.messages.length },
                { id: 'internal_logs', label: 'Internal Logs', count: ticket.internalLogs?.length || 0 },
                { id: 'resolution', label: 'Resolution' },
                { id: 'time', label: 'Time Entry', count: ticket.timeEntries.length },
                { id: 'tasks', label: 'Tasks', count: ticketTasks.length },
                { id: 'approval', label: 'Approval', count: ticket.approvals.length },
                { id: 'history', label: 'History', count: ticket.history.length },
              ] as Array<{ id: CenterTab; label: string; count?: number }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCenterTab(tab.id)}
                className={`relative flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  centerTab === tab.id
                    ? 'border-[var(--primary)] text-[var(--primary-ink)]'
                    : 'border-transparent text-[var(--ink-3)] hover:text-[var(--ink)]'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="font-mono-num text-[11px] opacity-75">{tab.count}</span>
                )}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-5">
            {centerTab === 'conversations' && (
              <div className="mx-auto max-w-3xl space-y-4">
                <TicketAiTriageCard
                  ticket={ticket}
                  onInsertReply={(text) => {
                    setReplyMode('agent');
                    setReplyBody((prev) => (prev ? `${prev}\n\n${text}` : text));
                    notify('Inserted AI KB response into composer', 'info');
                  }}
                />
                {ticket.messages.map((msg) => {
                  const isNote = msg.authorType === 'note';
                  const isSystem = msg.authorType === 'system';
                  if (isSystem) {
                    return (
                      <div
                        key={msg.id}
                        className="flex flex-wrap items-center justify-center gap-1.5 py-1 text-center text-[11px] text-[var(--ink-3)]"
                      >
                        <span>{msg.body}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(msg.timestamp)}</span>
                      </div>
                    );
                  }
                  const agentMatch = state.agents.find((a) => a.name === msg.authorName);
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl border p-3.5 sm:p-4 ${
                        isNote
                          ? 'border-[var(--amber)]/30 bg-[var(--amber-soft)]/50'
                          : 'border-[var(--line)] bg-[var(--surface)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={msg.authorName} src={agentMatch?.avatarUrl} size={28} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                              <span className="truncate">{msg.authorName}</span>
                              {isNote && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--amber)]">
                                  <Lock className="h-3 w-3" />
                                  Internal Note
                                </span>
                              )}
                              {msg.authorType === 'agent' && (
                                <span className="text-[11px] font-normal text-[var(--ink-3)]">
                                  via {msg.channel || 'Email'}
                                </span>
                              )}
                            </div>
                            {msg.cc && msg.cc.length > 0 && (
                              <div className="truncate text-[10px] text-[var(--ink-3)]">
                                CC: {msg.cc.join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono-num text-[11px] text-[var(--ink-3)]">
                          {formatDateTime(msg.timestamp)}
                        </span>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--ink)]">
                        {msg.body}
                      </p>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {msg.attachments.map((att) => (
                            <span
                              key={att.id}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--ink-2)]"
                            >
                              <Paperclip className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[180px]">{att.name}</span>
                              <span className="font-mono-num text-[10px] text-[var(--ink-3)]">
                                {formatBytes(att.size)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Reply / Note Composer */}
                <div
                  className={`rounded-xl border transition-colors ${
                    replyMode === 'note'
                      ? 'border-[var(--amber)]/40 bg-[var(--amber-soft)]/35'
                      : 'border-[var(--line)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setReplyMode('agent')}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          replyMode === 'agent'
                            ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                            : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        Public Reply
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyMode('note')}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          replyMode === 'note'
                            ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                            : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        Private Note
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      {replyMode === 'agent' && (
                        <button
                          type="button"
                          onClick={() => setShowCcBcc((v) => !v)}
                          className="text-xs font-medium text-[var(--ink-3)] hover:text-[var(--ink)] whitespace-nowrap"
                        >
                          CC / BCC
                        </button>
                      )}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowMacros((v) => !v)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] whitespace-nowrap"
                        >
                          <Zap className="h-3 w-3 text-[var(--primary)]" />
                          Macro
                        </button>
                        {showMacros && (
                          <div className="animate-enter absolute right-0 top-8 z-30 w-64 max-w-[85vw] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface)] shadow-xl">
                            <div className="border-b border-[var(--line)] px-3 py-2 text-[11px] font-semibold text-[var(--ink-3)]">
                              Apply Macro & Insert Text
                            </div>
                            {state.macros.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  const body = applyMacro(ticket.id, m);
                                  setReplyBody((prev) => (prev ? `${prev}\n\n${body}` : body));
                                  setShowMacros(false);
                                }}
                                className="flex w-full flex-col px-3 py-2 text-left hover:bg-[var(--surface-2)]"
                              >
                                <span className="text-xs font-semibold text-[var(--ink)]">
                                  {m.name}
                                </span>
                                <span className="text-[11px] text-[var(--ink-3)]">
                                  {m.description}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {replyMode === 'agent' && showCcBcc && (
                    <div className="grid grid-cols-1 gap-2 border-b border-[var(--line)] px-3 py-2 sm:grid-cols-2">
                      <input
                        value={ccText}
                        onChange={(e) => setCcText(e.target.value)}
                        placeholder="CC emails (comma separated)"
                        className="rounded border border-[var(--line)] bg-transparent px-2 py-1.5 text-xs focus:border-[var(--primary)] focus:outline-none"
                      />
                      <input
                        value={bccText}
                        onChange={(e) => setBccText(e.target.value)}
                        placeholder="BCC emails (comma separated)"
                        className="rounded border border-[var(--line)] bg-transparent px-2 py-1.5 text-xs focus:border-[var(--primary)] focus:outline-none"
                      />
                    </div>
                  )}

                  <textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    rows={4}
                    placeholder={
                      replyMode === 'note'
                        ? 'Write an internal note visible only to your support team...'
                        : `Reply to ${customer?.name || 'customer'}...`
                    }
                    className="w-full resize-none bg-transparent p-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
                  />

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 px-3 pb-2">
                      {attachments.map((att) => (
                        <span
                          key={att.id}
                          className="inline-flex items-center gap-1 rounded bg-[var(--surface-2)] px-2 py-0.5 text-xs text-[var(--ink-2)]"
                        >
                          <span className="max-w-[160px] truncate">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                            className="hover:text-[var(--red)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => handleAttach(e.target.files)}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        Attach
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {replyMode === 'agent' && (
                        <select
                          value={sendStatus}
                          onChange={(e) => setSendStatus(e.target.value as TicketStatus | '')}
                          className="h-8 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)]"
                        >
                          <option value="">Keep status</option>
                          <option value="In Progress">Set In Progress</option>
                          <option value="On Hold">Set On Hold</option>
                          <option value="Resolved">Set Resolved</option>
                          <option value="Closed">Set Closed</option>
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={!can('replyTickets')}
                        title={!can('replyTickets') ? 'Read-only role: replying is disabled' : undefined}
                        onClick={() => handleSendReply()}
                        className={`${btnPrimary} disabled:opacity-50`}
                      >
                        <Send className="h-3.5 w-3.5" />
                        {replyMode === 'note' ? 'Add Note' : 'Send Reply'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {centerTab === 'resolution' && (
              <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ink)]">Resolution Summary</h3>
                    <p className="text-xs text-[var(--ink-3)]">
                      Document the root cause and fix so future tickets can reuse this solution.
                    </p>
                  </div>
                  <button type="button" onClick={handleConvertToKb} className={btnSecondary}>
                    <BookOpen className="h-3.5 w-3.5" />
                    Convert to KB Draft
                  </button>
                </div>

                <div>
                  <InputLabel>Root Cause</InputLabel>
                  <input
                    value={rootCause}
                    onChange={(e) => setRootCause(e.target.value)}
                    placeholder="e.g. Stale timezone offset cache on worker node"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <InputLabel>Resolution Notes</InputLabel>
                  <textarea
                    rows={6}
                    value={resNotes}
                    onChange={(e) => setResNotes(e.target.value)}
                    placeholder="Step-by-step summary of what solved the ticket..."
                    className={fieldClass}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
                  <input
                    type="checkbox"
                    checked={notifyOnResolve}
                    onChange={(e) => setNotifyOnResolve(e.target.checked)}
                    className="rounded border-[var(--line)]"
                  />
                  Notify contact via email when ticket is resolved
                </label>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-4">
                  <button type="button" onClick={handleSaveResolution} className={btnSecondary}>
                    Save Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateTicket(
                        ticket.id,
                        {
                          resolutionNotes: resNotes,
                          rootCause,
                          notifyOnResolve,
                          status: 'Resolved',
                        },
                        'Saved resolution and marked ticket Resolved'
                      );
                      notify('Ticket resolved', 'success');
                    }}
                    className={btnPrimary}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Save & Resolve
                  </button>
                </div>
              </div>
            )}

            {centerTab === 'time' && (
              <div className="mx-auto max-w-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <div>
                    <div className="text-xs font-medium text-[var(--ink-3)]">Live Work Timer</div>
                    <div className="mt-1 font-mono-num text-2xl font-bold text-[var(--ink)]">
                      {formatTimer(elapsedSecs)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className={btnSecondary}
                    >
                      {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {timerRunning ? 'Pause' : 'Start Timer'}
                    </button>
                    {elapsedSecs > 0 && (
                      <button type="button" onClick={handleStopAndLog} className={btnPrimary}>
                        <Square className="h-3 w-3 fill-current" />
                        Log Time
                      </button>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const mins = Number(teMinutes);
                    if (!Number.isFinite(mins) || mins <= 0) return;
                    addTimeEntry(ticket.id, {
                      minutes: mins,
                      billable: teBillable,
                      ratePerHour: currentAgent.hourlyRate,
                      description: teDesc.trim() || 'Ticket investigation',
                    });
                    setTeDesc('');
                  }}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:grid-cols-4"
                >
                  <div>
                    <InputLabel>Minutes</InputLabel>
                    <input
                      type="number"
                      min={1}
                      value={teMinutes}
                      onChange={(e) => setTeMinutes(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <InputLabel>Description</InputLabel>
                    <input
                      value={teDesc}
                      onChange={(e) => setTeDesc(e.target.value)}
                      placeholder="What did you work on?"
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-2">
                    <label className="flex items-center gap-1.5 text-xs text-[var(--ink-2)]">
                      <input
                        type="checkbox"
                        checked={teBillable}
                        onChange={(e) => setTeBillable(e.target.checked)}
                      />
                      Billable (${currentAgent.hourlyRate}/hr)
                    </label>
                    <button type="submit" className={btnPrimary}>
                      Add Entry
                    </button>
                  </div>
                </form>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3 text-xs">
                    <span className="font-semibold text-[var(--ink)]">
                      Logged Time ({formatDurationMins(totalLoggedMins)})
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--green)]">
                      Billable: ${totalBillable.toFixed(2)}
                    </span>
                  </div>
                  {ticket.timeEntries.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-[var(--ink-3)]">
                      No time logged on this ticket yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--line)]">
                      {ticket.timeEntries.map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[var(--ink)]">{entry.description}</div>
                            <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                              {entry.agentName} · {entry.billable ? 'Billable' : 'Non-billable'} ·{' '}
                              {formatRelativeTime(entry.createdAt)}
                            </div>
                          </div>
                          <div className="shrink-0 text-right font-mono-num">
                            <div className="font-semibold text-[var(--ink)]">{entry.minutes}m</div>
                            {entry.billable && (
                              <div className="text-[11px] text-[var(--green)]">
                                ${((entry.minutes / 60) * entry.ratePerHour).toFixed(2)}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {centerTab === 'tasks' && (
              <div className="mx-auto max-w-2xl space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!taskTitle.trim()) return;
                    saveTask({
                      title: taskTitle.trim(),
                      ticketId: ticket.id,
                      assigneeId: taskAssignee,
                      priority: ticket.priority,
                      status: 'Open',
                      dueDate: new Date().toISOString().slice(0, 10),
                    });
                    setTaskTitle('');
                  }}
                  className="flex flex-col gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:flex-row"
                >
                  <input
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Add a follow-up task..."
                    className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm focus:border-[var(--primary)] focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <select
                      value={taskAssignee}
                      onChange={(e) => setTaskAssignee(e.target.value)}
                      className="flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-xs sm:flex-none"
                    >
                      {state.agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className={btnPrimary}>
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </form>

                <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                  {ticketTasks.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-[var(--ink-3)]">
                      No linked tasks yet.
                    </div>
                  ) : (
                    ticketTasks.map((tsk) => {
                      const ag = state.agents.find((a) => a.id === tsk.assigneeId);
                      const done = tsk.status === 'Completed';
                      return (
                        <div
                          key={tsk.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                        >
                          <button
                            type="button"
                            onClick={() => toggleTaskComplete(tsk.id)}
                            className="flex min-w-0 items-center gap-3 text-left"
                          >
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                done
                                  ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                                  : 'border-[var(--line-2)]'
                              }`}
                            >
                              {done && <Check className="h-3 w-3" />}
                            </span>
                            <span
                              className={`truncate text-sm ${
                                done ? 'line-through text-[var(--ink-3)]' : 'text-[var(--ink)]'
                              }`}
                            >
                              {tsk.title}
                            </span>
                          </button>
                          <div className="shrink-0 pl-7 text-xs text-[var(--ink-3)] sm:pl-0">
                            {ag?.name || 'Unassigned'} · {tsk.dueDate}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {centerTab === 'approval' && (
              <div className="mx-auto max-w-2xl space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!apSubject.trim()) return;
                    addApproval(ticket.id, apSubject.trim(), apApprover, apReason.trim());
                    setApSubject('');
                    setApReason('');
                  }}
                  className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
                >
                  <h3 className="text-sm font-semibold text-[var(--ink)]">Request Approval</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <InputLabel required>Subject</InputLabel>
                      <input
                        value={apSubject}
                        onChange={(e) => setApSubject(e.target.value)}
                        placeholder="e.g. Refund $120 subscription fee"
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <InputLabel>Approver</InputLabel>
                      <select
                        value={apApprover}
                        onChange={(e) => setApApprover(e.target.value)}
                        className={fieldClass}
                      >
                        {state.agents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.role})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <InputLabel>Reason / Justification</InputLabel>
                    <input
                      value={apReason}
                      onChange={(e) => setApReason(e.target.value)}
                      placeholder="Context for approver..."
                      className={fieldClass}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" className={btnPrimary}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Submit Request
                    </button>
                  </div>
                </form>

                <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                  {ticket.approvals.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-[var(--ink-3)]">
                      No approval requests for this ticket.
                    </div>
                  ) : (
                    ticket.approvals.map((ap) => {
                      const approver = state.agents.find((a) => a.id === ap.approverId);
                      return (
                        <div key={ap.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ink)]">{ap.subject}</div>
                            <div className="mt-0.5 text-xs text-[var(--ink-3)]">
                              Requested by {ap.requestedBy} · Approver: {approver?.name || 'Lead'} ·{' '}
                              {formatRelativeTime(ap.createdAt)}
                            </div>
                            {ap.reason && (
                              <p className="mt-1 text-xs text-[var(--ink-2)]">{ap.reason}</p>
                            )}
                          </div>
                          {ap.status === 'Pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => resolveApproval(ticket.id, ap.id, 'Approved')}
                                className="rounded-md bg-[var(--green-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--green)]"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => resolveApproval(ticket.id, ap.id, 'Rejected')}
                                className="rounded-md bg-[var(--red-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--red)]"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                                ap.status === 'Approved'
                                  ? 'bg-[var(--green-soft)] text-[var(--green)]'
                                  : 'bg-[var(--red-soft)] text-[var(--red)]'
                              }`}
                            >
                              {ap.status}
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {centerTab === 'internal_logs' && <TicketInternalLogsPanel ticket={ticket} />}

            {centerTab === 'history' && (
              <div className="mx-auto max-w-2xl rounded-xl border border-[var(--line)] bg-[var(--surface)]">
                <div className="divide-y divide-[var(--line)]">
                  {[...ticket.history].reverse().map((event) => (
                    <div
                      key={event.id}
                      className="flex flex-col gap-1 px-4 py-3 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                    >
                      <div>
                        <span className="font-semibold text-[var(--ink)]">{event.actor}</span>{' '}
                        <span className="text-[var(--ink-2)]">{event.action}</span>
                      </div>
                      <span className="shrink-0 font-mono-num text-[11px] text-[var(--ink-3)]">
                        {formatDateTime(event.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Docked Context Panel (xl+ wide screens) */}
        <aside className="hidden w-68 shrink-0 flex-col border-l border-[var(--line)] bg-[var(--surface)] xl:flex 2xl:w-72">
          {contextContent}
        </aside>
      </div>

      {/* Properties Slide-over Drawer (mobile/tablet & compact split mode) */}
      {propsDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPropsDrawerOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-black/45 backdrop-blur-[1px]" onClick={() => setPropsDrawerOpen(false)} />
          <aside className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--ink)]">Ticket Details</span>
              <button
                type="button"
                onClick={() => setPropsDrawerOpen(false)}
                aria-label="Close details panel"
                className="rounded-md p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{propertiesContent}</div>
          </aside>
        </div>
      )}

      {/* Context Slide-over Drawer (< xl) */}
      {contextDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end xl:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setContextDrawerOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-black/45 backdrop-blur-[1px]" onClick={() => setContextDrawerOpen(false)} />
          <aside className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--ink)]">Blueprint, SLA & KB</span>
              <button
                type="button"
                onClick={() => setContextDrawerOpen(false)}
                aria-label="Close flow panel"
                className="rounded-md p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">{contextContent}</div>
          </aside>
        </div>
      )}

      {/* Blueprint Reason Modal */}
      <Modal
        open={Boolean(transitionModal)}
        onClose={() => setTransitionModal(null)}
        title={transitionModal?.label || 'Update Status'}
        subtitle={transitionModal?.reasonPrompt}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <textarea
            rows={4}
            value={transitionReason}
            onChange={(e) => setTransitionReason(e.target.value)}
            placeholder="Enter transition note..."
            className={fieldClass}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTransitionModal(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="button" onClick={handleConfirmTransition} className={btnPrimary}>
              Confirm Move to {transitionModal?.to}
            </button>
          </div>
        </div>
      </Modal>

      {/* Merge Modal */}
      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title={`Merge Ticket #${ticket.ticketNumber}`}
        subtitle="Combine this ticket's conversation history into another primary ticket."
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <InputLabel required>Target Primary Ticket</InputLabel>
          <select
            value={mergeTargetId}
            onChange={(e) => setMergeTargetId(e.target.value)}
            className={fieldClass}
          >
            <option value="">Select destination ticket...</option>
            {mergeCandidates.map((cand) => (
              <option key={cand.id} value={cand.id}>
                #{cand.ticketNumber} · {cand.subject}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMergeOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button
              type="button"
              disabled={!mergeTargetId}
              onClick={async () => {
                const target = state.tickets.find((t) => t.id === mergeTargetId);
                const ok = await confirm({
                  title: `Merge ticket #${ticket.ticketNumber} into #${target?.ticketNumber ?? ''}?`,
                  description: 'All conversation messages from this ticket will be moved into the destination ticket. This action cannot be easily undone.',
                  confirmLabel: 'Merge Tickets',
                  tone: 'primary',
                });
                if (!ok) return;
                mergeTickets(mergeTargetId, [ticket.id]);
                setMergeOpen(false);
                openTicket(mergeTargetId);
              }}
              className={btnPrimary}
            >
              Merge Tickets
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
