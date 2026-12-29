import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { AuthUser } from '../types/auth';
import { authFetch, evaluatePasswordStrength, setCsrfToken } from '../utils/authClient';

export type AuthModalMode =
  | 'login'
  | 'register'
  | 'verify'
  | 'forgot'
  | 'forgot_otp'
  | 'reset'
  | 'reset_success';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

interface OtpDigitInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  label?: string;
}

export const OtpDigitInput: React.FC<OtpDigitInputProps> = ({
  value,
  onChange,
  disabled = false,
  label = '6-digit verification code',
}) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const nextArr = [...digits];
      nextArr[index] = '';
      onChange(nextArr.join(''));
      return;
    }

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, 6);
      onChange(pasted);
      const targetIdx = Math.min(pasted.length - 1, 5);
      inputsRef.current[targetIdx]?.focus();
      return;
    }

    const nextArr = [...digits];
    nextArr[index] = cleaned;
    onChange(nextArr.join(''));
    if (index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    inputsRef.current[Math.min(pasted.length - 1, 5)]?.focus();
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-[#343126]">{label}</label>
      <div className="grid grid-cols-6 gap-2" role="group" aria-label={label}>
        {digits.map((digit, idx) => (
          <input
            key={idx}
            ref={(el) => {
              inputsRef.current[idx] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
            maxLength={6}
            disabled={disabled}
            aria-label={`Digit ${idx + 1} of 6`}
            value={digit}
            onChange={(e) => handleDigitChange(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            className="h-11 text-center font-mono text-lg font-bold rounded-lg bg-[#FFFFFF] border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none text-[#343126] tabular-nums"
          />
        ))}
      </div>
    </div>
  );
};

interface PasswordStrengthBarProps {
  password: string;
}

export const PasswordStrengthBar: React.FC<PasswordStrengthBarProps> = ({ password }) => {
  const strength = evaluatePasswordStrength(password);
  const barColors: Record<number, string> = {
    0: 'bg-[#D5C8AF]',
    1: 'bg-[#76543B]',
    2: 'bg-[#A58A5A]',
    3: 'bg-[#4E563C]',
    4: 'bg-[#343B27]',
  };

  return (
    <div className="space-y-1.5 pt-0.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#827968]">Password strength</span>
        <span className="font-semibold text-[#343126]">{strength.label}</span>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((level) => (
          <div
            key={level}
            className={`h-1.5 rounded-full transition-colors ${
              strength.score >= level ? barColors[strength.score] : 'bg-[#D5C8AF]/70'
            }`}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-[#827968]">
        {[
          { ok: strength.checks.length, label: 'At least 8 characters' },
          { ok: strength.checks.upper, label: '1 uppercase letter' },
          { ok: strength.checks.lower, label: '1 lowercase letter' },
          { ok: strength.checks.digit, label: '1 number' },
        ].map((item) => (
          <div key={item.label} className={`flex items-center gap-1 ${item.ok ? 'text-[#343B27] font-medium' : ''}`}>
            <Check className={`w-3 h-3 shrink-0 ${item.ok ? 'text-[#343B27]' : 'text-[#D5C8AF]'}`} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const GoogleLogo: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.27a12 12 0 0 0 0 10.76l4-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.62l4 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
    />
  </svg>
);

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialMode = 'login',
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [hasAdmin, setHasAdmin] = useState<boolean>(true);
  const [emailConfigured, setEmailConfigured] = useState<boolean>(true);
  const [emailConfigError, setEmailConfigError] = useState<string | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean>(false);
  const [googleConfigError, setGoogleConfigError] = useState<string | null>(null);
  const [claimInitialAdmin, setClaimInitialAdmin] = useState<boolean>(true);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [companyName, setCompanyName] = useState<string>('');
  const [jobTitle, setJobTitle] = useState<string>('');
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [showTermsSummary, setShowTermsSummary] = useState<boolean>(false);

  const [showLoginPwd, setShowLoginPwd] = useState<boolean>(false);
  const [showRegPwd, setShowRegPwd] = useState<boolean>(false);
  const [showRegConfirmPwd, setShowRegConfirmPwd] = useState<boolean>(false);
  const [showResetPwd, setShowResetPwd] = useState<boolean>(false);
  const [showResetConfirmPwd, setShowResetConfirmPwd] = useState<boolean>(false);

  const [verifyOtp, setVerifyOtp] = useState<string>('');
  const [resetOtp, setResetOtp] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmNewPassword, setConfirmNewPassword] = useState<string>('');
  const [cooldownSec, setCooldownSec] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(false);
  const [googleLoading, setGoogleLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pendingGoogleFlowRef = useRef<{ state: string; flowToken: string } | null>(null);
  const onAuthenticatedRef = useRef(onAuthenticated);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onAuthenticatedRef.current = onAuthenticated;
    onCloseRef.current = onClose;
  }, [onAuthenticated, onClose]);

  const stopOAuthPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setVerifyOtp('');
    setResetOtp('');

    void fetch('/api/auth/bootstrap-status', { credentials: 'include' })
      .then((r) => r.json())
      .then(
        (d: {
          hasAdmin?: boolean;
          emailConfigured?: boolean;
          emailConfigError?: string | null;
          googleConfigured?: boolean;
          googleConfigError?: string | null;
          csrfToken?: string;
        }) => {
          setHasAdmin(Boolean(d.hasAdmin));
          setEmailConfigured(d.emailConfigured !== false);
          setEmailConfigError(d.emailConfigError ?? null);
          setGoogleConfigured(Boolean(d.googleConfigured));
          setGoogleConfigError(d.googleConfigError ?? null);
          if (d.csrfToken) setCsrfToken(d.csrfToken);
        }
      )
      .catch(() => undefined);
  }, [open, initialMode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  useEffect(() => {
    const hydrateGoogleSession = async (): Promise<boolean> => {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include' });
        if (!res.ok) return false;
        const data = (await res.json()) as {
          authenticated?: boolean;
          user?: AuthUser | null;
          csrfToken?: string;
        };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (data.authenticated && data.user) {
          onAuthenticatedRef.current(data.user);
          onCloseRef.current();
          return true;
        }
      } catch {
        // ignore transient errors
      }
      return false;
    };

    const completeGoogleHandshake = async (state: string, code: string, flowToken: string) => {
      setGoogleLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/auth/google/exchange', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, code, flowToken }),
        });
        const data = (await res.json()) as {
          authenticated?: boolean;
          user?: AuthUser | null;
          csrfToken?: string;
          error?: string;
        };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (!res.ok || !data.authenticated || !data.user) {
          setErrorMsg(data.error ?? 'Google authentication failed. Please try again.');
          return;
        }
        onAuthenticatedRef.current(data.user);
        onCloseRef.current();
      } catch {
        setErrorMsg('Unable to complete Google authentication. Please try again.');
      } finally {
        setGoogleLoading(false);
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopOAuthPolling();
        popupRef.current = null;
        pendingGoogleFlowRef.current = null;
        setGoogleLoading(false);
        setErrorMsg(null);
        void hydrateGoogleSession();
      } else if (event.data?.type === 'OAUTH_AUTH_HANDSHAKE') {
        stopOAuthPolling();
        popupRef.current = null;
        const incomingState = typeof event.data.state === 'string' ? event.data.state : '';
        const incomingCode = typeof event.data.code === 'string' ? event.data.code : '';
        const pending = pendingGoogleFlowRef.current;
        pendingGoogleFlowRef.current = null;

        if (!pending || !incomingState || !incomingCode || pending.state !== incomingState) {
          setGoogleLoading(false);
          setErrorMsg('Invalid or expired Google OAuth security state. Please retry.');
          return;
        }
        void completeGoogleHandshake(incomingState, incomingCode, pending.flowToken);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopOAuthPolling();
        popupRef.current = null;
        pendingGoogleFlowRef.current = null;
        setGoogleLoading(false);
        setErrorMsg(
          typeof event.data.error === 'string'
            ? event.data.error
            : 'Google authentication failed. Please try again.'
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopOAuthPolling();
    };
  }, []);

  if (!open) return null;

  const regStrength = evaluatePasswordStrength(password);
  const resetStrength = evaluatePasswordStrength(newPassword);

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleGoogleOAuth = async (intent: 'signin' | 'signup') => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleLoading(true);
    pendingGoogleFlowRef.current = null;
    try {
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      const qs = new URLSearchParams({
        mode: intent,
        rememberMe: rememberMe ? '1' : '0',
        claimInitialAdmin: !hasAdmin && claimInitialAdmin ? '1' : '0',
        inIframe: inIframe ? '1' : '0',
      });
      const res = await fetch(`/api/auth/google/url?${qs.toString()}`, {
        credentials: 'include',
      });
      const data = (await res.json()) as {
        url?: string;
        state?: string;
        flowToken?: string;
        error?: string;
      };
      if (!res.ok || !data.url) {
        setGoogleLoading(false);
        setErrorMsg(
          data.error ??
            'Google Sign-In is not configured yet. Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets.'
        );
        return;
      }

      pendingGoogleFlowRef.current =
        data.state && data.flowToken ? { state: data.state, flowToken: data.flowToken } : null;

      const popup = window.open(data.url, 'customer360_google_oauth', 'width=560,height=680');
      if (!popup) {
        pendingGoogleFlowRef.current = null;
        setGoogleLoading(false);
        setErrorMsg('Popup blocked by browser. Allow popups for this site and click Continue with Google again.');
        return;
      }

      popupRef.current = popup;
      stopOAuthPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopOAuthPolling();
        popupRef.current = null;
        pendingGoogleFlowRef.current = null;
        setGoogleLoading(false);
        try {
          const sessionRes = await fetch('/api/auth/session', { credentials: 'include' });
          if (sessionRes.ok) {
            const sessionData = (await sessionRes.json()) as {
              authenticated?: boolean;
              user?: AuthUser | null;
              csrfToken?: string;
            };
            if (sessionData.csrfToken) setCsrfToken(sessionData.csrfToken);
            if (sessionData.authenticated && sessionData.user) {
              onAuthenticated(sessionData.user);
              onClose();
            }
          }
        } catch {
          // ignore user-closed popup check errors
        }
      }, 500);
    } catch {
      pendingGoogleFlowRef.current = null;
      setGoogleLoading(false);
      setErrorMsg('Unable to start Google authentication.');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, rememberMe }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        csrfToken?: string;
        error?: string;
        code?: string;
      };
      if (data.csrfToken) setCsrfToken(data.csrfToken);

      if (!res.ok || !data.user) {
        if (data.code === 'EMAIL_UNVERIFIED') {
          setMode('verify');
          setVerifyOtp('');
          setInfoMsg('Your email address is not verified yet. Enter your 6-digit OTP or request a new code.');
        }
        setErrorMsg(data.error ?? 'Sign-in failed.');
        return;
      }
      onAuthenticated(data.user);
      onClose();
    } catch {
      setErrorMsg('Unable to reach authentication server.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!regStrength.isValid) {
      setErrorMsg('Use at least 8 characters with uppercase, lowercase, and numeric characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and confirm password do not match.');
      return;
    }
    if (!termsAccepted) {
      setErrorMsg('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          password,
          confirmPassword,
          termsAccepted,
          companyName,
          jobTitle,
          claimInitialAdmin: !hasAdmin ? claimInitialAdmin : false,
        }),
      });
      const data = (await res.json()) as {
        user?: AuthUser;
        resendCooldownSec?: number;
        csrfToken?: string;
        message?: string;
        error?: string;
      };
      if (data.csrfToken) setCsrfToken(data.csrfToken);

      if (!res.ok || !data.user) {
        setErrorMsg(data.error ?? 'Registration failed.');
        return;
      }

      setVerifyOtp('');
      setCooldownSec(data.resendCooldownSec ?? 60);
      setInfoMsg(
        `${data.message ?? 'Verification code sent.'} Assigned role: ${data.user.role.toUpperCase()}.`
      );
      setMode('verify');
    } catch {
      setErrorMsg('Unable to complete account registration.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!/^\d{6}$/.test(verifyOtp.trim())) {
      setErrorMsg('Enter the complete 6-digit verification code from your inbox.');
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: verifyOtp.trim(), rememberMe }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        user?: AuthUser;
        csrfToken?: string;
        error?: string;
      };
      if (data.csrfToken) setCsrfToken(data.csrfToken);

      if (!res.ok || !data.verified || !data.user) {
        setErrorMsg(data.error ?? 'Email verification failed.');
        return;
      }
      onAuthenticated(data.user);
      onClose();
    } catch {
      setErrorMsg('Verification request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (cooldownSec > 0) return;
    if (!email.trim()) {
      setErrorMsg('Enter your registered email address first.');
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authFetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        message?: string;
        resendCooldownSec?: number;
        retryAfterSec?: number;
        error?: string;
      };
      if (data.retryAfterSec) setCooldownSec(data.retryAfterSec);

      if (!res.ok) {
        setErrorMsg(data.error ?? 'Could not resend verification code.');
        return;
      }
      setVerifyOtp('');
      setCooldownSec(data.resendCooldownSec ?? 60);
      setInfoMsg(data.message ?? 'Fresh 6-digit verification code sent.');
    } catch {
      setErrorMsg('Unable to resend verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        message?: string;
        resendCooldownSec?: number;
        retryAfterSec?: number;
        error?: string;
      };
      if (data.retryAfterSec) setCooldownSec(data.retryAfterSec);

      if (!res.ok) {
        setErrorMsg(data.error ?? 'Unable to request password reset.');
        return;
      }
      setResetOtp('');
      setCooldownSec(data.resendCooldownSec ?? 60);
      setInfoMsg(
        data.message ??
          'If an active account matches that email address, a 6-digit password reset code has been sent.'
      );
      setMode('forgot_otp');
    } catch {
      setErrorMsg('Could not request password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendResetOtp = async () => {
    if (cooldownSec > 0 || !email.trim()) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const res = await authFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        message?: string;
        resendCooldownSec?: number;
        retryAfterSec?: number;
        error?: string;
      };
      if (data.retryAfterSec) setCooldownSec(data.retryAfterSec);
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Unable to resend reset code.');
        return;
      }
      setResetOtp('');
      setCooldownSec(data.resendCooldownSec ?? 60);
      setInfoMsg(data.message ?? 'Fresh password reset code sent.');
    } catch {
      setErrorMsg('Failed to resend password reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!/^\d{6}$/.test(resetOtp.trim())) {
      setErrorMsg('Enter the 6-digit password reset code from your email.');
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/api/auth/verify-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp: resetOtp.trim() }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        csrfToken?: string;
        error?: string;
      };
      if (data.csrfToken) setCsrfToken(data.csrfToken);

      if (!res.ok || !data.verified) {
        setErrorMsg(data.error ?? 'Invalid or expired reset OTP.');
        return;
      }

      setNewPassword('');
      setConfirmNewPassword('');
      setInfoMsg('Identity verified. Create a strong new password below.');
      setMode('reset');
    } catch {
      setErrorMsg('Unable to verify password reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!resetStrength.isValid) {
      setErrorMsg('Password must be at least 8 characters with upper, lower, and numeric characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newPassword,
          confirmPassword: confirmNewPassword,
        }),
      });
      const data = (await res.json()) as {
        reset?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.reset) {
        setErrorMsg(data.error ?? 'Password reset failed.');
        return;
      }
      setPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setInfoMsg(data.message ?? 'Password updated. All previous sessions have been signed out.');
      setMode('reset_success');
    } catch {
      setErrorMsg('Password reset request failed.');
    } finally {
      setLoading(false);
    }
  };

  const screenMeta: Record<
    AuthModalMode,
    { badge: string; title: string; subtitle: string; asideHeadline: string; asideCopy: string }
  > = {
    login: {
      badge: 'Workspace Sign In',
      title: 'Welcome back',
      subtitle: 'Sign in with Google or your Customer360 AI account credentials.',
      asideHeadline: 'Enterprise RFM & Predictive Customer Intelligence',
      asideCopy:
        'Access role-protected analytics, manage active browser sessions, and keep all uploaded retail datasets strictly temporary in session memory.',
    },
    register: {
      badge: 'Create Account',
      title: 'Create your workspace account',
      subtitle: 'Sign up instantly with Google or register with email OTP verification.',
      asideHeadline: 'Built for Privacy-First Analytics',
      asideCopy:
        'SQLite persists your authentication credentials only. CSV and Excel files are processed strictly in active browser session memory.',
    },
    verify: {
      badge: 'Email Verification',
      title: 'Verify your 6-digit OTP',
      subtitle: 'Enter the single-use 6-digit verification code delivered to your inbox.',
      asideHeadline: 'Single-Use Email Verification',
      asideCopy:
        'Verification codes expire in 5 minutes and lock automatically after 5 failed attempts to keep workspaces protected.',
    },
    forgot: {
      badge: 'Password Recovery · Step 1 of 3',
      title: 'Reset your password',
      subtitle: 'Request a 6-digit verification code sent to your registered email address.',
      asideHeadline: 'Zero-Enumeration Recovery',
      asideCopy:
        'Password reset requests never expose whether an email is registered, and completed resets immediately revoke all prior active sessions.',
    },
    forgot_otp: {
      badge: 'Password Recovery · Step 2 of 3',
      title: 'Enter security OTP',
      subtitle: `Verify the 6-digit code sent to ${email || 'your email address'}.`,
      asideHeadline: 'Single-Use Reset Code',
      asideCopy:
        'Codes are single-use, valid for 5 minutes, and rate-limited against automated guessing.',
    },
    reset: {
      badge: 'Password Recovery · Step 3 of 3',
      title: 'Set a new password',
      subtitle: 'Choose a strong new password to regain access and revoke older sessions.',
      asideHeadline: 'Fresh Credentials Across Devices',
      asideCopy:
        'Updating your password invalidates all active browser cookies across devices and sends a confirmation alert.',
    },
    reset_success: {
      badge: 'Recovery Complete',
      title: 'Password updated securely',
      subtitle: 'Your account is protected and ready for sign-in.',
      asideHeadline: 'Workspace Secured',
      asideCopy:
        'All older sessions have been signed out cleanly. Sign in below with your new password or Google.',
    },
  };

  const activeMeta = screenMeta[mode];
  const isResetFlow = mode === 'forgot' || mode === 'forgot_otp' || mode === 'reset' || mode === 'reset_success';
  const resetStepNum = mode === 'forgot' ? 1 : mode === 'forgot_otp' ? 2 : 3;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1E2215]/70 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Customer360 AI Authentication"
    >
      <div className="bg-[#F8F4E9] border border-[#D5C8AF] rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden my-auto grid grid-cols-1 lg:grid-cols-12">
        {/* Brand & Security Posture Panel */}
        <aside className="lg:col-span-5 bg-[#343B27] text-[#F8F4E9] p-5 sm:p-7 flex flex-col justify-between border-b-2 lg:border-b-0 lg:border-r-2 border-[#A58A5A]">
          <div className="space-y-4">
            <div className="flex items-center justify-between lg:justify-start gap-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#A58A5A]/20 border border-[#A58A5A] flex items-center justify-center text-[#F8F4E9]">
                  <ShieldCheck className="w-4 h-4 text-[#A58A5A]" />
                </div>
                <div>
                  <div className="font-heading text-base font-bold tracking-tight text-[#F8F4E9]">
                    Customer360 AI
                  </div>
                  <div className="text-[11px] text-[#D5C8AF]">Security &amp; Access Portal</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close authentication modal"
                className="lg:hidden p-1.5 rounded-lg text-[#D5C8AF] hover:text-white hover:bg-[#4E563C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="hidden lg:block space-y-2.5 pt-4">
              <div className="h-0.5 w-10 bg-[#A58A5A]" />
              <h3 className="font-heading text-xl font-bold leading-snug text-[#F8F4E9]">
                {activeMeta.asideHeadline}
              </h3>
              <p className="text-xs text-[#D5C8AF] leading-relaxed">{activeMeta.asideCopy}</p>
            </div>
          </div>

          <div className="hidden lg:space-y-3 lg:block pt-6 border-t border-[#4E563C]">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-[#A58A5A]">
              Security Guarantees
            </div>
            <ul className="space-y-2.5 text-xs text-[#E9DFC9]">
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-[#A58A5A] shrink-0 mt-0.5" />
                <span>HttpOnly sessions &amp; CSRF origin protection</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-[#A58A5A] shrink-0 mt-0.5" />
                <span>Google OAuth 2.0 (PKCE) &amp; bcrypt password hashing</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-[#A58A5A] shrink-0 mt-0.5" />
                <span>Auth-only SQLite · datasets never persisted to disk</span>
              </li>
            </ul>
          </div>
        </aside>

        {/* Dedicated Form Viewport */}
        <section className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between bg-[#F8F4E9]">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {(mode === 'verify' || isResetFlow) && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#76543B] hover:text-[#343126]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Sign In
                    </button>
                  )}
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-[#76543B]">
                    {activeMeta.badge}
                  </span>
                </div>
                <h2 className="font-heading text-2xl font-bold text-[#343126] mt-1">{activeMeta.title}</h2>
                <p className="text-xs text-[#827968] mt-1 leading-relaxed">{activeMeta.subtitle}</p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close authentication modal"
                className="hidden lg:inline-flex p-1.5 rounded-lg text-[#827968] hover:text-[#343126] hover:bg-[#E9DFC9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isResetFlow && mode !== 'reset_success' && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {[
                  { step: 1, label: '1. Email' },
                  { step: 2, label: '2. Security OTP' },
                  { step: 3, label: '3. New Password' },
                ].map((item) => {
                  const reached = resetStepNum >= item.step;
                  return (
                    <div
                      key={item.step}
                      className={`text-center py-1.5 px-2 rounded-md text-[11px] font-semibold border ${
                        reached
                          ? 'bg-[#343B27] text-[#F8F4E9] border-[#343B27]'
                          : 'bg-[#E9DFC9]/50 text-[#827968] border-[#D5C8AF]'
                      }`}
                    >
                      {item.label}
                    </div>
                  );
                })}
              </div>
            )}

            {!emailConfigured &&
              (mode === 'register' || mode === 'verify' || mode === 'forgot' || mode === 'forgot_otp') && (
                <div className="text-[11px] text-[#76543B] bg-[#E9DFC9] border border-[#A58A5A] rounded-lg px-3 py-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#76543B]" />
                  <div>
                    <div className="font-semibold text-[#343126]">Email Delivery Not Configured</div>
                    <div className="mt-0.5 leading-relaxed">
                      {emailConfigError ??
                        'Configure RESEND_API_KEY and verified sender EMAIL_FROM in Settings > Secrets to deliver OTP emails.'}
                    </div>
                  </div>
                </div>
              )}

            {errorMsg && (
              <div
                role="alert"
                className="text-xs text-[#76543B] bg-[#E9DFC9] border border-[#76543B]/50 rounded-lg px-3.5 py-2.5 leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div className="text-xs text-[#343B27] bg-[#E9DFC9]/80 border border-[#A58A5A]/60 rounded-lg px-3.5 py-2.5 flex items-start gap-2 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#343B27]" />
                <span>{infoMsg}</span>
              </div>
            )}

            {/* SCREEN 1: DEDICATED SIGN IN */}
            {mode === 'login' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={loading || googleLoading}
                    onClick={() => void handleGoogleOAuth('signin')}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-white hover:bg-[#F3EFE4] border border-[#D5C8AF] text-[#343126] text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <GoogleLogo />
                    <span>{googleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
                  </button>
                  {!googleConfigured && (
                    <p className="text-[11px] text-[#827968] leading-relaxed">
                      {googleConfigError ??
                        'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets to enable Google Sign-In.'}
                    </p>
                  )}
                </div>

                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-[#D5C8AF]" />
                  <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-[#827968] font-medium">
                    or sign in with email
                  </span>
                  <div className="flex-grow border-t border-[#D5C8AF]" />
                </div>

                <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-medium text-[#343126] mb-1">Email Address</label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-[#827968] absolute left-3 top-3" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg pl-9 pr-3 py-2.5 text-[#343126]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-medium text-[#343126]">Password</label>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-[11px] text-[#76543B] hover:underline font-medium"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-[#827968] absolute left-3 top-3" />
                      <input
                        type={showLoginPwd ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg pl-9 pr-10 py-2.5 text-[#343126]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPwd((v) => !v)}
                        aria-label={showLoginPwd ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-2.5 text-[#827968] hover:text-[#343126]"
                      >
                        {showLoginPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-[#343126]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="accent-[#343B27]"
                    />
                    <span>Keep me signed in for 30 days</span>
                  </label>

                  <button
                    type="submit"
                    disabled={loading || googleLoading}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-50 text-[#F8F4E9] font-semibold transition-colors"
                  >
                    {loading ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-[#D5C8AF] text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="text-[#343B27] hover:underline font-semibold text-left"
                  >
                    New to Customer360 AI? Create an account
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('verify')}
                    className="text-[11px] text-[#827968] hover:text-[#343126] hover:underline text-left sm:text-right"
                  >
                    Verify pending OTP code
                  </button>
                </div>
              </div>
            )}

            {/* SCREEN 2: DEDICATED SIGN UP */}
            {mode === 'register' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={loading || googleLoading}
                    onClick={() => void handleGoogleOAuth('signup')}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-white hover:bg-[#F3EFE4] border border-[#D5C8AF] text-[#343126] text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <GoogleLogo />
                    <span>{googleLoading ? 'Connecting to Google...' : 'Sign up with Google'}</span>
                  </button>
                  {!googleConfigured && (
                    <p className="text-[11px] text-[#827968] leading-relaxed">
                      {googleConfigError ??
                        'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets to enable Google Sign-Up.'}
                    </p>
                  )}
                </div>

                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-[#D5C8AF]" />
                  <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-[#827968] font-medium">
                    or register with email &amp; password
                  </span>
                  <div className="flex-grow border-t border-[#D5C8AF]" />
                </div>

                <form onSubmit={handleRegister} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-[#343126] mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Aarav Mehta"
                        className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg px-3 py-2 text-[#343126]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#343126] mb-1">Work Email</label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg px-3 py-2 text-[#343126]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-[#343126] mb-1">Company (Optional)</label>
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Retail Co"
                        className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg px-3 py-2 text-[#343126]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#343126] mb-1">Job Title (Optional)</label>
                      <input
                        type="text"
                        value={jobTitle}
                        onChange={(e) => setJobTitle(e.target.value)}
                        placeholder="BI Analyst"
                        className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg px-3 py-2 text-[#343126]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-[#343126] mb-1">Password</label>
                      <div className="relative">
                        <input
                          type={showRegPwd ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="8+ chars, Aa1"
                          className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg pl-3 pr-9 py-2 text-[#343126]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPwd((v) => !v)}
                          aria-label={showRegPwd ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-2 text-[#827968] hover:text-[#343126]"
                        >
                          {showRegPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-[#343126] mb-1">Confirm Password</label>
                      <div className="relative">
                        <input
                          type={showRegConfirmPwd ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg pl-3 pr-9 py-2 text-[#343126]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegConfirmPwd((v) => !v)}
                          aria-label={showRegConfirmPwd ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-2.5 top-2 text-[#827968] hover:text-[#343126]"
                        >
                          {showRegConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {confirmPassword.length > 0 && (
                        <p
                          className={`text-[11px] mt-1 ${
                            confirmPassword === password ? 'text-[#343B27]' : 'text-[#76543B]'
                          }`}
                        >
                          {confirmPassword === password ? 'Passwords match.' : 'Passwords do not match yet.'}
                        </p>
                      )}
                    </div>
                  </div>

                  <PasswordStrengthBar password={password} />

                  {!hasAdmin && (
                    <label className="flex items-start gap-2 bg-[#E9DFC9]/70 border border-[#A58A5A]/60 rounded-lg p-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={claimInitialAdmin}
                        onChange={(e) => setClaimInitialAdmin(e.target.checked)}
                        className="mt-0.5 accent-[#343B27]"
                      />
                      <span className="text-[11px] text-[#343126]">
                        <span className="font-semibold text-[#343B27]">Initialize Workspace Admin: </span>
                        No administrator exists yet. Register this first account with Admin privileges.
                      </span>
                    </label>
                  )}

                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2 cursor-pointer text-[11px] text-[#343126]">
                      <input
                        type="checkbox"
                        required
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        className="mt-0.5 accent-[#343B27]"
                      />
                      <span>
                        I accept the{' '}
                        <button
                          type="button"
                          onClick={() => setShowTermsSummary((v) => !v)}
                          className="text-[#343B27] font-semibold underline"
                        >
                          Terms of Service &amp; Privacy Policy
                        </button>
                        .
                      </span>
                    </label>
                    {showTermsSummary && (
                      <div className="bg-[#E9DFC9]/70 border border-[#D5C8AF] rounded-lg p-2.5 text-[11px] text-[#827968] leading-relaxed">
                        SQLite stores account authentication records only. Uploaded retail datasets and derived analytics stay strictly temporary in active browser memory and are cleared on sign-out. Aggregated non-PII metrics are sent to Gemini AI only when you click AI insight actions.
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || googleLoading || !emailConfigured}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#A58A5A] hover:bg-[#76543B] disabled:opacity-50 text-white font-semibold transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{loading ? 'Sending Verification OTP...' : 'Create Account & Send Verification OTP'}</span>
                  </button>
                </form>

                <div className="pt-3 border-t border-[#D5C8AF] text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-[#343B27] hover:underline font-semibold"
                  >
                    Already have an account? Sign in
                  </button>
                </div>
              </div>
            )}

            {/* SCREEN 3: DEDICATED OTP VERIFICATION */}
            {mode === 'verify' && (
              <form onSubmit={handleVerifyEmail} className="space-y-4 text-xs">
                <p className="text-[#827968] leading-relaxed">
                  Enter the 6-digit verification code sent to your email address. Single-use codes expire after{' '}
                  <strong className="text-[#343126]">5 minutes</strong>.
                </p>

                <div>
                  <label className="block font-medium text-[#343126] mb-1">Account Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg px-3 py-2.5 text-[#343126]"
                  />
                </div>

                <OtpDigitInput
                  value={verifyOtp}
                  onChange={setVerifyOtp}
                  disabled={loading}
                  label="6-Digit Verification OTP"
                />

                <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] text-[#343126]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="accent-[#343B27]"
                  />
                  <span>Keep me signed in on this browser (30 days)</span>
                </label>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#D5C8AF]">
                  <button
                    type="button"
                    disabled={loading || cooldownSec > 0 || !emailConfigured}
                    onClick={() => void handleResendVerification()}
                    className="inline-flex items-center gap-1.5 text-xs text-[#76543B] hover:underline disabled:opacity-50 disabled:no-underline font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {cooldownSec > 0 ? `Resend available in ${cooldownSec}s` : 'Resend 6-digit code'}
                  </button>

                  <button
                    type="submit"
                    disabled={loading || verifyOtp.length !== 6}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-50 text-[#F8F4E9] font-semibold"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{loading ? 'Verifying...' : 'Verify & Enter Workspace'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* SCREEN 4A: FORGOT PASSWORD REQUEST */}
            {mode === 'forgot' && (
              <form onSubmit={handleForgotPasswordRequest} className="space-y-4 text-xs">
                <p className="text-[#827968] leading-relaxed">
                  Enter the email address associated with your workspace. If an active account matches, we will deliver a single-use 6-digit recovery code valid for 5 minutes.
                </p>

                <div>
                  <label className="block font-medium text-[#343126] mb-1">Registered Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg px-3 py-2.5 text-[#343126]"
                  />
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#D5C8AF]">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="inline-flex items-center gap-1 text-xs text-[#343B27] hover:underline font-medium"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to Sign In
                  </button>
                  <button
                    type="submit"
                    disabled={loading || !emailConfigured}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-50 text-[#F8F4E9] font-semibold"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{loading ? 'Sending Reset OTP...' : 'Send 6-Digit Reset OTP'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* SCREEN 4B: FORGOT PASSWORD OTP ENTRY */}
            {mode === 'forgot_otp' && (
              <form onSubmit={handleVerifyResetOtp} className="space-y-4 text-xs">
                <p className="text-[#827968] leading-relaxed">
                  Enter the 6-digit password recovery OTP sent to{' '}
                  <strong className="text-[#343126]">{email || 'your email'}</strong>.
                </p>

                <OtpDigitInput
                  value={resetOtp}
                  onChange={setResetOtp}
                  disabled={loading}
                  label="6-Digit Password Reset OTP"
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#D5C8AF]">
                  <button
                    type="button"
                    disabled={loading || cooldownSec > 0 || !emailConfigured}
                    onClick={() => void handleResendResetOtp()}
                    className="inline-flex items-center gap-1.5 text-xs text-[#76543B] hover:underline disabled:opacity-50 disabled:no-underline font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : 'Resend reset code'}
                  </button>
                  <button
                    type="submit"
                    disabled={loading || resetOtp.length !== 6}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#343B27] hover:bg-[#4E563C] disabled:opacity-50 text-[#F8F4E9] font-semibold"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{loading ? 'Verifying...' : 'Verify Reset Code'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* SCREEN 4C: NEW PASSWORD */}
            {mode === 'reset' && (
              <form onSubmit={handleResetPassword} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-medium text-[#343126] mb-1">New Password</label>
                  <div className="relative">
                    <input
                      type={showResetPwd ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="8+ chars, upper, lower & digit"
                      className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg pl-3 pr-10 py-2.5 text-[#343126]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPwd((v) => !v)}
                      aria-label={showResetPwd ? 'Hide new password' : 'Show new password'}
                      className="absolute right-2.5 top-2.5 text-[#827968] hover:text-[#343126]"
                    >
                      {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="mt-2">
                    <PasswordStrengthBar password={newPassword} />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#343126] mb-1">Confirm New Password</label>
                  <div className="relative">
                    <input
                      type={showResetConfirmPwd ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full bg-white border border-[#D5C8AF] focus:border-[#343B27] focus:outline-none rounded-lg pl-3 pr-10 py-2.5 text-[#343126]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetConfirmPwd((v) => !v)}
                      aria-label={showResetConfirmPwd ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-2.5 top-2.5 text-[#827968] hover:text-[#343126]"
                    >
                      {showResetConfirmPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#A58A5A] hover:bg-[#76543B] disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {loading ? 'Updating Password...' : 'Update Password & Revoke Old Sessions'}
                </button>
              </form>
            )}

            {/* SCREEN 4D: RESET COMPLETE */}
            {mode === 'reset_success' && (
              <div className="space-y-4 text-xs py-2">
                <div className="bg-[#E9DFC9]/70 border border-[#D5C8AF] rounded-xl p-5 text-center space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-[#343B27] mx-auto" />
                  <div className="font-semibold text-sm text-[#343126]">Password Updated Securely</div>
                  <p className="text-[#827968] leading-relaxed">
                    All previous active device sessions have been signed out and a security alert was sent to your email.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#343B27] hover:bg-[#4E563C] text-[#F8F4E9] font-semibold"
                >
                  Continue to Sign In
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
