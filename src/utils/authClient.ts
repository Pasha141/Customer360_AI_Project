let inMemoryCsrfToken: string | null = null;

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return null;
}

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  const fromCookie = readCookieValue('c360_csrf');
  if (fromCookie) {
    inMemoryCsrfToken = fromCookie;
    return fromCookie;
  }
  return inMemoryCsrfToken;
}

export async function refreshCsrfToken(): Promise<string | null> {
  try {
    const res = await fetch('/api/auth/csrf', { credentials: 'include' });
    if (!res.ok) return null;
    const data = (await res.json()) as { csrfToken?: string };
    if (data.csrfToken) {
      inMemoryCsrfToken = data.csrfToken;
      return data.csrfToken;
    }
  } catch {
    return null;
  }
  return null;
}

export async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCsrfToken();
  if (existing) return existing;
  return refreshCsrfToken();
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const isMutating = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const headers = new Headers(init.headers ?? {});

  if (isMutating) {
    const csrf = (await ensureCsrfToken()) ?? getCsrfToken();
    if (csrf && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const res = await fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (isMutating && res.status === 403) {
    try {
      const payload = (await res.clone().json()) as { code?: string };
      if (payload.code === 'CSRF_TOKEN_INVALID') {
        const freshCsrf = await refreshCsrfToken();
        if (freshCsrf) {
          const retryHeaders = new Headers(init.headers ?? {});
          retryHeaders.set('X-CSRF-Token', freshCsrf);
          return fetch(input, {
            ...init,
            credentials: 'include',
            headers: retryHeaders,
          });
        }
      }
    } catch {
      // ignore non-JSON 403 payloads
    }
  }

  return res;
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too Short' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    digit: boolean;
    symbol: boolean;
  };
  isValid: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  const isValid = checks.length && checks.upper && checks.lower && checks.digit;
  const passedCount = [checks.length, checks.upper, checks.lower, checks.digit, checks.symbol].filter(
    Boolean
  ).length;

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  let label: PasswordStrengthResult['label'] = 'Too Short';

  if (password.length === 0 || !checks.length) {
    score = password.length >= 4 ? 1 : 0;
    label = password.length === 0 ? 'Too Short' : 'Weak';
  } else if (passedCount <= 2) {
    score = 1;
    label = 'Weak';
  } else if (passedCount === 3 || !isValid) {
    score = 2;
    label = 'Fair';
  } else if (passedCount === 4 || password.length < 12) {
    score = 3;
    label = 'Strong';
  } else {
    score = 4;
    label = 'Very Strong';
  }

  return { score, label, checks, isValid };
}
