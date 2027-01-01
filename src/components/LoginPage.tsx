import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  Headphones,
  Info,
  Lock,
  Mail,
  MessageSquare,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { btnPrimary, fieldClass, InlineAlert, InputLabel, LoadingButton } from './ui';

const SETUP_CONTACT_EMAIL = 'hello@work.jelvan.pro';

export function LoginPage({ onOpenPortal }: { onOpenPortal?: () => void }) {
  const { authStatus, loginWithPassword } = useWorkspace();
  const contactEmail = authStatus.setupContactEmail || SETUP_CONTACT_EMAIL;
  const notConfigured = !authStatus.hasCredentials;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = username.trim();
    if (!normalized || !password) {
      setError('Enter your username and password to sign in.');
      return;
    }

    setSubmitting(true);
    const res = await loginWithPassword(normalized, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Invalid username or password.');
      return;
    }
    setPassword('');
  };

  return (
    <div className="grid min-h-[100dvh] w-full bg-[var(--bg)] text-[var(--ink)] lg:grid-cols-[1.08fr_1fr]">
      {/* Left Brand Column (Desktop) */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-neutral-950 p-12 text-white lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <div className="relative z-10 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-neutral-950 shadow-sm">
            <Headphones className="h-5 w-5" />
          </span>
          <div>
            <div className="text-lg font-bold tracking-tight">iDesk</div>
            <div className="text-[11px] font-medium text-neutral-400">Support Operations</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-8">
          <div className="space-y-4">
            <h1 className="text-4xl font-bold leading-[1.12] tracking-tight text-white">
              Every customer conversation, secured in one console.
            </h1>
            <p className="text-sm leading-relaxed text-neutral-400">
              Manage tickets, live chat, email, social channels, SLAs, and your Knowledge Base with
              tiered role-based access control and full auditability.
            </p>
          </div>

          <div className="space-y-4 border-t border-white/10 pt-8">
            <div className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white">
                <MessageSquare className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">Omnichannel Ticket Routing</div>
                <div className="text-xs text-neutral-400">
                  Live chat, email, WhatsApp, Messenger, and Instagram routed into one queue.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">Tiered Account Governance</div>
                <div className="text-xs text-neutral-400">
                  Super Admin provisions Admin credentials. Admins manage agent profiles and access.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white">
                <BookOpen className="h-4 w-4" />
              </span>
              <div>
                <div className="text-sm font-semibold text-white">Knowledge Base & AI Triage</div>
                <div className="text-xs text-neutral-400">
                  Indexed KB articles with sequential IDs, ticket attachments, and tiered routing.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-neutral-500">
          Authorized personnel only. All sign-ins and administrative actions are logged.
        </div>
      </div>

      {/* Right Auth Card Column */}
      <div className="flex flex-col items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[420px]">
          {/* Mobile Brand Header */}
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-fg)]">
              <Headphones className="h-4 w-4" />
            </span>
            <div>
              <div className="text-base font-bold tracking-tight text-[var(--ink)]">iDesk</div>
              <div className="text-[11px] text-[var(--ink-3)]">Support Operations</div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm sm:p-8">
            <div className="mb-6">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-2)]">
                <Lock className="h-3 w-3" />
                Workspace Sign In
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
                Sign in to iDesk
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-3)]">
                Enter your provisioned username and password to access the support console.
              </p>
            </div>

            {notConfigured && (
              <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-xs text-[var(--ink-2)]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-2)]" />
                <div className="leading-relaxed">
                  No workspace accounts have been provisioned yet. Email{' '}
                  <a
                    href={`mailto:${contactEmail}?subject=iDesk%20Workspace%20Setup`}
                    className="font-semibold text-[var(--ink)] underline underline-offset-2"
                  >
                    {contactEmail}
                  </a>{' '}
                  for setup or a customized ticketing system.
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error && <InlineAlert tone="error" message={error} onDismiss={() => setError(null)} />}

              <div>
                <InputLabel required>Username</InputLabel>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    className={`${fieldClass} pl-9`}
                  />
                </div>
              </div>

              <div>
                <InputLabel required>Password</InputLabel>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={`${fieldClass} pl-9 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--ink-3)] hover:text-[var(--ink)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <LoadingButton
                type="submit"
                loading={submitting}
                loadingText="Signing in…"
                className={`${btnPrimary} w-full justify-center py-2.5`}
              >
                Sign In
                <ArrowRight className="h-4 w-4" />
              </LoadingButton>
            </form>

            <div className="mt-6 border-t border-[var(--line)] pt-5 text-center">
              <div className="text-[11px] text-[var(--ink-3)]">
                Self-signup is disabled. Need setup or a customized ticketing system?
              </div>
              <a
                href={`mailto:${contactEmail}?subject=iDesk%20Setup%20%2F%20Custom%20Ticketing%20Inquiry`}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-2)]"
              >
                <Mail className="h-3.5 w-3.5" />
                {contactEmail}
              </a>
              <p className="mt-3 text-[11px] text-[var(--ink-3)]">
                Admin credentials are issued by the Super Admin. Agent profiles are managed by your Admin.
              </p>
            </div>
          </div>

          {onOpenPortal && authStatus.allowPublicPortal && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={onOpenPortal}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--ink-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Customer? Open Support Portal
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
