import React, { useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { TicketChannel, TicketClassification, TicketPriority, TicketStatus } from '../types';
import { ALL_CHANNELS } from '../utils';
import { btnSecondary, fieldClass, InlineAlert, InputLabel, LoadingButton, Modal } from './ui';

export function NewTicketModal({
  open,
  onClose,
  defaultCustomerId,
}: {
  open: boolean;
  onClose: () => void;
  defaultCustomerId?: string;
}) {
  const { state, createTicket, openTicket, notify } = useWorkspace();
  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('existing');
  const [customerId, setCustomerId] = useState(defaultCustomerId || state.customers[0]?.id || '');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState(state.departments[0]?.id || 'dep_support');
  const [priority, setPriority] = useState<TicketPriority>('Normal');
  const [status, setStatus] = useState<TicketStatus>('Open');
  const [channel, setChannel] = useState<TicketChannel>('Email');
  const [classification, setClassification] = useState<TicketClassification>('Question');
  const [assigneeId, setAssigneeId] = useState<string>(state.currentAgentId);
  const [tags, setTags] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!subject.trim() || !description.trim()) {
      setFormError('Subject and description are required to create a ticket.');
      return;
    }
    if (customerMode === 'new') {
      if (!customerName.trim() || !customerEmail.trim()) {
        setFormError('Please enter both contact name and a valid email address.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
        setFormError('Please enter a valid email address.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const created = createTicket({
        subject: subject.trim(),
        description: description.trim(),
        customerId: customerMode === 'existing' ? customerId || defaultCustomerId : undefined,
        customerName: customerMode === 'new' ? customerName.trim() : undefined,
        customerEmail: customerMode === 'new' ? customerEmail.trim() : undefined,
        departmentId,
        priority,
        status,
        channel,
        classification,
        assigneeId: assigneeId === 'unassigned' ? null : assigneeId,
        tags: tags
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      });

      notify(`Ticket #${created.ticketNumber} created`, 'success');
      setSubject('');
      setDescription('');
      setTags('');
      setCustomerName('');
      setCustomerEmail('');
      setFormError(null);
      onClose();
      openTicket(created.id);
    } catch {
      setFormError('Could not create ticket. Please review the form and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Ticket"
      subtitle="Active SLA policies and workflow rules run automatically on creation."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && (
          <InlineAlert tone="error" message={formError} onDismiss={() => setFormError(null)} />
        )}
        <div className="flex items-center gap-2 rounded-lg bg-[var(--surface-2)] p-1">
          <button
            type="button"
            onClick={() => setCustomerMode('existing')}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              customerMode === 'existing'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-2)]'
            }`}
          >
            Existing Contact
          </button>
          <button
            type="button"
            onClick={() => setCustomerMode('new')}
            className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors ${
              customerMode === 'new'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-2)]'
            }`}
          >
            New Contact
          </button>
        </div>

        {customerMode === 'existing' ? (
          <div>
            <InputLabel required>Contact</InputLabel>
            <select
              value={customerId || defaultCustomerId || state.customers[0]?.id}
              onChange={(e) => setCustomerId(e.target.value)}
              className={fieldClass}
            >
              {state.customers.map((c) => {
                const acc = state.accounts.find((a) => a.id === c.accountId);
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.email}){acc ? ` · ${acc.name}` : ''}
                  </option>
                );
              })}
            </select>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <InputLabel required>Full Name</InputLabel>
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Jordan Reyes"
                className={fieldClass}
              />
            </div>
            <div>
              <InputLabel required>Email</InputLabel>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="jordan@company.com"
                className={fieldClass}
              />
            </div>
          </div>
        )}

        <div>
          <InputLabel required>Subject</InputLabel>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary of the issue or request"
            className={fieldClass}
            required
          />
        </div>

        <div>
          <InputLabel required>Description</InputLabel>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            placeholder="Include reproduction steps, affected account details, or urgency context..."
            className={fieldClass}
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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

          <div>
            <InputLabel>Priority</InputLabel>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TicketPriority)}
              className={fieldClass}
            >
              {(['Urgent', 'High', 'Normal', 'Low'] as TicketPriority[]).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <InputLabel>Channel</InputLabel>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as TicketChannel)}
              className={fieldClass}
            >
              {ALL_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div>
            <InputLabel>Status</InputLabel>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TicketStatus)}
              className={fieldClass}
            >
              {(['Open', 'In Progress', 'On Hold', 'Escalated'] as TicketStatus[]).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <InputLabel>Classification</InputLabel>
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value as TicketClassification)}
              className={fieldClass}
            >
              {(
                [
                  'Question',
                  'Incident',
                  'Problem',
                  'Feature Request',
                  'Billing',
                  'Bug',
                ] as TicketClassification[]
              ).map((cl) => (
                <option key={cl} value={cl}>
                  {cl}
                </option>
              ))}
            </select>
          </div>

          <div>
            <InputLabel>Assignee</InputLabel>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className={fieldClass}
            >
              <option value="unassigned">Unassigned</option>
              {state.agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <InputLabel>Tags (comma separated)</InputLabel>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="billing, vip, outage"
            className={fieldClass}
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] pt-4">
          <button type="button" onClick={onClose} disabled={submitting} className={btnSecondary}>
            Cancel
          </button>
          <LoadingButton type="submit" loading={submitting} loadingText="Creating…">
            Create Ticket
          </LoadingButton>
        </div>
      </form>
    </Modal>
  );
}
