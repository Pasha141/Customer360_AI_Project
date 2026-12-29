export type UserRole = 'admin' | 'analyst';
export type AuthProvider = 'password' | 'google' | 'hybrid';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  authProvider: AuthProvider;
  hasPassword: boolean;
  isVerified: boolean;
  isActive: boolean;
  companyName: string;
  jobTitle: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserRecord extends AuthUser {
  activeSessionCount: number;
}

export interface SessionInfo {
  id: string;
  userAgent: string;
  ipAddress: string;
  rememberMe: boolean;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}
