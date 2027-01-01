import React, { useMemo, useState } from 'react';
import { Download, Mail, MapPin, Phone, Plus, Search, Ticket as TicketIcon, Trash2, Users, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Customer } from '../types';
import { exportCsv, formatRelativeTime } from '../utils';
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

export function CustomersView({
  onCreateTicketFor,
}: {
  onCreateTicketFor: (customerId: string) => void;
}) {
  const { state, saveCustomer, deleteCustomer, openTicket, notify, confirm, can } = useWorkspace();
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'All' | Customer['tier']>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    title: '',
    accountId: state.accounts[0]?.id || '',
    tier: 'Standard' as Customer['tier'],
    location: '',
    timezone: 'UTC',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.customers.filter((c) => {
      if (tierFilter !== 'All' && c.tier !== tierFilter) return false;
      if (!q) return true;
      const acc = state.accounts.find((a) => a.id === c.accountId);
      return `${c.name} ${c.email} ${c.location} ${acc?.name || ''}`.toLowerCase().includes(q);
    });
  }, [state.customers, state.accounts, query, tierFilter]);

  const selectedCustomer = state.customers.find((c) => c.id === selectedId) || null;
  const customerTickets = selectedCustomer
    ? state.tickets.filter((t) => t.customerId === selectedCustomer.id && !t.deleted)
    : [];

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      title: '',
      accountId: state.accounts[0]?.id || '',
      tier: 'Standard',
      location: '',
      timezone: 'UTC',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      email: c.email,
      phone: c.phone,
      title: c.title,
      accountId: c.accountId,
      tier: c.tier,
      location: c.location,
      timezone: c.timezone,
      notes: c.notes,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    const saved = saveCustomer({ ...(editing ? { id: editing.id } : {}), ...form });
    setSelectedId(saved.id);
    setModalOpen(false);
  };

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">Contacts</h2>
            <p className="text-xs text-[var(--ink-3)]">
              {state.customers.length} customer contacts across {state.accounts.length} accounts.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {can('exportData') && (
              <button
                type="button"
                onClick={() => {
                  exportCsv('idesk-contacts.csv', [
                    ['Name', 'Email', 'Phone', 'Title', 'Account', 'Tier', 'Location'],
                    ...filtered.map((c) => [
                      c.name,
                      c.email,
                      c.phone,
                      c.title,
                      state.accounts.find((a) => a.id === c.accountId)?.name || '',
                      c.tier,
                      c.location,
                    ]),
                  ]);
                  notify(`Exported ${filtered.length} contacts`, 'success');
                }}
                className={btnSecondary}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
            {can('manageCustomers') && (
              <button type="button" onClick={openAdd} className={btnPrimary}>
                <Plus className="h-3.5 w-3.5" />
                Add Contact
              </button>
            )}
          </div>
        </div>

        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contacts..."
              className="h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-8 pr-3 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
            {(['All', 'VIP', 'Standard', 'At Risk'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setTierFilter(tier)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                  tierFilter === tier
                    ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="No contacts match"
              description="Try another filter or add a new contact."
            />
          ) : (
            <table className="w-full min-w-[700px] border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-[var(--line)] bg-[var(--surface-2)] text-[11px] font-semibold text-[var(--ink-2)]">
                <tr>
                  <th className="px-4 py-2.5">Contact</th>
                  <th className="px-4 py-2.5">Account</th>
                  <th className="px-4 py-2.5">Tier</th>
                  <th className="px-4 py-2.5">Location</th>
                  <th className="px-4 py-2.5 text-right">Tickets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filtered.map((c) => {
                  const acc = state.accounts.find((a) => a.id === c.accountId);
                  const count = state.tickets.filter(
                    (t) => t.customerId === c.id && !t.deleted
                  ).length;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={`cursor-pointer transition-colors hover:bg-[var(--surface-2)] ${
                        selectedId === c.id ? 'bg-[var(--primary-soft)]/50' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={c.name} size={30} />
                          <div>
                            <div className="font-semibold text-[var(--ink)]">{c.name}</div>
                            <div className="text-[11px] text-[var(--ink-3)]">{c.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-2)]">{acc?.name || '—'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold ${
                            c.tier === 'VIP'
                              ? 'text-[var(--primary-ink)]'
                              : c.tier === 'At Risk'
                              ? 'text-[var(--red)]'
                              : 'text-[var(--ink-2)]'
                          }`}
                        >
                          {c.tier}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--ink-3)]">{c.location}</td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold text-[var(--ink)]">
                        {count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Contact Profile Drawer (docked on xl+, slide-over below xl) */}
      {selectedCustomer && (
        <>
          <aside className="hidden w-80 shrink-0 flex-col border-l border-[var(--line)] bg-[var(--surface)] xl:flex">
            <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--ink)]">Contact Details</span>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close contact details"
                className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div className="flex items-center gap-3">
                <Avatar name={selectedCustomer.name} size={46} />
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-[var(--ink)]">{selectedCustomer.name}</h3>
                  <div className="truncate text-xs text-[var(--ink-3)]">{selectedCustomer.title}</div>
                  <div className="mt-0.5 text-[11px] font-medium text-[var(--primary-ink)]">
                    {selectedCustomer.tier}
                  </div>
                </div>
              </div>

              <div className="flex gap-2">
                {can('createTickets') && (
                  <button
                    type="button"
                    onClick={() => onCreateTicketFor(selectedCustomer.id)}
                    className={`${btnPrimary} flex-1`}
                  >
                    <TicketIcon className="h-3.5 w-3.5" />
                    New Ticket
                  </button>
                )}
                {can('manageCustomers') && (
                  <button
                    type="button"
                    onClick={() => openEdit(selectedCustomer)}
                    className={btnSecondary}
                  >
                    Edit
                  </button>
                )}
                {can('deleteCustomers') && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Delete contact "${selectedCustomer.name}"?`,
                        description: 'This will remove the contact from your directory. Existing tickets will remain in the queue.',
                        confirmLabel: 'Delete Contact',
                        tone: 'danger',
                      });
                      if (!ok) return;
                      deleteCustomer(selectedCustomer.id);
                      setSelectedId(null);
                    }}
                    aria-label="Delete contact"
                    className={`${btnSecondary} px-2.5`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-2 border-t border-[var(--line)] pt-4 text-xs">
                <div className="flex items-center gap-2 text-[var(--ink-2)]">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                  <span className="truncate">{selectedCustomer.email}</span>
                </div>
                {selectedCustomer.phone && (
                  <div className="flex items-center gap-2 font-mono-num text-[var(--ink-2)]">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                    <span>{selectedCustomer.phone}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-[var(--ink-2)]">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                  <span>
                    {selectedCustomer.location} · {selectedCustomer.timezone}
                  </span>
                </div>
              </div>

              {selectedCustomer.notes && (
                <div className="border-t border-[var(--line)] pt-4">
                  <div className="text-[11px] font-semibold text-[var(--ink-3)]">Agent Notes</div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
                    {selectedCustomer.notes}
                  </p>
                </div>
              )}

              <div className="border-t border-[var(--line)] pt-4">
                <div className="mb-2 text-[11px] font-semibold text-[var(--ink-3)]">
                  Ticket History ({customerTickets.length})
                </div>
                <div className="space-y-2">
                  {customerTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openTicket(t.id)}
                      className="block w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-left hover:border-[var(--primary)]"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-mono-num font-semibold text-[var(--primary-ink)]">
                          #{t.ticketNumber}
                        </span>
                        <StatusIndicator status={t.status} />
                      </div>
                      <div className="mt-1 text-xs font-medium text-[var(--ink)]">{t.subject}</div>
                      <div className="mt-1 text-[10px] text-[var(--ink-3)]">
                        Updated {formatRelativeTime(t.updatedAt)}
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
                <span className="text-xs font-semibold text-[var(--ink)]">Contact Details</span>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Close contact details"
                  className="rounded p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                <div className="flex items-center gap-3">
                  <Avatar name={selectedCustomer.name} size={46} />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[var(--ink)]">{selectedCustomer.name}</h3>
                    <div className="truncate text-xs text-[var(--ink-3)]">{selectedCustomer.title}</div>
                    <div className="mt-0.5 text-[11px] font-medium text-[var(--primary-ink)]">
                      {selectedCustomer.tier}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  {can('createTickets') && (
                    <button
                      type="button"
                      onClick={() => onCreateTicketFor(selectedCustomer.id)}
                      className={`${btnPrimary} flex-1`}
                    >
                      <TicketIcon className="h-3.5 w-3.5" />
                      New Ticket
                    </button>
                  )}
                  {can('manageCustomers') && (
                    <button
                      type="button"
                      onClick={() => openEdit(selectedCustomer)}
                      className={btnSecondary}
                    >
                      Edit
                    </button>
                  )}
                  {can('deleteCustomers') && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirm({
                          title: `Delete contact "${selectedCustomer.name}"?`,
                          description: 'This will remove the contact from your directory. Existing tickets will remain in the queue.',
                          confirmLabel: 'Delete Contact',
                          tone: 'danger',
                        });
                        if (!ok) return;
                        deleteCustomer(selectedCustomer.id);
                        setSelectedId(null);
                      }}
                      aria-label="Delete contact"
                      className={`${btnSecondary} px-2.5`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-2 border-t border-[var(--line)] pt-4 text-xs">
                  <div className="flex items-center gap-2 text-[var(--ink-2)]">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                    <span className="truncate">{selectedCustomer.email}</span>
                  </div>
                  {selectedCustomer.phone && (
                    <div className="flex items-center gap-2 font-mono-num text-[var(--ink-2)]">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                      <span>{selectedCustomer.phone}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-[var(--ink-2)]">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                    <span>
                      {selectedCustomer.location} · {selectedCustomer.timezone}
                    </span>
                  </div>
                </div>
                {selectedCustomer.notes && (
                  <div className="border-t border-[var(--line)] pt-4">
                    <div className="text-[11px] font-semibold text-[var(--ink-3)]">Agent Notes</div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
                      {selectedCustomer.notes}
                    </p>
                  </div>
                )}
                <div className="border-t border-[var(--line)] pt-4">
                  <div className="mb-2 text-[11px] font-semibold text-[var(--ink-3)]">
                    Ticket History ({customerTickets.length})
                  </div>
                  <div className="space-y-2">
                    {customerTickets.map((t) => (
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
                          <span className="font-mono-num font-semibold text-[var(--primary-ink)]">
                            #{t.ticketNumber}
                          </span>
                          <StatusIndicator status={t.status} />
                        </div>
                        <div className="mt-1 text-xs font-medium text-[var(--ink)]">{t.subject}</div>
                        <div className="mt-1 text-[10px] text-[var(--ink-3)]">
                          Updated {formatRelativeTime(t.updatedAt)}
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
        title={editing ? 'Edit Contact' : 'New Contact'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>Full Name</InputLabel>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel required>Email</InputLabel>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Phone</InputLabel>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Job Title</InputLabel>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Account</InputLabel>
              <select
                value={form.accountId}
                onChange={(e) => setForm({ ...form, accountId: e.target.value })}
                className={fieldClass}
              >
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <InputLabel>Segment / Tier</InputLabel>
              <select
                value={form.tier}
                onChange={(e) => setForm({ ...form, tier: e.target.value as Customer['tier'] })}
                className={fieldClass}
              >
                <option value="VIP">VIP</option>
                <option value="Standard">Standard</option>
                <option value="At Risk">At Risk</option>
              </select>
            </div>
            <div>
              <InputLabel>Location</InputLabel>
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel>Timezone</InputLabel>
              <input
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className={fieldClass}
              />
            </div>
          </div>
          <div>
            <InputLabel>Internal Notes</InputLabel>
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
              {editing ? 'Save Changes' : 'Create Contact'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
