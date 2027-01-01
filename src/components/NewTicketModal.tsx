import React, { useMemo, useState } from 'react';
import { BookOpen, Plus, Search, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { TicketChannel, TicketClassification, TicketPriority, TicketStatus } from '../types';
import { ALL_CHANNELS, getArticleKbId } from '../utils';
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
  const [relatedArticleIds, setRelatedArticleIds] = useState<string[]>([]);
  const [kbQuery, setKbQuery] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const kbCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    state.articles.forEach((a, idx) => map.set(a.id, getArticleKbId(a, idx)));
    return map;
  }, [state.articles]);

  const matchingArticles = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    return state.articles
      .filter((a) => a.status !== 'Archived')
      .filter((a) => {
        if (!q) return true;
        const code = kbCodeMap.get(a.id) || '';
        return `${code} ${a.title} ${a.category} ${a.tags.join(' ')}`.toLowerCase().includes(q);
      })
      .slice(0, 6);
  }, [state.articles, kbQuery, kbCodeMap]);

  const toggleKbArticle = (articleId: string) => {
    setRelatedArticleIds((prev) =>
      prev.includes(articleId) ? prev.filter((id) => id !== articleId) : [...prev, articleId]
    );
  };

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
        relatedArticleIds,
      });

      notify(`Ticket #${created.ticketNumber} created`, 'success');
      setSubject('');
      setDescription('');
      setTags('');
      setRelatedArticleIds([]);
      setKbQuery('');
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

        {/* Attach Related KB Articles */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
              <BookOpen className="h-3.5 w-3.5 text-[var(--ink-3)]" />
              Attach Related Knowledge Base Articles
            </span>
            <span className="font-mono-num text-[11px] text-[var(--ink-3)]">
              {relatedArticleIds.length} attached
            </span>
          </div>

          {relatedArticleIds.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {relatedArticleIds.map((id) => {
                const art = state.articles.find((a) => a.id === id);
                if (!art) return null;
                const code = kbCodeMap.get(id) || getArticleKbId(art);
                return (
                  <span
                    key={id}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[var(--primary)]/35 bg-[var(--primary-soft)]/50 px-2 py-1 text-[11px] text-[var(--ink)]"
                  >
                    <span className="shrink-0 font-mono-num text-[10px] font-bold">
                      {code}
                    </span>
                    <span className="max-w-[190px] truncate">{art.title}</span>
                    <button
                      type="button"
                      onClick={() => toggleKbArticle(id)}
                      aria-label={`Remove ${code}`}
                      className="rounded p-0.5 text-[var(--ink-3)] hover:bg-[var(--surface)] hover:text-[var(--red)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              value={kbQuery}
              onChange={(e) => setKbQuery(e.target.value)}
              placeholder="Search KB ID (e.g. KB-1001), title, or tag to attach..."
              className="h-8 w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] pl-8 pr-2.5 text-xs focus:border-[var(--primary)] focus:outline-none"
            />
          </div>

          {matchingArticles.length > 0 && (
            <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">
              {matchingArticles.map((art) => {
                const isAttached = relatedArticleIds.includes(art.id);
                const code = kbCodeMap.get(art.id) || getArticleKbId(art);
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => toggleKbArticle(art.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                      isAttached
                        ? 'border-[var(--primary)]/40 bg-[var(--primary-soft)]/35'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--ink)]">
                        {code}
                      </span>
                      <span className="truncate font-medium text-[var(--ink)]">{art.title}</span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[var(--primary-ink)]">
                      {isAttached ? (
                        'Attached'
                      ) : (
                        <>
                          <Plus className="h-3 w-3" />
                          Attach
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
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
