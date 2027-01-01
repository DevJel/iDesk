import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  Mail,
  MessageSquarePlus,
  Phone,
  Search,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { TicketChannel, TicketPriority, TicketStatus } from '../types';
import { CHANNEL_META, formatDateTime, formatRelativeTime, getArticleKbId, getSlaInfo } from '../utils';
import {
  Avatar,
  btnPrimary,
  btnSecondary,
  ChannelIcon,
  EmptyState,
  fieldClass,
  InlineAlert,
  LoadingButton,
  PriorityLabel,
  StatusIndicator,
} from '../components/ui';
import { AiTierBadge } from '../components/AiAssistantPanel';

const CHANNEL_FILTERS: Array<'All' | TicketChannel> = [
  'All',
  'Chat',
  'WhatsApp',
  'Messenger',
  'Instagram',
  'Email',
  'Web',
];

export function LiveChatView({
  onOpenPortal,
}: {
  onOpenPortal: (channel?: 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram') => void;
}) {
  const {
    state,
    selectedTicketId,
    setSelectedTicketId,
    setActiveModule,
    openTicket,
    updateTicket,
    sendOmnichannelReply,
    applyMacro,
    analyzeTicketWithAi,
    notify,
    confirm,
    can,
  } = useWorkspace();

  const [channelFilter, setChannelFilter] = useState<'All' | TicketChannel>('All');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all'>('open');
  const [query, setQuery] = useState('');
  const [replyMode, setReplyMode] = useState<'agent' | 'note'>('agent');
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiSuggestedKbIds, setAiSuggestedKbIds] = useState<string[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAiSuggestedKbIds([]);
  }, [selectedTicketId]);

  const conversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.tickets
      .filter((t) => !t.deleted && !t.spam)
      .filter((t) => (statusFilter === 'open' ? t.status !== 'Closed' : true))
      .filter((t) => (channelFilter === 'All' ? true : t.channel === channelFilter))
      .filter((t) => {
        if (!q) return true;
        const cust = state.customers.find((c) => c.id === t.customerId);
        return `${t.subject} #${t.ticketNumber} ${cust?.name || ''} ${cust?.email || ''} ${t.externalSenderId || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [state.tickets, state.customers, channelFilter, statusFilter, query]);

  const activeTicket =
    conversations.find((t) => t.id === selectedTicketId) || conversations[0] || null;
  const activeCustomer = activeTicket
    ? state.customers.find((c) => c.id === activeTicket.customerId) || null
    : null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeTicket?.id, activeTicket?.messages.length]);

  const channelCounts = useMemo(() => {
    const base = state.tickets.filter(
      (t) => !t.deleted && !t.spam && (statusFilter === 'open' ? t.status !== 'Closed' : true)
    );
    const map: Record<string, number> = { All: base.length };
    for (const ch of CHANNEL_FILTERS) {
      if (ch === 'All') continue;
      map[ch] = base.filter((t) => t.channel === ch).length;
    }
    return map;
  }, [state.tickets, statusFilter]);

  const handleSend = async (e: React.FormEvent, setStatus?: TicketStatus) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    setSendError(null);
    if (setStatus === 'Resolved') {
      const ok = await confirm({
        title: `Send reply and resolve #${activeTicket.ticketNumber}?`,
        description: 'Your message will be delivered to the customer and this conversation will be marked Resolved.',
        confirmLabel: 'Send & Resolve',
        tone: 'primary',
      });
      if (!ok) return;
    }
    setSending(true);
    const result = await sendOmnichannelReply({
      ticketId: activeTicket.id,
      body: replyText.trim(),
      authorType: replyMode,
      setStatus,
    });
    setSending(false);
    if (result) {
      setReplyText('');
    } else {
      setSendError('Message could not be sent. Please check your connection and try again.');
    }
  };

  const sla = activeTicket ? getSlaInfo(activeTicket) : null;

  const renderDetailsContent = () => {
    if (!activeTicket) return null;
    const meta = CHANNEL_META[activeTicket.channel];
    return (
      <div className="space-y-5 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={activeCustomer?.name || 'Customer'} size={44} />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[var(--ink)]">
              {activeCustomer?.name || 'Visitor'}
            </div>
            <div className="truncate text-xs text-[var(--ink-3)]">
              {activeCustomer?.title || `${meta.label} Contact`}
            </div>
          </div>
        </div>

        <div className="space-y-2 border-t border-[var(--line)] pt-4 text-xs">
          <div className="flex items-center gap-2 text-[var(--ink-2)]">
            <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
            <span className="truncate">{activeCustomer?.email || 'No email'}</span>
          </div>
          {activeCustomer?.phone && (
            <div className="flex items-center gap-2 font-mono-num text-[var(--ink-2)]">
              <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
              <span>{activeCustomer.phone}</span>
            </div>
          )}
          {activeTicket.externalSenderId && (
            <div className="flex items-center gap-2 font-mono-num text-[var(--ink-2)]">
              <ChannelIcon channel={activeTicket.channel} colored className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{activeTicket.externalSenderId}</span>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-[var(--line)] pt-4 text-xs">
          <div className="font-semibold text-[var(--ink)]">Routing & SLA</div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--ink-3)]">Status</label>
            <select
              value={activeTicket.status}
              onChange={(e) =>
                updateTicket(
                  activeTicket.id,
                  { status: e.target.value as TicketStatus },
                  `Status changed to ${e.target.value}`
                )
              }
              className={fieldClass}
            >
              {(['Open', 'In Progress', 'On Hold', 'Escalated', 'Resolved', 'Closed'] as TicketStatus[]).map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                )
              )}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--ink-3)]">Priority</label>
            <select
              value={activeTicket.priority}
              onChange={(e) =>
                updateTicket(
                  activeTicket.id,
                  { priority: e.target.value as TicketPriority },
                  `Priority changed to ${e.target.value}`
                )
              }
              className={fieldClass}
            >
              {(['Urgent', 'High', 'Normal', 'Low'] as TicketPriority[]).map((pr) => (
                <option key={pr} value={pr}>
                  {pr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--ink-3)]">Assigned Agent</label>
            <select
              value={activeTicket.assigneeId || 'unassigned'}
              onChange={(e) =>
                updateTicket(
                  activeTicket.id,
                  { assigneeId: e.target.value === 'unassigned' ? null : e.target.value },
                  'Updated assignee from Live Chat'
                )
              }
              className={fieldClass}
            >
              <option value="unassigned">Unassigned</option>
              {state.agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name}
                </option>
              ))}
            </select>
          </div>
          {sla && (
            <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5">
              <div className="text-[11px] text-[var(--ink-3)]">SLA Countdown</div>
              <div
                className={`mt-0.5 font-mono-num text-xs font-semibold ${
                  sla.state === 'breached'
                    ? 'text-[var(--red)]'
                    : sla.state === 'warning'
                    ? 'text-[var(--amber)]'
                    : 'text-[var(--green)]'
                }`}
              >
                {sla.label}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[var(--line)] pt-4 space-y-2">
          <button
            type="button"
            onClick={() => openTicket(activeTicket.id)}
            className={`${btnSecondary} w-full`}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Full Ticket #{activeTicket.ticketNumber}
          </button>
          <button
            type="button"
            onClick={() => onOpenPortal('Chat')}
            className={`${btnSecondary} w-full`}
          >
            <Globe className="h-3.5 w-3.5" />
            Open Public Portal
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-[var(--bg)]">
      {/* Left Conversation List */}
      <aside
        className={`flex w-full shrink-0 flex-col border-r border-[var(--line)] bg-[var(--surface)] lg:w-80 xl:w-[340px] ${
          mobileShowThread ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="space-y-2.5 border-b border-[var(--line)] p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--ink)]">Unified Inbox</h2>
              <p className="text-[11px] text-[var(--ink-3)]">
                Chat · WhatsApp · Messenger · IG · Email
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenPortal('Chat')}
              className={btnPrimary}
              title="Open public customer chat & email intake portal"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Public Chat</span>
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations or @handle..."
              className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] pl-8 pr-3 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </div>

          {/* Channel Filter Strip */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {CHANNEL_FILTERS.map((ch) => {
              const active = channelFilter === ch;
              const count = channelCounts[ch] || 0;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                      : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {ch !== 'All' && (
                    <ChannelIcon
                      channel={ch}
                      colored={!active}
                      className="h-3 w-3 shrink-0"
                    />
                  )}
                  <span>{ch === 'All' ? 'All' : CHANNEL_META[ch].short}</span>
                  <span className="font-mono-num text-[10px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-2)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setStatusFilter('open')}
              className={`flex-1 rounded-md py-1 font-medium ${
                statusFilter === 'open'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-3)]'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`flex-1 rounded-md py-1 font-medium ${
                statusFilter === 'all'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-3)]'
              }`}
            >
              Include Closed
            </button>
          </div>
        </div>

        {/* Thread Queue */}
        <div className="min-h-0 flex-1 divide-y divide-[var(--line)] overflow-y-auto">
          {conversations.length === 0 ? (
            <EmptyState
              icon={<MessageSquarePlus className="h-5 w-5" />}
              title="No conversations yet"
              description="Open the Public Chat portal to start a chat, email, WhatsApp, Messenger, or Instagram thread."
              action={
                <button type="button" onClick={() => onOpenPortal('Chat')} className={btnSecondary}>
                  Launch Public Portal
                </button>
              }
            />
          ) : (
            conversations.map((ticket) => {
              const cust = state.customers.find((c) => c.id === ticket.customerId);
              const lastMsg = ticket.messages[ticket.messages.length - 1];
              const isActive = activeTicket?.id === ticket.id;
              const meta = CHANNEL_META[ticket.channel];
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setSelectedTicketId(ticket.id);
                    setMobileShowThread(true);
                  }}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-left transition-colors ${
                    isActive
                      ? 'bg-[var(--surface-2)]'
                      : 'hover:bg-[var(--bg)]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Avatar name={cust?.name || 'Visitor'} size={36} />
                    <span
                      className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--surface)] bg-[var(--surface)] shadow-sm"
                      title={meta.label}
                    >
                      <ChannelIcon channel={ticket.channel} colored className="h-2.5 w-2.5" />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--ink)]">
                        {cust?.name || ticket.externalSenderId || 'Visitor'}
                      </span>
                      <span className="shrink-0 font-mono-num text-[10px] text-[var(--ink-3)]">
                        {formatRelativeTime(ticket.updatedAt)}
                      </span>
                    </div>
                    <div className="truncate text-[11px] font-medium text-[var(--ink-2)]">
                      #{ticket.ticketNumber} · {ticket.subject}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[var(--ink-3)]">
                      {lastMsg?.body || ticket.description}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Center Conversation Pane */}
      <section
        className={`flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg)] ${
          !mobileShowThread && activeTicket ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {!activeTicket ? (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={<MessageSquarePlus className="h-6 w-6" />}
              title="Select a conversation"
              description="All chats, WhatsApp messages, Messenger DMs, Instagram DMs, and emails route here."
            />
          </div>
        ) : (
          <>
            {/* Thread Top Bar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileShowThread(false)}
                  aria-label="Back to inbox list"
                  className="rounded-lg p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] lg:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: CHANNEL_META[activeTicket.channel].bg }}
                >
                  <ChannelIcon channel={activeTicket.channel} colored className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--ink)]">
                      {activeCustomer?.name || 'Visitor'}
                    </span>
                    <span className="shrink-0 font-mono-num text-[11px] text-[var(--ink-3)]">
                      #{activeTicket.ticketNumber}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[var(--ink-3)]">
                    <span>{CHANNEL_META[activeTicket.channel].label}</span>
                    <AiTierBadge
                      tier={activeTicket.aiTier}
                      aiResolved={activeTicket.aiResolved}
                      aiPendingApproval={activeTicket.aiPendingApproval}
                      compact
                    />
                    <span>·</span>
                    <StatusIndicator status={activeTicket.status} />
                    <span className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline">
                      <PriorityLabel priority={activeTicket.priority} />
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {activeTicket.status !== 'Resolved' && activeTicket.status !== 'Closed' && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Mark ticket #${activeTicket.ticketNumber} as Resolved?`,
                        description: 'The conversation will be marked Resolved and the SLA timer will stop.',
                        confirmLabel: 'Mark Resolved',
                        tone: 'primary',
                      });
                      if (!ok) return;
                      updateTicket(
                        activeTicket.id,
                        { status: 'Resolved' },
                        'Marked resolved from Live Chat'
                      );
                    }}
                    className={btnSecondary}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--green)]" />
                    <span className="hidden sm:inline">Resolve</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailsDrawerOpen(true)}
                  className={`${btnSecondary} xl:hidden`}
                >
                  <User className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Details</span>
                </button>
              </div>
            </div>

            {/* Messages Area */}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              {activeTicket.messages.map((msg) => {
                const isAgent = msg.authorType === 'agent';
                const isNote = msg.authorType === 'note';
                const isSystem = msg.authorType === 'system';

                if (isSystem) {
                  return (
                    <div key={msg.id} className="py-1 text-center text-[11px] text-[var(--ink-3)]">
                      {msg.body} · {formatDateTime(msg.timestamp)}
                    </div>
                  );
                }

                if (isNote) {
                  return (
                    <div
                      key={msg.id}
                      className="mx-auto max-w-2xl rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-soft)]/50 px-3.5 py-2.5 text-xs"
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--amber)]">
                        <Lock className="h-3 w-3" />
                        Internal Note · {msg.authorName} · {formatDateTime(msg.timestamp)}
                      </div>
                      <div className="whitespace-pre-wrap text-[var(--ink)]">{msg.body}</div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex gap-2.5 ${isAgent ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    <Avatar name={msg.authorName} size={30} />
                    <div className={`flex max-w-[80%] flex-col sm:max-w-[70%] ${isAgent ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          isAgent
                            ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                            : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
                        }`}
                      >
                        {msg.body}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-[var(--ink-3)]">
                        <span>{msg.authorName}</span>
                        {msg.channel && (
                          <>
                            <span>·</span>
                            <span>{CHANNEL_META[msg.channel]?.label || msg.channel}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{formatDateTime(msg.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={(e) => void handleSend(e)}
              className={`shrink-0 border-t border-[var(--line)] p-3 sm:p-4 ${
                replyMode === 'note' ? 'bg-[var(--amber-soft)]/30' : 'bg-[var(--surface)]'
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-2)] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setReplyMode('agent')}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      replyMode === 'agent'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                        : 'text-[var(--ink-3)]'
                    }`}
                  >
                    Reply via {CHANNEL_META[activeTicket.channel].label}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplyMode('note')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                      replyMode === 'note'
                        ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                        : 'text-[var(--ink-3)]'
                    }`}
                  >
                    <Lock className="h-3 w-3" />
                    Internal Note
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <LoadingButton
                    type="button"
                    loading={aiDrafting}
                    loadingText="Drafting…"
                    disabled={!can('replyTickets')}
                    onClick={async () => {
                      setAiDrafting(true);
                      setSendError(null);
                      const res = await analyzeTicketWithAi(activeTicket.id, { applyAutomation: false });
                      setAiDrafting(false);
                      if (!res.ok) {
                        setSendError(res.error || 'AI draft unavailable');
                        return;
                      }
                      const suggested = res.analysis?.recommendedResponse || '';
                      const matchedIds = res.analysis?.matchedArticleIds || [];
                      setAiSuggestedKbIds(matchedIds);
                      if (suggested) {
                        setReplyMode('agent');
                        setReplyText(suggested);
                        notify(
                          `AI (${res.analysis?.tier}) draft inserted${matchedIds.length ? ` with ${matchedIds.length} related KB` : ''}`,
                          'success'
                        );
                      }
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--primary)]/35 bg-[var(--primary-soft)] px-2.5 text-[11px] font-semibold text-[var(--primary-ink)] hover:opacity-90 disabled:opacity-50"
                  >
                    <Sparkles className="h-3 w-3" />
                    AI Suggest
                  </LoadingButton>
                  {state.macros.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const macro = state.macros.find((m) => m.id === e.target.value);
                        if (macro) {
                          const text = applyMacro(activeTicket.id, macro);
                          setReplyText((prev) => (prev ? `${prev}\n\n${text}` : text));
                        }
                        e.target.value = '';
                      }}
                      className="h-7 max-w-[180px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-[11px] text-[var(--ink-2)]"
                    >
                      <option value="">Insert Macro...</option>
                      {state.macros.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {(() => {
                const kbIds =
                  aiSuggestedKbIds.length > 0
                    ? aiSuggestedKbIds
                    : activeTicket.aiMatchedArticleIds || [];
                const related = state.articles.filter((a) => kbIds.includes(a.id));
                if (related.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--ink-3)]">
                      <BookOpen className="h-3 w-3" />
                      Related KB:
                    </span>
                    {related.map((art) => {
                      const artIdx = state.articles.findIndex((x) => x.id === art.id);
                      const kbId = getArticleKbId(art, artIdx);
                      return (
                        <span
                          key={art.id}
                          className="inline-flex items-center gap-1 rounded border border-[var(--line)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                window.sessionStorage.setItem('idesk_open_kb_id', art.id);
                              } catch {
                                // ignore storage error
                              }
                              setActiveModule('kb');
                            }}
                            title={`Open ${kbId}: ${art.title}`}
                            className="inline-flex items-center gap-1 font-medium text-[var(--ink-2)] hover:text-[var(--ink)]"
                          >
                            <span className="font-mono-num font-semibold text-[var(--ink)]">
                              {kbId}
                            </span>
                            <span className="max-w-[160px] truncate">{art.title}</span>
                          </button>
                          {can('replyTickets') && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyMode('agent');
                                setReplyText((prev) =>
                                  prev
                                    ? `${prev}\nReference: [${kbId}] ${art.title}`
                                    : `Reference: [${kbId}] ${art.title}`
                                );
                              }}
                              title="Insert KB reference into reply"
                              className="rounded px-1 text-[9px] font-semibold text-[var(--primary-ink)] hover:bg-[var(--primary-soft)]"
                            >
                              +Cite
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                );
              })()}

              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  disabled={!can('replyTickets')}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && can('replyTickets')) {
                      void handleSend(e);
                    }
                  }}
                  placeholder={
                    !can('replyTickets')
                      ? 'Read-only access: your role cannot send replies.'
                      : replyMode === 'note'
                      ? 'Add a private note for your team...'
                      : `Write reply to ${activeCustomer?.name || 'customer'} via ${CHANNEL_META[activeTicket.channel].label}...`
                  }
                  className={fieldClass}
                />
                <div className="flex shrink-0 flex-col gap-1.5">
                  <LoadingButton
                    type="submit"
                    loading={sending}
                    loadingText="Sending…"
                    disabled={!can('replyTickets') || !replyText.trim()}
                    className={btnPrimary}
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </LoadingButton>
                  {replyMode === 'agent' && activeTicket.status !== 'Resolved' && (
                    <button
                      type="button"
                      disabled={!can('replyTickets') || sending || !replyText.trim()}
                      onClick={(e) => void handleSend(e, 'Resolved')}
                      className={btnSecondary}
                    >
                      Send & Solve
                    </button>
                  )}
                </div>
              </div>
              {sendError && (
                <div className="mt-2">
                  <InlineAlert tone="error" message={sendError} onDismiss={() => setSendError(null)} />
                </div>
              )}
            </form>
          </>
        )}
      </section>

      {/* Right Context Rail (xl+ docked) */}
      {activeTicket && (
        <aside className="hidden w-72 shrink-0 flex-col overflow-y-auto border-l border-[var(--line)] bg-[var(--surface)] xl:flex">
          <div className="border-b border-[var(--line)] px-4 py-3 text-xs font-semibold text-[var(--ink)]">
            Customer & Routing
          </div>
          {renderDetailsContent()}
        </aside>
      )}

      {/* Mobile/Tablet/Laptop slide-over Details Drawer */}
      {detailsDrawerOpen && activeTicket && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={() => setDetailsDrawerOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-80 max-w-[92vw] flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--ink)]">Customer & Routing</span>
              <button
                type="button"
                onClick={() => setDetailsDrawerOpen(false)}
                aria-label="Close details drawer"
                className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderDetailsContent()}</div>
          </aside>
        </div>
      )}
    </div>
  );
}
