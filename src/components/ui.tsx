import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Info,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import type { TicketChannel, TicketPriority, TicketStatus } from '../types';
import { avatarColorFor, getInitials, PRIORITY_COLORS, STATUS_COLORS } from '../utils';

export function Avatar({
  name,
  src,
  size = 32,
  className = '',
}: {
  name: string;
  src?: string;
  size?: number;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = getInitials(name);
  const bg = avatarColorFor(name);

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{ width: size, height: size }}
        className={`idesk-avatar-img shrink-0 rounded-full object-cover border border-[var(--line)] ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={name}
      style={{
        width: size,
        height: size,
        backgroundColor: bg,
        fontSize: Math.max(10, Math.round(size * 0.37)),
      }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none ${className}`}
    >
      {initials}
    </span>
  );
}

export function StatusIndicator({ status }: { status: TicketStatus }) {
  const styles = STATUS_COLORS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles.bg} ${styles.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${styles.dot}`} aria-hidden="true" />
      {status}
    </span>
  );
}

export function PriorityLabel({ priority }: { priority: TicketPriority }) {
  const styles = PRIORITY_COLORS[priority];
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${styles.text}`}
    >
      {priority === 'Urgent' && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
      {priority}
    </span>
  );
}

export function ChannelIcon({
  channel,
  className = 'h-3.5 w-3.5',
  colored = false,
}: {
  channel: TicketChannel;
  className?: string;
  colored?: boolean;
}) {
  const colorStyle = colored
    ? channel === 'WhatsApp'
      ? { color: '#16a34a' }
      : channel === 'Messenger'
      ? { color: '#0084ff' }
      : channel === 'Instagram'
      ? { color: '#e1306c' }
      : channel === 'Chat'
      ? { color: '#2563eb' }
      : channel === 'Web'
      ? { color: '#0d9488' }
      : channel === 'Phone'
      ? { color: '#d97706' }
      : channel === 'Social'
      ? { color: '#7c3aed' }
      : { color: '#64748b' }
    : undefined;

  switch (channel) {
    case 'Email':
      return <Mail className={className} style={colorStyle} />;
    case 'Chat':
      return <MessageSquare className={className} style={colorStyle} />;
    case 'WhatsApp':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={colorStyle} aria-hidden="true">
          <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.87 9.87 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91A9.85 9.85 0 0 0 19.05 4.9 9.85 9.85 0 0 0 12.04 2Zm5.78 14.08c-.24.68-1.41 1.31-1.95 1.38-.5.07-1.13.1-1.82-.11-.42-.13-.96-.31-1.65-.61-2.91-1.25-4.81-4.18-4.96-4.38-.14-.19-1.18-1.57-1.18-2.99 0-1.42.75-2.12 1.01-2.41.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.58.17.29.75 1.23 1.6 1.99 1.1.98 2.02 1.28 2.31 1.42.29.15.46.12.63-.07.17-.19.72-.84.91-1.13.2-.29.39-.24.65-.14.27.1 1.69.8 1.98.94.29.15.48.22.55.34.07.12.07.7-.17 1.38Z" />
        </svg>
      );
    case 'Messenger':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} style={colorStyle} aria-hidden="true">
          <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.87c.17-.08.36-.1.55-.06.91.25 1.87.38 2.88.38 5.64 0 10-4.13 10-9.7S17.64 2 12 2Zm6 7.46-2.93 4.67a1.5 1.5 0 0 1-2.17.4l-2.34-1.75a.6.6 0 0 0-.72 0l-3.16 2.4c-.42.32-.97-.18-.69-.63l2.93-4.67a1.5 1.5 0 0 1 2.17-.4l2.34 1.75a.6.6 0 0 0 .72 0l3.16-2.4c.42-.32.97.18.69.63Z" />
        </svg>
      );
    case 'Instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} style={colorStyle} aria-hidden="true">
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      );
    case 'Phone':
      return <Phone className={className} style={colorStyle} />;
    case 'Web':
      return <Globe className={className} style={colorStyle} />;
    case 'Social':
      return <Share2 className={className} style={colorStyle} />;
  }
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
        checked ? 'bg-[var(--primary)]' : 'bg-[var(--line-2)]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full shadow-sm transition-transform ${
          checked ? 'translate-x-[18px] bg-[var(--primary-fg)]' : 'translate-x-[3px] bg-white'
        }`}
      />
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
  fullScreen = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  fullScreen?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/45 ${fullScreen ? "p-0" : "p-3 backdrop-blur-[1px] sm:p-4"}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`animate-enter flex w-full flex-col overflow-hidden border border-[var(--line)] bg-[var(--surface)] shadow-2xl ${fullScreen ? "h-[100dvh] max-h-[100dvh] max-w-none rounded-none" : `max-h-[92dvh] rounded-xl ${maxWidth}`}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--ink)]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--ink-3)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-[var(--ink-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 ${fullScreen ? "sm:px-8 sm:py-7" : ""}`}>{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={`animate-spin shrink-0 ${className}`} aria-hidden="true" />;
}

export function LoadingButton({
  loading,
  loadingText,
  children,
  className = btnPrimary,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  loadingText?: string;
}) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${className} ${loading ? 'opacity-80 cursor-wait' : ''}`}
    >
      {loading && <Spinner className="h-3.5 w-3.5" />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}

export function InlineAlert({
  tone = 'error',
  title,
  message,
  onRetry,
  retryLabel = 'Retry',
  onDismiss,
  className = '',
}: {
  tone?: 'error' | 'warning' | 'info' | 'success';
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
  className?: string;
}) {
  const palette =
    tone === 'error'
      ? {
          wrap: 'border-[var(--red)]/30 bg-[var(--red-soft)] text-[var(--red)]',
          Icon: AlertCircle,
        }
      : tone === 'warning'
      ? {
          wrap: 'border-[var(--amber)]/30 bg-[var(--amber-soft)] text-[var(--amber)]',
          Icon: AlertTriangle,
        }
      : tone === 'success'
      ? {
          wrap: 'border-[var(--green)]/30 bg-[var(--green-soft)] text-[var(--green)]',
          Icon: CheckCircle2,
        }
      : {
          wrap: 'border-[var(--line-2)] bg-[var(--surface-2)] text-[var(--ink-2)]',
          Icon: Info,
        };
  const Icon = palette.Icon;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs ${palette.wrap} ${className}`}
    >
      <div className="flex min-w-0 items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0">
          {title && <div className="font-semibold">{title}</div>}
          <div className={title ? 'opacity-90' : 'font-medium'}>{message}</div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-current/30 bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer"
          >
            {retryLabel}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss alert"
            className="rounded p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Yes',
  cancelLabel = 'No',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open || loading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  const displayConfirm = /^yes\b/i.test(confirmLabel.trim())
    ? confirmLabel
    : `Yes, ${confirmLabel}`;
  const displayCancel = /^no\b/i.test(cancelLabel.trim())
    ? cancelLabel
    : cancelLabel.trim().toLowerCase() === 'cancel'
    ? 'No'
    : `No, ${cancelLabel}`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="animate-enter w-full max-w-md rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl"
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              tone === 'danger'
                ? 'bg-[var(--red-soft)] text-[var(--red)]'
                : 'bg-[var(--primary-soft)] text-[var(--primary-ink)]'
            }`}
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-[var(--ink)]">{title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{description}</p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className={btnSecondary}
          >
            {displayCancel}
          </button>
          <LoadingButton
            type="button"
            loading={loading}
            onClick={onConfirm}
            className={
              tone === 'danger'
                ? 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--red-solid)] px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer'
                : btnPrimary
            }
          >
            {displayConfirm}
          </LoadingButton>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--bg)] text-[var(--ink)]" role="status" aria-label="Loading workspace">
      <div className="hidden w-56 shrink-0 border-r border-[var(--line)] bg-[var(--surface)] p-3 md:flex md:flex-col md:gap-2">
        <div className="mb-3 h-8 w-28 animate-pulse rounded-lg bg-[var(--surface-2)]" />
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-8 w-full animate-pulse rounded-lg bg-[var(--surface-2)]" />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 items-center justify-between border-b border-[var(--line)] bg-[var(--surface)] px-5">
          <div className="h-5 w-32 animate-pulse rounded bg-[var(--surface-2)]" />
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 animate-pulse rounded-lg bg-[var(--surface-2)]" />
            <div className="h-8 w-8 animate-pulse rounded-full bg-[var(--surface-2)]" />
          </div>
        </div>
        <div className="flex-1 space-y-5 p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl border border-[var(--line)] bg-[var(--surface)]" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="h-72 animate-pulse rounded-xl border border-[var(--line)] bg-[var(--surface)] lg:col-span-2" />
            <div className="h-72 animate-pulse rounded-xl border border-[var(--line)] bg-[var(--surface)]" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary-ink)]">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[var(--ink)]">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-[var(--ink-3)]">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function InputLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1 block text-xs font-medium text-[var(--ink-2)]">
      {children}
      {required && <span className="ml-0.5 text-[var(--red)]">*</span>}
    </label>
  );
}

export const fieldClass =
  'w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)] transition-colors focus:border-[var(--primary)] focus:outline-none disabled:opacity-60';

export const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--primary)] px-3.5 py-2 text-xs font-semibold text-[var(--primary-fg)] transition-colors hover:bg-[var(--primary-2)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const btnSecondary =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] transition-colors hover:bg-[var(--surface-2)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const btnDanger =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--red-solid)] px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';

export const btnGhost =
  'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ink-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer';
