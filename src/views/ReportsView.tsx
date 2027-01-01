import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Bot, CheckCircle2, Download, GitMerge, UserCheck } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { AI_TIER_META, exportCsv, formatDurationMins, getSlaInfo } from '../utils';
import { Avatar, btnSecondary } from '../components/ui';

const PRIORITY_FILL: Record<string, string> = {
  Urgent: 'var(--chart-urgent)',
  High: 'var(--chart-high)',
  Normal: 'var(--chart-normal)',
  Low: 'var(--chart-low)',
};

export function ReportsView() {
  const { state, notify } = useWorkspace();
  const [deptFilter, setDeptFilter] = useState('All');

  const analytics = useMemo(() => {
    const tickets = state.tickets.filter(
      (t) => !t.deleted && !t.spam && (deptFilter === 'All' || t.departmentId === deptFilter)
    );
    const resolved = tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed');
    const slaMetCount = tickets.filter((t) => {
      const s = getSlaInfo(t).state;
      return s === 'met' || s === 'ok';
    }).length;
    const totalMins = tickets.reduce(
      (sum, t) => sum + t.timeEntries.reduce((s, e) => s + e.minutes, 0),
      0
    );
    const billableTotal = tickets.reduce(
      (sum, t) =>
        sum +
        t.timeEntries
          .filter((e) => e.billable)
          .reduce((s, e) => s + (e.minutes / 60) * e.ratePerHour, 0),
      0
    );

    const byPriority = (['Urgent', 'High', 'Normal', 'Low'] as const).map((p) => ({
      name: p,
      value: tickets.filter((t) => t.priority === p).length,
    }));

    const byDepartment = state.departments.map((d) => ({
      name: d.name.split(' ')[0],
      open: tickets.filter(
        (t) => t.departmentId === d.id && t.status !== 'Resolved' && t.status !== 'Closed'
      ).length,
      resolved: tickets.filter(
        (t) => t.departmentId === d.id && (t.status === 'Resolved' || t.status === 'Closed')
      ).length,
    }));

    const agentStats = state.agents.map((ag) => {
      const assigned = tickets.filter((t) => t.assigneeId === ag.id);
      const solved = assigned.filter((t) => t.status === 'Resolved' || t.status === 'Closed');
      const slaOk = assigned.filter((t) => {
        const st = getSlaInfo(t).state;
        return st === 'met' || st === 'ok';
      }).length;
      const mins = tickets.reduce(
        (sum, t) =>
          sum +
          t.timeEntries.filter((e) => e.agentId === ag.id).reduce((s, e) => s + e.minutes, 0),
        0
      );
      return {
        agent: ag,
        assignedCount: assigned.length,
        solvedCount: solved.length,
        slaRate: assigned.length ? Math.round((slaOk / assigned.length) * 100) : 100,
        mins,
      };
    });

    const aiResolvedCount = tickets.filter((t) => t.aiResolved).length;
    const humanResolvedCount = resolved.filter((t) => !t.aiResolved).length;
    const aiPendingApprovalCount = tickets.filter((t) => t.aiPendingApproval && !t.aiResolved).length;
    const mergedCasesCount = state.tickets.filter(
      (t) =>
        Boolean(t.mergedIntoId) &&
        (deptFilter === 'All' || t.departmentId === deptFilter)
    ).length;
    const byAiTier = [
      { key: 'tier1', name: AI_TIER_META['Tier 1'].label, count: tickets.filter((t) => t.aiTier === 'Tier 1').length, color: AI_TIER_META['Tier 1'].color },
      { key: 'tier2', name: AI_TIER_META['Tier 2'].label, count: tickets.filter((t) => t.aiTier === 'Tier 2').length, color: AI_TIER_META['Tier 2'].color },
      { key: 'tier3', name: AI_TIER_META['Tier 3'].label, count: tickets.filter((t) => t.aiTier === 'Tier 3').length, color: AI_TIER_META['Tier 3'].color },
      { key: 'untriaged', name: 'Untriaged', count: tickets.filter((t) => !t.aiTier).length, color: 'var(--ink-3)' },
    ];

    return {
      total: tickets.length,
      tickets,
      resolvedRate: tickets.length ? Math.round((resolved.length / tickets.length) * 100) : 0,
      slaRate: tickets.length ? Math.round((slaMetCount / tickets.length) * 100) : 100,
      totalMins,
      billableTotal,
      byPriority,
      byDepartment,
      agentStats,
      aiResolvedCount,
      humanResolvedCount,
      aiPendingApprovalCount,
      mergedCasesCount,
      byAiTier,
    };
  }, [state.tickets, state.departments, state.agents, deptFilter]);

  const handleExport = () => {
    exportCsv('idesk-analytics-report.csv', [
      ['Ticket #', 'Subject', 'Status', 'Priority', 'Channel', 'AI Tier', 'AI Resolved', 'Owner'],
      ...analytics.tickets.map((t) => [
        `#${t.ticketNumber}`,
        t.subject,
        t.status,
        t.priority,
        t.channel,
        t.aiTier ? AI_TIER_META[t.aiTier].label : 'Untriaged',
        t.aiResolved ? 'Yes' : 'No',
        state.agents.find((a) => a.id === t.assigneeId)?.name || 'Unassigned',
      ]),
    ]);
    notify('Exported analytics report CSV', 'success');
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Analytics & Reports</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Performance metrics, SLA adherence, department volume, and billable time tracking.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-xs text-[var(--ink)]"
          >
            <option value="All">All Departments</option>
            {state.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={handleExport} className={btnSecondary}>
            <Download className="h-3.5 w-3.5" />
            Export Report
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Total Tickets', value: analytics.total },
          { label: 'Resolution Rate', value: `${analytics.resolvedRate}%` },
          { label: 'SLA Compliance', value: `${analytics.slaRate}%` },
          { label: 'Billable Revenue', value: `$${analytics.billableTotal.toFixed(0)}` },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
          >
            <div className="text-xs font-medium text-[var(--ink-3)]">{item.label}</div>
            <div className="mt-1.5 font-mono-num text-2xl font-bold text-[var(--ink)]">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 lg:col-span-2">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Tickets by Department</h3>
          <p className="mb-4 text-xs text-[var(--ink-3)]">Open vs. resolved workload</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.byDepartment} margin={{ left: -20, right: 8 }}>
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
                <Bar dataKey="open" name="Open" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar
                  dataKey="resolved"
                  name="Resolved"
                  fill="var(--chart-2)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Priority Mix</h3>
          <p className="mb-4 text-xs text-[var(--ink-3)]">Breakdown across active queue</p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.byPriority.filter((x) => x.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={2}
                >
                  {analytics.byPriority
                    .filter((x) => x.value > 0)
                    .map((entry) => (
                      <Cell key={entry.name} fill={PRIORITY_FILL[entry.name]} />
                    ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    fontSize: 12,
                    color: 'var(--ink)',
                  }}
                  itemStyle={{ color: 'var(--ink)' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
            {analytics.byPriority.map((p) => (
              <div key={p.name} className="flex items-center justify-between px-1">
                <span className="flex items-center gap-1.5 text-[var(--ink-2)]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: PRIORITY_FILL[p.name] }}
                  />
                  {p.name}
                </span>
                <span className="font-mono-num font-semibold text-[var(--ink)]">{p.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Handling & Tier Breakdown */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
              <Bot className="h-4 w-4 text-[var(--ink-2)]" />
              AI Handling & Tier Breakdown
            </h3>
            <p className="text-xs text-[var(--ink-3)]">
              AI-resolved vs. human-resolved tickets, tier categorization, and auto-merged duplicate cases.
            </p>
          </div>
          <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-2)]">
            {state.aiSettings?.enabled && state.aiSettings?.mode === 'ai_powered'
              ? 'Mode: AI-Powered'
              : 'Mode: Manual'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)]">
              <CheckCircle2 className="h-3.5 w-3.5" style={{ color: '#059669' }} />
              AI Resolved
            </div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              {analytics.aiResolvedCount}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3.5">
            <div className="text-[11px] font-medium text-[var(--ink-3)]">Human Resolved</div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              {analytics.humanResolvedCount}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)]">
              <UserCheck className="h-3.5 w-3.5" style={{ color: '#d97706' }} />
              Pending AI Approval
            </div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              {analytics.aiPendingApprovalCount}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)]">
              <GitMerge className="h-3.5 w-3.5 text-[var(--ink-2)]" />
              Merged Duplicate Cases
            </div>
            <div className="mt-1 font-mono-num text-xl font-bold text-[var(--ink)]">
              {analytics.mergedCasesCount}
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {analytics.byAiTier.map((tier) => {
            const pct = analytics.total > 0 ? Math.round((tier.count / analytics.total) * 100) : 0;
            return (
              <div key={tier.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ink-2)]">{tier.name}</span>
                  <span className="font-mono-num text-[var(--ink-3)]">
                    {tier.count} ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: tier.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Agent Leaderboard */}
      <div className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="border-b border-[var(--line)] px-5 py-3.5">
          <h3 className="text-sm font-semibold text-[var(--ink)]">Agent Performance</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="border-b border-[var(--line)] bg-[var(--surface-2)] text-[11px] font-semibold text-[var(--ink-2)]">
              <tr>
                <th className="px-5 py-2.5">Agent</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5 text-right">Assigned</th>
                <th className="px-4 py-2.5 text-right">Resolved</th>
                <th className="px-4 py-2.5 text-right">SLA Compliance</th>
                <th className="px-5 py-2.5 text-right">Time Logged</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {analytics.agentStats.map((row) => (
                <tr key={row.agent.id} className="hover:bg-[var(--surface-2)]/50">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={row.agent.name} src={row.agent.avatarUrl} size={28} />
                      <span className="font-semibold text-[var(--ink)]">{row.agent.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[var(--ink-2)]">{row.agent.role}</td>
                  <td className="px-4 py-3 text-right font-mono-num">{row.assignedCount}</td>
                  <td className="px-4 py-3 text-right font-mono-num">{row.solvedCount}</td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold text-[var(--green)]">
                    {row.slaRate}%
                  </td>
                  <td className="px-5 py-3 text-right font-mono-num text-[var(--ink-2)]">
                    {formatDurationMins(row.mins)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
