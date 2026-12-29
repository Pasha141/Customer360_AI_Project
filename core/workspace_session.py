"""Ephemeral per-session dataset workspace and automatic temporary file cleanup.

Uploaded CSV/Excel files, cleaned transactions, RFM results, predictive models,
and analysis/export logs stay strictly inside an isolated browser/process session
with TTL expiration and never touch permanent database storage.
"""

from __future__ import annotations

import copy
import shutil
import tempfile
import uuid
import weakref
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    import pandas as pd


def _clone_table(table: Any) -> Any:
    if hasattr(table, "copy"):
        try:
            return table.copy(deep=True)
        except TypeError:
            return table.copy()
    return copy.deepcopy(table)


class SessionWorkspaceStore:
    """In-memory and temp-directory store scoped strictly to a single user session."""

    def __init__(self, session_id: str | None = None, ttl_seconds: int = 3600) -> None:
        self.session_id: str = session_id or f"sess_{uuid.uuid4().hex}"
        self.ttl_seconds: int = max(60, int(ttl_seconds))
        self.created_at: datetime = datetime.now(timezone.utc)
        self.last_accessed_at: datetime = self.created_at
        self._datasets: dict[str, dict[str, Any]] = {}
        self._rfm_snapshots: dict[str, pd.DataFrame] = {}
        self._analysis_history: list[dict[str, Any]] = []
        self._report_history: list[dict[str, Any]] = []
        self._preferences: dict[str, str] = {}
        self._temp_dir: tempfile.TemporaryDirectory[str] | None = None
        self._finalizer: weakref.finalize | None = None

    def _now(self) -> datetime:
        return datetime.now(timezone.utc)

    def touch(self) -> None:
        """Refresh workspace activity timestamp."""
        self.last_accessed_at = self._now()

    def is_expired(self, now: datetime | None = None) -> bool:
        """Return True if the entire session workspace has exceeded its idle TTL."""
        ref = now or self._now()
        return (ref - self.last_accessed_at).total_seconds() > self.ttl_seconds

    def purge_expired(self, now: datetime | None = None) -> int:
        """Remove expired temporary datasets or clear the whole workspace on TTL expiry."""
        ref = now or self._now()
        if self.is_expired(ref) and (self._datasets or self._rfm_snapshots or self._temp_dir is not None):
            count = len(self._datasets)
            self.clear()
            return count

        expired_ids = [
            did
            for did, item in self._datasets.items()
            if isinstance(item.get("expires_at"), datetime) and item["expires_at"] <= ref
        ]
        for did in expired_ids:
            self.delete_dataset(did)
        return len(expired_ids)

    def get_temp_dir(self) -> Path:
        """Lazily create an OS temporary directory isolated to this session."""
        self.purge_expired()
        self.touch()
        if self._temp_dir is None:
            self._temp_dir = tempfile.TemporaryDirectory(prefix=f"c360_{self.session_id[:12]}_")
            self._finalizer = weakref.finalize(self, shutil.rmtree, self._temp_dir.name, True)
        return Path(self._temp_dir.name)

    def save_dataset_import(
        self,
        cleaned_df: pd.DataFrame,
        dataset_id: str,
        source_name: str,
        quality_report: dict[str, Any],
        column_mapping: dict[str, str | None] | None = None,
        currency_code: str | None = None,
        currency_symbol: str = "",
        currency_status: str = "unset",
        processing_status: str = "cleaned",
    ) -> int:
        """Store cleaned dataset and metadata strictly in this session's temporary memory."""
        self.purge_expired()
        self.touch()
        now = self._now()
        copy_df = _clone_table(cleaned_df)
        self._datasets[dataset_id] = {
            "dataset_id": dataset_id,
            "source_name": source_name,
            "original_rows": int(quality_report.get("original_rows", len(copy_df))),
            "cleaned_rows": int(quality_report.get("rows_after_cleaning", len(copy_df))),
            "column_mapping": dict(column_mapping or {}),
            "currency_code": currency_code,
            "currency_symbol": currency_symbol,
            "currency_status": currency_status,
            "processing_status": processing_status,
            "quality_report": dict(quality_report),
            "cleaned_df": copy_df,
            "imported_at": now.strftime("%Y-%m-%d %H:%M:%S UTC"),
            "expires_at": now + timedelta(seconds=self.ttl_seconds),
        }
        return len(copy_df)

    def dataset_exists(self, dataset_id: str) -> bool:
        self.purge_expired()
        return dataset_id in self._datasets

    def get_dataset_imports(self) -> list[dict[str, Any]]:
        """List temporary session datasets newest-first."""
        self.purge_expired()
        self.touch()
        items = sorted(
            self._datasets.values(),
            key=lambda x: str(x.get("imported_at", "")),
            reverse=True,
        )
        return [
            {
                "dataset_id": item["dataset_id"],
                "source_name": item["source_name"],
                "original_rows": item["original_rows"],
                "cleaned_rows": item["cleaned_rows"],
                "currency_code": item.get("currency_code"),
                "currency_symbol": item.get("currency_symbol", ""),
                "currency_status": item.get("currency_status", "unset"),
                "processing_status": item.get("processing_status", "cleaned"),
                "imported_at": item["imported_at"],
            }
            for item in items
        ]

    def get_dataset_entry(self, dataset_id: str) -> dict[str, Any] | None:
        self.purge_expired()
        self.touch()
        entry = self._datasets.get(dataset_id)
        if entry is None:
            return None
        entry["expires_at"] = self._now() + timedelta(seconds=self.ttl_seconds)
        return entry

    def update_dataset_metadata(
        self,
        dataset_id: str,
        currency_code: str | None = None,
        currency_symbol: str | None = None,
        currency_status: str | None = None,
        processing_status: str | None = None,
    ) -> None:
        entry = self.get_dataset_entry(dataset_id)
        if entry is None:
            return
        if currency_code is not None:
            entry["currency_code"] = currency_code
        if currency_symbol is not None:
            entry["currency_symbol"] = currency_symbol
        if currency_status is not None:
            entry["currency_status"] = currency_status
        if processing_status is not None:
            entry["processing_status"] = processing_status

    def delete_dataset(self, dataset_id: str) -> bool:
        existed = dataset_id in self._datasets
        self._datasets.pop(dataset_id, None)
        self._rfm_snapshots.pop(dataset_id, None)
        self._analysis_history = [h for h in self._analysis_history if h.get("dataset_id") != dataset_id]
        self._report_history = [h for h in self._report_history if h.get("dataset_id") != dataset_id]
        return existed

    def save_rfm_results(self, dataset_id: str, segmented_df: pd.DataFrame) -> int:
        self.purge_expired()
        self.touch()
        self._rfm_snapshots[dataset_id] = _clone_table(segmented_df)
        if dataset_id in self._datasets:
            self._datasets[dataset_id]["processing_status"] = "rfm_scored"
        return len(segmented_df)

    def load_rfm_results(self, dataset_id: str) -> pd.DataFrame | None:
        self.purge_expired()
        df = self._rfm_snapshots.get(dataset_id)
        return _clone_table(df) if df is not None else None

    def create_analysis_history(
        self,
        analysis_type: str,
        source_name: str,
        record_count: int,
        analysis_date: str | None = None,
        scoring_method: str | None = None,
        dataset_id: str | None = None,
    ) -> None:
        self.purge_expired()
        self.touch()
        self._analysis_history.insert(
            0,
            {
                "dataset_id": dataset_id,
                "analysis_type": analysis_type,
                "source_name": source_name,
                "record_count": int(record_count),
                "analysis_date": analysis_date,
                "scoring_method": scoring_method,
                "created_at": self._now().strftime("%Y-%m-%d %H:%M:%S UTC"),
            },
        )
        self._analysis_history = self._analysis_history[:50]

    def get_recent_analyses(self, limit: int = 15, dataset_id: str | None = None) -> list[dict[str, Any]]:
        self.purge_expired()
        rows = self._analysis_history
        if dataset_id:
            rows = [r for r in rows if r.get("dataset_id") == dataset_id]
        return rows[:limit]

    def create_report_history(
        self,
        report_type: str,
        export_format: str,
        row_count: int,
        dataset_id: str | None = None,
    ) -> None:
        self.purge_expired()
        self.touch()
        self._report_history.insert(
            0,
            {
                "dataset_id": dataset_id,
                "report_type": report_type,
                "export_format": export_format,
                "row_count": int(row_count),
                "created_at": self._now().strftime("%Y-%m-%d %H:%M:%S UTC"),
            },
        )
        self._report_history = self._report_history[:50]

    def get_recent_reports(self, limit: int = 15, dataset_id: str | None = None) -> list[dict[str, Any]]:
        self.purge_expired()
        rows = self._report_history
        if dataset_id:
            rows = [r for r in rows if r.get("dataset_id") == dataset_id]
        return rows[:limit]

    def set_setting(self, key: str, value: str) -> None:
        self.touch()
        self._preferences[str(key)] = str(value)

    def get_setting(self, key: str) -> str | None:
        self.purge_expired()
        return self._preferences.get(str(key))

    def get_stats(self) -> dict[str, int]:
        self.purge_expired()
        tx_rows = sum(int(item.get("cleaned_rows", 0)) for item in self._datasets.values())
        rfm_rows = sum(len(df) for df in self._rfm_snapshots.values())
        return {
            "session_datasets": len(self._datasets),
            "session_transactions": tx_rows,
            "session_rfm_rows": rfm_rows,
            "session_history": len(self._analysis_history) + len(self._report_history),
        }

    def clear(self) -> None:
        """Immediately erase all temporary datasets, analytics, history, and scratch files."""
        self._datasets.clear()
        self._rfm_snapshots.clear()
        self._analysis_history.clear()
        self._report_history.clear()
        if self._temp_dir is not None:
            try:
                self._temp_dir.cleanup()
            except OSError:
                pass
            self._temp_dir = None
        if self._finalizer is not None and self._finalizer.alive:
            self._finalizer.detach()
        self._finalizer = None
        self.touch()
