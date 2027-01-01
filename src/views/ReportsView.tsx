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
import { Download } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { exportCsv, formatDurationMins, getSlaInfo } from '../utils';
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

    return {
      total: tickets.length,
      resolvedRate: tickets.length ? Math.round((resolved.length / tickets.length) * 100) : 0,
      slaRate: tickets.length ? Math.round((slaMetCount / tickets.length) * 100) : 100,
      totalMins,
      billableTotal,
      byPriority,
      byDepartment,
      agentStats,
    };
  }, [state.tickets, state.departments, state.agents, deptFilter]);

  const handleExport = () => {
    exportCsv('idesk-analytics-report.csv', [
      ['Agent', 'Assigned', 'Resolved', 'SLA Compliance %', 'Time Logged (mins)'],
      ...analytics.agentStats.map((s) => [
        s.agent.name,
        s.assignedCount,
        s.solvedCount,
        `${s.slaRate}%`,
        s.mins,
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
