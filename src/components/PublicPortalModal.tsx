import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, GitMerge, Mail, MessageSquare, Send, Sparkles } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AiIssueTier, ThreadMessage, TicketChannel, TicketPriority, TicketStatus } from '../types';
import { AI_TIER_META, CHANNEL_META, formatDateTime } from '../utils';
import { btnPrimary, btnSecondary, ChannelIcon, fieldClass, InlineAlert, InputLabel, LoadingButton, Modal } from './ui';

type PortalTab = 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram';

const PORTAL_TABS: Array<{ id: PortalTab; label: string; hint: string }> = [
  { id: 'Chat', label: 'Live Chat', hint: 'Instant real-time chat with support' },
  { id: 'Email', label: 'Email', hint: 'Submit a detailed email ticket' },
  { id: 'WhatsApp', label: 'WhatsApp', hint: 'Route a WhatsApp message into iDesk' },
  { id: 'Messenger', label: 'Messenger', hint: 'Route a Messenger DM into iDesk' },
  { id: 'Instagram', label: 'Instagram', hint: 'Route an Instagram DM into iDesk' },
];

export function PublicPortalModal({
  open,
  onClose,
  defaultChannel = 'Chat',
  onOpenInbox,
  fullPage = false,
}: {
  open: boolean;
  onClose: () => void;
  defaultChannel?: PortalTab;
  onOpenInbox?: (ticketId: string) => void;
  fullPage?: boolean;
}) {
  const { state, sendInboundMessage, notify } = useWorkspace();
  const [channel, setChannel] = useState<PortalTab>(defaultChannel);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [handle, setHandle] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('Normal');
  const [departmentId, setDepartmentId] = useState(state.departments[0]?.id || 'dep_support');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Active live chat session for real-time back-and-forth
  const [chatSession, setChatSession] = useState<{
    ticketId: string;
    ticketNumber: number;
    email: string;
    messages: ThreadMessage[];
    status?: TicketStatus;
    aiTier?: AiIssueTier;
    aiResolved?: boolean;
    aiPendingApproval?: boolean;
  } | null>(null);
  const [followUp, setFollowUp] = useState('');
  const [lastReceipt, setLastReceipt] = useState<{
    ticketId: string;
    ticketNumber: number;
    channel: TicketChannel;
    created: boolean;
    mergedIntoTicketId?: string | null;
    aiTier?: AiIssueTier;
    aiResolved?: boolean;
    aiPendingApproval?: boolean;
    aiError?: string;
  } | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setChannel(defaultChannel);
    }
  }, [open, defaultChannel]);

  // Poll public chat endpoint for live agent replies
  useEffect(() => {
    if (!open || !chatSession) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/public/chat/${encodeURIComponent(chatSession.ticketId)}?email=${encodeURIComponent(chatSession.email)}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: {
            messages?: ThreadMessage[];
            status?: TicketStatus;
            aiTier?: AiIssueTier;
            aiResolved?: boolean;
            aiPendingApproval?: boolean;
          };
        };
        if (active && Array.isArray(json.data?.messages)) {
          setChatSession((prev) =>
            prev
              ? {
                  ...prev,
                  messages: json.data!.messages!,
                  status: json.data!.status ?? prev.status,
                  aiTier: json.data!.aiTier ?? prev.aiTier,
                  aiResolved: json.data!.aiResolved ?? prev.aiResolved,
                  aiPendingApproval: json.data!.aiPendingApproval ?? prev.aiPendingApproval,
                }
              : prev
          );
        }
      } catch {
        // ignore transient poll errors
      }
    };
    void poll();
    const timer = window.setInterval(poll, 3500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, chatSession?.ticketId, chatSession?.email]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatSession?.messages.length]);

  const handleSubmitNew = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !message.trim()) {
      setFormError('Please enter your name and message before submitting.');
      return;
    }
    if ((channel === 'Email' || channel === 'Chat') && !email.trim()) {
      setFormError('Please enter your email address so our team can reply.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    setSubmitting(true);
    const result = await sendInboundMessage({
      channel,
      senderName: name.trim(),
      senderEmail: email.trim() || undefined,
      externalSenderId:
        channel === 'WhatsApp' || channel === 'Messenger' || channel === 'Instagram'
          ? handle.trim() || `${channel.toLowerCase()}_${name.trim().toLowerCase().replace(/\s+/g, '')}`
          : undefined,
      subject: channel === 'Email' ? subject.trim() || undefined : undefined,
      body: message.trim(),
      priority,
      departmentId,
      forceNewTicket: channel === 'Email',
    });
    setSubmitting(false);
    if (!result) {
      setFormError('Could not submit your request right now. Please try again.');
      return;
    }

    const aiTier = result.ticket?.aiTier ?? result.aiResult?.tier;
    const aiResolved = Boolean(result.ticket?.aiResolved);
    const aiPendingApproval = Boolean(result.ticket?.aiPendingApproval);

    setLastReceipt({
      ticketId: result.ticketId,
      ticketNumber: result.ticketNumber,
      channel,
      created: result.created,
      mergedIntoTicketId: result.mergedIntoTicketId,
      aiTier,
      aiResolved,
      aiPendingApproval,
      aiError: result.aiError || undefined,
    });

    if (channel === 'Chat' && email.trim()) {
      setChatSession({
        ticketId: result.ticketId,
        ticketNumber: result.ticketNumber,
        email: email.trim(),
        status: result.ticket?.status,
        aiTier,
        aiResolved,
        aiPendingApproval,
        messages: [
          {
            id: 'local_first',
            authorType: 'customer',
            authorName: name.trim(),
            body: message.trim(),
            channel: 'Chat',
            timestamp: new Date().toISOString(),
          },
        ],
      });
    }
    notify(`Routed to Ticket #${result.ticketNumber} via ${channel}`, 'success');
    setSubject('');
    setMessage('');
  };

  const handleChatFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatSession || !followUp.trim()) return;
    setSubmitting(true);
    const res = await sendInboundMessage({
      channel: 'Chat',
      ticketId: chatSession.ticketId,
      senderName: name.trim() || 'Customer',
      senderEmail: chatSession.email,
      body: followUp.trim(),
    });
    setSubmitting(false);
    if (res) {
      setFollowUp('');
      // Immediate refresh of public thread
      const threadRes = await fetch(
        `/api/public/chat/${encodeURIComponent(chatSession.ticketId)}?email=${encodeURIComponent(chatSession.email)}`
      ).catch(() => null);
      if (threadRes?.ok) {
        const json = (await threadRes.json()) as {
          data?: {
            messages?: ThreadMessage[];
            status?: TicketStatus;
            aiTier?: AiIssueTier;
            aiResolved?: boolean;
            aiPendingApproval?: boolean;
          };
        };
        if (Array.isArray(json.data?.messages)) {
          setChatSession((prev) =>
            prev
              ? {
                  ...prev,
                  messages: json.data!.messages!,
                  status: json.data!.status ?? prev.status,
                  aiTier: json.data!.aiTier ?? prev.aiTier,
                  aiResolved: json.data!.aiResolved ?? prev.aiResolved,
                  aiPendingApproval: json.data!.aiPendingApproval ?? prev.aiPendingApproval,
                }
              : prev
          );
        }
      }
    }
  };

  const activeMeta = CHANNEL_META[channel];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="iDesk Support Center"
      subtitle="Submit a live chat, email ticket, or message via WhatsApp, Messenger, or Instagram. Every request routes directly into the unified iDesk inbox."
      maxWidth="max-w-5xl"
      fullScreen={fullPage}
    >
      <div className={fullPage ? "mx-auto w-full max-w-5xl space-y-5" : "space-y-4"}>
        {fullPage && (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-5 py-6 sm:px-7">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--ink-3)]">Customer service · Ticketing · Live support</div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">How can we help?</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ink-2)]">Submit a support request and our team will follow up through your selected channel. Your request is routed into the iDesk agent workspace.</p>
          </div>
        )}
        {formError && (
          <InlineAlert tone="error" message={formError} onDismiss={() => setFormError(null)} />
        )}
        {/* Channel Selector Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-1">
          {PORTAL_TABS.map((t) => {
            const active = channel === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setChannel(t.id);
                  setLastReceipt(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                <ChannelIcon channel={t.id} colored className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Channel Greeting Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-[var(--ink-2)]">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
              style={{ backgroundColor: activeMeta.bg }}
            >
              <ChannelIcon channel={channel} colored className="h-3.5 w-3.5" />
            </span>
            <span>
              {channel === 'Chat' && (state.channels.chatWidgetGreeting || 'Chat live with our team.')}
              {channel === 'Email' && `Sends directly to ${state.channels.emailSupportAddress}`}
              {channel === 'WhatsApp' && `WhatsApp Business: ${state.channels.whatsappNumber || 'Not configured'}`}
              {channel === 'Messenger' && `Facebook Page: ${state.channels.messengerPageName || 'Not configured'}`}
              {channel === 'Instagram' && `Instagram Direct: ${state.channels.instagramHandle || 'Not configured'}`}
            </span>
          </div>
          {lastReceipt && onOpenInbox && (
            <button
              type="button"
              onClick={() => {
                onOpenInbox(lastReceipt.ticketId);
                onClose();
              }}
              className="inline-flex items-center gap-1 font-semibold text-[var(--ink)] hover:underline"
            >
              View #{lastReceipt.ticketNumber} in Inbox
              <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Live Chat Active Thread View */}
        {channel === 'Chat' && chatSession ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--chart-1)]" />
                  Active Chat Session · <span className="font-mono-num">#{chatSession.ticketNumber}</span>
                </span>
                {chatSession.status && (
                  <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-2)]">
                    {chatSession.status}
                  </span>
                )}
                {chatSession.aiResolved && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{ backgroundColor: 'rgba(5,150,105,0.14)', color: '#059669' }}
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    AI Resolved
                  </span>
                )}
                {!chatSession.aiResolved && chatSession.aiTier && (
                  <span
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: AI_TIER_META[chatSession.aiTier].bg,
                      color: AI_TIER_META[chatSession.aiTier].color,
                    }}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    {AI_TIER_META[chatSession.aiTier].short}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setChatSession(null)}
                className="text-[var(--ink-3)] hover:text-[var(--ink)] hover:underline"
              >
                Start new chat
              </button>
            </div>
            <div className="max-h-64 space-y-2.5 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5">
              {chatSession.messages.map((m) => {
                const isCustomer = m.authorType === 'customer';
                return (
                  <div key={m.id} className={`flex flex-col ${isCustomer ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                        isCustomer
                          ? 'bg-[var(--primary)] text-[var(--primary-fg)]'
                          : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
                      }`}
                    >
                      {m.body}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-[var(--ink-3)]">
                      {m.authorName} · {formatDateTime(m.timestamp)}
                    </span>
                  </div>
                );
              })}
              <div ref={threadEndRef} />
            </div>
            <form onSubmit={handleChatFollowUp} className="flex gap-2">
              <input
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Type a follow-up message..."
                className={fieldClass}
              />
              <LoadingButton type="submit" loading={submitting} loadingText="Sending…" className={btnPrimary}>
                <Send className="h-3.5 w-3.5" />
                Send
              </LoadingButton>
            </form>
            {onOpenInbox && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onOpenInbox(chatSession.ticketId);
                    onClose();
                  }}
                  className={btnSecondary}
                >
                  Open Agent Inbox View
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmitNew} className="space-y-3">
            {lastReceipt && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--green-soft)] px-3 py-2 text-xs font-medium text-[var(--green)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {lastReceipt.created ? 'Created' : 'Threaded into'} Ticket #{lastReceipt.ticketNumber} via{' '}
                    {lastReceipt.channel}.
                  </span>
                  {lastReceipt.aiResolved && (
                    <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--green)]">
                      AI Resolved
                    </span>
                  )}
                  {!lastReceipt.aiResolved && lastReceipt.aiTier && (
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: AI_TIER_META[lastReceipt.aiTier].bg,
                        color: AI_TIER_META[lastReceipt.aiTier].color,
                      }}
                    >
                      {AI_TIER_META[lastReceipt.aiTier].label}
                    </span>
                  )}
                  {lastReceipt.aiPendingApproval && !lastReceipt.aiResolved && (
                    <span className="rounded bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--amber)]">
                      Queued for review
                    </span>
                  )}
                </div>
                {lastReceipt.mergedIntoTicketId && (
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--ink-2)]">
                    <GitMerge className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Matched an existing active case for your account and merged into the same ticket thread.
                    </span>
                  </div>
                )}
                {lastReceipt.aiError && (
                  <div className="rounded-lg border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber)]">
                    AI triage unavailable right now — your request has been queued for our human support team.
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <InputLabel required>Your Name</InputLabel>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Jordan Reyes"
                  className={fieldClass}
                />
              </div>
              {channel === 'WhatsApp' || channel === 'Messenger' || channel === 'Instagram' ? (
                <div>
                  <InputLabel required>
                    {channel === 'WhatsApp'
                      ? 'WhatsApp Phone'
                      : channel === 'Messenger'
                      ? 'Messenger Handle / PSID'
                      : 'Instagram @handle'}
                  </InputLabel>
                  <input
                    required
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder={
                      channel === 'WhatsApp'
                        ? '+1 415 555 0100'
                        : channel === 'Messenger'
                        ? 'm.me/jordanreyes'
                        : '@jordan.reyes'
                    }
                    className={fieldClass}
                  />
                </div>
              ) : (
                <div>
                  <InputLabel required>Email Address</InputLabel>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jordan@company.com"
                    className={fieldClass}
                  />
                </div>
              )}
            </div>

            {channel === 'Email' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <InputLabel required>Subject</InputLabel>
                  <input
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief summary of your inquiry"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <InputLabel>Priority</InputLabel>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TicketPriority)}
                    className={fieldClass}
                  >
                    <option value="Low">Low</option>
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>
            )}

            {(channel === 'Chat' || channel === 'Email') && (
              <div>
                <InputLabel>Department</InputLabel>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className={fieldClass}
                >
                  {state.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <InputLabel required>Message</InputLabel>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  channel === 'Chat'
                    ? 'Ask us anything — an agent will reply right here...'
                    : `Write your ${channel} message to route straight into the unified inbox...`
                }
                className={fieldClass}
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className={btnSecondary}>
                Close
              </button>
              <LoadingButton type="submit" loading={submitting} loadingText="Sending…" className={btnPrimary}>
                {channel === 'Email' ? <Mail className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
                {channel === 'Chat'
                  ? 'Start Live Chat'
                  : channel === 'Email'
                  ? 'Send Email Ticket'
                  : `Send via ${channel}`}
              </LoadingButton>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
