import React, { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { btnPrimary, btnSecondary, fieldClass, InlineAlert, InputLabel, LoadingButton, Modal } from './ui';

export function ChangePasswordModal({
  open,
  forced = false,
  onClose,
}: {
  open: boolean;
  forced?: boolean;
  onClose?: () => void;
}) {
  const { changePassword, logoutUser, currentAgent } = useWorkspace();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasMinLen = newPassword.length >= 8;
  const hasLetterAndNum = /[A-Za-z]/.test(newPassword) && /\d/.test(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!forced && !currentPassword) {
      setError('Enter your current password.');
      return;
    }
    if (!hasMinLen || !hasLetterAndNum) {
      setError('New password must be at least 8 characters and include both a letter and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    const res = await changePassword(currentPassword, newPassword);
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'Could not update password.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    if (!forced) onClose?.();
  };

  if (forced) {
    return (
      <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[var(--bg)] px-5 py-10 text-[var(--ink)]">
        <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-fg)]">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[var(--ink)]">Set Your Password</h1>
              <p className="text-xs text-[var(--ink-3)]">{currentAgent.email}</p>
            </div>
          </div>
          <p className="mb-5 text-xs leading-relaxed text-[var(--ink-2)]">
            For security, please choose a personal password before entering the workspace. This replaces the temporary password issued by your administrator.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <InlineAlert tone="error" message={error} onDismiss={() => setError(null)} />}
            <div>
              <InputLabel required>New Password</InputLabel>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className={`${fieldClass} pl-9 pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--ink-3)] hover:text-[var(--ink)]"
                >
                  {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <InputLabel required>Confirm New Password</InputLabel>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className={fieldClass}
              />
            </div>
            <div className="space-y-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-[11px]">
              <div className={`flex items-center gap-1.5 ${hasMinLen ? 'text-[var(--green)]' : 'text-[var(--ink-3)]'}`}>
                <Check className="h-3.5 w-3.5 shrink-0" />
                At least 8 characters
              </div>
              <div className={`flex items-center gap-1.5 ${hasLetterAndNum ? 'text-[var(--green)]' : 'text-[var(--ink-3)]'}`}>
                <Check className="h-3.5 w-3.5 shrink-0" />
                Contains both letters and numbers
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button type="button" onClick={() => void logoutUser()} className={btnSecondary}>
                Sign Out
              </button>
              <LoadingButton type="submit" loading={saving} loadingText="Saving…" className={btnPrimary}>
                Save Password & Continue
              </LoadingButton>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        setError(null);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        onClose?.();
      }}
      title="Change Password"
      subtitle="Update your account password. Other active sessions will be signed out."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && <InlineAlert tone="error" message={error} onDismiss={() => setError(null)} />}
        <div>
          <InputLabel required>Current Password</InputLabel>
          <input
            type={showPasswords ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Enter current password"
            className={fieldClass}
          />
        </div>
        <div>
          <InputLabel required>New Password</InputLabel>
          <div className="relative">
            <input
              type={showPasswords ? 'text' : 'password'}
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              className={`${fieldClass} pr-10`}
            />
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--ink-3)] hover:text-[var(--ink)]"
            >
              {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <InputLabel required>Confirm New Password</InputLabel>
          <input
            type={showPasswords ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
            className={fieldClass}
          />
        </div>
        <div className="space-y-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-[11px]">
          <div className={`flex items-center gap-1.5 ${hasMinLen ? 'text-[var(--green)]' : 'text-[var(--ink-3)]'}`}>
            <Check className="h-3.5 w-3.5 shrink-0" />
            At least 8 characters
          </div>
          <div className={`flex items-center gap-1.5 ${hasLetterAndNum ? 'text-[var(--green)]' : 'text-[var(--ink-3)]'}`}>
            <Check className="h-3.5 w-3.5 shrink-0" />
            Contains both letters and numbers
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={() => onClose?.()} className={btnSecondary}>
            No, Cancel
          </button>
          <LoadingButton type="submit" loading={saving} loadingText="Updating…" className={btnPrimary}>
            Update Password
          </LoadingButton>
        </div>
      </form>
    </Modal>
  );
}
