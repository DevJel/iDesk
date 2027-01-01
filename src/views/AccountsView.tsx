import React, { useMemo, useState } from 'react';
import { Building2, Download, Globe, Plus, Search, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Account } from '../types';
import { exportCsv } from '../utils';
import {
  Avatar,
  btnPrimary,
  btnSecondary,
  EmptyState,
  fieldClass,
  InputLabel,
  Modal,
  StatusIndicator,
} from '../components/ui';

export function AccountsView() {
  const { state, saveAccount, deleteAccount, openTicket, notify, confirm, can } = useWorkspace();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);

  const [form, setForm] = useState({
    name: '',
    domain: '',
    industry: '',
    plan: 'Growth' as Account['plan'],
    ownerId: state.agents[0]?.id || 'ag_alex',
    slaTier: 'Standard Business',
    renewalDate: '2027-06-30',
    phone: '',
    website: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.accounts.filter(
      (a) =>
        !q ||
        `${a.name} ${a.domain} ${a.industry} ${a.plan}`.toLowerCase().includes(q)
    );
  }, [state.accounts, query]);

  const selected = state.accounts.find((a) => a.id === selectedId) || null;
  const linkedContacts = selected
    ? state.customers.filter((c) => c.accountId === selected.id)
    : [];
  const linkedTickets = selected
    ? state.tickets.filter((t) => t.accountId === selected.id && !t.deleted)
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const saved = saveAccount({ ...(editing ? { id: editing.id } : {}), ...form });
    setSelectedId(saved.id);
    setModalOpen(false);
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Accounts</h2>
            <p className="text-xs text-[var(--ink-3)]">
              Organizations, SLA contracts, and account renewal dates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {can('exportData') && (
              <button
                type="button"
                onClick={() => {
                  exportCsv('idesk-accounts.csv', [
                    ['Name', 'Domain', 'Industry', 'Plan', 'SLA Tier', 'Renewal Date', 'Phone'],
                    ...filtered.map((a) => [
                      a.name,
                      a.domain,
                      a.industry,
                      a.plan,
                      a.slaTier,
                      a.renewalDate,
                      a.phone,
                    ]),
                  ]);
                  notify(`Exported ${filtered.length} accounts`, 'success');
                }}
                className={btnSecondary}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
            {can('manageAccounts') && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setForm({
                    name: '',
                    domain: '',
                    industry: '',
                    plan: 'Growth',
                    ownerId: state.agents[0]?.id || 'ag_alex',
                    slaTier: 'Standard Business',
                    renewalDate: '2027-06-30',
                    phone: '',
                    website: '',
                    notes: '',
                  });
                  setModalOpen(true);
                }}
                className={btnPrimary}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Account
              </button>
            )}
          </div>
        </div>

        <div className="relative mb-4 w-72 max-w-full">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search accounts..."
            className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-8 pr-3 text-xs focus:border-[var(--primary)] focus:outline-none"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-6 w-6" />}
              title="No accounts found"
              description="Add an organization to group customer contacts and SLA policies."
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((acc) => {
                const owner = state.agents.find((a) => a.id === acc.ownerId);
                const openTickets = state.tickets.filter(
                  (t) =>
                    t.accountId === acc.id &&
                    !t.deleted &&
                    t.status !== 'Resolved' &&
                    t.status !== 'Closed'
                ).length;
                const contactCount = state.customers.filter((c) => c.accountId === acc.id).length;

                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setSelectedId(acc.id)}
                    className={`rounded-xl border bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--primary)] ${
                      selectedId === acc.id
                        ? 'border-[var(--primary)] bg-[var(--primary-soft)]/30'
                        : 'border-[var(--line)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-[var(--ink)]">
                          {acc.name}
                        </div>
                        <div className="mt-0.5 text-xs text-[var(--ink-3)]">
                          {acc.industry} · {acc.domain}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[var(--primary-ink)]">
                        {acc.plan}
                      </span>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-3 text-xs">
                      <div className="text-[var(--ink-2)]">
                        <span className="font-mono-num font-semibold text-[var(--ink)]">
                          {openTickets}
                        </span>{' '}
                        open ·{' '}
                        <span className="font-mono-num font-semibold text-[var(--ink)]">
                          {contactCount}
                        </span>{' '}
                        contacts
                      </div>
                      {owner && <Avatar name={owner.name} src={owner.avatarUrl} size={22} />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <>
          <aside className="hidden w-80 shrink-0 flex-col border-l border-[var(--line)] bg-[var(--surface)] xl:flex">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--ink)]">Account Profile</span>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close account profile"
                className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[var(--ink)]">{selected.name}</h3>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--ink-3)]">
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{selected.domain}</span>
                </div>
              </div>
              <div className="space-y-1.5 border-t border-[var(--line)] pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-[var(--ink-3)]">Plan</span>
                  <span className="font-semibold text-[var(--ink)]">{selected.plan}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-3)]">SLA Tier</span>
                  <span className="text-[var(--ink)]">{selected.slaTier}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-3)]">Renewal</span>
                  <span className="font-mono-num text-[var(--ink)]">{selected.renewalDate}</span>
                </div>
              </div>
              <div className="flex gap-2">
                {can('manageAccounts') && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(selected);
                      setForm({
                        name: selected.name,
                        domain: selected.domain,
                        industry: selected.industry,
                        plan: selected.plan,
                        ownerId: selected.ownerId,
                        slaTier: selected.slaTier,
                        renewalDate: selected.renewalDate,
                        phone: selected.phone,
                        website: selected.website,
                        notes: selected.notes,
                      });
                      setModalOpen(true);
                    }}
                    className={`${btnSecondary} flex-1`}
                  >
                    Edit Account
                  </button>
                )}
                {can('deleteCustomers') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Delete account "${selected.name}"?`,
                        description: 'This will permanently remove this organization record from your workspace.',
                        confirmLabel: 'Delete Account',
                        tone: 'danger',
                      });
                      if (!ok) return;
                      deleteAccount(selected.id);
                      setSelectedId(null);
                    }}
                    aria-label="Delete account"
                    className={`${btnSecondary} px-2.5`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="border-t border-[var(--line)] pt-3">
                <div className="mb-2 text-[11px] font-semibold text-[var(--ink-3)]">
                  Contacts ({linkedContacts.length})
                </div>
                <div className="space-y-2">
                  {linkedContacts.map((c) => (
                    <div key={c.id} className="flex items-center gap-2 text-xs">
                      <Avatar name={c.name} size={24} />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--ink)]">{c.name}</div>
                        <div className="truncate text-[11px] text-[var(--ink-3)]">{c.email}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="border-t border-[var(--line)] pt-3">
                <div className="mb-2 text-[11px] font-semibold text-[var(--ink-3)]">
                  Tickets ({linkedTickets.length})
                </div>
                <div className="space-y-2">
                  {linkedTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openTicket(t.id)}
                      className="block w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left hover:border-[var(--primary)]"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono-num text-[var(--primary-ink)]">
                          #{t.ticketNumber}
                        </span>
                        <StatusIndicator status={t.status} />
                      </div>
                      <div className="mt-1 truncate text-xs font-medium text-[var(--ink)]">
                        {t.subject}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* Mobile/Tablet/Laptop slide-over drawer */}
          <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
              onClick={() => setSelectedId(null)}
            />
            <aside className="relative z-10 flex h-full w-80 max-w-[92vw] flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
                <span className="text-xs font-semibold text-[var(--ink)]">Account Profile</span>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Close account profile"
                  className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-[var(--ink)]">{selected.name}</h3>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-[var(--ink-3)]">
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{selected.domain}</span>
                  </div>
                </div>
                <div className="space-y-1.5 border-t border-[var(--line)] pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-3)]">Plan</span>
                    <span className="font-semibold text-[var(--ink)]">{selected.plan}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-3)]">SLA Tier</span>
                    <span className="text-[var(--ink)]">{selected.slaTier}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-3)]">Renewal</span>
                    <span className="font-mono-num text-[var(--ink)]">{selected.renewalDate}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(selected);
                    setForm({
                      name: selected.name,
                      domain: selected.domain,
                      industry: selected.industry,
                      plan: selected.plan,
                      ownerId: selected.ownerId,
                      slaTier: selected.slaTier,
                      renewalDate: selected.renewalDate,
                      phone: selected.phone,
                      website: selected.website,
                      notes: selected.notes,
                    });
                    setModalOpen(true);
                  }}
                  className={`${btnSecondary} w-full`}
                >
                  Edit Account
                </button>
                <div className="border-t border-[var(--line)] pt-3">
                  <div className="mb-2 text-[11px] font-semibold text-[var(--ink-3)]">
                    Contacts ({linkedContacts.length})
                  </div>
                  <div className="space-y-2">
                    {linkedContacts.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-xs">
                        <Avatar name={c.name} size={24} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-[var(--ink)]">{c.name}</div>
                          <div className="truncate text-[11px] text-[var(--ink-3)]">{c.email}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-[var(--line)] pt-3">
                  <div className="mb-2 text-[11px] font-semibold text-[var(--ink-3)]">
                    Tickets ({linkedTickets.length})
                  </div>
                  <div className="space-y-2">
                    {linkedTickets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(null);
                          openTicket(t.id);
                        }}
                        className="block w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left hover:border-[var(--primary)]"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono-num text-[var(--primary-ink)]">
                            #{t.ticketNumber}
                          </span>
                          <StatusIndicator status={t.status} />
                        </div>
                        <div className="mt-1 truncate text-xs font-medium text-[var(--ink)]">
                          {t.subject}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Account' : 'New Account'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>Account Name</InputLabel>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Domain</InputLabel>
              <input
                value={form.domain}
                onChange={(e) => setForm({ ...form, domain: e.target.value })}
                placeholder="company.com"
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Industry</InputLabel>
              <input
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Plan</InputLabel>
              <select
                value={form.plan}
                onChange={(e) => setForm({ ...form, plan: e.target.value as Account['plan'] })}
                className={fieldClass}
              >
                <option value="Enterprise">Enterprise</option>
                <option value="Growth">Growth</option>
                <option value="Starter">Starter</option>
              </select>
            </div>
            <div>
              <InputLabel>SLA Tier</InputLabel>
              <select
                value={form.slaTier}
                onChange={(e) => setForm({ ...form, slaTier: e.target.value })}
                className={fieldClass}
              >
                {state.slaPolicies.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <InputLabel>Renewal Date</InputLabel>
              <input
                type="date"
                value={form.renewalDate}
                onChange={(e) => setForm({ ...form, renewalDate: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <InputLabel>Notes</InputLabel>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={fieldClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary}>
              {editing ? 'Save Account' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
