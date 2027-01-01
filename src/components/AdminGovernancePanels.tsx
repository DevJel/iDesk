import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  UsersRound,
  UserX,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type {
  AdminAuditEntry,
  Agent,
  PermissionKey,
  RolePermissionMap,
  RoutingStrategy,
  SecuritySettings,
  Team,
  UserRole,
  WorkforceShift,
} from '../types';
import {
  ALL_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_SECURITY_SETTINGS,
  formatDateTime,
  PERMISSION_DEFS,
  ROLE_META,
} from '../utils';
import {
  Avatar,
  btnDanger,
  btnPrimary,
  btnSecondary,
  fieldClass,
  InlineAlert,
  InputLabel,
  LoadingButton,
  Modal,
  Spinner,
  ToggleSwitch,
} from './ui';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LOCKED_ADMIN_PERMS: PermissionKey[] = ['manageRbac', 'manageAgents', 'manageSecurity', 'manageWorkforce'];

const ROUTING_LABELS: Record<RoutingStrategy, { label: string; desc: string }> = {
  load_balanced: { label: 'Load Balanced', desc: 'Routes to the online agent with the lowest active ticket ratio.' },
  round_robin: { label: 'Round Robin', desc: 'Rotates tickets evenly across active team members.' },
  skill_based: { label: 'Skill Based', desc: 'Prioritizes agents whose skill tags match the ticket.' },
  manual: { label: 'Manual Triage', desc: 'Leaves new tickets unassigned for lead/agent pickup.' },
};

export function RoleBadge({ role }: { role: UserRole }) {
  const meta = ROLE_META[role] || ROLE_META.Agent;
  return (
    <span
      className="inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold"
      style={{ color: meta.color, backgroundColor: meta.bg }}
    >
      {meta.label}
    </span>
  );
}

export function AccessLockedCard({
  title,
  description,
  requiredLabel = 'Admin',
}: {
  title: string;
  description: string;
  requiredLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--ink-2)]">
        <Lock className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-bold text-[var(--ink)]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-xs text-[var(--ink-3)]">{description}</p>
      <div className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-2)]">
        <Shield className="h-3.5 w-3.5" />
        Requires {requiredLabel} role access
      </div>
    </div>
  );
}

export function AdminLockBanner({ onOpenSecurity }: { onOpenSecurity?: () => void }) {
  const { adminAuthStatus, currentAgent } = useWorkspace();
  if (currentAgent.role !== 'Admin' && currentAgent.role !== 'Super Admin') return null;
  if (!adminAuthStatus.lockActive || adminAuthStatus.sessionValid) return null;

  return (
    <InlineAlert
      tone="warning"
      title="Admin Passcode Lock Active"
      message="Privileged changes (creating agents, editing RBAC, workforce, security, and backups) require unlocking your Admin session first."
      onRetry={onOpenSecurity}
      retryLabel="Unlock in Security"
    />
  );
}

/* =========================================================================
   1. AGENTS & ACCESS PROVISIONING (Admin Only)
   ========================================================================= */
export function AgentsAccessPanel({ onOpenSecurity }: { onOpenSecurity: () => void }) {
  const {
    state,
    currentAgent,
    can,
    createAgentAccount,
    updateAgentAccount,
    deleteAgentAccount,
    confirm,
    notify,
  } = useWorkspace();

  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Agent | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isCallerSuperAdmin = currentAgent.role === 'Super Admin';
  const assignableRoles: UserRole[] = isCallerSuperAdmin
    ? ['Admin', 'Support Lead', 'Senior Agent', 'Agent', 'Viewer']
    : ['Support Lead', 'Senior Agent', 'Agent', 'Viewer'];

  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    role: 'Agent' as UserRole,
    password: '',
    departmentIds: [] as string[],
    teamId: '',
    hourlyRate: 85,
    maxConcurrentTickets: 12,
    skillsText: '',
    shiftLabel: 'Day (09:00–17:00)',
    active: true,
  });

  const generateTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
    const arr = new Uint32Array(14);
    crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
    if (!/\d/.test(out)) out += '7';
    if (!/[A-Za-z]/.test(out)) out += 'A';
    return out;
  };

  const openTicketCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tk of state.tickets) {
      if (tk.deleted || tk.spam || tk.status === 'Resolved' || tk.status === 'Closed') continue;
      if (tk.assigneeId) counts[tk.assigneeId] = (counts[tk.assigneeId] || 0) + 1;
    }
    return counts;
  }, [state.tickets]);

  if (!can('manageAgents')) {
    return (
      <AccessLockedCard
        title="Admin-Only Agent Access Management"
        description="Only workspace Administrators can create new agent accounts, assign RBAC roles, suspend access, or configure workload capacity limits."
      />
    );
  }

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setForm({
      name: '',
      username: '',
      email: '',
      role: 'Agent',
      password: '',
      departmentIds: state.departments.slice(0, 1).map((d) => d.id),
      teamId: state.teams[0]?.id || '',
      hourlyRate: 85,
      maxConcurrentTickets: state.security?.defaultMaxConcurrentTickets || 12,
      skillsText: '',
      shiftLabel: 'Day (09:00–17:00)',
      active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (ag: Agent) => {
    setEditing(ag);
    setFormError(null);
    setForm({
      name: ag.name,
      username: ag.username || '',
      email: ag.email,
      role: ag.role,
      password: '',
      departmentIds: ag.departmentIds || [],
      teamId: ag.teamId || '',
      hourlyRate: ag.hourlyRate ?? 85,
      maxConcurrentTickets: ag.maxConcurrentTickets ?? 12,
      skillsText: (ag.skills || []).join(', '),
      shiftLabel: ag.shiftLabel || 'Day (09:00–17:00)',
      active: ag.active !== false,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const normalizedUsername = form.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,48}$/.test(normalizedUsername)) {
      setFormError('Username must be 3–48 characters using lowercase letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    const skills = form.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!editing && form.password.length < 8) {
      setFormError('Set an initial password of at least 8 characters (letters and numbers).');
      return;
    }
    if (editing && form.password.length > 0 && form.password.length < 8) {
      setFormError('Reset password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    if (editing) {
      const res = await updateAgentAccount(editing.id, {
        name: form.name.trim(),
        username: normalizedUsername,
        email: form.email.trim(),
        role: form.role,
        departmentIds: form.departmentIds,
        teamId: form.teamId,
        hourlyRate: Number(form.hourlyRate) || 0,
        maxConcurrentTickets: Math.max(1, Number(form.maxConcurrentTickets) || 12),
        skills,
        shiftLabel: form.shiftLabel.trim(),
        active: form.active,
        ...(form.password.length > 0 ? { newPassword: form.password } : {}),
      });
      setSaving(false);
      if (!res.ok) {
        setFormError(res.error || 'Could not update account.');
        return;
      }
    } else {
      const res = await createAgentAccount({
        name: form.name.trim(),
        username: normalizedUsername,
        email: form.email.trim(),
        role: form.role,
        initialPassword: form.password,
        departmentIds: form.departmentIds,
        teamId: form.teamId || undefined,
        hourlyRate: Number(form.hourlyRate) || 85,
        maxConcurrentTickets: Math.max(1, Number(form.maxConcurrentTickets) || 12),
        skills,
        shiftLabel: form.shiftLabel.trim(),
        active: form.active,
      });
      setSaving(false);
      if (!res.ok) {
        setFormError(res.error || 'Could not create account.');
        return;
      }
    }
    setModalOpen(false);
  };

  const filteredAgents = state.agents.filter((a) => roleFilter === 'ALL' || a.role === roleFilter);
  const activeCount = state.agents.filter((a) => a.active !== false).length;
  const adminCount = state.agents.filter(
    (a) => (a.role === 'Super Admin' || a.role === 'Admin') && a.active !== false
  ).length;
  const suspendedCount = state.agents.filter((a) => a.active === false).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--ink)]">Agents & Access Provisioning</h2>
          <p className="text-xs text-[var(--ink-3)]">
            {isCallerSuperAdmin
              ? 'Super Admin view: provision Admin credentials and manage all staff profiles, roles, and access.'
              : 'Admin view: create and manage agent profiles, roles, departments, and capacity. Admin credentials can only be created by the Super Admin.'}
          </p>
        </div>
        <button type="button" onClick={openCreate} className={btnPrimary}>
          <UserPlus className="h-3.5 w-3.5" />
          {isCallerSuperAdmin ? 'Provision Account' : 'Provision Agent'}
        </button>
      </div>

      <AdminLockBanner onOpenSecurity={onOpenSecurity} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Seats', value: state.agents.length },
          { label: 'Active Agents', value: activeCount },
          { label: 'Active Admins', value: adminCount },
          { label: 'Suspended', value: suspendedCount },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
            <div className="text-[11px] text-[var(--ink-3)]">{kpi.label}</div>
            <div className="font-mono-num mt-0.5 text-xl font-bold text-[var(--ink)]">{kpi.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(['ALL', ...ALL_ROLES] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRoleFilter(r)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              roleFilter === r
                ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                : 'border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
            }`}
          >
            {r === 'ALL' ? `All (${state.agents.length})` : r}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="border-b border-[var(--line)] bg-[var(--surface-2)]/60 text-[11px] font-semibold text-[var(--ink-3)]">
            <tr>
              <th className="px-4 py-2.5">Agent</th>
              <th className="px-3 py-2.5">Role</th>
              <th className="px-3 py-2.5">Team / Dept</th>
              <th className="px-3 py-2.5">Load / Cap</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {filteredAgents.map((ag) => {
              const isSuspended = ag.active === false;
              const openLoad = openTicketCounts[ag.id] || 0;
              const maxCap = ag.maxConcurrentTickets || 12;
              const pct = Math.min(100, Math.round((openLoad / Math.max(1, maxCap)) * 100));
              const team = state.teams.find((t) => t.id === ag.teamId);
              const deptNames = ag.departmentIds
                .map((id) => state.departments.find((d) => d.id === id)?.name)
                .filter(Boolean)
                .join(', ');
              const isSelf = ag.id === currentAgent.id;
              const isRowSuperAdmin = ag.role === 'Super Admin';
              const isRowAdmin = ag.role === 'Admin';
              const canEditRow = isRowSuperAdmin
                ? false
                : isRowAdmin
                  ? isCallerSuperAdmin || isSelf
                  : true;
              const canSuspendRow = !isRowSuperAdmin && !isSelf && (!isRowAdmin || isCallerSuperAdmin);
              const canDeleteRow = !isRowSuperAdmin && !isSelf && (!isRowAdmin || isCallerSuperAdmin);

              return (
                <tr key={ag.id} className={isSuspended ? 'opacity-65' : ''}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={ag.name} src={ag.avatarUrl} size={32} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                          <span className="truncate">{ag.name}</span>
                          {isSelf && (
                            <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--ink-2)]">
                              You
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-[var(--ink-3)]">
                          {ag.username ? `@${ag.username} · ` : ''}
                          {ag.email}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <RoleBadge role={ag.role} />
                    <div className="font-mono-num mt-1 text-[10px] text-[var(--ink-3)]">${ag.hourlyRate}/hr</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-[var(--ink)]">{team?.name || 'Unassigned'}</div>
                    <div className="truncate text-[11px] text-[var(--ink-3)] max-w-[160px]">
                      {deptNames || 'All Departments'}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-between gap-2 font-mono-num text-[11px]">
                      <span className="text-[var(--ink)]">
                        {openLoad} / {maxCap}
                      </span>
                      <span className="text-[var(--ink-3)]">{pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct >= 90 ? '#dc2626' : pct >= 70 ? '#d97706' : '#16a34a',
                        }}
                      />
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                        isSuspended
                          ? 'bg-[var(--red-soft)] text-[var(--red)]'
                          : 'bg-[var(--green-soft)] text-[var(--green)]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${isSuspended ? 'bg-[var(--red)]' : 'bg-[var(--green)]'}`}
                      />
                      {isSuspended ? 'Suspended' : 'Active'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {canEditRow && (
                        <button
                          type="button"
                          onClick={() => openEdit(ag)}
                          className="rounded-md p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                          title="Edit account"
                          aria-label={`Edit ${ag.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canSuspendRow && (
                        <button
                          type="button"
                          onClick={async () => {
                            const action = isSuspended ? 'Reactivate' : 'Suspend';
                            const ok = await confirm({
                              title: `${action} ${ag.name}?`,
                              description: isSuspended
                                ? `${ag.name} will regain workspace sign-in access with their ${ag.role} role.`
                                : `${ag.name} will immediately lose access until reactivated.`,
                              confirmLabel: `${action} Account`,
                              tone: isSuspended ? 'primary' : 'danger',
                            });
                            if (!ok) return;
                            const res = await updateAgentAccount(ag.id, { active: isSuspended });
                            if (!res.ok) notify(res.error || 'Could not update status', 'error');
                          }}
                          className="rounded-md p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                          title={isSuspended ? 'Reactivate account' : 'Suspend account'}
                          aria-label={`${isSuspended ? 'Reactivate' : 'Suspend'} ${ag.name}`}
                        >
                          {isSuspended ? <UserCheck className="h-3.5 w-3.5 text-[var(--green)]" /> : <UserX className="h-3.5 w-3.5" />}
                        </button>
                      )}
                      {canDeleteRow && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: `Remove ${ag.name}'s access permanently?`,
                              description: `This revokes ${ag.username ? `@${ag.username}` : ag.email} from iDesk. Historical ticket replies will remain intact.`,
                              confirmLabel: 'Delete Account',
                              tone: 'danger',
                            });
                            if (!ok) return;
                            const res = await deleteAgentAccount(ag.id);
                            if (!res.ok) notify(res.error || 'Could not delete account', 'error');
                          }}
                          className="rounded-md p-1.5 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
                          title="Delete account"
                          aria-label={`Delete ${ag.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isRowSuperAdmin && (
                        <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium text-[var(--ink-3)]">
                          <Lock className="h-3 w-3" />
                          Protected
                        </span>
                      )}
                      {!isRowSuperAdmin && isRowAdmin && !isCallerSuperAdmin && !isSelf && (
                        <span className="inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium text-[var(--ink-3)]">
                          <Lock className="h-3 w-3" />
                          Super Admin
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Account · ${editing.name}` : isCallerSuperAdmin ? 'Provision New Account' : 'Provision New Agent Access'}
        subtitle={
          isCallerSuperAdmin
            ? 'Super Admin can create Admin credentials and staff agent profiles.'
            : 'Admins can create and manage agent profiles. Admin credentials can only be created by the Super Admin.'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {formError && <InlineAlert tone="error" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>Full Name</InputLabel>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Jordan Rivera"
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel required>Username (Sign-in ID)</InputLabel>
              <input
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                placeholder="e.g. jrivera"
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <InputLabel required>Work Email</InputLabel>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="jordan@company.com"
              className={fieldClass}
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <InputLabel required={!editing}>
                {editing ? 'Reset Temporary Password (optional)' : 'Initial Temporary Password'}
              </InputLabel>
              <button
                type="button"
                onClick={() => setForm({ ...form, password: generateTempPassword() })}
                className="text-[11px] font-medium text-[var(--ink-2)] hover:underline"
              >
                Generate strong password
              </button>
            </div>
            <input
              required={!editing}
              type="text"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={editing ? 'Leave blank to keep existing password' : 'Min 8 chars, letter + number'}
              className={fieldClass}
            />
            <p className="mt-1 text-[10px] text-[var(--ink-3)]">
              {editing
                ? 'Setting a new password immediately signs the user out and requires a password change on next sign-in.'
                : 'Share securely with the agent. They will be required to choose their own password at first sign-in.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>RBAC Role</InputLabel>
              <select
                value={form.role}
                disabled={Boolean(editing && editing.role === 'Admin' && !isCallerSuperAdmin)}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                className={fieldClass}
              >
                {editing && editing.role === 'Admin' && !isCallerSuperAdmin ? (
                  <option value="Admin">Admin</option>
                ) : (
                  assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))
                )}
              </select>
              <p className="mt-1 text-[10px] text-[var(--ink-3)]">
                {ROLE_META[form.role].summary}
                {!isCallerSuperAdmin && ' Admin accounts can only be created by the Super Admin.'}
              </p>
            </div>
            <div>
              <InputLabel>Workforce Team</InputLabel>
              <select
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
                className={fieldClass}
              >
                <option value="">No team assigned</option>
                {state.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <InputLabel>Max Active Tickets</InputLabel>
              <input
                type="number"
                min={1}
                max={200}
                value={form.maxConcurrentTickets}
                onChange={(e) => setForm({ ...form, maxConcurrentTickets: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Hourly Rate ($)</InputLabel>
              <input
                type="number"
                min={0}
                max={1000}
                value={form.hourlyRate}
                onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Default Shift</InputLabel>
              <input
                value={form.shiftLabel}
                onChange={(e) => setForm({ ...form, shiftLabel: e.target.value })}
                placeholder="Day (09:00–17:00)"
                className={fieldClass}
              />
            </div>
          </div>

          <div>
            <InputLabel>Skill Tags (comma-separated)</InputLabel>
            <input
              value={form.skillsText}
              onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
              placeholder="billing, sso, whatsapp, vip"
              className={fieldClass}
            />
          </div>

          <div>
            <InputLabel>Assigned Departments</InputLabel>
            <div className="flex flex-wrap gap-2">
              {state.departments.map((d) => {
                const checked = form.departmentIds.includes(d.id);
                return (
                  <label
                    key={d.id}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                      checked
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                        : 'border-[var(--line)] text-[var(--ink-2)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          departmentIds: checked
                            ? prev.departmentIds.filter((id) => id !== d.id)
                            : [...prev.departmentIds, d.id],
                        }))
                      }
                    />
                    {d.name}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
            <div>
              <div className="text-xs font-semibold text-[var(--ink)]">Account Status</div>
              <div className="text-[10px] text-[var(--ink-3)]">Suspended accounts cannot access the workspace</div>
            </div>
            <ToggleSwitch
              label="Account active"
              checked={form.active}
              onChange={(next) => setForm({ ...form, active: next })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <LoadingButton type="submit" loading={saving} loadingText="Saving…" className={btnPrimary}>
              {editing ? 'Save Changes' : 'Create Agent Access'}
            </LoadingButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* =========================================================================
   2. RBAC & PERMISSIONS MATRIX (Admin Only)
   ========================================================================= */
export function RbacMatrixPanel({ onOpenSecurity }: { onOpenSecurity: () => void }) {
  const { state, can, saveRolePermissions, confirm } = useWorkspace();
  const [draft, setDraft] = useState<RolePermissionMap>(
    () => state.rolePermissions || DEFAULT_ROLE_PERMISSIONS
  );
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty && state.rolePermissions) {
      setDraft(state.rolePermissions);
    }
  }, [state.rolePermissions, dirty]);

  const groups = useMemo(() => {
    const order = [
      'Tickets & Chat',
      'Contacts & Accounts',
      'KB & Analytics',
      'Workforce & Admin',
      'Security & System',
    ] as const;
    return order.map((g) => ({
      name: g,
      items: PERMISSION_DEFS.filter((d) => d.group === g),
    }));
  }, []);

  if (!can('manageRbac')) {
    return (
      <AccessLockedCard
        title="RBAC & Permissions Matrix Locked"
        description="Only Administrators can inspect and modify role-based access control permissions across workspace roles."
      />
    );
  }

  const togglePerm = (role: UserRole, key: PermissionKey) => {
    if (role === 'Super Admin') return;
    if (role === 'Admin' && LOCKED_ADMIN_PERMS.includes(key)) return;
    setDraft((prev) => ({
      ...prev,
      [role]: {
        ...prev[role],
        [key]: !prev[role]?.[key],
      },
    }));
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    const ok = await saveRolePermissions(draft);
    setSaving(false);
    if (ok) setDirty(false);
  };

  const handleReset = async () => {
    const ok = await confirm({
      title: 'Reset RBAC matrix to defaults?',
      description: 'All roles will revert to their recommended access levels. Click Save Changes afterwards to persist.',
      confirmLabel: 'Reset Matrix',
      tone: 'danger',
    });
    if (!ok) return;
    setDraft(DEFAULT_ROLE_PERMISSIONS);
    setDirty(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--ink)]">RBAC & Permissions Matrix</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Enforced on both the UI and backend API routes. Core Admin governance permissions remain locked to prevent lockout.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void handleReset()} className={btnSecondary}>
            <RotateCcw className="h-3.5 w-3.5" />
            Defaults
          </button>
          <LoadingButton
            type="button"
            disabled={!dirty}
            loading={saving}
            loadingText="Saving…"
            onClick={() => void handleSave()}
            className={btnPrimary}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {dirty ? 'Save RBAC Changes' : 'All Saved'}
          </LoadingButton>
        </div>
      </div>

      <AdminLockBanner onOpenSecurity={onOpenSecurity} />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {ALL_ROLES.map((r) => {
          const allowed = r === 'Super Admin' ? PERMISSION_DEFS.length : Object.values(draft[r] || {}).filter(Boolean).length;
          return (
            <div key={r} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <RoleBadge role={r} />
              <div className="font-mono-num mt-1.5 text-lg font-bold text-[var(--ink)]">
                {allowed}/{PERMISSION_DEFS.length}
              </div>
              <div className="text-[10px] text-[var(--ink-3)]">permissions enabled</div>
            </div>
          );
        })}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <table className="w-full min-w-[740px] text-left text-xs">
          <thead className="sticky top-0 border-b border-[var(--line)] bg-[var(--surface-2)] text-[11px] font-semibold text-[var(--ink)]">
            <tr>
              <th className="px-4 py-3 w-[290px]">Capability</th>
              {ALL_ROLES.map((r) => (
                <th key={r} className="px-2 py-3 text-center">
                  <RoleBadge role={r} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((grp) => (
              <React.Fragment key={grp.name}>
                <tr className="border-t border-[var(--line)] bg-[var(--bg)]">
                  <td colSpan={ALL_ROLES.length + 1} className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                    {grp.name}
                  </td>
                </tr>
                {grp.items.map((def) => (
                  <tr key={def.key} className="border-t border-[var(--line)] hover:bg-[var(--surface-2)]/35">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-[var(--ink)]">{def.label}</div>
                      <div className="text-[11px] text-[var(--ink-3)]">{def.description}</div>
                    </td>
                    {ALL_ROLES.map((role) => {
                      const locked =
                        role === 'Super Admin' ||
                        (role === 'Admin' && LOCKED_ADMIN_PERMS.includes(def.key));
                      const checked = locked ? true : Boolean(draft[role]?.[def.key]);
                      return (
                        <td key={role} className="px-2 py-2.5 text-center">
                          <label
                            className={`inline-flex items-center justify-center rounded-md p-1.5 ${
                              locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-[var(--surface-2)]'
                            }`}
                            title={
                              role === 'Super Admin'
                                ? 'Locked: Super Admin always holds full permissions'
                                : locked
                                  ? 'Locked for Admin safety'
                                  : `${role}: ${def.label}`
                            }
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={() => togglePerm(role, def.key)}
                              className="h-4 w-4 accent-[var(--primary)]"
                            />
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =========================================================================
   3. WORKFORCE, TEAMS & SHIFT SCHEDULING (Admin Only)
   ========================================================================= */
export function WorkforcePanel({ onOpenSecurity }: { onOpenSecurity: () => void }) {
  const { state, can, saveTeam, deleteTeam, saveShift, deleteShift, confirm, notify } = useWorkspace();

  const [teamModal, setTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [teamSaving, setTeamSaving] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [teamForm, setTeamForm] = useState({
    name: '',
    departmentId: state.departments[0]?.id || 'dep_support',
    leadId: state.agents[0]?.id || '',
    description: '',
    memberIds: [] as string[],
    routingMode: 'load_balanced' as RoutingStrategy,
    maxCapacityPerAgent: 12,
  });

  const [shiftModal, setShiftModal] = useState(false);
  const [editingShift, setEditingShift] = useState<WorkforceShift | null>(null);
  const [shiftSaving, setShiftSaving] = useState(false);
  const [shiftError, setShiftError] = useState<string | null>(null);
  const [shiftForm, setShiftForm] = useState({
    agentId: state.agents[0]?.id || '',
    label: 'Day Shift',
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    startTime: '09:00',
    endTime: '17:00',
    timezone: 'UTC+08:00',
    shiftType: 'Primary' as WorkforceShift['shiftType'],
    maxTickets: 12,
    active: true,
  });

  const openTicketCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tk of state.tickets) {
      if (tk.deleted || tk.spam || tk.status === 'Resolved' || tk.status === 'Closed') continue;
      if (tk.assigneeId) counts[tk.assigneeId] = (counts[tk.assigneeId] || 0) + 1;
    }
    return counts;
  }, [state.tickets]);

  if (!can('manageWorkforce')) {
    return (
      <AccessLockedCard
        title="Workforce & Shift Management Locked"
        description="Only Administrators (or roles granted Manage Workforce permission) can configure support teams, routing modes, agent shifts, and queue capacity."
      />
    );
  }

  const shifts = state.shifts || [];
  const strategy = state.security?.autoAssignStrategy || 'load_balanced';

  const openTeamCreate = () => {
    setEditingTeam(null);
    setTeamError(null);
    setTeamForm({
      name: '',
      departmentId: state.departments[0]?.id || 'dep_support',
      leadId: state.agents[0]?.id || '',
      description: '',
      memberIds: [],
      routingMode: 'load_balanced',
      maxCapacityPerAgent: state.security?.defaultMaxConcurrentTickets || 12,
    });
    setTeamModal(true);
  };

  const openTeamEdit = (team: Team) => {
    setEditingTeam(team);
    setTeamError(null);
    setTeamForm({
      name: team.name,
      departmentId: team.departmentId,
      leadId: team.leadId || '',
      description: team.description || '',
      memberIds: team.memberIds || [],
      routingMode: team.routingMode || 'load_balanced',
      maxCapacityPerAgent: team.maxCapacityPerAgent || 12,
    });
    setTeamModal(true);
  };

  const openShiftCreate = () => {
    setEditingShift(null);
    setShiftError(null);
    setShiftForm({
      agentId: state.agents.find((a) => a.active !== false)?.id || state.agents[0]?.id || '',
      label: 'Primary Day Shift',
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      startTime: '09:00',
      endTime: '17:00',
      timezone: 'UTC+08:00',
      shiftType: 'Primary',
      maxTickets: 12,
      active: true,
    });
    setShiftModal(true);
  };

  const openShiftEdit = (sh: WorkforceShift) => {
    setEditingShift(sh);
    setShiftError(null);
    setShiftForm({
      agentId: sh.agentId,
      label: sh.label,
      days: sh.days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      startTime: sh.startTime,
      endTime: sh.endTime,
      timezone: sh.timezone,
      shiftType: sh.shiftType,
      maxTickets: sh.maxTickets,
      active: sh.active,
    });
    setShiftModal(true);
  };

  const totalCapacity = state.agents
    .filter((a) => a.active !== false)
    .reduce((sum, a) => sum + (a.maxConcurrentTickets || 12), 0);
  const totalOpenAssigned = Object.values(openTicketCounts).reduce((a, b) => a + b, 0);
  const globalUtil = totalCapacity ? Math.min(100, Math.round((totalOpenAssigned / totalCapacity) * 100)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--ink)]">Workforce, Teams & Shifts</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Organize support squads, balance ticket capacity, and schedule coverage shifts across timezones.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={openShiftCreate} className={btnSecondary}>
            <CalendarClock className="h-3.5 w-3.5" />
            Add Shift
          </button>
          <button type="button" onClick={openTeamCreate} className={btnPrimary}>
            <Plus className="h-3.5 w-3.5" />
            New Team
          </button>
        </div>
      </div>

      <AdminLockBanner onOpenSecurity={onOpenSecurity} />

      {/* Capacity & Strategy Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="text-[11px] text-[var(--ink-3)]">Default Routing Strategy</div>
          <div className="mt-1 text-sm font-bold text-[var(--ink)]">{ROUTING_LABELS[strategy].label}</div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">{ROUTING_LABELS[strategy].desc}</div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="text-[11px] text-[var(--ink-3)]">Global Queue Utilization</div>
          <div className="font-mono-num mt-1 text-xl font-bold text-[var(--ink)]">
            {totalOpenAssigned} / {totalCapacity}{' '}
            <span className="text-xs font-medium text-[var(--ink-3)]">({globalUtil}%)</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${globalUtil}%`,
                backgroundColor: globalUtil >= 85 ? '#dc2626' : globalUtil >= 65 ? '#d97706' : '#2563eb',
              }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="text-[11px] text-[var(--ink-3)]">Teams & Active Shifts</div>
          <div className="font-mono-num mt-1 text-xl font-bold text-[var(--ink)]">
            {state.teams.length} Teams · {shifts.filter((s) => s.active).length} Shifts
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">
            {state.agents.filter((a) => a.active !== false).length} active agents staffed
          </div>
        </div>
      </div>

      {/* Live Capacity Bars */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
        <div className="text-xs font-bold text-[var(--ink)]">Live Agent Capacity Utilization</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {state.agents.map((ag) => {
            const load = openTicketCounts[ag.id] || 0;
            const cap = ag.maxConcurrentTickets || 12;
            const pct = Math.min(100, Math.round((load / Math.max(1, cap)) * 100));
            return (
              <div key={ag.id} className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar name={ag.name} src={ag.avatarUrl} size={26} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--ink)]">{ag.name}</div>
                      <div className="truncate text-[10px] text-[var(--ink-3)]">
                        {ag.active === false ? 'Suspended' : ag.shiftLabel || 'Standard Shift'}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[var(--ink)]">
                    {load}/{cap}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct}%`,
                      backgroundColor:
                        ag.active === false
                          ? '#94a3b8'
                          : pct >= 90
                          ? '#dc2626'
                          : pct >= 70
                          ? '#d97706'
                          : '#16a34a',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Workforce Teams */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
          <UsersRound className="h-4 w-4 text-[var(--ink-2)]" />
          Workforce Teams ({state.teams.length})
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {state.teams.map((team) => {
            const dept = state.departments.find((d) => d.id === team.departmentId);
            const lead = state.agents.find((a) => a.id === team.leadId);
            const members = team.memberIds
              .map((id) => state.agents.find((a) => a.id === id))
              .filter((a): a is Agent => Boolean(a));
            return (
              <div key={team.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[var(--ink)]">{team.name}</div>
                    <div className="text-[11px] text-[var(--ink-3)]">
                      {dept?.name || 'General'} · {ROUTING_LABELS[team.routingMode || 'load_balanced'].label}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openTeamEdit(team)}
                      className="rounded p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                      aria-label={`Edit ${team.name}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirm({
                          title: `Delete team "${team.name}"?`,
                          description: 'Agents remain active but will be unassigned from this team.',
                          confirmLabel: 'Delete Team',
                          tone: 'danger',
                        });
                        if (!ok) return;
                        const res = await deleteTeam(team.id);
                        if (!res.ok) notify(res.error || 'Could not delete team', 'error');
                      }}
                      className="rounded p-1.5 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
                      aria-label={`Delete ${team.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {team.description && <p className="text-xs text-[var(--ink-2)]">{team.description}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5 text-[11px]">
                  <span className="text-[var(--ink-3)]">
                    Lead: <span className="font-semibold text-[var(--ink)]">{lead?.name || 'Unassigned'}</span>
                  </span>
                  <span className="font-mono-num text-[var(--ink-2)]">
                    {members.length} members · cap {team.maxCapacityPerAgent || 12}/agent
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Shift Schedule Planner */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div className="text-xs font-bold text-[var(--ink)]">Shift Schedule Planner ({shifts.length})</div>
          <button type="button" onClick={openShiftCreate} className="text-xs font-medium text-[var(--ink)] hover:underline">
            + Add Shift
          </button>
        </div>
        {shifts.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[var(--ink-3)]">No shifts scheduled yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-[var(--surface-2)]/60 text-[11px] text-[var(--ink-3)]">
                <tr>
                  <th className="px-4 py-2">Agent</th>
                  <th className="px-3 py-2">Shift & Type</th>
                  <th className="px-3 py-2">Days</th>
                  <th className="px-3 py-2">Hours</th>
                  <th className="px-3 py-2">Capacity</th>
                  <th className="px-3 py-2">Active</th>
                  <th className="px-4 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {shifts.map((sh) => {
                  const ag = state.agents.find((a) => a.id === sh.agentId);
                  return (
                    <tr key={sh.id} className={!sh.active ? 'opacity-60' : ''}>
                      <td className="px-4 py-2.5 font-medium text-[var(--ink)]">{ag?.name || sh.agentId}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[var(--ink)]">{sh.label}</div>
                        <div className="text-[10px] text-[var(--ink-3)]">{sh.shiftType}</div>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-[var(--ink-2)]">{sh.days.join(', ')}</td>
                      <td className="px-3 py-2.5 font-mono-num text-[11px] text-[var(--ink)]">
                        {sh.startTime}–{sh.endTime}
                        <div className="text-[10px] text-[var(--ink-3)]">{sh.timezone}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-[var(--ink)]">{sh.maxTickets}</td>
                      <td className="px-3 py-2.5">
                        <ToggleSwitch
                          label={`Toggle shift ${sh.label}`}
                          checked={sh.active}
                          onChange={(next) => void saveShift({ ...sh, active: next })}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openShiftEdit(sh)}
                            className="rounded p-1 text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
                            aria-label="Edit shift"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: `Remove shift "${sh.label}"?`,
                                description: 'This removes the scheduled coverage block from the planner.',
                                confirmLabel: 'Remove Shift',
                                tone: 'danger',
                              });
                              if (!ok) return;
                              const res = await deleteShift(sh.id);
                              if (!res.ok) notify(res.error || 'Could not remove shift', 'error');
                            }}
                            className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--red-soft)] hover:text-[var(--red)]"
                            aria-label="Delete shift"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Team Modal */}
      <Modal
        open={teamModal}
        onClose={() => setTeamModal(false)}
        title={editingTeam ? `Edit Team · ${editingTeam.name}` : 'Create Workforce Team'}
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setTeamError(null);
            setTeamSaving(true);
            const res = await saveTeam({
              id: editingTeam?.id,
              name: teamForm.name.trim(),
              departmentId: teamForm.departmentId,
              leadId: teamForm.leadId || undefined,
              description: teamForm.description.trim(),
              memberIds: teamForm.memberIds,
              routingMode: teamForm.routingMode,
              maxCapacityPerAgent: Math.max(1, Number(teamForm.maxCapacityPerAgent) || 12),
            });
            setTeamSaving(false);
            if (!res.ok) {
              setTeamError(res.error || 'Could not save team.');
              return;
            }
            setTeamModal(false);
          }}
          className="space-y-3"
        >
          {teamError && <InlineAlert tone="error" message={teamError} />}
          <div>
            <InputLabel required>Team Name</InputLabel>
            <input
              required
              value={teamForm.name}
              onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
              placeholder="e.g. Escalations Response"
              className={fieldClass}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel>Department</InputLabel>
              <select
                value={teamForm.departmentId}
                onChange={(e) => setTeamForm({ ...teamForm, departmentId: e.target.value })}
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
              <InputLabel>Team Lead</InputLabel>
              <select
                value={teamForm.leadId}
                onChange={(e) => setTeamForm({ ...teamForm, leadId: e.target.value })}
                className={fieldClass}
              >
                <option value="">No lead</option>
                {state.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.role})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel>Routing Strategy</InputLabel>
              <select
                value={teamForm.routingMode}
                onChange={(e) => setTeamForm({ ...teamForm, routingMode: e.target.value as RoutingStrategy })}
                className={fieldClass}
              >
                {(Object.keys(ROUTING_LABELS) as RoutingStrategy[]).map((m) => (
                  <option key={m} value={m}>
                    {ROUTING_LABELS[m].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <InputLabel>Capacity / Agent</InputLabel>
              <input
                type="number"
                min={1}
                max={200}
                value={teamForm.maxCapacityPerAgent}
                onChange={(e) => setTeamForm({ ...teamForm, maxCapacityPerAgent: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <InputLabel>Description</InputLabel>
            <input
              value={teamForm.description}
              onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })}
              placeholder="Primary queue focus & escalation notes"
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Members</InputLabel>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {state.agents.map((ag) => {
                const checked = teamForm.memberIds.includes(ag.id);
                return (
                  <label
                    key={ag.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      checked
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                        : 'border-[var(--line)] text-[var(--ink-2)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setTeamForm((prev) => ({
                          ...prev,
                          memberIds: checked
                            ? prev.memberIds.filter((id) => id !== ag.id)
                            : [...prev.memberIds, ag.id],
                        }))
                      }
                    />
                    <span className="truncate">{ag.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTeamModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <LoadingButton type="submit" loading={teamSaving} loadingText="Saving…" className={btnPrimary}>
              {editingTeam ? 'Save Team' : 'Create Team'}
            </LoadingButton>
          </div>
        </form>
      </Modal>

      {/* Shift Modal */}
      <Modal
        open={shiftModal}
        onClose={() => setShiftModal(false)}
        title={editingShift ? 'Edit Shift Schedule' : 'Add Shift Schedule'}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setShiftError(null);
            setShiftSaving(true);
            const res = await saveShift({
              id: editingShift?.id,
              agentId: shiftForm.agentId,
              label: shiftForm.label.trim(),
              days: shiftForm.days.length ? shiftForm.days : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
              startTime: shiftForm.startTime,
              endTime: shiftForm.endTime,
              timezone: shiftForm.timezone.trim() || 'UTC',
              shiftType: shiftForm.shiftType,
              maxTickets: Math.max(1, Number(shiftForm.maxTickets) || 12),
              active: shiftForm.active,
            });
            setShiftSaving(false);
            if (!res.ok) {
              setShiftError(res.error || 'Could not save shift.');
              return;
            }
            setShiftModal(false);
          }}
          className="space-y-3"
        >
          {shiftError && <InlineAlert tone="error" message={shiftError} />}
          <div>
            <InputLabel required>Agent</InputLabel>
            <select
              required
              value={shiftForm.agentId}
              onChange={(e) => setShiftForm({ ...shiftForm, agentId: e.target.value })}
              className={fieldClass}
            >
              {state.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.role})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>Shift Label</InputLabel>
              <input
                required
                value={shiftForm.label}
                onChange={(e) => setShiftForm({ ...shiftForm, label: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Type</InputLabel>
              <select
                value={shiftForm.shiftType}
                onChange={(e) =>
                  setShiftForm({ ...shiftForm, shiftType: e.target.value as WorkforceShift['shiftType'] })
                }
                className={fieldClass}
              >
                <option value="Primary">Primary</option>
                <option value="Backup">Backup</option>
                <option value="On-Call">On-Call</option>
                <option value="Weekend">Weekend</option>
              </select>
            </div>
          </div>
          <div>
            <InputLabel>Days</InputLabel>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const on = shiftForm.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() =>
                      setShiftForm((prev) => ({
                        ...prev,
                        days: on ? prev.days.filter((d) => d !== day) : [...prev.days, day],
                      }))
                    }
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                      on
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-fg)]'
                        : 'border-[var(--line)] text-[var(--ink-2)]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <InputLabel>Start</InputLabel>
              <input
                type="time"
                value={shiftForm.startTime}
                onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>End</InputLabel>
              <input
                type="time"
                value={shiftForm.endTime}
                onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Max Tickets</InputLabel>
              <input
                type="number"
                min={1}
                max={200}
                value={shiftForm.maxTickets}
                onChange={(e) => setShiftForm({ ...shiftForm, maxTickets: Number(e.target.value) })}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <InputLabel>Timezone</InputLabel>
            <input
              value={shiftForm.timezone}
              onChange={(e) => setShiftForm({ ...shiftForm, timezone: e.target.value })}
              placeholder="UTC+08:00"
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShiftModal(false)} className={btnSecondary}>
              Cancel
            </button>
            <LoadingButton type="submit" loading={shiftSaving} loadingText="Saving…" className={btnPrimary}>
              {editingShift ? 'Update Shift' : 'Add Shift'}
            </LoadingButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* =========================================================================
   4. SECURITY, ADMIN PASSCODE LOCK & AUDIT LOG (Admin Only)
   ========================================================================= */
export function SecurityPoliciesPanel() {
  const {
    state,
    can,
    adminAuthStatus,
    refreshAdminAuthStatus,
    setupAdminPasscode,
    unlockAdminSession,
    lockAdminSession,
    saveSecuritySettings,
    fetchAdminAudit,
    confirm,
  } = useWorkspace();

  const [policy, setPolicy] = useState<SecuritySettings>(
    () => state.security || DEFAULT_SECURITY_SETTINGS
  );
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyError, setPolicyError] = useState<string | null>(null);

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [auditEntries, setAuditEntries] = useState<AdminAuditEntry[]>(state.adminAudit || []);
  const [auditLoading, setAuditLoading] = useState(false);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    const list = await fetchAdminAudit();
    if (list.length) setAuditEntries(list);
    setAuditLoading(false);
  }, [fetchAdminAudit]);

  useEffect(() => {
    if (state.security) setPolicy(state.security);
  }, [state.security]);

  useEffect(() => {
    if (can('manageSecurity') || can('viewAdminAudit')) {
      void refreshAdminAuthStatus();
      void loadAudit();
    }
  }, [can, loadAudit, refreshAdminAuthStatus]);

  if (!can('manageSecurity')) {
    return (
      <AccessLockedCard
        title="Security & Access Policies Locked"
        description="Only Administrators can configure session timeouts, MFA policies, allowed email domains, Admin passcode protection, or inspect security audit logs."
      />
    );
  }

  const handleSavePolicy = async () => {
    setPolicyError(null);
    setSavingPolicy(true);
    const res = await saveSecuritySettings(policy);
    setSavingPolicy(false);
    if (!res.ok) {
      setPolicyError(res.error || 'Could not update security policy.');
      return;
    }
    void loadAudit();
  };

  const handleClaimOrUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!adminAuthStatus.lockActive) {
      if (passcode.length < 8) {
        setAuthError('Passcode must be at least 8 characters long.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setAuthError('Passcodes do not match.');
        return;
      }
      setAuthBusy(true);
      const res = await setupAdminPasscode(passcode);
      setAuthBusy(false);
      if (!res.ok) {
        setAuthError(res.error || 'Could not enable passcode lock.');
        return;
      }
      setPasscode('');
      setConfirmPasscode('');
      void loadAudit();
    } else {
      setAuthBusy(true);
      const res = await unlockAdminSession(passcode);
      setAuthBusy(false);
      if (!res.ok) {
        setAuthError(res.error || 'Invalid Admin passcode.');
        return;
      }
      setPasscode('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--ink)]">Security, Passcode & Audit Log</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Harden Admin governance actions, manage access rules, and review privileged change history.
          </p>
        </div>
        <LoadingButton
          type="button"
          loading={savingPolicy}
          loadingText="Saving…"
          onClick={() => void handleSavePolicy()}
          className={btnPrimary}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Save Security Policy
        </LoadingButton>
      </div>

      {policyError && <InlineAlert tone="error" message={policyError} />}

      {/* Admin Passcode Protection Card */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--ink)]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[var(--ink)]">Admin Passcode Protection</h3>
                {adminAuthStatus.sessionValid ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--green-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--green)]">
                    <CheckCircle2 className="h-3 w-3" />
                    Unlocked
                  </span>
                ) : adminAuthStatus.lockActive ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--amber)]">
                    <Lock className="h-3 w-3" />
                    Locked
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-2)]">
                    <ShieldAlert className="h-3 w-3" />
                    Not Claimed Yet
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[var(--ink-3)]">
                {adminAuthStatus.envConfigured
                  ? 'Managed securely via the server ADMIN_ACCESS_PASSCODE environment secret.'
                  : adminAuthStatus.claimed
                  ? 'Stored as a salted scrypt hash on disk. Unlocking issues a memory-only session token.'
                  : 'Claim an Admin passcode (min 8 chars) to gate agent creation, RBAC changes, workforce edits, and backups.'}
              </p>
            </div>
          </div>
          {adminAuthStatus.sessionValid && (
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Log out & lock Admin session?',
                  description:
                    'You will need to enter your Admin passcode again to manage agents, RBAC, workforce, or security settings.',
                  confirmLabel: 'Yes, Log Out',
                  cancelLabel: 'No',
                  tone: 'danger',
                });
                if (!ok) return;
                await lockAdminSession();
              }}
              className={btnDanger}
            >
              <Lock className="h-3.5 w-3.5" />
              Lock Session
            </button>
          )}
        </div>

        {!adminAuthStatus.sessionValid && (
          <form onSubmit={handleClaimOrUnlock} className="space-y-3 border-t border-[var(--line)] pt-4">
            {authError && <InlineAlert tone="error" message={authError} />}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <InputLabel required>
                  {adminAuthStatus.lockActive ? 'Enter Admin Passcode' : 'New Admin Passcode (min 8 chars)'}
                </InputLabel>
                <input
                  required
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                  className={fieldClass}
                />
              </div>
              {!adminAuthStatus.lockActive && (
                <div>
                  <InputLabel required>Confirm Passcode</InputLabel>
                  <input
                    required
                    type="password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    className={fieldClass}
                  />
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--ink-3)]">
                Tokens stay strictly in memory and clear when you lock or switch roles.
              </span>
              <LoadingButton type="submit" loading={authBusy} loadingText="Verifying…" className={btnPrimary}>
                <Unlock className="h-3.5 w-3.5" />
                {adminAuthStatus.lockActive ? 'Unlock Admin Session' : 'Claim & Enable Lock'}
              </LoadingButton>
            </div>
          </form>
        )}
      </div>

      {/* Policy Settings */}
      <div className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
          <div>
            <InputLabel>Session Timeout (minutes)</InputLabel>
            <input
              type="number"
              min={15}
              max={1440}
              value={policy.sessionTimeoutMins}
              onChange={(e) => setPolicy({ ...policy, sessionTimeoutMins: Number(e.target.value) || 480 })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Data Retention (days)</InputLabel>
            <input
              type="number"
              min={30}
              max={3650}
              value={policy.dataRetentionDays}
              onChange={(e) => setPolicy({ ...policy, dataRetentionDays: Number(e.target.value) || 365 })}
              className={fieldClass}
            />
          </div>
          <div>
            <InputLabel>Default Auto-Assign Routing</InputLabel>
            <select
              value={policy.autoAssignStrategy}
              onChange={(e) => setPolicy({ ...policy, autoAssignStrategy: e.target.value as RoutingStrategy })}
              className={fieldClass}
            >
              {(Object.keys(ROUTING_LABELS) as RoutingStrategy[]).map((m) => (
                <option key={m} value={m}>
                  {ROUTING_LABELS[m].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <InputLabel>Default Max Tickets per Agent</InputLabel>
            <input
              type="number"
              min={1}
              max={200}
              value={policy.defaultMaxConcurrentTickets}
              onChange={(e) => setPolicy({ ...policy, defaultMaxConcurrentTickets: Number(e.target.value) || 12 })}
              className={fieldClass}
            />
          </div>
          <div className="sm:col-span-2">
            <InputLabel>Allowed Email Domains (comma-separated)</InputLabel>
            <input
              value={policy.allowedEmailDomains}
              onChange={(e) => setPolicy({ ...policy, allowedEmailDomains: e.target.value })}
              placeholder="idesk.app, company.com"
              className={fieldClass}
            />
          </div>
        </div>

        {[
          {
            key: 'requireMfaForAdmins' as const,
            title: 'Require MFA for Admins',
            desc: 'Mandate multi-factor verification for administrator access policies',
          },
          {
            key: 'enforceStrongPasswords' as const,
            title: 'Enforce Strong Passwords',
            desc: 'Require strong credential complexity for privileged accounts',
          },
          {
            key: 'publicPortalEnabled' as const,
            title: 'Public Customer Support Portal',
            desc: 'Allow customers to submit tickets via Live Chat, Email, WhatsApp, Messenger & IG',
          },
          {
            key: 'auditLoggingEnabled' as const,
            title: 'Privileged Audit Logging',
            desc: 'Record RBAC, agent provisioning, team, shift, and security edits',
          },
          {
            key: 'allowAgentExport' as const,
            title: 'Allow Agent CSV Exports',
            desc: 'Permit non-admin roles with Export permission to download reports',
          },
        ].map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-sm font-semibold text-[var(--ink)]">{item.title}</div>
              <div className="text-xs text-[var(--ink-3)]">{item.desc}</div>
            </div>
            <ToggleSwitch
              label={item.title}
              checked={Boolean(policy[item.key])}
              onChange={(next) => setPolicy({ ...policy, [item.key]: next })}
            />
          </div>
        ))}
      </div>

      {/* Admin Audit Log */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div className="text-xs font-bold text-[var(--ink)]">Privileged Admin Audit Log</div>
          <button
            type="button"
            disabled={auditLoading}
            onClick={() => void loadAudit()}
            className="inline-flex items-center gap-1 text-xs text-[var(--ink-2)] hover:underline disabled:opacity-50"
          >
            {auditLoading ? <Spinner className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
            Refresh
          </button>
        </div>
        {auditEntries.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[var(--ink-3)]">No admin events recorded yet.</div>
        ) : (
          <div className="max-h-72 divide-y divide-[var(--line)] overflow-y-auto">
            {auditEntries.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-2)]">
                      {ev.category}
                    </span>
                    <span className="font-semibold text-[var(--ink)]">{ev.action}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--ink-3)]">
                    By {ev.actorName} ({ev.actorRole}) · Target: {ev.target}
                  </div>
                </div>
                <span className="shrink-0 font-mono-num text-[10px] text-[var(--ink-3)]">
                  {formatDateTime(ev.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
