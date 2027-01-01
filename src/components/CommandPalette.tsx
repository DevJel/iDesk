import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarClock,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Ticket as TicketIcon,
  User,
  BarChart3,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export function CommandPalette({
  open,
  onClose,
  onNewTicket,
  onOpenPortal,
}: {
  open: boolean;
  onClose: () => void;
  onNewTicket: () => void;
  onOpenPortal?: (channel?: 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram') => void;
}) {
  const { state, setActiveModule, openTicket, updateState } = useWorkspace();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tickets = state.tickets
      .filter((t) => !t.deleted)
      .filter(
        (t) =>
          !q ||
          t.subject.toLowerCase().includes(q) ||
          `#${t.ticketNumber}`.includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
      )
      .slice(0, 5);

    const customers = state.customers
      .filter(
        (c) =>
          q &&
          (c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q))
      )
      .slice(0, 4);

    const articles = state.articles
      .filter(
        (a) =>
          q &&
          (a.title.toLowerCase().includes(q) || a.category.toLowerCase().includes(q))
      )
      .slice(0, 3);

    return { tickets, customers, articles };
  }, [query, state.tickets, state.customers, state.articles]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-enter w-full max-w-xl overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
            placeholder="Jump to ticket #, contact, KB article, or run action..."
            className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--line)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--ink-3)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          <div className="px-2 py-1 text-[11px] font-semibold text-[var(--ink-3)]">Quick Actions</div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNewTicket();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-[var(--ink)] hover:bg-[var(--surface-2)]"
          >
            <Plus className="h-4 w-4 text-[var(--primary)]" />
            Create New Ticket
          </button>
          {onOpenPortal && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPortal('Chat');
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-[var(--ink)] hover:bg-[var(--surface-2)]"
            >
              <MessageSquare className="h-4 w-4 text-[var(--blue)]" />
              Open Public Customer Chat Portal
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              updateState((prev) => ({ ...prev, dark: !prev.dark }));
              onClose();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-[var(--ink)] hover:bg-[var(--surface-2)]"
          >
            {state.dark ? (
              <Sun className="h-4 w-4 text-[var(--amber)]" />
            ) : (
              <Moon className="h-4 w-4 text-[var(--primary)]" />
            )}
            Toggle {state.dark ? 'Light' : 'Dark'} Mode
          </button>

          {results.tickets.length > 0 && (
            <>
              <div className="mt-2 px-2 py-1 text-[11px] font-semibold text-[var(--ink-3)]">
                Tickets
              </div>
              {results.tickets.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    openTicket(ticket.id);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--surface-2)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TicketIcon className="h-4 w-4 shrink-0 text-[var(--ink-3)]" />
                    <span className="font-mono-num text-xs text-[var(--ink-3)]">
                      #{ticket.ticketNumber}
                    </span>
                    <span className="truncate text-[var(--ink)]">{ticket.subject}</span>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--ink-3)]">{ticket.status}</span>
                </button>
              ))}
            </>
          )}

          {results.customers.length > 0 && (
            <>
              <div className="mt-2 px-2 py-1 text-[11px] font-semibold text-[var(--ink-3)]">
                Contacts
              </div>
              {results.customers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveModule('customers');
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--surface-2)]"
                >
                  <User className="h-4 w-4 text-[var(--ink-3)]" />
                  <span className="text-[var(--ink)]">{c.name}</span>
                  <span className="text-xs text-[var(--ink-3)]">{c.email}</span>
                </button>
              ))}
            </>
          )}

          {results.articles.length > 0 && (
            <>
              <div className="mt-2 px-2 py-1 text-[11px] font-semibold text-[var(--ink-3)]">
                Knowledge Base
              </div>
              {results.articles.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setActiveModule('kb');
                    onClose();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--surface-2)]"
                >
                  <BookOpen className="h-4 w-4 text-[var(--ink-3)]" />
                  <span className="truncate text-[var(--ink)]">{a.title}</span>
                </button>
              ))}
            </>
          )}

          <div className="mt-2 px-2 py-1 text-[11px] font-semibold text-[var(--ink-3)]">Modules</div>
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { id: 'inbox', label: 'Live Chat', icon: MessageSquare },
              { id: 'tickets', label: 'Tickets', icon: TicketIcon },
              { id: 'customers', label: 'Contacts', icon: User },
              { id: 'accounts', label: 'Accounts', icon: Building2 },
              { id: 'activities', label: 'Activities', icon: CalendarClock },
              { id: 'reports', label: 'Analytics', icon: BarChart3 },
              { id: 'settings', label: 'Setup', icon: Settings },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveModule(item.id as Parameters<typeof setActiveModule>[0]);
                  onClose();
                }}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
