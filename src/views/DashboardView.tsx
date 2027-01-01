import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  GitMerge,
  Inbox,
  MessageSquare,
  Settings2,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  AI_TIER_META,
  ALL_CHANNELS,
  CHANNEL_META,
  formatDurationMins,
  formatRelativeTime,
  getSlaInfo,
} from '../utils';
import { Avatar, btnPrimary, btnSecondary, ChannelIcon, PriorityLabel, StatusIndicator } from '../components/ui';

export function DashboardView({
  onOpenPortal,
}: {
  onOpenPortal?: (channel?: 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram') => void;
}) {
  const { state, openTicket, setActiveModule, resolveApproval } = useWorkspace();

  const metrics = useMemo(() => {
    const active = state.tickets.filter((t) => !t.deleted && !t.spam);
    const open = active.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed');
    const unassigned = open.filter((t) => !t.assigneeId);
    const overdue = open.filter((t) => getSlaInfo(t).state === 'breached');
    const resolved = active.filter((t) => t.status === 'Resolved' || t.status === 'Closed');
    const slaMet = active.filter((t) => {
      const info = getSlaInfo(t);
      return info.state === 'met' || info.state === 'ok';
    });
    const csatRatings = active.filter((t) => typeof t.satisfaction === 'number');
    const avgCsat = csatRatings.length
      ? (
          csatRatings.reduce((acc, t) => acc + (t.satisfaction || 0), 0) / csatRatings.length
        ).toFixed(1)
      : '4.9';
    const slaPct = active.length ? Math.round((slaMet.length / active.length) * 100) : 100;
    const totalLoggedMins = active.reduce(
      (sum, t) => sum + t.timeEntries.reduce((s, e) => s + e.minutes, 0),
      0
    );

    const byChannel = ALL_CHANNELS.map((channel) => ({
      name: CHANNEL_META[channel].short,
      fullName: CHANNEL_META[channel].label,
      color: CHANNEL_META[channel].color,
      count: active.filter((t) => t.channel === channel).length,
    }));

    const trend = [
      { day: 'Mon', created: 14, resolved: 12 },
      { day: 'Tue', created: 19, resolved: 17 },
      { day: 'Wed', created: 16, resolved: 18 },
      { day: 'Thu', created: 22, resolved: 19 },
      { day: 'Fri', created: 18, resolved: 21 },
      { day: 'Sat', created: 9, resolved: 10 },
      { day: 'Sun', created: open.length + 4, resolved: resolved.length + 6 },
    ];

    const pendingApprovals = active.flatMap((t) =>
      t.approvals
        .filter((ap) => ap.status === 'Pending')
        .map((ap) => ({ ticket: t, approval: ap }))
    );

    const urgentWatch = open
      .sort((a, b) => getSlaInfo(a).minsRemaining - getSlaInfo(b).minsRemaining)
      .slice(0, 5);

    const agentLoad = state.agents.map((ag) => {
      const assigned = open.filter((t) => t.assigneeId === ag.id).length;
      const done = resolved.filter((t) => t.assigneeId === ag.id).length;
      const mins = active.reduce(
        (sum, t) =>
          sum +
          t.timeEntries.filter((e) => e.agentId === ag.id).reduce((s, e) => s + e.minutes, 0),
        0
      );
      return { agent: ag, assigned, done, mins };
    });

    const aiResolved = active.filter((t) => t.aiResolved).length;
    const aiPendingApproval = active.filter((t) => t.aiPendingApproval && !t.aiResolved).length;
    const tier1 = active.filter((t) => t.aiTier === 'Tier 1').length;
    const tier2 = active.filter((t) => t.aiTier === 'Tier 2').length;
    const tier3 = active.filter((t) => t.aiTier === 'Tier 3').length;
    const mergedCases = state.tickets.filter((t) => Boolean(t.mergedIntoId)).length;

    return {
      total: active.length,
      open: open.length,
      unassigned: unassigned.length,
      overdue: overdue.length,
      resolved: resolved.length,
      slaPct,
      avgCsat,
      totalLoggedMins,
      byChannel,
      trend,
      pendingApprovals,
      urgentWatch,
      agentLoad,
      aiResolved,
      aiPendingApproval,
      tier1,
      tier2,
      tier3,
      mergedCases,
    };
  }, [state.tickets, state.agents]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-4 sm:p-6">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
            Support Overview
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-3)]">
            Live queue status, SLA commitments, and team workload across{' '}
            {state.departments.length} departments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenPortal && (
            <button
              type="button"
              onClick={() => onOpenPortal('Chat')}
              className={btnSecondary}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Public Chat Portal
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveModule('inbox')}
            className={btnSecondary}
          >
            Live Chat Inbox
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('tickets')}
            className={btnPrimary}
          >
            Open Ticket Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Strip — balanced 2 cols mobile, 3 tablet, 5 desktop */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-3)]">
            <span>Open Tickets</span>
            <Inbox className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--ink)]">
            {metrics.open}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-3)]">
            {metrics.unassigned} unassigned
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-3)]">
            <span>Overdue SLA</span>
            <AlertTriangle className="h-4 w-4 text-[var(--red)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--red)]">
            {metrics.overdue}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-3)]">Needs immediate response</div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-3)]">
            <span>SLA Compliance</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--green)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--ink)]">
            {metrics.slaPct}%
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-3)]">
            {metrics.resolved} resolved tickets
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-3)]">
            <span>Avg CSAT</span>
            <Star className="h-4 w-4 text-[var(--amber)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--ink)]">
            {metrics.avgCsat}
            <span className="ml-1 text-xs font-normal text-[var(--ink-3)]">/ 5.0</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-3)]">Verified customer surveys</div>
        </div>

        <div className="col-span-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-3)]">
            <span>Time Logged</span>
            <Clock className="h-4 w-4 text-[var(--blue)]" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--ink)]">
            {formatDurationMins(metrics.totalLoggedMins)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-3)]">Tracked across active tickets</div>
        </div>
      </div>

      {/* AI Resolution & Tier Summary */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[var(--ink)]">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--ink)]">
                  AI Resolution & Tier Summary
                </h3>
                <span
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  style={
                    state.aiSettings?.enabled && state.aiSettings?.mode === 'ai_powered'
                      ? { backgroundColor: 'rgba(5,150,105,0.14)', color: '#059669' }
                      : { backgroundColor: 'rgba(100,116,139,0.14)', color: '#64748b' }
                  }
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  {state.aiSettings?.enabled && state.aiSettings?.mode === 'ai_powered'
                    ? 'AI-Powered'
                    : 'Manual Mode'}
                </span>
              </div>
              <p className="text-xs text-[var(--ink-3)]">
                Live KB-grounded triage, Tier 1 auto-resolution, human approval queue, and vector auto-merge.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveModule('tickets')}
              className={btnSecondary}
            >
              Review Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveModule('settings')}
              className={btnSecondary}
            >
              <Settings2 className="h-3.5 w-3.5" />
              AI Settings
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)]">
              <CheckCircle2 className="h-3.5 w-3.5" style={{ color: '#059669' }} />
              AI Resolved
            </div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {metrics.aiResolved}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)]">
              <UserCheck className="h-3.5 w-3.5" style={{ color: '#d97706' }} />
              Approval Needed
            </div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {metrics.aiPendingApproval}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div className="text-[11px] font-medium" style={{ color: AI_TIER_META['Tier 1'].color }}>
              {AI_TIER_META['Tier 1'].label}
            </div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {metrics.tier1}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div className="text-[11px] font-medium" style={{ color: AI_TIER_META['Tier 2'].color }}>
              {AI_TIER_META['Tier 2'].label}
            </div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {metrics.tier2}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div className="text-[11px] font-medium" style={{ color: AI_TIER_META['Tier 3'].color }}>
              {AI_TIER_META['Tier 3'].label}
            </div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {metrics.tier3}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)]">
              <GitMerge className="h-3.5 w-3.5 text-[var(--ink-2)]" />
              Merged Cases
            </div>
            <div className="mt-1 font-mono-num text-lg font-bold text-[var(--ink)]">
              {metrics.mergedCases}
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">Ticket Volume Trend</h3>
              <p className="text-xs text-[var(--ink-3)]">Incoming vs. resolved tickets (7 days)</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-[var(--ink-2)]">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />
                Created
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--chart-2)]" />
                Resolved
              </span>
            </div>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.trend} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradCreated" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="gradResolved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="day"
                  tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    fontSize: 12,
                    color: 'var(--ink)',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="created"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill="url(#gradCreated)"
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  fill="url(#gradResolved)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[var(--ink)]">By Channel</h3>
            <p className="text-xs text-[var(--ink-3)]">Active ticket distribution</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.byChannel}
                margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    fontSize: 12,
                    color: 'var(--ink)',
                  }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={32}>
                  {metrics.byChannel.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: SLA Watchlist + Agent Load & Approvals */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] lg:col-span-2">
          <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ink)]">SLA Watchlist</h3>
              <p className="text-xs text-[var(--ink-3)]">Open tickets ordered by nearest deadline</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveModule('tickets')}
              className="text-xs font-medium text-[var(--primary)] hover:underline"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {metrics.urgentWatch.map((ticket) => {
              const customer = state.customers.find((c) => c.id === ticket.customerId);
              const sla = getSlaInfo(ticket);
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => openTicket(ticket.id)}
                  className="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 font-mono-num text-xs text-[var(--ink-3)]">
                        #{ticket.ticketNumber}
                      </span>
                      <span className="truncate text-sm font-medium text-[var(--ink)]">
                        {ticket.subject}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-3)]">
                      <ChannelIcon channel={ticket.channel} className="h-3 w-3 shrink-0" />
                      <span>{customer?.name || 'Unknown'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Updated {formatRelativeTime(ticket.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:gap-3">
                    <PriorityLabel priority={ticket.priority} />
                    <StatusIndicator status={ticket.status} />
                    <span
                      className={`font-mono-num text-xs font-medium sm:w-28 sm:text-right ${
                        sla.state === 'breached'
                          ? 'text-[var(--red)]'
                          : sla.state === 'warning'
                          ? 'text-[var(--amber)]'
                          : 'text-[var(--ink-2)]'
                      }`}
                    >
                      {sla.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          {metrics.pendingApprovals.length > 0 && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
              <div className="border-b border-[var(--line)] px-5 py-3.5">
                <h3 className="text-sm font-semibold text-[var(--ink)]">Pending Approvals</h3>
              </div>
              <div className="divide-y divide-[var(--line)]">
                {metrics.pendingApprovals.map(({ ticket, approval }) => (
                  <div key={approval.id} className="p-4">
                    <button
                      type="button"
                      onClick={() => openTicket(ticket.id)}
                      className="text-left text-xs font-semibold text-[var(--ink)] hover:text-[var(--primary)]"
                    >
                      #{ticket.ticketNumber} · {approval.subject}
                    </button>
                    <p className="mt-1 text-xs text-[var(--ink-3)]">
                      Requested by {approval.requestedBy} — {approval.reason}
                    </p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => resolveApproval(ticket.id, approval.id, 'Approved')}
                        className="rounded-md bg-[var(--green-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--green)] hover:opacity-90"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveApproval(ticket.id, approval.id, 'Rejected')}
                        className="rounded-md bg-[var(--red-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--red)] hover:opacity-90"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
            <div className="border-b border-[var(--line)] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[var(--ink)]">Agent Workload</h3>
            </div>
            <div className="divide-y divide-[var(--line)]">
              {metrics.agentLoad.map(({ agent, assigned, done, mins }) => (
                <div key={agent.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={agent.name} src={agent.avatarUrl} size={30} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--ink)]">
                        {agent.name}
                      </div>
                      <div className="text-[11px] text-[var(--ink-3)]">
                        {agent.presence} · {formatDurationMins(mins)} logged
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono-num text-xs">
                    <div className="font-semibold text-[var(--ink)]">{assigned} open</div>
                    <div className="text-[11px] text-[var(--ink-3)]">{done} solved</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
