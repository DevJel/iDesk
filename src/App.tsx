import React, { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NewTicketModal } from './components/NewTicketModal';
import { PublicPortalModal } from './components/PublicPortalModal';
import { InlineAlert, WorkspaceSkeleton } from './components/ui';
import { useWorkspace, WorkspaceProvider } from './context/WorkspaceContext';
import { AccountsView } from './views/AccountsView';
import { ActivitiesView } from './views/ActivitiesView';
import { CustomersView } from './views/CustomersView';
import { DashboardView } from './views/DashboardView';
import { KnowledgeBaseView } from './views/KnowledgeBaseView';
import { LiveChatView } from './views/LiveChatView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { TicketsView } from './views/TicketsView';

type PortalTab = 'Chat' | 'Email' | 'WhatsApp' | 'Messenger' | 'Instagram';

function WorkspaceApp() {
  const {
    activeModule,
    setActiveModule,
    setSelectedTicketId,
    isLoading,
    syncError,
    clearSyncError,
    retrySync,
  } = useWorkspace();
  const [searchOpen, setSearchOpen] = useState(false);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const [portalChannel, setPortalChannel] = useState<PortalTab>('Chat');
  const [defaultCustomerId, setDefaultCustomerId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (inInput) return;

      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setDefaultCustomerId(undefined);
        setNewTicketOpen(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (e.key.toLowerCase() === 't' && e.shiftKey) {
        setActiveModule('tickets');
      } else if (e.key.toLowerCase() === 'c' && e.shiftKey) {
        setActiveModule('inbox');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveModule]);

  const openNewTicket = (customerId?: string) => {
    setDefaultCustomerId(customerId);
    setNewTicketOpen(true);
  };

  const openPortal = (channel: PortalTab = 'Chat') => {
    setPortalChannel(channel);
    setPortalOpen(true);
  };

  if (isLoading) {
    return <WorkspaceSkeleton />;
  }

  return (
    <>
      <AppShell
        onOpenSearch={() => setSearchOpen(true)}
        onNewTicket={() => openNewTicket()}
        onOpenPortal={openPortal}
      >
        {syncError && (
          <div className="px-4 pt-3 sm:px-6">
            <InlineAlert
              tone="error"
              message={syncError}
              onRetry={() => void retrySync()}
              retryLabel="Retry Save"
              onDismiss={clearSyncError}
            />
          </div>
        )}
        {activeModule === 'dashboard' && <DashboardView onOpenPortal={openPortal} />}
        {activeModule === 'inbox' && <LiveChatView onOpenPortal={openPortal} />}
        {activeModule === 'tickets' && (
          <TicketsView onNewTicket={() => openNewTicket()} />
        )}
        {activeModule === 'customers' && (
          <CustomersView onCreateTicketFor={(cid) => openNewTicket(cid)} />
        )}
        {activeModule === 'accounts' && <AccountsView />}
        {activeModule === 'kb' && <KnowledgeBaseView />}
        {activeModule === 'activities' && <ActivitiesView />}
        {activeModule === 'reports' && <ReportsView />}
        {activeModule === 'settings' && <SettingsView onOpenPortal={openPortal} />}
      </AppShell>

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNewTicket={() => openNewTicket()}
        onOpenPortal={openPortal}
      />

      <NewTicketModal
        open={newTicketOpen}
        onClose={() => setNewTicketOpen(false)}
        defaultCustomerId={defaultCustomerId}
      />

      <PublicPortalModal
        open={portalOpen}
        onClose={() => setPortalOpen(false)}
        defaultChannel={portalChannel}
        onOpenInbox={(ticketId) => {
          setPortalOpen(false);
          setSelectedTicketId(ticketId);
          setActiveModule('inbox');
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <WorkspaceApp />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
