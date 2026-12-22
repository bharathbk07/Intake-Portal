import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, KeyRound, Loader2, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { AuthSessionResponse, AuthStatus } from '../../types/portal';
import { portalApi } from '../../utils/api';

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
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] transition-colors duration-150 dark:bg-[#0B1120] dark:text-[#F1F5F9]">
      <header className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-6 py-4 dark:border-[#1E293B] dark:bg-[#0F172A]">
        <div>
          <div className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            Veritas NFT
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            End-to-End, Performance & Resilience Testing Intake
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {onBackToIntake && (
            <button
              type="button"
              onClick={onBackToIntake}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Intake Form</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-[#FCD34D]" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-[#475569]" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-5">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-7 shadow-xs dark:border-[#1E293B] dark:bg-[#0F172A]">
            <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-4 dark:border-[#1E293B]">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554] dark:text-[#60A5FA]">
                {isClaimMode ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
              </div>
              <div>
                <h1 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  {isClaimMode ? 'Initial Admin Setup' : 'Internal Staff Sign In'}
                </h1>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {isClaimMode
                    ? 'Create the first local administrator password to lock this workspace.'
                    : 'For Admins, Reviewers, and Team Members. Submitters do not need an account.'}
                </p>
              </div>
            </div>

            {isClaimMode && (
              <div className="mt-4 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E] dark:border-[#92400E]/70 dark:bg-[#451A03]/55 dark:text-[#FDE68A]">
                No <code className="font-mono">VERITAS_ADMIN_PASSCODE</code> or claimed admin password exists yet. Once you set a password below, this setup screen locks automatically.
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {isClaimMode ? (
                <div>
                  <label className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]">
                    Primary Admin Account
                  </label>
                  <div className="mt-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#475569] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#94A3B8]">
                    {authStatus.primaryAdminEmail || 'admin account'}
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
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
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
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
                  className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA]"
                />
              </div>

              {isClaimMode && (
                <div>
                  <label
                    htmlFor="auth-confirm"
                    className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1]"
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
                    className="mt-1 w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none dark:border-[#334155] dark:bg-[#0B1120] dark:text-[#F1F5F9] dark:focus:border-[#60A5FA]"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/55 dark:text-[#FCA5A5]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#1D4ED8] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isClaimMode ? 'Claim Admin Account & Sign In' : 'Sign In'}
              </button>
            </form>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white/80 p-4 text-[11px] text-[#475569] dark:border-[#1E293B] dark:bg-[#0F172A]/80 dark:text-[#94A3B8]">
            <div className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] dark:text-[#86EFAC]" />
              Dev/QA Security Posture
            </div>
            <ul className="mt-2 space-y-1">
              <li>
                Internal sign-in: <span className="font-medium text-[#15803D] dark:text-[#86EFAC]">Admins, Reviewers & Team Members only</span>
              </li>
              <li>
                Intake submissions: <span className="font-medium">Public form (no account required)</span>
              </li>
              <li>
                Session authentication: <span className="font-medium text-[#15803D] dark:text-[#86EFAC]">Active (in-memory Bearer token)</span>
              </li>
              <li>
                Demo fixtures: <span className="font-medium">{authStatus.demoMode ? 'Enabled (VERITAS_DEMO_MODE=true)' : 'Isolated & hidden'}</span>
              </li>
              <li>
                External SSO / IdP: <span className="font-medium text-[#B45309] dark:text-[#FCD34D]">Not connected</span>
              </li>
              <li>
                Live Jira/Confluence source auth: <span className="font-medium text-[#B91C1C] dark:text-[#FCA5A5]">Fail-closed (pending configuration)</span>
              </li>
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}
