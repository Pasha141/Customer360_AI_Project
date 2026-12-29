-- Migration 001: Persistent Authentication Schema for Customer360 AI (MySQL 8 / InnoDB / UTF8MB4)
-- Strictly persists ONLY authentication records. Customer datasets, uploaded CSVs,
-- analytics snapshots, reports, and ML artifacts are NEVER stored here.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(64) PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(128) PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'analyst') NOT NULL DEFAULT 'analyst',
  is_verified TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  company_name VARCHAR(255) NOT NULL DEFAULT '',
  job_title VARCHAR(255) NOT NULL DEFAULT '',
  auth_provider VARCHAR(32) NOT NULL DEFAULT 'password',
  google_sub VARCHAR(255) NULL,
  created_at VARCHAR(64) NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  last_login_at VARCHAR(64) NULL,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_google_sub (google_sub),
  INDEX idx_users_role_active (role, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  session_id VARCHAR(128) NULL,
  user_id VARCHAR(128) NOT NULL,
  user_agent VARCHAR(512) NOT NULL DEFAULT '',
  ip_address VARCHAR(128) NOT NULL DEFAULT '',
  remember_me TINYINT(1) NOT NULL DEFAULT 0,
  expires_at VARCHAR(64) NOT NULL,
  created_at VARCHAR(64) NOT NULL,
  last_seen_at VARCHAR(64) NOT NULL,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS verification_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  purpose ENUM('verify_email', 'reset_password') NOT NULL,
  expires_at VARCHAR(64) NOT NULL,
  used_at VARCHAR(64) NULL,
  created_at VARCHAR(64) NOT NULL,
  INDEX idx_vtokens_user (user_id),
  INDEX idx_vtokens_purpose_expires (purpose, expires_at),
  CONSTRAINT fk_vtokens_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS otp_verifications (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128) NULL,
  email VARCHAR(255) NOT NULL,
  purpose ENUM('verify_email', 'reset_password', 'change_email') NOT NULL,
  otp_hash CHAR(64) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  resend_count INT NOT NULL DEFAULT 0,
  last_sent_at VARCHAR(64) NOT NULL,
  expires_at VARCHAR(64) NOT NULL,
  used_at VARCHAR(64) NULL,
  created_at VARCHAR(64) NOT NULL,
  INDEX idx_otp_email_purpose (email, purpose),
  INDEX idx_otp_expires (expires_at),
  CONSTRAINT fk_otp_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
