import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Columns3,
  Download,
  Inbox,
  LayoutList,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  SplitSquareHorizontal,
  Table2,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Ticket, TicketPriority, TicketStatus, TicketViewMode } from '../types';
import {
  ALL_CHANNELS,
  exportCsv,
  formatRelativeTime,
  getSlaInfo,
  PRIORITY_COLORS,
  uid,
} from '../utils';
import { TicketDetailConsole } from '../components/TicketDetailConsole';
import {
  Avatar,
  btnSecondary,
  ChannelIcon,
  EmptyState,
  PriorityLabel,
  StatusIndicator,
} from '../components/ui';
import { AiTierBadge } from '../components/AiAssistantPanel';

type ViewKey =
  | 'all'
  | 'mine'
  | 'unassigned'
  | 'ai_approval'
  | 'ai_resolved'
  | 'overdue'
  | 'urgent'
  | 'onhold'
  | 'resolved'
  | 'trash';

const KANBAN_COLS: TicketStatus[] = [
  'Open',
  'In Progress',
  'On Hold',
  'Escalated',
  'Resolved',
  'Closed',
];

export function TicketsView({ onNewTicket }: { onNewTicket: () => void }) {
  const {
    state,
    currentAgent,
    selectedTicketId,
    setSelectedTicketId,
    updateTicket,
    deleteTickets,
    restoreTickets,
    updateState,
    notify,
    confirm,
    can,
  } = useWorkspace();

  const [viewMode, setViewMode] = useState<TicketViewMode>('split');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeView, setActiveView] = useState<ViewKey>('all');
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [channelFilter, setChannelFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [assigneeFilter, setAssigneeFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'priority' | 'sla'>('updated');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [newViewName, setNewViewName] = useState('');
  const [dragTicketId, setDragTicketId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const live = state.tickets.filter((t) => !t.deleted && !t.spam);
    const open = live.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed');
    return {
      all: live.length,
      mine: open.filter((t) => t.assigneeId === currentAgent.id).length,
      unassigned: open.filter((t) => !t.assigneeId).length,
      ai_approval: open.filter((t) => Boolean(t.aiPendingApproval)).length,
      ai_resolved: live.filter((t) => Boolean(t.aiResolved)).length,
      overdue: open.filter((t) => getSlaInfo(t).state === 'breached').length,
      urgent: open.filter((t) => t.priority === 'Urgent' || t.priority === 'High').length,
      onhold: live.filter((t) => t.status === 'On Hold').length,
      resolved: live.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length,
      trash: state.tickets.filter((t) => t.deleted).length,
    };
  }, [state.tickets, currentAgent.id]);

  const viewItems: Array<{ id: ViewKey; label: string; count: number }> = [
    { id: 'all', label: 'All Tickets', count: counts.all },
    { id: 'mine', label: 'My Open', count: counts.mine },
    { id: 'unassigned', label: 'Unassigned', count: counts.unassigned },
    { id: 'ai_approval', label: 'AI Approval', count: counts.ai_approval },
    { id: 'ai_resolved', label: 'AI Resolved', count: counts.ai_resolved },
    { id: 'overdue', label: 'Overdue SLA', count: counts.overdue },
    { id: 'urgent', label: 'High & Urgent', count: counts.urgent },
    { id: 'onhold', label: 'On Hold', count: counts.onhold },
    { id: 'resolved', label: 'Resolved', count: counts.resolved },
    { id: 'trash', label: 'Trash', count: counts.trash },
  ];

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.tickets
      .filter((t) => {
        if (activeView === 'trash') return Boolean(t.deleted);
        if (t.deleted || t.spam) return false;
        if (activeView === 'mine') {
          if (t.assigneeId !== currentAgent.id || t.status === 'Resolved' || t.status === 'Closed')
            return false;
        }
        if (activeView === 'unassigned') {
          if (t.assigneeId || t.status === 'Resolved' || t.status === 'Closed') return false;
        }
        if (activeView === 'ai_approval') {
          if (!t.aiPendingApproval || t.status === 'Resolved' || t.status === 'Closed') return false;
        }
        if (activeView === 'ai_resolved') {
          if (!t.aiResolved) return false;
        }
        if (activeView === 'overdue') {
          if (getSlaInfo(t).state !== 'breached') return false;
        }
        if (activeView === 'urgent') {
          if (
            (t.priority !== 'Urgent' && t.priority !== 'High') ||
            t.status === 'Resolved' ||
            t.status === 'Closed'
          )
            return false;
        }
        if (activeView === 'onhold' && t.status !== 'On Hold') return false;
        if (activeView === 'resolved' && t.status !== 'Resolved' && t.status !== 'Closed')
          return false;

        if (statusFilter !== 'All' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
        if (channelFilter !== 'All' && t.channel !== channelFilter) return false;
        if (deptFilter !== 'All' && t.departmentId !== deptFilter) return false;
        if (assigneeFilter === 'unassigned' && t.assigneeId !== null) return false;
        if (
          assigneeFilter !== 'All' &&
          assigneeFilter !== 'unassigned' &&
          t.assigneeId !== assigneeFilter
        )
          return false;

        if (q) {
          const customer = state.customers.find((c) => c.id === t.customerId);
          const hay = `${t.ticketNumber} ${t.subject} ${t.description} ${t.tags.join(' ')} ${
            customer?.name || ''
          } ${customer?.email || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'priority')
          return PRIORITY_COLORS[b.priority].rank - PRIORITY_COLORS[a.priority].rank;
        if (sortBy === 'sla') return getSlaInfo(a).minsRemaining - getSlaInfo(b).minsRemaining;
        if (sortBy === 'created')
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [
    state.tickets,
    state.customers,
    activeView,
    statusFilter,
    priorityFilter,
    channelFilter,
    deptFilter,
    assigneeFilter,
    query,
    sortBy,
    currentAgent.id,
  ]);

  const activeTicket: Ticket | null =
    state.tickets.find((t) => t.id === selectedTicketId) || filteredTickets[0] || null;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkStatus = (status: TicketStatus) => {
    selectedIds.forEach((id) => updateTicket(id, { status }, `Bulk status → ${status}`));
    notify(`Updated ${selectedIds.size} tickets to ${status}`, 'success');
    setSelectedIds(new Set());
  };

  const handleBulkAssign = (assigneeId: string) => {
    const val = assigneeId === 'unassigned' ? null : assigneeId;
    selectedIds.forEach((id) => updateTicket(id, { assigneeId: val }, 'Bulk reassigned'));
    notify(`Reassigned ${selectedIds.size} tickets`, 'info');
    setSelectedIds(new Set());
  };

  const handleExport = () => {
    exportCsv('idesk-tickets.csv', [
      ['Ticket #', 'Subject', 'Status', 'Priority', 'Channel', 'Contact', 'Owner', 'Updated'],
      ...filteredTickets.map((t) => [
        `#${t.ticketNumber}`,
        t.subject,
        t.status,
        t.priority,
        t.channel,
        state.customers.find((c) => c.id === t.customerId)?.name || '',
        state.agents.find((a) => a.id === t.assigneeId)?.name || 'Unassigned',
        t.updatedAt,
      ]),
    ]);
    notify('Exported CSV', 'success');
  };

  const handleSaveView = () => {
    if (!newViewName.trim()) {
      notify('Enter a name for the custom view', 'warning');
      return;
    }
    updateState((prev) => ({
      ...prev,
      savedViews: [
        ...prev.savedViews,
        {
          id: uid('sv'),
          name: newViewName.trim(),
          filters: {
            status: statusFilter,
            priority: priorityFilter,
            channel: channelFilter,
            departmentId: deptFilter,
            assigneeId: assigneeFilter,
          },
        },
      ],
    }));
    setNewViewName('');
    notify('Saved custom view', 'success');
  };

  // Full-screen detail console when opened from list/table/kanban OR mobile split
  if (mobileDetailOpen && activeTicket) {
    return (
      <TicketDetailConsole
        ticket={activeTicket}
        onBack={() => setMobileDetailOpen(false)}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* Left Views & Departments Sidebar (lg+ desktop) */}
      {sidebarOpen && (
        <aside className="hidden w-52 shrink-0 flex-col border-r border-[var(--line)] bg-[var(--surface)] lg:flex">
          <div className="flex-1 overflow-y-auto p-3">
            <div className="mb-1.5 px-2 text-[11px] font-semibold text-[var(--ink-3)]">Views</div>
            <div className="space-y-0.5">
              {viewItems.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setActiveView(v.id);
                    setActiveSavedId(null);
                    setStatusFilter('All');
                    setPriorityFilter('All');
                    setAssigneeFilter('All');
                  }}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                    activeView === v.id && !activeSavedId
                      ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                      : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span className="truncate">{v.label}</span>
                  <span
                    className={`font-mono-num text-[11px] ${
                      v.id === 'overdue' && v.count > 0
                        ? 'font-bold text-[var(--red)]'
                        : 'text-[var(--ink-3)]'
                    }`}
                  >
                    {v.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-5 mb-1.5 px-2 text-[11px] font-semibold text-[var(--ink-3)]">
              Departments
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setDeptFilter('All')}
                className={`w-full rounded-md px-2 py-1.5 text-left text-xs font-medium ${
                  deptFilter === 'All'
                    ? 'bg-[var(--surface-2)] text-[var(--ink)]'
                    : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                All Departments
              </button>
              {state.departments.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDeptFilter(d.id)}
                  className={`w-full truncate rounded-md px-2 py-1.5 text-left text-xs font-medium ${
                    deptFilter === d.id
                      ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                      : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  {d.name}
                </button>
              ))}
            </div>

            <div className="mt-5 mb-1.5 px-2 text-[11px] font-semibold text-[var(--ink-3)]">
              Saved Views
            </div>
            <div className="space-y-0.5">
              {state.savedViews.map((sv) => (
                <div
                  key={sv.id}
                  className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs ${
                    activeSavedId === sv.id
                      ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                      : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('all');
                      setActiveSavedId(sv.id);
                      setStatusFilter(sv.filters.status);
                      setPriorityFilter(sv.filters.priority);
                      setChannelFilter(sv.filters.channel);
                      setDeptFilter(sv.filters.departmentId);
                      setAssigneeFilter(sv.filters.assigneeId);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <Bookmark className="h-3 w-3 shrink-0" />
                    <span className="truncate">{sv.name}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete view ${sv.name}`}
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        savedViews: prev.savedViews.filter((x) => x.id !== sv.id),
                      }))
                    }
                    className="hidden text-[var(--ink-3)] hover:text-[var(--red)] group-hover:inline"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-2 flex gap-1 px-1">
              <input
                value={newViewName}
                onChange={(e) => setNewViewName(e.target.value)}
                placeholder="Save filters as..."
                className="min-w-0 flex-1 rounded border border-[var(--line)] bg-transparent px-2 py-1 text-[11px] focus:border-[var(--primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveView}
                className="rounded border border-[var(--line)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--surface-2)]"
              >
                Save
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Main Ticket Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile & Tablet Quick View Tabs (< lg) */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2 lg:hidden">
          {viewItems.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                setActiveView(v.id);
                setActiveSavedId(null);
                setStatusFilter('All');
                setPriorityFilter('All');
                setAssigneeFilter('All');
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeView === v.id && !activeSavedId
                  ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
              }`}
            >
              <span>{v.label}</span>
              <span
                className={`font-mono-num text-[11px] ${
                  v.id === 'overdue' && v.count > 0
                    ? 'font-bold text-[var(--red)]'
                    : 'text-[var(--ink-3)]'
                }`}
              >
                {v.count}
              </span>
            </button>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle views panel"
              className="hidden rounded-md p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] lg:inline-flex"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <div className="relative min-w-[140px] flex-1 sm:max-w-[210px] sm:flex-none">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter queue..."
                className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] pl-8 pr-2.5 text-xs focus:border-[var(--primary)] focus:outline-none"
              />
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)]"
            >
              <option value="All">Priority: All</option>
              {(['Urgent', 'High', 'Normal', 'Low'] as TicketPriority[]).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)] lg:hidden"
            >
              <option value="All">Dept: All</option>
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="hidden h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)] sm:inline"
            >
              <option value="All">Channel: All</option>
              {ALL_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="hidden h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 text-xs text-[var(--ink-2)] md:inline"
            >
              <option value="updated">Sort: Updated</option>
              <option value="sla">Sort: SLA Due</option>
              <option value="priority">Sort: Priority</option>
              <option value="created">Sort: Created</option>
            </select>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* View Mode Segmented Switcher */}
            <div className="flex items-center rounded-lg border border-[var(--line)] bg-[var(--bg)] p-0.5">
              {(
                [
                  { id: 'split', label: 'Split', icon: SplitSquareHorizontal },
                  { id: 'classic', label: 'List', icon: LayoutList },
                  { id: 'table', label: 'Table', icon: Table2 },
                  { id: 'kanban', label: 'Board', icon: Columns3 },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    title={mode.label}
                    onClick={() => {
                      setViewMode(mode.id);
                      setMobileDetailOpen(false);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                      viewMode === mode.id
                        ? 'bg-[var(--surface)] text-[var(--primary-ink)] shadow-sm'
                        : 'text-[var(--ink-3)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden xl:inline">{mode.label}</span>
                  </button>
                );
              })}
            </div>

            {can('exportData') && (
              <button
                type="button"
                onClick={handleExport}
                className={`${btnSecondary} h-8 px-2.5`}
                title="Export CSV"
                aria-label="Export CSV"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.size > 0 && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3 py-2 text-xs sm:px-4">
            <span className="font-semibold text-[var(--primary-ink)]">
              {selectedIds.size} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {can('bulkEditTickets') && (
                <>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleBulkStatus(e.target.value as TicketStatus);
                    }}
                    className="h-7 rounded border border-[var(--line)] bg-[var(--surface)] px-2 text-xs"
                  >
                    <option value="">Set status...</option>
                    {KANBAN_COLS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleBulkAssign(e.target.value);
                    }}
                    className="h-7 rounded border border-[var(--line)] bg-[var(--surface)] px-2 text-xs"
                  >
                    <option value="">Assign owner...</option>
                    <option value="unassigned">Unassigned</option>
                    {state.agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {activeView === 'trash' ? (
                can('deleteTickets') && (
                  <button
                    type="button"
                    onClick={() => {
                      restoreTickets(Array.from(selectedIds));
                      setSelectedIds(new Set());
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded bg-[var(--primary)] px-2.5 font-semibold text-[var(--primary-fg)] hover:opacity-90"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                )
              ) : (
                can('deleteTickets') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const count = selectedIds.size;
                      const ok = await confirm({
                        title: `Move ${count} ticket${count === 1 ? '' : 's'} to Trash?`,
                        description: 'Selected tickets will be moved to Trash. You can restore them anytime from the Trash view.',
                        confirmLabel: 'Move to Trash',
                        tone: 'danger',
                      });
                      if (!ok) return;
                      deleteTickets(Array.from(selectedIds));
                      setSelectedIds(new Set());
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded bg-[var(--primary)] px-2.5 font-semibold text-[var(--primary-fg)] hover:opacity-90"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[var(--ink-2)] hover:underline"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Active View Renderer */}
        <div className="min-h-0 flex-1 overflow-hidden">
          {filteredTickets.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-6 w-6" />}
              title="No matching tickets"
              description="Adjust your active filters or create a new ticket to start tracking requests."
              action={
                <button type="button" onClick={onNewTicket} className={btnSecondary}>
                  Create Ticket
                </button>
              }
            />
          ) : viewMode === 'split' ? (
            <div className="flex h-full min-h-0">
              {/* Ticket Queue List — full width on < lg, fixed left column on lg+ */}
              <div className="h-full w-full overflow-y-auto bg-[var(--surface)] lg:w-72 lg:shrink-0 lg:border-r lg:border-[var(--line)] xl:w-80">
                <div className="divide-y divide-[var(--line)]">
                  {filteredTickets.map((ticket) => {
                    const customer = state.customers.find((c) => c.id === ticket.customerId);
                    const sla = getSlaInfo(ticket);
                    const isSelected = activeTicket?.id === ticket.id;
                    return (
                      <button
                        key={ticket.id}
                        type="button"
                        onClick={() => {
                          setSelectedTicketId(ticket.id);
                          // On mobile/tablet (< lg), navigate cleanly into full ticket detail
                          if (window.innerWidth < 1024) {
                            setMobileDetailOpen(true);
                          }
                        }}
                        className={`block w-full px-3.5 py-3 text-left transition-colors ${
                          isSelected
                            ? 'lg:bg-[var(--primary-soft)]/70'
                            : 'hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-3)]">
                            #{ticket.ticketNumber}
                          </span>
                          <span
                            className={`font-mono-num text-[11px] font-medium ${
                              sla.state === 'breached'
                                ? 'text-[var(--red)]'
                                : sla.state === 'warning'
                                ? 'text-[var(--amber)]'
                                : 'text-[var(--ink-3)]'
                            }`}
                          >
                            {sla.label}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-xs font-semibold text-[var(--ink)]">
                          {ticket.subject}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-[var(--ink-3)]">
                            <ChannelIcon channel={ticket.channel} colored className="h-3 w-3 shrink-0" />
                            <span className="truncate">{customer?.name || 'Contact'}</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <AiTierBadge
                              tier={ticket.aiTier}
                              aiResolved={ticket.aiResolved}
                              aiPendingApproval={ticket.aiPendingApproval}
                              compact
                            />
                            <PriorityLabel priority={ticket.priority} />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Embedded Full Console (desktop lg+) */}
              <div className="hidden min-h-0 min-w-0 flex-1 overflow-hidden lg:block">
                {activeTicket && <TicketDetailConsole ticket={activeTicket} compact />}
              </div>
            </div>
          ) : viewMode === 'classic' ? (
            <div className="h-full overflow-y-auto bg-[var(--surface)]">
              <div className="divide-y divide-[var(--line)]">
                {filteredTickets.map((ticket) => {
                  const customer = state.customers.find((c) => c.id === ticket.customerId);
                  const agent = state.agents.find((a) => a.id === ticket.assigneeId);
                  const sla = getSlaInfo(ticket);
                  return (
                    <div
                      key={ticket.id}
                      className="ticket-row flex items-start gap-3 px-3.5 transition-colors hover:bg-[var(--surface-2)] sm:items-center sm:px-4"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(ticket.id)}
                        onChange={() => toggleSelect(ticket.id)}
                        aria-label={`Select ticket #${ticket.ticketNumber}`}
                        className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-[var(--line)] sm:mt-0"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTicketId(ticket.id);
                          setMobileDetailOpen(true);
                        }}
                        className="flex min-w-0 flex-1 flex-col gap-2 text-left md:flex-row md:items-center md:justify-between md:gap-4"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="shrink-0 font-mono-num text-xs font-semibold text-[var(--ink-3)]">
                              #{ticket.ticketNumber}
                            </span>
                            <span className="truncate text-sm font-semibold text-[var(--ink)]">
                              {ticket.subject}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-3)]">
                            <ChannelIcon channel={ticket.channel} colored className="h-3 w-3 shrink-0" />
                            <span>{customer?.name}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(ticket.updatedAt)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ticket.messages.length} msgs</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:gap-3.5">
                          <AiTierBadge
                            tier={ticket.aiTier}
                            aiResolved={ticket.aiResolved}
                            aiPendingApproval={ticket.aiPendingApproval}
                            compact
                          />
                          <PriorityLabel priority={ticket.priority} />
                          <StatusIndicator status={ticket.status} />
                          <span
                            className={`font-mono-num text-xs font-medium md:w-28 md:text-right ${
                              sla.state === 'breached'
                                ? 'text-[var(--red)]'
                                : sla.state === 'warning'
                                ? 'text-[var(--amber)]'
                                : 'text-[var(--ink-3)]'
                            }`}
                          >
                            {sla.label}
                          </span>
                          <div className="hidden w-7 justify-end sm:flex">
                            {agent ? (
                              <Avatar name={agent.name} src={agent.avatarUrl} size={24} />
                            ) : (
                              <span className="text-[10px] text-[var(--ink-3)]">—</span>
                            )}
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : viewMode === 'table' ? (
            <div className="h-full overflow-auto bg-[var(--surface)]">
              <table className="w-full min-w-[800px] border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-[var(--line)] bg-[var(--surface-2)] text-[11px] font-semibold text-[var(--ink-2)]">
                  <tr>
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={
                          filteredTickets.length > 0 &&
                          selectedIds.size === filteredTickets.length
                        }
                        onChange={(e) => {
                          if (e.target.checked)
                            setSelectedIds(new Set(filteredTickets.map((t) => t.id)));
                          else setSelectedIds(new Set());
                        }}
                      />
                    </th>
                    <th className="px-3 py-2.5">ID</th>
                    <th className="px-3 py-2.5">Subject</th>
                    <th className="px-3 py-2.5">AI Tier</th>
                    <th className="px-3 py-2.5">Contact</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Priority</th>
                    <th className="px-3 py-2.5">Owner</th>
                    <th className="px-3 py-2.5 text-right">SLA Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredTickets.map((ticket) => {
                    const customer = state.customers.find((c) => c.id === ticket.customerId);
                    const agent = state.agents.find((a) => a.id === ticket.assigneeId);
                    const sla = getSlaInfo(ticket);
                    return (
                      <tr
                        key={ticket.id}
                        className="transition-colors hover:bg-[var(--surface-2)]/70"
                      >
                        <td className="px-4 py-2.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(ticket.id)}
                            onChange={() => toggleSelect(ticket.id)}
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono-num text-[var(--ink-3)]">
                          #{ticket.ticketNumber}
                        </td>
                        <td className="max-w-xs px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTicketId(ticket.id);
                              setMobileDetailOpen(true);
                            }}
                            className="block max-w-full truncate text-left font-semibold text-[var(--ink)] hover:text-[var(--primary)]"
                          >
                            {ticket.subject}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          {ticket.aiTier || ticket.aiResolved || ticket.aiPendingApproval ? (
                            <AiTierBadge
                              tier={ticket.aiTier}
                              aiResolved={ticket.aiResolved}
                              aiPendingApproval={ticket.aiPendingApproval}
                              compact
                            />
                          ) : (
                            <span className="text-[11px] text-[var(--ink-3)]">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--ink-2)]">
                          {customer?.name || '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <select
                            value={ticket.status}
                            onChange={(e) =>
                              updateTicket(ticket.id, { status: e.target.value as TicketStatus })
                            }
                            className="rounded border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-xs"
                          >
                            {KANBAN_COLS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2.5">
                          <PriorityLabel priority={ticket.priority} />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            {agent && <Avatar name={agent.name} src={agent.avatarUrl} size={20} />}
                            <span className="text-[var(--ink-2)]">
                              {agent?.name || 'Unassigned'}
                            </span>
                          </div>
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono-num whitespace-nowrap ${
                            sla.state === 'breached'
                              ? 'font-semibold text-[var(--red)]'
                              : sla.state === 'warning'
                              ? 'text-[var(--amber)]'
                              : 'text-[var(--ink-3)]'
                          }`}
                        >
                          {sla.label}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Kanban Board with Responsive Snap Scrolling */
            <div className="flex h-full snap-x snap-mandatory gap-3 overflow-x-auto p-3 sm:p-4">
              {KANBAN_COLS.map((colStatus) => {
                const colTickets = filteredTickets.filter((t) => t.status === colStatus);
                return (
                  <div
                    key={colStatus}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragTicketId) {
                        updateTicket(
                          dragTicketId,
                          { status: colStatus },
                          `Moved on board to ${colStatus}`
                        );
                        notify(`Moved to ${colStatus}`, 'info');
                        setDragTicketId(null);
                      }
                    }}
                    className="flex w-[80vw] max-w-[300px] shrink-0 snap-start flex-col rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 sm:w-72"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--line)] px-3 py-2.5">
                      <StatusIndicator status={colStatus} />
                      <span className="font-mono-num text-xs font-semibold text-[var(--ink-3)]">
                        {colTickets.length}
                      </span>
                    </div>
                    <div className="flex-1 space-y-2 overflow-y-auto p-2">
                      {colTickets.map((ticket) => {
                        const customer = state.customers.find((c) => c.id === ticket.customerId);
                        const agent = state.agents.find((a) => a.id === ticket.assigneeId);
                        const sla = getSlaInfo(ticket);
                        return (
                          <div
                            key={ticket.id}
                            draggable
                            onDragStart={() => setDragTicketId(ticket.id)}
                            onClick={() => {
                              setSelectedTicketId(ticket.id);
                              setMobileDetailOpen(true);
                            }}
                            className="cursor-pointer rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 transition-colors hover:border-[var(--primary)]"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono-num text-[var(--ink-3)]">
                                #{ticket.ticketNumber}
                              </span>
                              <PriorityLabel priority={ticket.priority} />
                            </div>
                            <div className="mt-1.5 text-xs font-semibold text-[var(--ink)]">
                              {ticket.subject}
                            </div>
                            {(ticket.aiTier || ticket.aiResolved || ticket.aiPendingApproval) && (
                              <div className="mt-1.5">
                                <AiTierBadge
                                  tier={ticket.aiTier}
                                  aiResolved={ticket.aiResolved}
                                  aiPendingApproval={ticket.aiPendingApproval}
                                  compact
                                />
                              </div>
                            )}
                            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-3)]">
                              <span className="truncate">{customer?.name || 'Contact'}</span>
                              {agent && <Avatar name={agent.name} src={agent.avatarUrl} size={20} />}
                            </div>
                            <div
                              className={`mt-1.5 font-mono-num text-[10px] ${
                                sla.state === 'breached'
                                  ? 'font-semibold text-[var(--red)]'
                                  : sla.state === 'warning'
                                  ? 'text-[var(--amber)]'
                                  : 'text-[var(--ink-3)]'
                              }`}
                            >
                              {sla.label}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
