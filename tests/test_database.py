"""Tests for auth-only SQLite schema preservation and temporary session workspace isolation."""

from __future__ import annotations

import importlib.util
import sqlite3
from contextlib import closing
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

try:
    import pandas as pd
except ModuleNotFoundError:  # pragma: no cover - stdlib fallback when pandas is absent
    pd = None  # type: ignore[assignment]

from database.operations import DatabaseOperations


def _load_workspace_module():
    root = Path(__file__).resolve().parent.parent
    spec = importlib.util.spec_from_file_location(
        "workspace_session", root / "core" / "workspace_session.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


SessionWorkspaceStore = _load_workspace_module().SessionWorkspaceStore


class _StubDataFrame:
    def __init__(self, data: dict[str, list[object]]) -> None:
        self.data = {k: list(v) for k, v in data.items()}

    def __len__(self) -> int:
        first = next(iter(self.data.values()), [])
        return len(first)

    def copy(self, deep: bool = True) -> "_StubDataFrame":
        return _StubDataFrame(self.data)


class TestAuthOnlyDatabaseAndSessionWorkspace(unittest.TestCase):
    """Verify auth-only SQLite preserves users while session workspaces stay ephemeral and isolated."""

    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self._tmpdir.name)
        self.db_path = self.tmp_path / "test_customer360.db"

    def tearDown(self) -> None:
        self._tmpdir.cleanup()

    def test_auth_only_schema_preserves_existing_admin_and_drops_legacy_dataset_tables(self) -> None:
        # Simulate pre-existing SQLite with an Admin user plus legacy dataset tables
        with closing(sqlite3.connect(str(self.db_path))) as conn:
            conn.execute(
                """
                CREATE TABLE users (
                    id TEXT PRIMARY KEY,
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'analyst',
                    is_verified INTEGER NOT NULL DEFAULT 0,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    company_name TEXT NOT NULL DEFAULT '',
                    job_title TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    last_login_at TEXT
                );
                """
            )
            conn.execute(
                "INSERT INTO users (id, full_name, email, password_hash, role, is_verified, is_active) "
                "VALUES ('admin-uuid-1', 'Admin User', 'admin@example.com', '$2b$12$stubhash', 'admin', 1, 1);"
            )
            conn.execute("CREATE TABLE user_datasets (dataset_id TEXT PRIMARY KEY);")
            conn.execute("CREATE TABLE smart_alerts (id TEXT PRIMARY KEY);")
            conn.execute("CREATE TABLE dataset_imports (dataset_id TEXT PRIMARY KEY);")
            conn.execute("CREATE TABLE transactions (id INTEGER PRIMARY KEY);")
            conn.commit()

        db = DatabaseOperations(self.db_path)
        tables = db.list_tables()

        for required in db.REQUIRED_TABLES:
            self.assertIn(required, tables)
        for forbidden in db.LEGACY_FORBIDDEN_TABLES:
            self.assertNotIn(forbidden, tables)

        stats = db.get_database_stats()
        self.assertEqual(stats["users"], 1)

        with closing(sqlite3.connect(str(self.db_path))) as conn:
            row = conn.execute(
                "SELECT id, email, role, is_verified FROM users WHERE id = 'admin-uuid-1'"
            ).fetchone()
        self.assertEqual(row, ("admin-uuid-1", "admin@example.com", "admin", 1))

    def test_purge_expired_auth_records_keeps_users_intact(self) -> None:
        db = DatabaseOperations(self.db_path)
        past_iso = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
        future_iso = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()

        with closing(sqlite3.connect(str(self.db_path))) as conn:
            conn.execute(
                "INSERT INTO users (id, full_name, email, password_hash, role, is_verified, is_active) "
                "VALUES ('u1', 'Analyst', 'a@example.com', '$2b$12$stub', 'analyst', 1, 1);"
            )
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, session_id, user_id, expires_at) VALUES ('t_exp', 's1', 'u1', ?);",
                (past_iso,),
            )
            conn.execute(
                "INSERT INTO auth_sessions (token_hash, session_id, user_id, expires_at) VALUES ('t_ok', 's2', 'u1', ?);",
                (future_iso,),
            )
            conn.commit()

        removed = db.purge_expired_auth_records()
        self.assertEqual(removed, 1)
        stats = db.get_database_stats()
        self.assertEqual(stats["users"], 1)
        self.assertEqual(stats["active_sessions"], 1)

    def test_session_workspace_isolation_ttl_expiry_and_temp_cleanup(self) -> None:
        store_a = SessionWorkspaceStore(session_id="sess_a", ttl_seconds=120)
        store_b = SessionWorkspaceStore(session_id="sess_b", ttl_seconds=120)

        sample = {"CustomerID": ["C1"], "LineTotal": [125.0]}
        df_a = pd.DataFrame(sample) if pd is not None else _StubDataFrame(sample)
        store_a.save_dataset_import(
            cleaned_df=df_a,
            dataset_id="ds_private_a",
            source_name="private_a.csv",
            quality_report={"original_rows": 1, "rows_after_cleaning": 1},
            currency_code="INR",
            currency_symbol="₹",
            currency_status="user_selected",
        )
        store_a.create_analysis_history("RFM", "private_a.csv", 1, "2026-02-01", "percentile", "ds_private_a")
        store_a.create_report_history("Executive Summary", "pdf", 1, "ds_private_a")

        # Strict isolation between sessions
        self.assertTrue(store_a.dataset_exists("ds_private_a"))
        self.assertFalse(store_b.dataset_exists("ds_private_a"))
        self.assertEqual(store_b.get_dataset_imports(), [])
        self.assertEqual(store_b.get_recent_analyses(), [])

        # Temp directory created per session and cleaned on clear()
        temp_dir = store_a.get_temp_dir()
        scratch_file = temp_dir / "temp_upload.csv"
        scratch_file.write_text("a,b\n1,2\n", encoding="utf-8")
        self.assertTrue(scratch_file.is_file())

        store_a.clear()
        self.assertFalse(temp_dir.exists())
        self.assertFalse(store_a.dataset_exists("ds_private_a"))
        self.assertEqual(store_a.get_recent_analyses(), [])
        self.assertEqual(store_a.get_recent_reports(), [])

        # TTL expiration purges stale datasets automatically
        store_b.save_dataset_import(
            cleaned_df=df_a,
            dataset_id="ds_ttl",
            source_name="ttl.csv",
            quality_report={"original_rows": 1, "rows_after_cleaning": 1},
        )
        future_check = datetime.now(timezone.utc) + timedelta(minutes=10)
        purged = store_b.purge_expired(now=future_check)
        self.assertEqual(purged, 1)
        self.assertEqual(store_b.get_dataset_imports(), [])


if __name__ == "__main__":
    unittest.main()
