import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Keyboard,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Ticket as TicketIcon,
  Users,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { NavModule } from '../types';
import { getSlaInfo, I18N } from '../utils';
import { Avatar, btnPrimary, btnSecondary, Modal, Spinner } from './ui';
import { RoleBadge } from './AdminGovernancePanels';
import { ChangePasswordModal } from './ChangePasswordModal';

export function AppShell({
  onOpenSearch,
  onNewTicket,
  onOpenPortal,
  children,
}: {
  onOpenSearch: () => void;
  onNewTicket: () => void;
  onOpenPortal?: (channel?: 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram') => void;
  children: React.ReactNode;
}) {
  const {
    state,
    currentAgent,
    activeModule,
    setActiveModule,
    openTicket,
    updateState,
    toasts,
    dismissToast,
    isSyncing,
    can,
    confirm,
    adminAuthStatus,
    lockAdminSession,
    logoutUser,
  } = useWorkspace();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const labels = I18N[state.language];
  const openCount = state.tickets.filter(
    (t) => !t.deleted && !t.spam && t.status !== 'Closed' && t.status !== 'Resolved'
  ).length;
  const breachedCount = state.tickets.filter(
    (t) => !t.deleted && !t.spam && getSlaInfo(t).state === 'breached'
  ).length;
  const unreadNotifs = state.notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Close mobile drawer when switching modules
  const handleSelectModule = (id: NavModule) => {
    setActiveModule(id);
    setMobileNavOpen(false);
  };

  const inboxCount = state.tickets.filter(
    (t) =>
      !t.deleted &&
      !t.spam &&
      t.status !== 'Closed' &&
      (t.channel === 'Chat' ||
        t.channel === 'WhatsApp' ||
        t.channel === 'Messenger' ||
        t.channel === 'Instagram')
  ).length;

  const navItems: Array<{
    id: NavModule;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: labels.dashboard, icon: LayoutDashboard },
    { id: 'inbox', label: labels.inbox, icon: MessageSquare, badge: inboxCount },
    { id: 'tickets', label: labels.tickets, icon: TicketIcon, badge: openCount },
    { id: 'customers', label: labels.customers, icon: Users },
    { id: 'accounts', label: labels.accounts, icon: Building2 },
    { id: 'kb', label: labels.kb, icon: BookOpen },
    { id: 'activities', label: labels.activities, icon: CalendarClock },
    { id: 'reports', label: labels.reports, icon: BarChart3 },
    { id: 'settings', label: labels.settings, icon: Settings },
  ];

  const currentNavLabel = navItems.find((n) => n.id === activeModule)?.label || 'iDesk';

  const renderSidebarContent = (isMobileDrawer: boolean) => (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] px-3.5">
        <button
          type="button"
          onClick={() => handleSelectModule('dashboard')}
          className="flex min-w-0 items-center gap-2.5 text-left"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-fg)]">
            <Headphones className="h-4 w-4" />
          </span>
          {(isMobileDrawer || !collapsed) && (
            <span className="truncate text-base font-bold tracking-tight text-[var(--ink)] whitespace-nowrap">
              iDesk
            </span>
          )}
        </button>
        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-md p-1.5 text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-md p-1 text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-2" aria-label="Primary modules">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          const showLabels = isMobileDrawer || !collapsed;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectModule(item.id)}
              title={!showLabels ? item.label : undefined}
              className={`group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 text-sm font-medium transition-colors cursor-pointer md:py-2 ${
                active
                  ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                {showLabels && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </span>
              {showLabels && typeof item.badge === 'number' && item.badge > 0 && (
                <span
                  className={`font-mono-num text-[11px] font-semibold ${
                    active ? 'text-[var(--primary-ink)]' : 'text-[var(--ink-3)]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-[var(--line)] p-2">
        {(isMobileDrawer || !collapsed) && breachedCount > 0 && (
          <button
            type="button"
            onClick={() => handleSelectModule('tickets')}
            className="mb-2 flex w-full items-center justify-between rounded-lg bg-[var(--red-soft)] px-2.5 py-2 text-left text-xs font-medium text-[var(--red)] transition-opacity hover:opacity-90"
          >
            <span className="truncate">Overdue SLA</span>
            <span className="font-mono-num font-bold">{breachedCount}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setShortcutsOpen(true);
            setMobileNavOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--ink-3)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
        >
          <Keyboard className="h-4 w-4 shrink-0" />
          {(isMobileDrawer || !collapsed) && <span className="whitespace-nowrap">Shortcuts</span>}
        </button>
      </div>
    </>
  );

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      {/* Desktop / Tablet Rail (md+) */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[var(--line)] bg-[var(--surface)] transition-[width] duration-200 md:flex ${
          collapsed ? 'w-16' : 'w-56'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer (< md) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-black/45 backdrop-blur-[1px]" aria-hidden="true" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 flex h-full w-64 max-w-[82vw] flex-col border-r border-[var(--line)] bg-[var(--surface)] shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface)] px-3 sm:gap-4 sm:px-5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-2 text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)] md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
              {currentNavLabel}
            </h1>
            <button
              type="button"
              onClick={onOpenSearch}
              className="hidden h-8 w-48 items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-xs text-[var(--ink-3)] transition-colors hover:border-[var(--line-2)] md:flex lg:w-72"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{labels.searchPlaceholder}</span>
              </span>
              <kbd className="hidden font-mono-num text-[10px] text-[var(--ink-3)] lg:inline">⌘K</kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search"
              className="rounded-lg p-2 text-[var(--ink-2)] hover:bg-[var(--surface-2)] md:hidden"
            >
              <Search className="h-4 w-4" />
            </button>

            {isSyncing && (
              <span
                className="hidden items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)] lg:inline-flex"
                aria-live="polite"
              >
                <Spinner className="h-3 w-3" />
                Saving…
              </span>
            )}

            {onOpenPortal && (
              <button
                type="button"
                onClick={() => onOpenPortal('Chat')}
                className={`${btnSecondary} px-2.5 sm:px-3`}
                aria-label="Open Public Customer Portal"
                title="Open Public Customer Portal"
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden lg:inline">Public Chat</span>
              </button>
            )}

            {can('createTickets') && (
              <button
                type="button"
                onClick={onNewTicket}
                className={`${btnPrimary} px-2.5 sm:px-3.5`}
                aria-label={labels.newTicket}
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{labels.newTicket}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => updateState((prev) => ({ ...prev, dark: !prev.dark }))}
              aria-label={`Switch to ${state.dark ? 'light' : 'dark'} theme`}
              className="rounded-lg p-2 text-[var(--ink-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
            >
              {state.dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative rounded-lg p-2 text-[var(--ink-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--red-solid)] px-1 font-mono-num text-[9px] font-bold text-white">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="animate-enter fixed left-3 right-3 top-16 z-40 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-80">
                  <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
                    <span className="text-xs font-semibold text-[var(--ink)]">Notifications</span>
                    {unreadNotifs > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            notifications: prev.notifications.map((n) => ({ ...n, read: true })),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-[60dvh] overflow-y-auto divide-y divide-[var(--line)] sm:max-h-80">
                    {state.notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-[var(--ink-3)]">
                        All caught up
                      </div>
                    ) : (
                      state.notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            updateState((prev) => ({
                              ...prev,
                              notifications: prev.notifications.map((item) =>
                                item.id === n.id ? { ...item, read: true } : item
                              ),
                            }));
                            if (n.ticketId) openTicket(n.ticketId);
                            setNotifOpen(false);
                          }}
                          className={`flex w-full flex-col gap-0.5 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)] ${
                            !n.read ? 'bg-[var(--primary-soft)]/40' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--ink)]">{n.title}</span>
                            <span className="shrink-0 text-[10px] text-[var(--ink-3)]">{n.time}</span>
                          </div>
                          <span className="text-xs text-[var(--ink-2)]">{n.body}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Agent Profile Switcher */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2 rounded-lg p-1 transition-colors hover:bg-[var(--surface-2)] lg:pr-2"
                aria-label="Account menu"
              >
                <Avatar name={currentAgent.name} src={currentAgent.avatarUrl} size={28} />
                <span className="hidden text-xs font-medium text-[var(--ink)] lg:inline whitespace-nowrap">
                  {currentAgent.name.split(' ')[0]}
                </span>
              </button>

              {profileOpen && (
                <div className="animate-enter fixed left-3 right-3 top-16 z-40 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-11 sm:w-64">
                  <div className="border-b border-[var(--line)] px-4 py-3">
                    <div className="text-xs font-semibold text-[var(--ink)]">{currentAgent.name}</div>
                    <div className="truncate text-[11px] text-[var(--ink-3)]">
                      {currentAgent.role} · {currentAgent.email}
                    </div>
                  </div>
                  <div className="border-b border-[var(--line)] p-2">
                    <div className="px-2 py-1 text-[10px] font-semibold text-[var(--ink-3)]">
                      Availability
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['Online', 'Away', 'Offline'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              agents: prev.agents.map((a) =>
                                a.id === currentAgent.id ? { ...a, presence: status } : a
                              ),
                            }))
                          }
                          className={`rounded-md py-1.5 text-[11px] font-medium ${
                            currentAgent.presence === status
                              ? 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
                              : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-0.5 p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setChangePwOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)] sm:py-1.5"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Change Password
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule('settings');
                        setProfileOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)] sm:py-1.5"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Workspace Setup
                    </button>
                    {adminAuthStatus?.sessionValid && (
                      <button
                        type="button"
                        onClick={async () => {
                          setProfileOpen(false);
                          const ok = await confirm({
                            title: 'Lock elevated Admin session?',
                            description: 'Your elevated Admin passcode session will end and require your passcode to unlock again.',
                            confirmLabel: 'Yes, Lock',
                            cancelLabel: 'No',
                            tone: 'danger',
                          });
                          if (!ok) return;
                          await lockAdminSession();
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-[var(--red)] hover:bg-[var(--red-soft)] sm:py-1.5"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Lock Admin Session
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setProfileOpen(false);
                        const ok = await confirm({
                          title: `Sign out ${currentAgent.name}?`,
                          description: 'Your active session will be revoked and you will be returned to the sign-in screen.',
                          confirmLabel: 'Yes, Sign Out',
                          cancelLabel: 'No',
                          tone: 'danger',
                        });
                        if (!ok) return;
                        await logoutUser();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-xs text-[var(--red)] hover:bg-[var(--red-soft)] sm:py-1.5"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Module Content */}
        <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      </div>

      {/* Toast Stack */}
      <div className="fixed bottom-4 left-4 right-4 z-50 flex flex-col gap-2 sm:left-auto">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="animate-enter flex items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink)] shadow-lg"
          >
            <span className="min-w-0">{toast.message}</span>
            <div className="flex shrink-0 items-center gap-2">
              {toast.undoAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.undoAction?.();
                    dismissToast(toast.id);
                  }}
                  className="font-semibold text-[var(--primary)] hover:underline"
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-[var(--ink-3)] hover:text-[var(--ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Keyboard Shortcuts Reference Modal */}
      <Modal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard Shortcuts"
        subtitle="Navigate iDesk quickly without lifting your hands from the keyboard."
        maxWidth="max-w-md"
      >
        <div className="divide-y divide-[var(--line)] text-sm">
          {[
            { key: '⌘ / Ctrl + K', desc: 'Open quick search & command palette' },
            { key: 'N', desc: 'Create new ticket' },
            { key: '/', desc: 'Open quick search' },
            { key: 'Shift + T', desc: 'Jump to Tickets queue' },
            { key: 'Shift + C', desc: 'Jump to Live Chat inbox' },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-xs text-[var(--ink-2)]">{item.desc}</span>
              <kbd className="shrink-0 rounded border border-[var(--line)] bg-[var(--surface-2)] px-2 py-0.5 font-mono-num text-[11px] font-medium text-[var(--ink)]">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>
      </Modal>

      <ChangePasswordModal open={changePwOpen} onClose={() => setChangePwOpen(false)} />
    </div>
  );
}
