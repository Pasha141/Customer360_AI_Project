"""Auth-only SQLite inspection and maintenance helpers for Customer360 AI."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from database.connection import get_connection
from database.schema import LEGACY_DATASET_TABLES, create_tables


class DatabaseOperations:
    """Manage Customer360 authentication-only SQLite initialization and diagnostics.

    Uploaded datasets, transaction rows, RFM snapshots, predictive scores, and
    analytics/report logs are never persisted to SQLite; they live strictly in
    ephemeral per-session memory via `core.workspace_session.SessionWorkspaceStore`.
    """

    REQUIRED_TABLES: frozenset[str] = frozenset(
        {
            "users",
            "auth_sessions",
            "verification_tokens",
            "otp_verifications",
        }
    )

    LEGACY_FORBIDDEN_TABLES: frozenset[str] = frozenset(LEGACY_DATASET_TABLES)

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        create_tables(self.db_path)

    def list_tables(self) -> set[str]:
        """Return existing table names in the auth-only SQLite file."""
        with get_connection(self.db_path) as conn:
            rows = conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table';"
            ).fetchall()
            return {str(row[0]) for row in rows}

    def get_database_stats(self) -> dict[str, int]:
        """Return aggregate row counts for authentication tables only (never PII)."""
        with get_connection(self.db_path) as conn:
            now_iso = datetime.now(timezone.utc).isoformat()
            users_cnt = int(conn.execute("SELECT COUNT(*) FROM users;").fetchone()[0])
            active_sessions_cnt = int(
                conn.execute(
                    "SELECT COUNT(*) FROM auth_sessions WHERE expires_at > ?;",
                    (now_iso,),
                ).fetchone()[0]
            )
            tokens_cnt = int(
                conn.execute("SELECT COUNT(*) FROM verification_tokens;").fetchone()[0]
            )
            otp_cnt = int(
                conn.execute("SELECT COUNT(*) FROM otp_verifications;").fetchone()[0]
            )
            return {
                "users": users_cnt,
                "active_sessions": active_sessions_cnt,
                "verification_tokens": tokens_cnt,
                "otp_verifications": otp_cnt,
            }

    def purge_expired_auth_records(self) -> int:
        """Delete expired auth sessions, tokens, and OTP rows without touching users."""
        now_iso = datetime.now(timezone.utc).isoformat()
        with get_connection(self.db_path) as conn:
            c1 = conn.execute(
                "DELETE FROM auth_sessions WHERE expires_at <= ?;", (now_iso,)
            ).rowcount
            c2 = conn.execute(
                "DELETE FROM verification_tokens WHERE expires_at <= ?;", (now_iso,)
            ).rowcount
            c3 = conn.execute(
                "DELETE FROM otp_verifications WHERE expires_at <= ?;", (now_iso,)
            ).rowcount
            return int((c1 or 0) + (c2 or 0) + (c3 or 0))
