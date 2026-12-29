"""Data loading utilities for CSV and Excel transaction files."""

from __future__ import annotations

import csv
import hashlib
import io
from pathlib import Path
from typing import Any

import pandas as pd

from config.settings import MAX_UPLOAD_MB


class DataLoader:
    """Load CSV, XLSX, and XLS transaction datasets safely into DataFrames."""

    SUPPORTED_EXTENSIONS: frozenset[str] = frozenset({".csv", ".xlsx", ".xls"})
    CSV_ENCODINGS: tuple[str, ...] = ("utf-8-sig", "utf-8", "cp1252", "latin-1")

    @staticmethod
    def compute_sha256(file_bytes: bytes) -> str:
        """Return the SHA-256 hex digest of raw file bytes."""
        return hashlib.sha256(file_bytes).hexdigest()

    @classmethod
    def _validate_size(cls, size_bytes: int, max_mb: int = MAX_UPLOAD_MB) -> None:
        if size_bytes <= 0:
            raise ValueError("The uploaded file is empty (0 bytes).")
        max_bytes = max_mb * 1024 * 1024
        if size_bytes > max_bytes:
            raise ValueError(
                f"File size ({size_bytes / (1024 * 1024):.1f} MB) exceeds the "
                f"{max_mb} MB limit."
            )

    @classmethod
    def _sniff_delimiter(cls, sample_text: str) -> str:
        try:
            dialect = csv.Sniffer().sniff(sample_text, delimiters=",;\t|")
            return dialect.delimiter
        except csv.Error:
            return ","

    @classmethod
    def _read_csv_bytes(cls, file_bytes: bytes) -> tuple[pd.DataFrame, str]:
        last_error: Exception | None = None
        for encoding in cls.CSV_ENCODINGS:
            try:
                text = file_bytes.decode(encoding)
                sample = text[:8192]
                delimiter = cls._sniff_delimiter(sample)
                df = pd.read_csv(
                    io.StringIO(text),
                    sep=delimiter,
                    low_memory=False,
                )
                return df, encoding
            except (UnicodeDecodeError, pd.errors.ParserError, pd.errors.EmptyDataError) as exc:
                last_error = exc
        raise ValueError(f"Could not parse CSV file: {last_error}")

    @classmethod
    def _read_excel_bytes(cls, file_bytes: bytes, ext: str) -> pd.DataFrame:
        engine = "openpyxl" if ext == ".xlsx" else "xlrd"
        try:
            return pd.read_excel(io.BytesIO(file_bytes), engine=engine)
        except ImportError as exc:
            raise ImportError(
                f"Excel engine '{engine}' is required to read {ext} files."
            ) from exc
        except Exception as exc:
            raise ValueError(f"Could not read Excel workbook ({ext}): {exc}") from exc

    @classmethod
    def load_uploaded_bytes(
        cls,
        file_bytes: bytes,
        filename: str,
        max_mb: int = MAX_UPLOAD_MB,
    ) -> tuple[pd.DataFrame, dict[str, Any]]:
        """Parse uploaded CSV or Excel bytes and return DataFrame plus metadata."""
        cls._validate_size(len(file_bytes), max_mb=max_mb)
        ext = Path(filename).suffix.lower()
        if ext not in cls.SUPPORTED_EXTENSIONS:
            supported = ", ".join(sorted(cls.SUPPORTED_EXTENSIONS))
            raise ValueError(
                f"Unsupported file type '{ext}'. Supported formats: {supported}."
            )

        encoding_used: str | None = None
        if ext == ".csv":
            df, encoding_used = cls._read_csv_bytes(file_bytes)
        else:
            df = cls._read_excel_bytes(file_bytes, ext)

        if df.empty or len(df.columns) == 0:
            raise ValueError("The file contains no rows or columns.")

        df.columns = [str(col).strip() for col in df.columns]
        metadata: dict[str, Any] = {
            "filename": Path(filename).name,
            "extension": ext,
            "rows": int(len(df)),
            "columns": int(len(df.columns)),
            "column_names": list(df.columns),
            "size_bytes": len(file_bytes),
            "sha256": cls.compute_sha256(file_bytes),
            "encoding": encoding_used,
        }
        return df, metadata

    @classmethod
    def load_file_path(
        cls,
        file_path: str | Path,
        max_mb: int = MAX_UPLOAD_MB,
    ) -> tuple[pd.DataFrame, dict[str, Any]]:
        """Read a local CSV/Excel file in read-only mode without altering it."""
        path = Path(file_path)
        if not path.is_file():
            raise FileNotFoundError(f"Dataset file not found: {path}")
        raw_bytes = path.read_bytes()
        return cls.load_uploaded_bytes(raw_bytes, path.name, max_mb=max_mb)
