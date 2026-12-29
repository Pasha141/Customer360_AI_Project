"""Auth-only SQLite database schema definitions and safe legacy cleanup for Customer360."""

from __future__ import annotations

from pathlib import Path

from database.connection import get_connection

AUTH_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'analyst' CHECK (role IN ('admin', 'analyst')),
        is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        company_name TEXT NOT NULL DEFAULT '',
        job_title TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_login_at TEXT
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        session_id TEXT,
        user_id TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        ip_address TEXT NOT NULL DEFAULT '',
        remember_me INTEGER NOT NULL DEFAULT 0 CHECK (remember_me IN (0, 1)),
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user
    ON auth_sessions (user_id);
    """,
    """
    CREATE TABLE IF NOT EXISTS verification_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS otp_verifications (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        email TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password', 'change_email')),
        otp_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        resend_count INTEGER NOT NULL DEFAULT 0,
        last_sent_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_otp_verifications_lookup
    ON otp_verifications (email, purpose, created_at DESC);
    """,
)

LEGACY_DATASET_TABLES: tuple[str, ...] = (
    "smart_alerts",
    "user_datasets",
    "predictive_scores",
    "rfm_snapshots",
    "transactions",
    "analysis_history",
    "report_history",
    "dataset_imports",
    "app_settings",
)

DROP_TABLES_ORDER: tuple[str, ...] = (
    "otp_verifications",
    "verification_tokens",
    "auth_sessions",
    "users",
)


def _ensure_column(conn, table: str, column: str, definition: str) -> None:
    cols = {
        str(row[1])
        for row in conn.execute(f"PRAGMA table_info({table});").fetchall()
    }
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition};")


def create_tables(db_path: str | Path) -> None:
    """Create auth-only SQLite tables and drop legacy dataset persistence tables safely."""
    with get_connection(db_path) as conn:
        for statement in AUTH_SCHEMA_STATEMENTS:
            conn.execute(statement)

        _ensure_column(conn, "auth_sessions", "session_id", "TEXT")
        _ensure_column(conn, "auth_sessions", "user_agent", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "auth_sessions", "ip_address", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "auth_sessions", "remember_me", "INTEGER NOT NULL DEFAULT 0")

        for legacy_table in LEGACY_DATASET_TABLES:
            conn.execute(f"DROP TABLE IF EXISTS {legacy_table};")


def drop_tables(db_path: str | Path) -> None:
    """Drop auth SQLite tables in foreign-key-safe order (for isolated tests only)."""
    with get_connection(db_path) as conn:
        for table in DROP_TABLES_ORDER:
            conn.execute(f"DROP TABLE IF EXISTS {table};")
