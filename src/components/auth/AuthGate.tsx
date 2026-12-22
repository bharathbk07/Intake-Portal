import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, KeyRound, Loader2, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { AuthSessionResponse, AuthStatus } from '../../types/portal';
import { portalApi } from '../../utils/api';
import { VERITAS_ASSETS } from '../ui/veritasAssets';
import { VeritasAssetImage } from '../ui/VeritasPrimitives';

interface AuthGateProps {
  authStatus: AuthStatus;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (session: AuthSessionResponse) => void;
  onBackToIntake?: () => void;
}

export function AuthGate({
  authStatus,
  theme,
  onToggleTheme,
  onAuthenticated,
  onBackToIntake,
}: AuthGateProps) {
  const [email, setEmail] = useState(authStatus.primaryAdminEmail || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isClaimMode = authStatus.needsAdminClaim;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (isClaimMode) {
      if (password.length < 8) {
        setErrorMsg('Admin password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const session = await portalApi.claimAdmin(password);
        onAuthenticated(session);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to claim admin account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await portalApi.login(email.trim(), password);
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--v-canvas)] text-[var(--v-text)] transition-colors duration-150">
      <header className="flex items-center justify-between border-b border-[var(--v-border)] bg-[var(--v-surface)] px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#172554] text-xs font-bold text-white dark:bg-[#2563EB]">
            V
          </div>
          <span className="font-display text-base font-bold tracking-tight text-[var(--v-text)]">
            Veritas NFT
          </span>
        </div>
        <div className="flex items-center gap-2">
          {onBackToIntake && (
            <button
              type="button"
              onClick={onBackToIntake}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Intake Portal</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text-secondary)] hover:bg-[var(--v-surface-muted)]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#FCD34D]" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-10">
        <div className="v-animate-in grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-[var(--v-border)] bg-[var(--v-surface)] md:grid-cols-12">
          <div className="relative hidden flex-col justify-between border-r border-[var(--v-border)] bg-[#F1F5F9] p-8 md:col-span-5 md:flex dark:bg-[#111C33]">
            <div className="space-y-3">
              <div className="font-display text-xl font-semibold tracking-tight text-[var(--v-text)]">
                Understand before you test.
              </div>
              <p className="text-xs leading-relaxed text-[var(--v-text-secondary)]">
                Internal workspace for triaging testing requests, reviewing application intelligence, and tracking execution readiness.
              </p>
            </div>

            <div className="my-6 overflow-hidden rounded-xl border border-[var(--v-border)] bg-white dark:bg-[#0F172A]">
              <VeritasAssetImage
                src={VERITAS_ASSETS.authPortal}
                alt="Frosted-glass access gateway representing protected internal workspace sign-in"
                className="aspect-[4/3] w-full object-cover dark:opacity-90"
              />
            </div>

            <div className="space-y-2 text-[11px] text-[var(--v-text-secondary)]">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--v-text)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#86EFAC]" aria-hidden="true" />
                Security Posture
              </div>
              <ul className="space-y-1">
                <li>Session auth: In-memory Bearer token</li>
                <li>Public intake: Open without account</li>
                <li>Demo fixtures: {authStatus.demoMode ? 'Enabled (VERITAS_DEMO_MODE=true)' : 'Isolated & hidden'}</li>
                <li>External SSO / IdP: Not connected</li>
                <li>Jira/Confluence auth: Fail-closed until configured</li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col justify-center p-7 sm:p-10 md:col-span-7">
            <div className="flex items-center gap-3 border-b border-[var(--v-border)] pb-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--v-primary-soft)] text-[#2563EB] dark:text-[#60A5FA]">
                {isClaimMode ? <KeyRound className="h-5 w-5" aria-hidden="true" /> : <Lock className="h-5 w-5" aria-hidden="true" />}
              </div>
              <div>
                <h1 className="font-display text-lg font-semibold text-[var(--v-text)]">
                  {isClaimMode ? 'Initial Admin Setup' : 'Internal Staff Sign In'}
                </h1>
                <p className="text-xs text-[var(--v-text-muted)]">
                  {isClaimMode
                    ? 'Create the first local administrator password to lock this workspace.'
                    : 'For Admins, Reviewers, and Team Members. Submitters do not need an account.'}
                </p>
              </div>
            </div>

            {isClaimMode && (
              <div className="mt-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E] dark:border-[#92400E]/70 dark:bg-[#451A03]/55 dark:text-[#FDE68A]">
                No <code className="font-mono">VERITAS_ADMIN_PASSCODE</code> or claimed admin password exists yet. Once you set a password below, this setup screen locks automatically.
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {isClaimMode ? (
                <div>
                  <label className="block text-xs font-medium text-[var(--v-text-secondary)]">
                    Primary Admin Account
                  </label>
                  <div className="mt-1 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface-muted)] px-3 py-2 font-mono text-xs text-[var(--v-text-secondary)]">
                    {authStatus.primaryAdminEmail || 'admin account'}
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-[var(--v-text-secondary)]"
                  >
                    Work Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@veritas-corp.io"
                    className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-2 text-sm text-[var(--v-text)] placeholder:text-[var(--v-text-muted)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-[var(--v-text-secondary)]"
                >
                  {isClaimMode ? 'New Admin Password (min 8 characters)' : 'Password'}
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={isClaimMode ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-2 text-sm text-[var(--v-text)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
                />
              </div>

              {isClaimMode && (
                <div>
                  <label
                    htmlFor="auth-confirm"
                    className="block text-xs font-medium text-[var(--v-text-secondary)]"
                  >
                    Confirm Admin Password
                  </label>
                  <input
                    id="auth-confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-2 text-sm text-[var(--v-text)] focus:border-[#2563EB] focus:outline-none dark:bg-[var(--v-canvas)]"
                  />
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/55 dark:text-[#FCA5A5]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {isClaimMode ? 'Claim Admin Account & Sign In' : 'Sign In'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
