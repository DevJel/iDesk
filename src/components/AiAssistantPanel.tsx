import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Database,
  ExternalLink,
  GitMerge,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AiIssueTier, AiSettings, InternalLogEntry, Ticket, TicketChannel } from '../types';
import {
  AI_TIER_META,
  ALL_CHANNELS,
  DEFAULT_AI_SETTINGS,
  formatDateTime,
  getArticleKbId,
} from '../utils';
import {
  btnPrimary,
  btnSecondary,
  ChannelIcon,
  InlineAlert,
  LoadingButton,
  ToggleSwitch,
} from './ui';

export function AiTierBadge({
  tier,
  aiResolved,
  aiPendingApproval,
  compact = false,
}: {
  tier?: AiIssueTier;
  aiResolved?: boolean;
  aiPendingApproval?: boolean;
  compact?: boolean;
}) {
  if (aiResolved) {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
        style={{ backgroundColor: 'rgba(5,150,105,0.14)', color: '#059669' }}
      >
        <CheckCircle2 className="h-2.5 w-2.5" />
        {compact ? 'AI Solved' : 'AI Resolved'}
      </span>
    );
  }
  if (aiPendingApproval) {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
        style={{ backgroundColor: 'rgba(217,119,6,0.14)', color: '#d97706' }}
      >
        <UserCheck className="h-2.5 w-2.5" />
        {compact ? 'T2 Review' : 'AI Approval Needed'}
      </span>
    );
  }
  if (!tier) return null;
  const meta = AI_TIER_META[tier];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
      style={{ backgroundColor: meta.bg, color: meta.color }}
      title={meta.description}
    >
      <Sparkles className="h-2.5 w-2.5" />
      {compact ? meta.short : meta.label}
    </span>
  );
}

export function AiSettingsPanel() {
  const { state, can, fetchAiStatus, saveAiSettings, runAiVectorize } = useWorkspace();
  const canEdit = can('manageAutomations');

  const [draft, setDraft] = useState<AiSettings>(() => ({
    ...DEFAULT_AI_SETTINGS,
    ...(state.aiSettings || {}),
  }));
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [vectorCounts, setVectorCounts] = useState<{
    kbVectors: number;
    ticketVectors: number;
    totalVectors: number;
  }>({ kbVectors: 0, ticketVectors: 0, totalVectors: 0 });
  const [saving, setSaving] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadStatus = async () => {
    const info = await fetchAiStatus();
    if (!info) return;
    setDraft({ ...DEFAULT_AI_SETTINGS, ...info.settings });
    setApiKeyConfigured(info.apiKeyConfigured);
    setVectorCounts({
      kbVectors: info.kbVectors,
      ticketVectors: info.ticketVectors,
      totalVectors: info.totalVectors,
    });
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const toggleChannel = (channel: TicketChannel) => {
    setDraft((prev) => {
      const exists = prev.enabledChannels.includes(channel);
      return {
        ...prev,
        enabledChannels: exists
          ? prev.enabledChannels.filter((c) => c !== channel)
          : [...prev.enabledChannels, channel],
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await saveAiSettings(draft);
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not save AI settings');
    } else {
      setStatusMsg('AI automation policy updated.');
    }
  };

  const handleVectorize = async () => {
    setIndexing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await runAiVectorize();
    setIndexing(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Vector indexing failed');
      return;
    }
    setVectorCounts({
      kbVectors: res.kbCount || 0,
      ticketVectors: res.ticketCount || 0,
      totalVectors: res.totalVectors || 0,
    });
    if (res.lastVectorizedAt) {
      setDraft((prev) => ({ ...prev, lastVectorizedAt: res.lastVectorizedAt }));
    }
    setStatusMsg(
      `Vector index rebuilt: ${res.kbCount || 0} KB articles and ${res.ticketCount || 0} tickets.`
    );
  };

  const isAiOn = draft.enabled && draft.mode === 'ai_powered';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--ink)]">
            <Bot className="h-5 w-5 text-[var(--primary)]" />
            AI Automation, Tiers & Vector Search
          </h2>
          <p className="text-xs text-[var(--ink-3)]">
            Switch between Manual and AI-Powered support, configure Tier 1/2/3 handling, and manage vectorized KB & case matching.
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold"
          style={{
            borderColor: isAiOn ? 'rgba(5,150,105,0.35)' : 'var(--line)',
            backgroundColor: isAiOn ? 'rgba(5,150,105,0.1)' : 'var(--surface-2)',
            color: isAiOn ? '#059669' : 'var(--ink-2)',
          }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: isAiOn ? '#059669' : 'var(--ink-3)' }}
          />
          {isAiOn ? 'AI-Powered Active' : 'Manual Mode'}
        </span>
      </div>

      {apiKeyConfigured === false && (
        <InlineAlert
          tone="warning"
          title="Server AI key not configured"
          message="Add GEMINI_API_KEY in Settings → Secrets to run live Gemini triage, KB recommendations, and vector embeddings. Until configured, tickets safely remain in manual handling."
        />
      )}
      {errorMsg && (
        <InlineAlert tone="error" title="AI Automation Error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
      )}
      {statusMsg && (
        <InlineAlert tone="success" title="Saved" message={statusMsg} onDismiss={() => setStatusMsg(null)} />
      )}

      {/* Master Switch & Mode Selector */}
      <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="flex items-center justify-between gap-4 p-4">
          <div>
            <div className="text-sm font-semibold text-[var(--ink)]">Enable AI Automation</div>
            <div className="text-xs text-[var(--ink-3)]">
              Turn off at any time to keep 100% of incoming conversations purely manual.
            </div>
          </div>
          <ToggleSwitch
            label="Enable AI Automation"
            checked={draft.enabled}
            onChange={(checked) =>
              setDraft((prev) => ({
                ...prev,
                enabled: checked,
                mode: checked ? prev.mode : 'manual',
              }))
            }
          />
        </div>

        <div className="p-4">
          <div className="mb-2 text-xs font-semibold text-[var(--ink)]">Operating Mode</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setDraft((prev) => ({ ...prev, mode: 'manual', enabled: false }))}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                !draft.enabled || draft.mode === 'manual'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50'
                  : 'border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <div className="text-xs font-bold text-[var(--ink)]">Manual Handling</div>
              <p className="mt-1 text-[11px] text-[var(--ink-3)]">
                Agents triage, reply, and merge tickets manually. AI runs only when an agent explicitly clicks Analyze.
              </p>
            </button>
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setDraft((prev) => ({ ...prev, mode: 'ai_powered', enabled: true }))}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                draft.enabled && draft.mode === 'ai_powered'
                  ? 'border-[var(--primary)] bg-[var(--primary-soft)]/50'
                  : 'border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" />
                AI-Powered Automation
              </div>
              <p className="mt-1 text-[11px] text-[var(--ink-3)]">
                Automatically vectorizes, deduplicates, categorizes into Tier 1/2/3, and drafts or resolves from the KB.
              </p>
            </button>
          </div>
        </div>

        {/* Channel Coverage */}
        <div className="p-4">
          <div className="mb-1 text-xs font-semibold text-[var(--ink)]">Active Channels</div>
          <p className="mb-3 text-[11px] text-[var(--ink-3)]">
            Choose which inbound support channels participate in AI triage & KB recommendations.
          </p>
          <div className="flex flex-wrap gap-2">
            {ALL_CHANNELS.map((ch) => {
              const active = draft.enabledChannels.includes(ch);
              return (
                <button
                  key={ch}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => toggleChannel(ch)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                      : 'border-[var(--line)] bg-[var(--bg)] text-[var(--ink-3)] hover:text-[var(--ink)]'
                  }`}
                >
                  <ChannelIcon channel={ch} colored={active} className="h-3.5 w-3.5" />
                  {ch}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tier 1 / Tier 2 / Tier 3 Rules */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <AiTierBadge tier="Tier 1" compact />
            <ToggleSwitch
              label="Auto-resolve Tier 1"
              checked={draft.autoResolveTier1}
              onChange={(checked) => setDraft((prev) => ({ ...prev, autoResolveTier1: checked }))}
            />
          </div>
          <div className="mt-2.5 text-xs font-bold text-[var(--ink)]">Purely AI Resolvable</div>
          <p className="mt-1 text-[11px] text-[var(--ink-3)]">
            Routine issues grounded in published KB articles. Sends the AI response and marks the ticket AI Resolved.
          </p>
          <div className="mt-3">
            <div className="flex justify-between text-[11px]">
              <span className="text-[var(--ink-2)]">Min Confidence</span>
              <span className="font-mono-num font-semibold text-[var(--ink)]">
                {Math.round(draft.minConfidenceTier1 * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={99}
              step={1}
              disabled={!canEdit}
              value={Math.round(draft.minConfidenceTier1 * 100)}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  minConfidenceTier1: Number(e.target.value) / 100,
                }))
              }
              className="mt-1 w-full accent-[var(--primary)]"
            />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <AiTierBadge tier="Tier 2" compact />
            <ToggleSwitch
              label="Tier 2 approval queue"
              checked={draft.autoCreateTier2Ticket}
              onChange={(checked) =>
                setDraft((prev) => ({ ...prev, autoCreateTier2Ticket: checked }))
              }
            />
          </div>
          <div className="mt-2.5 text-xs font-bold text-[var(--ink)]">Human Approval & Auto Ticket</div>
          <p className="mt-1 text-[11px] text-[var(--ink-3)]">
            Creates/retains a ticket, attaches the KB-grounded draft reply, and waits for an agent to Approve & Send or Reject.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <AiTierBadge tier="Tier 3" compact />
            <span className="text-[10px] font-semibold text-[var(--ink-3)]">Always On</span>
          </div>
          <div className="mt-2.5 text-xs font-bold text-[var(--ink)]">Purely Human Handling</div>
          <p className="mt-1 text-[11px] text-[var(--ink-3)]">
            Outages, billing disputes, security incidents, legal/VIP escalations, and complex bugs bypass AI auto-reply completely.
          </p>
        </div>
      </div>

      {/* Vector Index & Auto-Merge */}
      <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
              <GitMerge className="h-4 w-4 text-[var(--primary)]" />
              Vector Auto-Merge (Same Customer & Issue)
            </div>
            <div className="text-xs text-[var(--ink-3)]">
              Compares incoming messages against the same customer’s open tickets using vector similarity and merges duplicates automatically.
            </div>
          </div>
          <ToggleSwitch
            label="Enable auto-merge"
            checked={draft.autoMergeEnabled}
            onChange={(checked) => setDraft((prev) => ({ ...prev, autoMergeEnabled: checked }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
          <div>
            <div className="flex justify-between text-xs">
              <span className="font-medium text-[var(--ink-2)]">Auto-Merge Similarity Threshold</span>
              <span className="font-mono-num font-bold text-[var(--ink)]">
                {Math.round(draft.mergeSimilarityThreshold * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={65}
              max={98}
              step={1}
              disabled={!canEdit}
              value={Math.round(draft.mergeSimilarityThreshold * 100)}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  mergeSimilarityThreshold: Number(e.target.value) / 100,
                }))
              }
              className="mt-2 w-full accent-[var(--primary)]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <Database className="h-3.5 w-3.5 text-[var(--primary)]" />
                Vector Index
              </div>
              <div className="mt-0.5 font-mono-num text-[11px] text-[var(--ink-3)]">
                {vectorCounts.kbVectors} KB · {vectorCounts.ticketVectors} Tickets
                {draft.lastVectorizedAt ? ` · ${formatDateTime(draft.lastVectorizedAt)}` : ' · Not indexed'}
              </div>
            </div>
            <LoadingButton
              type="button"
              loading={indexing}
              loadingText="Indexing…"
              disabled={!canEdit}
              onClick={() => void handleVectorize()}
              className={btnSecondary}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rebuild Index
            </LoadingButton>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[11px] text-[var(--ink-3)]">
          {canEdit
            ? 'Changes apply immediately to inbound Chat, Email, WhatsApp, Messenger, Instagram, and Web tickets.'
            : 'Read-only: your role requires Workflow Rules permission to modify AI settings.'}
        </span>
        <LoadingButton
          type="button"
          loading={saving}
          loadingText="Saving…"
          disabled={!canEdit}
          onClick={() => void handleSave()}
          className={btnPrimary}
        >
          Save AI Settings
        </LoadingButton>
      </div>
    </div>
  );
}

export function TicketAiTriageCard({
  ticket,
  onInsertReply,
}: {
  ticket: Ticket;
  onInsertReply: (text: string) => void;
}) {
  const {
    state,
    can,
    openTicket,
    setActiveModule,
    analyzeTicketWithAi,
    approveAiDraft,
    rejectAiDraft,
    autoResolveTicketWithAi,
    findSimilarTickets,
    aiMergeTickets,
    confirm,
  } = useWorkspace();

  const [analyzing, setAnalyzing] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [mergingId, setMergingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editableDraft, setEditableDraft] = useState(ticket.aiRecommendedResponse || '');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [similarMatches, setSimilarMatches] = useState<
    Array<{
      ticketId: string;
      ticketNumber: number;
      subject: string;
      status: string;
      channel: TicketChannel;
      customerId: string;
      score: number;
      aiTier?: AiIssueTier;
      aiResolved?: boolean;
    }>
  >([]);

  useEffect(() => {
    setEditableDraft(ticket.aiRecommendedResponse || '');
    setShowRejectInput(false);
    setRejectReason('');
  }, [ticket.id, ticket.aiRecommendedResponse]);

  useEffect(() => {
    setErrorMsg(null);
    let active = true;
    void (async () => {
      if (ticket.aiSimilarTicketIds?.length || (state.vectorIndex?.length || 0) > 0) {
        const res = await findSimilarTickets(ticket.id);
        if (active && res.ok) setSimilarMatches(res.matches.slice(0, 4));
      } else if (active) {
        setSimilarMatches([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [ticket.id, ticket.aiLastAnalyzedAt, state.vectorIndex?.length]);

  const matchedArticles = state.articles.filter((a) =>
    (ticket.aiMatchedArticleIds || []).includes(a.id)
  );

  const handleAnalyze = async () => {
    setAnalyzing(true);
    setErrorMsg(null);
    const res = await analyzeTicketWithAi(ticket.id, { applyAutomation: false });
    setAnalyzing(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'AI analysis failed');
      return;
    }
    if (res.similarTickets?.length) {
      setSimilarMatches(
        res.similarTickets.slice(0, 4).map((s) => ({
          ticketId: s.ticket.id,
          ticketNumber: s.ticket.ticketNumber,
          subject: s.ticket.subject,
          status: s.ticket.status,
          channel: s.ticket.channel,
          customerId: s.ticket.customerId,
          score: s.score,
          aiTier: s.ticket.aiTier,
          aiResolved: s.ticket.aiResolved,
        }))
      );
    }
  };

  const handleApprove = async (resolveNow = false) => {
    const draftText = editableDraft.trim() || ticket.aiRecommendedResponse || '';
    if (!draftText) return;
    const ok = await confirm({
      title: resolveNow
        ? `Approve, send & resolve #${ticket.ticketNumber}?`
        : `Approve & send AI reply on #${ticket.ticketNumber}?`,
      description: resolveNow
        ? 'The edited KB-grounded reply will be sent to the customer and the ticket will be marked Resolved.'
        : 'The edited KB-grounded reply will be sent to the customer through the active channel.',
      confirmLabel: resolveNow ? 'Yes, Send & Resolve' : 'Yes, Approve & Send',
      cancelLabel: 'No',
      tone: 'primary',
    });
    if (!ok) return;
    setApproving(true);
    setErrorMsg(null);
    const res = await approveAiDraft(ticket.id, draftText, resolveNow ? 'Resolved' : undefined);
    setApproving(false);
    if (!res.ok) setErrorMsg(res.error || 'Could not approve draft');
  };

  const handleReject = async () => {
    const ok = await confirm({
      title: `Reject AI draft & escalate #${ticket.ticketNumber} to Tier 3?`,
      description: 'This clears the pending AI draft and hands the ticket off for purely human handling.',
      confirmLabel: 'Yes, Hand Off',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!ok) return;
    setRejecting(true);
    setErrorMsg(null);
    const res = await rejectAiDraft(
      ticket.id,
      rejectReason.trim() || 'Rejected by agent; requires purely human handling.'
    );
    setRejecting(false);
    setShowRejectInput(false);
    setRejectReason('');
    if (!res.ok) setErrorMsg(res.error || 'Could not reject draft');
  };

  const handleAutoResolve = async () => {
    const draftText = editableDraft.trim() || ticket.aiRecommendedResponse || '';
    if (!draftText) return;
    const ok = await confirm({
      title: `Auto-resolve #${ticket.ticketNumber} with AI?`,
      description: 'The KB-grounded AI reply will be sent and this ticket will be marked Resolved (AI Resolved).',
      confirmLabel: 'Send & AI Resolve',
      tone: 'primary',
    });
    if (!ok) return;
    setResolving(true);
    setErrorMsg(null);
    const res = await autoResolveTicketWithAi(ticket.id, draftText);
    setResolving(false);
    if (!res.ok) setErrorMsg(res.error || 'Auto-resolve failed');
  };

  const handleMerge = async (matchId: string, matchNumber: number, score: number) => {
    const ok = await confirm({
      title: `Merge #${ticket.ticketNumber} into #${matchNumber}?`,
      description: `Detected ${Math.round(score * 100)}% vector similarity. Messages and internal logs will be combined into #${matchNumber}.`,
      confirmLabel: 'Merge Cases',
      tone: 'primary',
    });
    if (!ok) return;
    setMergingId(matchId);
    const res = await aiMergeTickets(
      matchId,
      [ticket.id],
      `Vector match merge (${Math.round(score * 100)}% similarity)`
    );
    setMergingId(null);
    if (!res.ok) setErrorMsg(res.error || 'Merge failed');
  };

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--primary)]" />
          <span className="text-xs font-bold text-[var(--ink)]">AI Triage & KB Assistant</span>
          <AiTierBadge
            tier={ticket.aiTier}
            aiResolved={ticket.aiResolved}
            aiPendingApproval={ticket.aiPendingApproval}
            compact
          />
          {typeof ticket.aiConfidence === 'number' && (
            <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-3)]">
              {Math.round(ticket.aiConfidence * 100)}% conf.
            </span>
          )}
        </div>
        <LoadingButton
          type="button"
          loading={analyzing}
          loadingText="Analyzing…"
          onClick={() => void handleAnalyze()}
          className={`${btnSecondary} h-7 px-2.5 text-[11px]`}
        >
          <Bot className="h-3 w-3" />
          {ticket.aiLastAnalyzedAt ? 'Re-Analyze' : 'Run AI Triage'}
        </LoadingButton>
      </div>

      {errorMsg && (
        <div className="mt-2.5">
          <InlineAlert tone="error" title="AI Error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
        </div>
      )}

      {ticket.aiSummary && (
        <div className="mt-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-xs">
          <div className="font-semibold text-[var(--ink)]">{ticket.aiSummary}</div>
          {ticket.aiReasoning && (
            <p className="mt-1 text-[11px] text-[var(--ink-3)]">{ticket.aiReasoning}</p>
          )}
        </div>
      )}

      {matchedArticles.length > 0 && (
        <div className="mt-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ink-2)]">
            <BookOpen className="h-3.5 w-3.5 text-[var(--ink-3)]" />
            Related Knowledge Base Articles
          </div>
          <div className="flex flex-wrap gap-1.5">
            {matchedArticles.map((art) => {
              const artIdx = state.articles.findIndex((x) => x.id === art.id);
              const kbId = getArticleKbId(art, artIdx);
              return (
                <button
                  key={art.id}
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
                  className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-left text-[11px] text-[var(--ink-2)] transition-colors hover:border-[var(--primary)] hover:text-[var(--ink)]"
                >
                  <span className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--ink)]">
                    {kbId}
                  </span>
                  <span className="truncate font-medium">{art.title}</span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {ticket.aiRecommendedResponse && (
        <div className="mt-3 rounded-lg border border-[var(--primary)]/25 bg-[var(--primary-soft)]/35 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--primary-ink)]">
            <span>Recommended KB-Grounded Response {ticket.aiPendingApproval ? '(Editable before sending)' : ''}</span>
            <button
              type="button"
              onClick={() => onInsertReply(editableDraft || ticket.aiRecommendedResponse || '')}
              className="text-[11px] font-semibold underline hover:opacity-80"
            >
              Insert into Composer
            </button>
          </div>
          {can('replyTickets') && (ticket.aiPendingApproval || (!ticket.aiResolved && ticket.aiTier === 'Tier 1')) ? (
            <textarea
              rows={4}
              value={editableDraft}
              onChange={(e) => setEditableDraft(e.target.value)}
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 text-xs leading-relaxed text-[var(--ink)] focus:border-[var(--primary)] focus:outline-none"
            />
          ) : (
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink)]">
              {ticket.aiRecommendedResponse}
            </p>
          )}
          {can('replyTickets') && (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {ticket.aiPendingApproval && (
                  <>
                    <LoadingButton
                      type="button"
                      loading={approving}
                      loadingText="Sending…"
                      disabled={!editableDraft.trim()}
                      onClick={() => void handleApprove(false)}
                      className={`${btnPrimary} h-7 px-2.5 text-[11px]`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Approve & Send
                    </LoadingButton>
                    <LoadingButton
                      type="button"
                      loading={approving}
                      loadingText="Resolving…"
                      disabled={!editableDraft.trim()}
                      onClick={() => void handleApprove(true)}
                      className={`${btnSecondary} h-7 px-2.5 text-[11px]`}
                    >
                      Approve & Resolve
                    </LoadingButton>
                    <button
                      type="button"
                      onClick={() => setShowRejectInput((v) => !v)}
                      className={`${btnSecondary} h-7 px-2.5 text-[11px]`}
                    >
                      <XCircle className="h-3 w-3" />
                      Reject → Tier 3
                    </button>
                  </>
                )}
                {!ticket.aiResolved && ticket.status !== 'Resolved' && ticket.aiTier === 'Tier 1' && (
                  <LoadingButton
                    type="button"
                    loading={resolving}
                    loadingText="Resolving…"
                    disabled={!editableDraft.trim()}
                    onClick={() => void handleAutoResolve()}
                    className={`${btnPrimary} h-7 px-2.5 text-[11px]`}
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    AI Auto-Resolve
                  </LoadingButton>
                )}
              </div>
              {showRejectInput && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2">
                  <input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason for rejecting AI draft (recorded in Internal Logs)..."
                    className="min-w-[180px] flex-1 rounded border border-[var(--line)] bg-transparent px-2 py-1 text-[11px] focus:border-[var(--primary)] focus:outline-none"
                  />
                  <LoadingButton
                    type="button"
                    loading={rejecting}
                    loadingText="Updating…"
                    onClick={() => void handleReject()}
                    className="inline-flex h-7 items-center gap-1 rounded bg-red-600 px-2.5 text-[11px] font-semibold text-white hover:opacity-90"
                  >
                    Confirm Handoff
                  </LoadingButton>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {ticket.aiTier === 'Tier 3' && !ticket.aiRecommendedResponse && (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-[11px] text-red-600 dark:text-red-400">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
          Tier 3 issue — assigned for purely human specialist handling.
        </div>
      )}

      {similarMatches.length > 0 && (
        <div className="mt-3 border-t border-[var(--line)] pt-3">
          <div className="mb-1.5 text-[11px] font-semibold text-[var(--ink-2)]">
            Vector-Matched History & Similar Cases
          </div>
          <div className="space-y-1.5">
            {similarMatches.map((m) => {
              const sameCust = m.customerId === ticket.customerId;
              return (
                <div
                  key={m.ticketId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => openTicket(m.ticketId)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-[var(--primary)]"
                  >
                    <ChannelIcon channel={m.channel} colored className="h-3 w-3 shrink-0" />
                    <span className="shrink-0 font-mono-num text-[11px] font-semibold text-[var(--ink-3)]">
                      #{m.ticketNumber}
                    </span>
                    <span className="truncate text-[11px] font-medium text-[var(--ink)]">
                      {m.subject}
                    </span>
                    {sameCust && (
                      <span className="shrink-0 rounded bg-[var(--primary-soft)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--primary-ink)]">
                        Same Customer
                      </span>
                    )}
                    <span className="shrink-0 font-mono-num text-[10px] text-[var(--ink-3)]">
                      {Math.round(m.score * 100)}%
                    </span>
                  </button>
                  {can('mergeTickets') && m.status !== 'Closed' && (
                    <LoadingButton
                      type="button"
                      loading={mergingId === m.ticketId}
                      loadingText="…"
                      onClick={() => void handleMerge(m.ticketId, m.ticketNumber, m.score)}
                      className="inline-flex h-6 items-center gap-1 rounded border border-[var(--line)] bg-[var(--surface)] px-2 text-[10px] font-semibold text-[var(--ink-2)] hover:border-[var(--primary)] hover:text-[var(--ink)]"
                    >
                      <GitMerge className="h-2.5 w-2.5" />
                      Merge
                    </LoadingButton>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function TicketInternalLogsPanel({ ticket }: { ticket: Ticket }) {
  const { state } = useWorkspace();
  const ticketLogs: InternalLogEntry[] = [
    ...(ticket.internalLogs || []),
    ...(state.internalLogs || []).filter(
      (l) => l.ticketId === ticket.id && !(ticket.internalLogs || []).some((e) => e.id === l.id)
    ),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const owner = state.agents.find((a) => a.id === ticket.assigneeId);

  const handlersMap = new Map<string, { name: string; type: InternalLogEntry['actorType']; count: number }>();
  for (const log of ticketLogs) {
    const key = `${log.actorType}:${log.actorName}`;
    const prev = handlersMap.get(key);
    if (prev) prev.count += 1;
    else handlersMap.set(key, { name: log.actorName, type: log.actorType, count: 1 });
  }
  const handlers = Array.from(handlersMap.values()).sort((a, b) => b.count - a.count);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:grid-cols-4">
        <div>
          <div className="text-[10px] font-semibold text-[var(--ink-3)]">Current Owner</div>
          <div className="mt-0.5 truncate text-xs font-bold text-[var(--ink)]">
            {ticket.aiResolved && !owner ? 'iDesk AI Assistant' : owner?.name || 'Unassigned'}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-[var(--ink-3)]">Issue Tier</div>
          <div className="mt-0.5">
            {ticket.aiTier ? (
              <AiTierBadge tier={ticket.aiTier} aiResolved={ticket.aiResolved} compact />
            ) : (
              <span className="text-xs font-medium text-[var(--ink-3)]">Untriaged</span>
            )}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-[var(--ink-3)]">Handling Status</div>
          <div className="mt-0.5 text-xs font-semibold capitalize text-[var(--ink)]">
            {(ticket.aiStatus || 'manual').replace(/_/g, ' ')}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold text-[var(--ink-3)]">Top Vector Match</div>
          <div className="mt-0.5 font-mono-num text-xs font-semibold text-[var(--ink)]">
            {typeof ticket.aiSimilarityScore === 'number' && ticket.aiSimilarityScore > 0
              ? `${Math.round(ticket.aiSimilarityScore * 100)}%`
              : '—'}
          </div>
        </div>
      </div>

      {handlers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-xs">
          <span className="text-[11px] font-semibold text-[var(--ink-3)]">Handled By:</span>
          {handlers.map((h) => (
            <span
              key={`${h.type}:${h.name}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink)]"
            >
              <span>{h.name}</span>
              <span className="font-mono-num text-[10px] text-[var(--ink-3)]">×{h.count}</span>
            </span>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--ink)]">
            <ScrollText className="h-3.5 w-3.5 text-[var(--primary)]" />
            Internal Handling & AI Decision Logs ({ticketLogs.length})
          </div>
          <span className="text-[10px] text-[var(--ink-3)]">Internal only · Hidden from customer</span>
        </div>

        {ticketLogs.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-[var(--ink-3)]">
            No internal AI or handling logs recorded yet. Run AI Triage or process this ticket via AI-Powered mode to populate detailed logs.
          </div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {ticketLogs.map((log) => {
              const badgeColor =
                log.actorType === 'ai'
                  ? { bg: 'rgba(124,58,237,0.12)', fg: '#7c3aed', label: 'AI' }
                  : log.actorType === 'agent'
                  ? { bg: 'rgba(37,99,235,0.12)', fg: '#2563eb', label: 'Agent' }
                  : { bg: 'var(--surface-2)', fg: 'var(--ink-2)', label: 'System' };
              return (
                <div key={log.id} className="space-y-1 px-4 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                        style={{ backgroundColor: badgeColor.bg, color: badgeColor.fg }}
                      >
                        {badgeColor.label}
                      </span>
                      <span className="font-semibold text-[var(--ink)]">{log.actorName}</span>
                      <span className="text-[var(--ink-2)]">— {log.action}</span>
                      {log.tier && <AiTierBadge tier={log.tier} compact />}
                      {typeof log.confidence === 'number' && (
                        <span className="font-mono-num text-[10px] text-[var(--ink-3)]">
                          {Math.round(log.confidence * 100)}% conf.
                        </span>
                      )}
                      {typeof log.similarityScore === 'number' && log.similarityScore > 0 && (
                        <span className="font-mono-num text-[10px] text-[var(--ink-3)]">
                          {Math.round(log.similarityScore * 100)}% sim.
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono-num text-[10px] text-[var(--ink-3)]">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--ink-3)]">{log.details}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
