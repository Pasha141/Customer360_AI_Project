"""Optional MySQL 8 database configuration, DDL inspector, and parameterized SQLAlchemy adapter."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

MYSQL_SCHEMA_PATH = Path(__file__).resolve().parent / "mysql_schema.sql"


def get_database_backend_config() -> dict[str, Any]:
    """Read database backend settings strictly from environment variables (never hardcoded secrets)."""
    backend = os.getenv("CUSTOMER360_DB_BACKEND", "sqlite").strip().lower()
    if backend not in {"sqlite", "mysql"}:
        backend = "sqlite"
    return {
        "backend": backend,
        "mysql_host": os.getenv("MYSQL_HOST", "127.0.0.1").strip(),
        "mysql_port": int(os.getenv("MYSQL_PORT", "3306") or "3306"),
        "mysql_database": os.getenv("MYSQL_DATABASE", "customer360").strip(),
        "mysql_user": os.getenv("MYSQL_USER", "").strip(),
        "mysql_password_configured": bool(os.getenv("MYSQL_PASSWORD", "").strip()),
        "schema_file": str(MYSQL_SCHEMA_PATH),
    }


def load_mysql_ddl_statements() -> list[str]:
    """Parse executable MySQL 8 DDL statements from database/mysql_schema.sql."""
    if not MYSQL_SCHEMA_PATH.is_file():
        return []
    raw = MYSQL_SCHEMA_PATH.read_text(encoding="utf-8")
    lines = [ln for ln in raw.splitlines() if not ln.strip().startswith("--")]
    cleaned = "\n".join(lines)
    return [stmt.strip() for stmt in cleaned.split(";") if stmt.strip()]


def test_mysql_connection() -> dict[str, Any]:
    """Attempt a parameterized MySQL 8 health check using env vars without exposing secrets."""
    cfg = get_database_backend_config()
    if not cfg["mysql_user"]:
        return {
            "connected": False,
            "message": "MYSQL_USER is not set. Customer360 remains in local SQLite mode.",
        }
    try:
        from sqlalchemy import create_engine, text
        from sqlalchemy.engine import URL
    except ImportError:
        return {
            "connected": False,
            "message": "SQLAlchemy is not installed in the active Python environment.",
        }

    url = URL.create(
        drivername="mysql+mysqlconnector",
        username=cfg["mysql_user"],
        password=os.getenv("MYSQL_PASSWORD", ""),
        host=cfg["mysql_host"],
        port=cfg["mysql_port"],
        database=cfg["mysql_database"],
    )
    try:
        engine = create_engine(url, pool_pre_ping=True, connect_args={"connection_timeout": 5})
        with engine.connect() as conn:
            version_row = conn.execute(text("SELECT VERSION();")).fetchone()
            return {
                "connected": True,
                "version": str(version_row[0]) if version_row else "MySQL",
                "message": f"Connected to MySQL ({cfg['mysql_host']}:{cfg['mysql_port']}/{cfg['mysql_database']}).",
            }
    except Exception as exc:
        return {
            "connected": False,
            "message": f"MySQL connection unavailable ({exc.__class__.__name__}). Continuing with SQLite.",
        }
