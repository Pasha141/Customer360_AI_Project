import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Monitor,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { AdminUserRecord, AuthUser, SessionInfo, UserRole } from '../types/auth';
import { authFetch, evaluatePasswordStrength, setCsrfToken } from '../utils/authClient';
import { PasswordStrengthBar } from '../components/AuthModal';
import { KpiCard, PreviewCard } from '../components/PreviewCard';

interface AccountAdminPageProps {
  currentUser: AuthUser | null;
  onOpenAuthModal: (mode?: 'login' | 'register' | 'verify') => void;
  onUserUpdated: (user: AuthUser) => void;
  onSignedOut: () => void;
}

export const AccountAdminPage: React.FC<AccountAdminPageProps> = ({
  currentUser,
  onOpenAuthModal,
  onUserUpdated,
  onSignedOut,
}) => {
  const [fullName, setFullName] = useState<string>(currentUser?.fullName ?? '');
  const [companyName, setCompanyName] = useState<string>(currentUser?.companyName ?? '');
  const [jobTitle, setJobTitle] = useState<string>(currentUser?.jobTitle ?? '');

  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showChangePwd, setShowChangePwd] = useState<boolean>(false);
  const [deletePassword, setDeletePassword] = useState<string>('');

  const [emailChangeCurrentPwd, setEmailChangeCurrentPwd] = useState<string>('');
  const [pendingNewEmail, setPendingNewEmail] = useState<string>('');
  const [emailChangeOtp, setEmailChangeOtp] = useState<string>('');
  const [emailOtpSentTo, setEmailOtpSentTo] = useState<string | null>(null);
  const [emailChangeCooldown, setEmailChangeCooldown] = useState<number>(0);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailBusy, setEmailBusy] = useState<boolean>(false);

  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [pwdNotice, setPwdNotice] = useState<string | null>(null);
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdBusy, setPwdBusy] = useState<boolean>(false);

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState<boolean>(false);
  const [revokingAll, setRevokingAll] = useState<boolean>(false);
  const [sessionsNotice, setSessionsNotice] = useState<string | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState<string>('');

  useEffect(() => {
    setFullName(currentUser?.fullName ?? '');
    setCompanyName(currentUser?.companyName ?? '');
    setJobTitle(currentUser?.jobTitle ?? '');
  }, [currentUser]);

  useEffect(() => {
    if (emailChangeCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setEmailChangeCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [emailChangeCooldown]);

  const loadSessions = useCallback(async () => {
    if (!currentUser) return;
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const res = await authFetch('/api/auth/sessions');
      const data = (await res.json()) as { sessions?: SessionInfo[]; error?: string };
      if (!res.ok || !Array.isArray(data.sessions)) {
        setSessionsError(data.error ?? 'Failed to fetch active sessions.');
        return;
      }
      setSessions(data.sessions);
    } catch {
      setSessionsError('Unable to load active sessions.');
    } finally {
      setSessionsLoading(false);
    }
  }, [currentUser]);

  const loadAdminUsers = useCallback(async () => {
    if (!currentUser || currentUser.role !== 'admin') return;
    setAdminLoading(true);
    setAdminError(null);
    try {
      const res = await authFetch('/api/admin/users');
      const data = (await res.json()) as { users?: AdminUserRecord[]; error?: string };
      if (!res.ok || !Array.isArray(data.users)) {
        setAdminError(data.error ?? 'Failed to fetch user directory.');
        return;
      }
      setAdminUsers(data.users);
    } catch {
      setAdminError('Unable to load registered users.');
    } finally {
      setAdminLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadSessions();
    void loadAdminUsers();
  }, [loadSessions, loadAdminUsers]);

  if (!currentUser) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Account, Privacy &amp; Security</h1>
          <p className="text-sm text-[#827968] mt-1">
            Sign in with Google or email &amp; password to manage your profile, privacy &amp; security settings, active sessions, or administer workspace users. Datasets stay temporary in your session memory.
          </p>
        </div>

        <PreviewCard
          title="Guest Demo Session Active"
          subtitle="Built-in Synthetic Demo data is ready to explore without login. Sign in or create an account to manage your profile and active sessions."
        >
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => onOpenAuthModal('login')}
              className="px-4 py-2 rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] font-semibold"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuthModal('register')}
              className="px-4 py-2 rounded-lg bg-[#A58A5A] hover:bg-[#76543B] text-white font-semibold"
            >
              Create Account
            </button>
          </div>
        </PreviewCard>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setProfileError(null);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, companyName, jobTitle }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setProfileError(data.error ?? 'Could not save profile changes.');
        return;
      }
      onUserUpdated(data.user);
      setProfileNotice('Profile settings updated.');
    } catch {
      setProfileError('Profile update failed.');
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailNotice(null);
    setEmailError(null);
    setEmailBusy(true);
    try {
      const res = await authFetch('/api/auth/change-email/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: emailChangeCurrentPwd,
          newEmail: pendingNewEmail,
        }),
      });
      const data = (await res.json()) as {
        requested?: boolean;
        newEmail?: string;
        resendCooldownSec?: number;
        retryAfterSec?: number;
        message?: string;
        error?: string;
      };
      if (data.retryAfterSec) setEmailChangeCooldown(data.retryAfterSec);
      if (!res.ok || !data.requested) {
        setEmailError(data.error ?? 'Could not send email change verification OTP.');
        return;
      }
      setEmailOtpSentTo(data.newEmail ?? pendingNewEmail.trim().toLowerCase());
      setEmailChangeCooldown(data.resendCooldownSec ?? 60);
      setEmailChangeOtp('');
      setEmailNotice(data.message ?? '6-digit confirmation OTP sent to your new email.');
    } catch {
      setEmailError('Email change request failed.');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleVerifyEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailOtpSentTo) return;
    setEmailNotice(null);
    setEmailError(null);
    setEmailBusy(true);
    try {
      const res = await authFetch('/api/auth/change-email/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newEmail: emailOtpSentTo,
          otp: emailChangeOtp.trim(),
        }),
      });
      const data = (await res.json()) as {
        changed?: boolean;
        user?: AuthUser;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.changed || !data.user) {
        setEmailError(data.error ?? 'Failed to verify new email OTP.');
        return;
      }
      onUserUpdated(data.user);
      setEmailOtpSentTo(null);
      setEmailChangeCurrentPwd('');
      setPendingNewEmail('');
      setEmailChangeOtp('');
      setEmailNotice(data.message ?? 'Primary email updated cleanly.');
    } catch {
      setEmailError('Could not confirm email change.');
    } finally {
      setEmailBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwdBusy) return;
    setPwdNotice(null);
    setPwdError(null);
    const strength = evaluatePasswordStrength(newPassword);
    if (!strength.isValid) {
      setPwdError('New password must be 8+ characters with uppercase, lowercase, and numeric characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('New passwords do not match.');
      return;
    }

    setPwdBusy(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: currentUser.hasPassword ? currentPassword : '',
          newPassword,
          confirmPassword,
        }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        csrfToken?: string;
        message?: string;
        error?: string;
      };
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      if (!res.ok) {
        setPwdError(data.error ?? 'Password update failed.');
        return;
      }
      if (data.user) {
        onUserUpdated(data.user);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdNotice(data.message ?? 'Password updated cleanly.');
      void loadSessions();
    } catch {
      setPwdError('Could not update password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setSessionsError(null);
    setSessionsNotice(null);
    try {
      const res = await authFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { revoked?: boolean; revokedCurrent?: boolean; error?: string };
      if (!res.ok || !data.revoked) {
        setSessionsError(data.error ?? 'Could not revoke session.');
        return;
      }
      if (data.revokedCurrent) {
        onSignedOut();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setSessionsNotice('Selected session signed out.');
    } catch {
      setSessionsError('Session revocation failed.');
    }
  };

  const handleRevokeOtherSessions = async () => {
    setSessionsError(null);
    setSessionsNotice(null);
    try {
      const res = await authFetch('/api/auth/sessions/revoke-others', { method: 'POST' });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setSessionsError(data.error ?? 'Could not sign out other sessions.');
        return;
      }
      setSessionsNotice(data.message ?? 'All other sessions signed out.');
      void loadSessions();
    } catch {
      setSessionsError('Failed to revoke other sessions.');
    }
  };

  const handleRevokeAllSessions = async () => {
    setSessionsError(null);
    setSessionsNotice(null);
    setRevokingAll(true);
    try {
      const res = await authFetch('/api/auth/sessions/revoke-all', { method: 'POST' });
      const data = (await res.json()) as { revokedAll?: boolean; error?: string };
      if (!res.ok || !data.revokedAll) {
        setSessionsError(data.error ?? 'Could not sign out from all devices.');
        return;
      }
      onSignedOut();
    } catch {
      setSessionsError('Failed to sign out from all devices.');
    } finally {
      setRevokingAll(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    try {
      const res = await authFetch('/api/auth/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !data.deleted) {
        setProfileError(data.error ?? 'Could not delete account.');
        return;
      }
      onSignedOut();
    } catch {
      setProfileError('Account deletion request failed.');
    }
  };

  const handleUpdateUser = async (
    targetId: string,
    patch: { role?: UserRole; isActive?: boolean }
  ) => {
    setAdminError(null);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(targetId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setAdminError(data.error ?? 'Failed to update user.');
        return;
      }
      setAdminUsers((prev) =>
        prev.map((u) => (u.id === targetId ? { ...u, ...data.user } : u))
      );
    } catch {
      setAdminError('Admin update request failed.');
    }
  };

  const filteredUsers = adminUsers.filter(
    (u) =>
      !userSearch.trim() ||
      u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold text-[#343126]">Account, Privacy &amp; Security</h1>
          <p className="text-sm text-[#827968] mt-1">
            Signed in as <span className="font-semibold text-[#343126]">{currentUser.fullName}</span> ({currentUser.email}) · Role:{' '}
            <span className="font-semibold text-[#343B27] uppercase">{currentUser.role}</span> · Sign-In:{' '}
            <span className="font-semibold text-[#343126]">
              {currentUser.authProvider === 'hybrid'
                ? 'Google & Password'
                : currentUser.authProvider === 'google'
                ? 'Google Sign-In'
                : 'Email & Password'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            disabled={revokingAll}
            onClick={() => void handleRevokeAllSessions()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#76543B] hover:bg-[#5E422E] disabled:opacity-50 text-white"
          >
            <LogOut className="w-3.5 h-3.5" />
            {revokingAll ? 'Signing Out All...' : 'Log Out From All Devices'}
          </button>
          <button
            type="button"
            onClick={onSignedOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D5C8AF] bg-[#F8F4E9] hover:bg-[#E9DFC9] text-[#343126]"
          >
            <LogOut className="w-3.5 h-3.5 text-[#76543B]" />
            Sign Out This Device
          </button>
        </div>
      </div>

      {!currentUser.hasPassword && (
        <div className="bg-[#E9DFC9]/80 border border-[#A58A5A] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-[#343126] leading-relaxed">
            <span className="font-semibold text-[#343B27]">Google Sign-In Active (No Local Password Yet): </span>
            This account was created via Google OAuth. Set a password below to enable Email &amp; Password sign-in alongside Google (hybrid authentication).
          </div>
          <button
            type="button"
            onClick={() => {
              document.getElementById('privacy-set-password')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] font-semibold whitespace-nowrap self-start sm:self-center"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#A58A5A]" />
            Set Password Below
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Account Role" value={currentUser.role.toUpperCase()} detail="Access tier" />
        <KpiCard
          label="Email Status"
          value={currentUser.isVerified ? 'Verified' : 'Unverified'}
          detail={currentUser.email}
        />
        <KpiCard
          label="Active Sessions"
          value={String(sessions.length || 1)}
          detail="HttpOnly cookie protection"
        />
        <KpiCard
          label="Last Login"
          value={currentUser.lastLoginAt ? currentUser.lastLoginAt.slice(0, 16) : 'Current'}
          detail="Temporary session-only datasets"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard title="Profile Settings" subtitle="Update display name, organization, and job title.">
          <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
            {profileError && (
              <div className="text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                {profileError}
              </div>
            )}
            {profileNotice && (
              <div className="text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
                {profileNotice}
              </div>
            )}
            <div>
              <label className="block font-medium text-[#827968] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-[#343126]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#827968] mb-1">Current Primary Email</label>
              <input
                type="email"
                disabled
                value={currentUser.email}
                className="w-full bg-[#E9DFC9]/70 border border-[#D5C8AF] rounded-lg px-3 py-2 text-[#827968]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#827968] mb-1">Company</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-[#343126]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#827968] mb-1">Job Title</label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-[#343126]"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] font-semibold"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Save Profile
              </button>
            </div>
          </form>
        </PreviewCard>

        <PreviewCard
          title="Privacy & Security — Change Email (OTP Verified)"
          subtitle="Changing your login email requires password confirmation and a 6-digit OTP sent to the new address."
        >
          <div className="space-y-3 text-xs">
            {emailError && (
              <div className="text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                {emailError}
              </div>
            )}
            {emailNotice && (
              <div className="text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
                {emailNotice}
              </div>
            )}

            {!currentUser.hasPassword ? (
              <div className="bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded-lg p-3 text-[#827968] leading-relaxed">
                This account signed up via Google without a local password yet. Set an account password in the{' '}
                <strong className="text-[#343126]">Privacy &amp; Security — Password</strong> panel below first before changing your primary email.
              </div>
            ) : !emailOtpSentTo ? (
              <form onSubmit={handleRequestEmailChange} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">New Email Address</label>
                    <input
                      type="email"
                      required
                      value={pendingNewEmail}
                      onChange={(e) => setPendingNewEmail(e.target.value)}
                      placeholder="new.name@company.com"
                      className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-[#343126]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#827968] mb-1">Current Password</label>
                    <input
                      type="password"
                      required
                      value={emailChangeCurrentPwd}
                      onChange={(e) => setEmailChangeCurrentPwd(e.target.value)}
                      placeholder="Confirm password"
                      className="w-full bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 text-[#343126]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={emailBusy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-50 text-[#F8F4E9] font-semibold"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {emailBusy ? 'Sending OTP...' : 'Send Change Email OTP'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleVerifyEmailChange} className="space-y-3">
                <div className="text-[#343126]">
                  Enter the 6-digit OTP sent to <strong>{emailOtpSentTo}</strong>:
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={emailChangeOtp}
                    onChange={(e) => setEmailChangeOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6-digit OTP"
                    className="sm:w-44 bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-2 font-mono text-center tracking-widest text-[#343126]"
                  />
                  <button
                    type="submit"
                    disabled={emailBusy || emailChangeOtp.length !== 6}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#A58A5A] hover:bg-[#76543B] disabled:opacity-50 text-white font-semibold"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {emailBusy ? 'Verifying...' : 'Confirm Email Change'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailOtpSentTo(null);
                      setEmailChangeOtp('');
                    }}
                    className="px-3 py-2 rounded-lg border border-[#D5C8AF] text-[#827968] hover:text-[#343126]"
                  >
                    Cancel {emailChangeCooldown > 0 ? `(${emailChangeCooldown}s)` : ''}
                  </button>
                </div>
              </form>
            )}
          </div>
        </PreviewCard>
      </div>

      <div id="privacy-set-password" className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <PreviewCard
          title={
            currentUser.hasPassword
              ? 'Privacy & Security — Password & Account Deletion'
              : 'Privacy & Security — Set Password & Account Deletion'
          }
          subtitle={
            currentUser.hasPassword
              ? 'Changing your password sends a security confirmation email and signs out all other devices.'
              : 'Add a local password so you can also sign in with email & password, change email, or manage security credentials.'
          }
        >
          <div className="space-y-4 text-xs">
            <form onSubmit={handleChangePassword} className="space-y-3">
              {pwdError && (
                <div className="text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                  {pwdError}
                </div>
              )}
              {pwdNotice && (
                <div className="text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
                  {pwdNotice}
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#827968]">
                  {currentUser.hasPassword ? 'Change Account Password' : 'Set Initial Password'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowChangePwd((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#343B27] hover:underline"
                >
                  {showChangePwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showChangePwd ? 'Hide fields' : 'Show fields'}
                </button>
              </div>
              <div
                className={`grid grid-cols-1 ${
                  currentUser.hasPassword ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                } gap-2.5`}
              >
                {currentUser.hasPassword && (
                  <input
                    type={showChangePwd ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-[#343126]"
                  />
                )}
                <input
                  type={showChangePwd ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New (8+ Aa1)"
                  className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-[#343126]"
                />
                <input
                  type={showChangePwd ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new"
                  className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-2 text-[#343126]"
                />
              </div>
              {newPassword.length > 0 && <PasswordStrengthBar password={newPassword} />}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#A58A5A] hover:bg-[#76543B] disabled:opacity-50 text-white font-semibold"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {pwdBusy
                    ? currentUser.hasPassword
                      ? 'Updating Password...'
                      : 'Setting Password...'
                    : currentUser.hasPassword
                      ? 'Update Password'
                      : 'Set Password'}
                </button>
              </div>
            </form>

            <form
              onSubmit={handleDeleteAccount}
              className="pt-3 border-t border-[#D5C8AF]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="flex-1">
                <div className="font-semibold text-[#76543B]">Delete Account</div>
                <div className="text-[11px] text-[#827968]">
                  {currentUser.hasPassword
                    ? 'Enter your password to permanently remove your authentication profile. Session datasets are never saved.'
                    : 'Set an account password above first before permanently deleting your profile.'}
                </div>
              </div>
              <input
                type="password"
                required
                disabled={!currentUser.hasPassword}
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Confirm password"
                className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-2.5 py-1.5 text-xs text-[#343126] sm:w-40 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!currentUser.hasPassword}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#76543B] hover:bg-[#5A3F2B] disabled:opacity-50 text-white font-semibold whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Account
              </button>
            </form>
          </div>
        </PreviewCard>

        <PreviewCard
          title="Privacy & Security — Active Sessions"
          subtitle="Monitor browsers signed into your workspace, revoke individual sessions, or log out from all devices."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {sessions.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleRevokeOtherSessions()}
                  className="px-2.5 py-1 rounded bg-[#A58A5A] hover:bg-[#76543B] text-white text-[11px] font-medium"
                >
                  Sign Out Others
                </button>
              )}
              <button
                type="button"
                disabled={revokingAll}
                onClick={() => void handleRevokeAllSessions()}
                className="px-2.5 py-1 rounded bg-[#76543B] hover:bg-[#5E422E] disabled:opacity-50 text-white text-[11px] font-medium"
              >
                {revokingAll ? 'Signing Out...' : 'Logout All Devices'}
              </button>
              <button
                type="button"
                onClick={() => void loadSessions()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4E563C] hover:bg-[#343B27] text-[#F8F4E9] text-[11px] font-medium"
              >
                <RefreshCw className="w-3 h-3" />
                {sessionsLoading ? 'Loading...' : 'Refresh'}
              </button>
            </div>
          }
        >
          <div className="space-y-2.5 text-xs">
            {sessionsError && (
              <div className="text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                {sessionsError}
              </div>
            )}
            {sessionsNotice && (
              <div className="text-[#343B27] bg-[#E9DFC9]/60 border border-[#D5C8AF] rounded px-3 py-2">
                {sessionsNotice}
              </div>
            )}
            {sessions.length === 0 ? (
              <div className="text-[#827968] py-3">No active session metadata returned.</div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="border border-[#D5C8AF] bg-[#E9DFC9]/45 rounded-lg p-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Monitor className="w-3.5 h-3.5 text-[#343B27] shrink-0" />
                        <span className="font-semibold text-[#343126] truncate max-w-[230px]">
                          {s.userAgent}
                        </span>
                        {s.isCurrent && (
                          <span className="text-[10px] font-semibold uppercase text-[#343B27] bg-[#E9DFC9] border border-[#A58A5A] rounded px-1.5 py-0.5">
                            Current
                          </span>
                        )}
                        <span className="text-[10px] text-[#827968]">
                          {s.rememberMe ? '30-day session' : '24h session'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#827968]">
                        IP: {s.ipAddress} · Last seen: {s.lastSeenAt.slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.id)}
                      className="px-2.5 py-1 rounded text-[11px] font-semibold border border-[#D5C8AF] bg-[#F8F4E9] hover:bg-[#E9DFC9] text-[#76543B] shrink-0"
                    >
                      {s.isCurrent ? 'Sign Out' : 'Revoke'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </PreviewCard>
      </div>

      {currentUser.role === 'admin' && (
        <PreviewCard
          title="Admin Console — Registered Users & Access Control"
          subtitle="Manage Admin/Analyst roles and activate or deactivate user accounts. Deactivated sessions are revoked immediately."
          action={
            <button
              type="button"
              onClick={() => void loadAdminUsers()}
              className="px-2.5 py-1 rounded bg-[#4E563C] hover:bg-[#343B27] text-[#F8F4E9] text-[11px] font-medium"
            >
              {adminLoading ? 'Refreshing...' : 'Refresh Directory'}
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[#343B27] font-semibold">
                <Users className="w-4 h-4 text-[#A58A5A]" />
                <span>{adminUsers.length} registered accounts</span>
              </div>
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users by name or email..."
                className="bg-[#E9DFC9]/40 border border-[#D5C8AF] rounded-lg px-3 py-1.5 text-xs text-[#343126] sm:w-64"
              />
            </div>

            {adminError && (
              <div className="text-[#76543B] bg-[#E9DFC9]/70 border border-[#76543B]/40 rounded px-3 py-2">
                {adminError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#D5C8AF] text-[#827968]">
                    <th className="text-left py-2 pr-2 font-semibold">Name</th>
                    <th className="text-left py-2 pr-2 font-semibold">Email</th>
                    <th className="text-left py-2 px-2 font-semibold">Role</th>
                    <th className="text-left py-2 px-2 font-semibold">Verified</th>
                    <th className="text-right py-2 px-2 font-semibold">Active Sessions</th>
                    <th className="text-left py-2 px-2 font-semibold">Status</th>
                    <th className="text-right py-2 pl-2 font-semibold">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D5C8AF]/60">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    return (
                      <tr key={u.id} className="hover:bg-[#E9DFC9]/40">
                        <td className="py-2 pr-2 font-medium text-[#343126]">
                          {u.fullName} {isSelf ? '(You)' : ''}
                        </td>
                        <td className="py-2 pr-2 text-[#827968]">{u.email}</td>
                        <td className="py-2 px-2">
                          <select
                            aria-label={`Role for ${u.email}`}
                            disabled={isSelf}
                            value={u.role}
                            onChange={(e) =>
                              void handleUpdateUser(u.id, { role: e.target.value as UserRole })
                            }
                            className="bg-[#F8F4E9] border border-[#D5C8AF] rounded px-2 py-1 text-xs disabled:opacity-60"
                          >
                            <option value="analyst">Analyst</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="py-2 px-2 text-[#343126]">
                          {u.isVerified ? 'Verified' : 'Pending'}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">{u.activeSessionCount}</td>
                        <td
                          className={`py-2 px-2 font-semibold ${
                            u.isActive ? 'text-[#343B27]' : 'text-[#76543B]'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => void handleUpdateUser(u.id, { isActive: !u.isActive })}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold disabled:opacity-40 ${
                              u.isActive
                                ? 'bg-[#76543B] hover:bg-[#5E422E] text-white'
                                : 'bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9]'
                            }`}
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </PreviewCard>
      )}

      {currentUser.role !== 'admin' && (
        <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-xl px-4 py-3 text-xs text-[#827968] flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#A58A5A] shrink-0" />
          <span>
            You are signed in with the <strong className="text-[#343126]">Analyst</strong> role. Uploaded datasets remain isolated to your active browser session memory and are never persisted in SQLite.
          </span>
        </div>
      )}
    </div>
  );
};
