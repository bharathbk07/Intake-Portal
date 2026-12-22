import React, { useState } from 'react';
import {
  ClipboardCheck,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  User,
  UserCheck,
  UserX,
  Wrench,
} from 'lucide-react';
import { ROLE_META } from '../../../data/seedData';
import { PortalUser, TestCategory, TestTrack, UserRole } from '../../../types/portal';
import { getTrackAccent, getTrackIcon } from '../../ui/VisualHelpers';

function getRoleIcon(role: UserRole) {
  switch (role) {
    case 'admin':
      return ShieldCheck;
    case 'reviewer':
      return ClipboardCheck;
    case 'team_member':
      return Wrench;
    default:
      return User;
  }
}

interface AdminUsersPageProps {
  users: PortalUser[];
  tracks: TestTrack[];
  currentUser: PortalUser;
  onCreateUser: (user: Omit<PortalUser, 'id'>) => Promise<void>;
  onUpdateUser: (user: PortalUser) => Promise<void>;
  onSetUserPassword: (userId: string, password: string) => Promise<void>;
}

export function AdminUsersPage({
  users,
  tracks,
  currentUser,
  onCreateUser,
  onUpdateUser,
  onSetUserPassword,
}: AdminUsersPageProps) {
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('team_member');
  const [newSpecialties, setNewSpecialties] = useState<TestCategory[]>(() =>
    tracks[0] ? [tracks[0].id] : [],
  );
  const [userError, setUserError] = useState('');

  const [pwUserId, setPwUserId] = useState<string | null>(null);
  const [pwInput, setPwInput] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{
    userId: string;
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || !newTitle.trim()) {
      setUserError('Name, email, and role title are required.');
      return;
    }
    setUserError('');
    await onCreateUser({
      name: newName.trim(),
      email: newEmail.trim(),
      title: newTitle.trim(),
      role: newRole,
      specialties: newRole === 'team_member' || newRole === 'reviewer' ? newSpecialties : [],
      active: true,
    });
    setNewName('');
    setNewEmail('');
    setNewTitle('');
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
      <form
        onSubmit={handleAddUser}
        className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] p-6 xl:col-span-5"
      >
        <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] pb-3">
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Add Internal Staff Member
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            Provision Reviewer, Specialist Team Member, or Admin accounts. Intake submitters do not need accounts.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Full Name
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Nadia Kim"
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Email
            </label>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="nadia.kim@veritas-corp.io"
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Role
            </label>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
            >
              {(['team_member', 'reviewer', 'admin'] as UserRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
              Job Title
            </label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Chaos Engineering Lead"
              className="mt-1 w-full rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-3 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
            />
          </div>

          {(newRole === 'team_member' || newRole === 'reviewer') && (
            <div className="sm:col-span-2">
              <div className="text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                Track Specialties
              </div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {tracks.map((track) => {
                  const selected = newSpecialties.includes(track.id);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() =>
                        setNewSpecialties((prev) =>
                          prev.includes(track.id)
                            ? prev.filter((c) => c !== track.id)
                            : [...prev, track.id],
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium ${
                        selected
                          ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#EFF6FF] dark:bg-[#172554]/55 text-[#1D4ED8] dark:text-[#60A5FA]'
                          : 'border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      {(() => {
                        const TrackIcon = getTrackIcon(track.id, track.label);
                        return (
                          <TrackIcon
                            className="h-3 w-3 shrink-0"
                            style={{ color: selected ? '#2563EB' : getTrackAccent(track.id, track.label) }}
                            aria-hidden="true"
                          />
                        );
                      })()}
                      <span>{track.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {userError && (
          <p className="mt-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{userError}</p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] dark:bg-[#2563EB] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1E293B] dark:hover:bg-[#1D4ED8]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add User
          </button>
        </div>
      </form>

      <div className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A] xl:col-span-7">
        <div className="border-b border-[#E2E8F0] dark:border-[#1E293B] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Role & Specialist Directory ({users.length})
          </h2>
        </div>
        <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
          {users.map((u) => {
            const isEditingPw = pwUserId === u.id;
            const fb = pwFeedback?.userId === u.id ? pwFeedback : null;
            return (
              <div key={u.id} className={`px-5 py-3 ${!u.active ? 'opacity-65' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    {(() => {
                      const RoleIcon = getRoleIcon(u.role);
                      const roleTone =
                        u.role === 'admin'
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#172554]/60 dark:text-[#60A5FA]'
                          : u.role === 'reviewer'
                            ? 'bg-[#F0FDFA] text-[#0D9488] dark:bg-[#134E4A]/50 dark:text-[#5EEAD4]'
                            : u.role === 'team_member'
                              ? 'bg-[#F5F3FF] text-[#7C3AED] dark:bg-[#2E1065]/55 dark:text-[#C4B5FD]'
                              : 'bg-[#F1F5F9] text-[#64748B] dark:bg-[#1E293B] dark:text-[#94A3B8]';
                      return (
                        <span
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${roleTone}`}
                          title={ROLE_META[u.role].label}
                        >
                          <RoleIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      );
                    })()}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        <span>{u.name}</span>
                        <span className="text-xs font-normal text-[#64748B] dark:text-[#94A3B8]">
                          · {ROLE_META[u.role].label}
                        </span>
                        {u.id === currentUser.id && (
                          <span className="text-[10px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                            (You)
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        {u.title} · <span className="font-mono">{u.email}</span>
                        {' · '}
                        <span
                          className={
                            u.role === 'submitter'
                              ? 'text-[#64748B] dark:text-[#94A3B8]'
                              : u.hasPassword
                                ? 'text-[#15803D] dark:text-[#86EFAC]'
                                : 'text-[#B45309] dark:text-[#FCD34D]'
                          }
                        >
                          {u.role === 'submitter'
                            ? 'No login account (public intake)'
                            : u.hasPassword
                              ? 'Login enabled'
                              : 'No password set'}
                        </span>
                      </div>
                      {u.specialties.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-[#475569] dark:text-[#94A3B8]">
                          {u.specialties.map((spec) => {
                            const match = tracks.find((t) => t.id === spec);
                            const label = match?.shortLabel || spec;
                            const SpecIcon = getTrackIcon(spec, label);
                            return (
                              <span key={spec} className="inline-flex items-center gap-1">
                                <SpecIcon
                                  className="h-3 w-3 shrink-0"
                                  style={{ color: getTrackAccent(spec, label) }}
                                  aria-hidden="true"
                                />
                                <span>{label}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {u.role !== 'submitter' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPwUserId(isEditingPw ? null : u.id);
                          setPwInput('');
                          setPwFeedback(null);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] px-2.5 py-1 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>{u.hasPassword ? 'Reset Password' : 'Set Password'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onUpdateUser({ ...u, active: !u.active })}
                      className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        u.active
                          ? 'border-[#BBF7D0] dark:border-[#166534]/70 bg-[#F0FDF4] dark:bg-[#052E16]/55 text-[#15803D] dark:text-[#86EFAC]'
                          : 'border-[#CBD5E1] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0B1120] text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {u.active ? (
                        <>
                          <UserCheck className="h-3 w-3" />
                          <span>Active</span>
                        </>
                      ) : (
                        <>
                          <UserX className="h-3 w-3" />
                          <span>Inactive</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {isEditingPw && (
                  <form
                    className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1120] p-2.5"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (pwInput.length < 8) {
                        setPwFeedback({
                          userId: u.id,
                          type: 'err',
                          msg: 'Password must be at least 8 characters.',
                        });
                        return;
                      }
                      setPwSaving(true);
                      setPwFeedback(null);
                      try {
                        await onSetUserPassword(u.id, pwInput);
                        setPwInput('');
                        setPwUserId(null);
                        setPwFeedback({
                          userId: u.id,
                          type: 'ok',
                          msg: 'Password saved (hashed in SQLite).',
                        });
                      } catch (err) {
                        setPwFeedback({
                          userId: u.id,
                          type: 'err',
                          msg: err instanceof Error ? err.message : 'Unable to save password.',
                        });
                      } finally {
                        setPwSaving(false);
                      }
                    }}
                  >
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="New password (min 8 chars)"
                      value={pwInput}
                      onChange={(e) => setPwInput(e.target.value)}
                      className="min-w-[200px] flex-1 rounded-md border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9]"
                    />
                    <button
                      type="submit"
                      disabled={pwSaving}
                      className="inline-flex items-center gap-1 rounded-md bg-[#1D4ED8] dark:bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      {pwSaving && <Loader2 className="h-3 w-3 animate-spin" />}
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPwUserId(null);
                        setPwInput('');
                        setPwFeedback(null);
                      }}
                      className="rounded-md border border-[#CBD5E1] dark:border-[#334155] px-2.5 py-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]"
                    >
                      Cancel
                    </button>
                  </form>
                )}

                {fb && (
                  <p
                    className={`mt-1.5 text-[11px] font-medium ${
                      fb.type === 'ok'
                        ? 'text-[#15803D] dark:text-[#86EFAC]'
                        : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                    }`}
                  >
                    {fb.msg}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
