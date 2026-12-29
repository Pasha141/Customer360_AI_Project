"""Data validation, column mapping, currency inspection, and transaction cleaning utilities."""

from __future__ import annotations

import re
from typing import Any, Iterable

import numpy as np
import pandas as pd

from config.settings import (
    COLUMN_ALIASES,
    CURRENCY_ALIASES,
    OPTIONAL_COLUMNS,
    REQUIRED_COLUMNS,
    SUPPORTED_CURRENCIES,
)


class DataCleaning:
    """Validate, map, and clean retail transaction datasets without altering source data."""

    @staticmethod
    def _normalize_col_name(name: str) -> str:
        return re.sub(r"[\s_\-]+", "", str(name).strip().lower())

    @classmethod
    def detect_column_variations(
        cls,
        df: pd.DataFrame,
        aliases: Iterable[str],
    ) -> str | None:
        """Return the first matching column in `df` for any alias in `aliases`."""
        if df is None or (df.empty and len(df.columns) == 0):
            return None
        normalized_columns = {
            cls._normalize_col_name(col): str(col) for col in df.columns
        }
        for alias in aliases:
            match = normalized_columns.get(cls._normalize_col_name(alias))
            if match is not None:
                return match
        return None

    @classmethod
    def detect_all_columns(cls, df: pd.DataFrame) -> dict[str, str | None]:
        """Auto-detect standard Customer360 required and optional columns without duplicates."""
        used: set[str] = set()
        detected: dict[str, str | None] = {}
        for canonical, aliases in COLUMN_ALIASES.items():
            match = cls.detect_column_variations(df, aliases)
            if match is not None and match not in used:
                detected[canonical] = match
                used.add(match)
            else:
                detected[canonical] = None
        return detected

    @classmethod
    def inspect_currency_column(
        cls,
        df: pd.DataFrame,
        currency_col: str | None = "Currency",
    ) -> dict[str, Any]:
        """Validate whether a dataset carries no currency, one currency, or mixed currencies."""
        if df is None or df.empty or not currency_col or currency_col not in df.columns:
            return {
                "status": "unset",
                "currency_code": None,
                "currency_symbol": "",
                "distinct_currencies": [],
                "counts": {},
            }

        raw_vals = (
            df[currency_col]
            .dropna()
            .astype("string")
            .str.strip()
        )
        raw_vals = raw_vals.loc[
            ~raw_vals.str.lower().isin({"", "nan", "none", "null", "na", "<na>"})
        ]
        if raw_vals.empty:
            return {
                "status": "unset",
                "currency_code": None,
                "currency_symbol": "",
                "distinct_currencies": [],
                "counts": {},
            }

        normalized = raw_vals.map(
            lambda v: CURRENCY_ALIASES.get(str(v).strip().upper(), str(v).strip().upper())
        )
        counts = {str(k): int(v) for k, v in normalized.value_counts().items()}
        distinct = list(counts.keys())

        if len(distinct) == 1:
            code = distinct[0]
            info = SUPPORTED_CURRENCIES.get(code)
            symbol = info["symbol"] if info else f"{code} "
            return {
                "status": "detected_single",
                "currency_code": code,
                "currency_symbol": symbol,
                "distinct_currencies": distinct,
                "counts": counts,
            }

        return {
            "status": "mixed_currency",
            "currency_code": None,
            "currency_symbol": "",
            "distinct_currencies": distinct,
            "counts": counts,
        }

    @classmethod
    def apply_column_mapping(
        cls,
        df: pd.DataFrame,
        mapping: dict[str, str | None],
    ) -> pd.DataFrame:
        """Map source columns onto canonical names safely without column collisions."""
        missing_required = [
            req for req in REQUIRED_COLUMNS if not mapping.get(req)
        ]
        if missing_required:
            raise ValueError(
                "Missing required column mappings: " + ", ".join(missing_required)
            )

        chosen_sources = [src for src in mapping.values() if src is not None]
        if len(set(chosen_sources)) != len(chosen_sources):
            raise ValueError(
                "Each mapped field must point to a distinct source column."
            )

        missing_in_df = [src for src in chosen_sources if src not in df.columns]
        if missing_in_df:
            raise KeyError(
                "Mapped source columns not found in dataset: "
                + ", ".join(missing_in_df)
            )

        mapped = df.copy()
        reverse_map = {
            source: target
            for target, source in mapping.items()
            if source is not None
        }

        target_names = set(reverse_map.values())
        collision_rename: dict[str, str] = {}
        for col in mapped.columns:
            if col in target_names and col not in reverse_map:
                candidate = f"{col}_orig"
                while candidate in mapped.columns or candidate in target_names:
                    candidate = f"{candidate}_orig"
                collision_rename[col] = candidate

        if collision_rename:
            mapped = mapped.rename(columns=collision_rename)

        return mapped.rename(columns=reverse_map)

    @staticmethod
    def normalize_customer_id(series: pd.Series) -> pd.Series:
        """Normalize CustomerID values into clean stripped strings without trailing '.0'."""
        as_str = series.astype("string").str.strip()
        invalid_tokens = {"", "nan", "none", "null", "na", "<na>"}
        as_str = as_str.mask(as_str.str.lower().isin(invalid_tokens), pd.NA)
        as_str = as_str.str.replace(r"\.0+$", "", regex=True)
        return as_str

    @staticmethod
    def is_cancelled_invoice(invoice_series: pd.Series) -> pd.Series:
        """Return boolean mask for cancellation invoices (e.g., C536368, C-1001, CINV003)."""
        return (
            invoice_series.astype("string")
            .fillna("")
            .str.strip()
            .str.upper()
            .str.match(r"^C(?:\d+|[-_]|INV|N[-_\d]|ANCEL)", na=False)
        )

    @staticmethod
    def _clean_optional_text(series: pd.Series, default: str) -> pd.Series:
        cleaned = series.astype("string").str.strip()
        invalid = cleaned.str.lower().isin({"", "nan", "none", "null", "na", "<na>"})
        return cleaned.mask(invalid, default).fillna(default)

    @classmethod
    def clean_transaction_data(
        cls,
        df: pd.DataFrame,
    ) -> tuple[pd.DataFrame, dict[str, Any]]:
        """Validate types, remove duplicates/invalid rows, and return clean data + quality report."""
        if df is None or df.empty:
            raise ValueError("Cannot clean an empty dataset.")

        missing_cols = [col for col in REQUIRED_COLUMNS if col not in df.columns]
        if missing_cols:
            raise ValueError(
                "Required columns missing after mapping: " + ", ".join(missing_cols)
            )

        working = df.copy()
        original_rows = int(len(working))
        warnings: list[str] = []

        # Normalize CustomerID and InvoiceNo
        working["CustomerID"] = cls.normalize_customer_id(working["CustomerID"])
        working["InvoiceNo"] = (
            working["InvoiceNo"]
            .astype("string")
            .str.strip()
            .mask(
                lambda s: s.str.lower().isin({"", "nan", "none", "null", "<na>"}),
                pd.NA,
            )
        )

        # Parse dates and numeric values (strip optional currency symbols in UnitPrice)
        working["InvoiceDate"] = pd.to_datetime(
            working["InvoiceDate"], errors="coerce"
        )
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce")
        if working["UnitPrice"].dtype == object or pd.api.types.is_string_dtype(working["UnitPrice"]):
            cleaned_price = (
                working["UnitPrice"]
                .astype("string")
                .str.replace(r"[₹$£€,\s]", "", regex=True)
            )
            working["UnitPrice"] = pd.to_numeric(cleaned_price, errors="coerce")
        else:
            working["UnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")

        # Track exclusion reasons sequentially on remaining rows
        missing_customer_mask = working["CustomerID"].isna()
        missing_invoice_mask = working["InvoiceNo"].isna()
        missing_customer_rows = int(missing_customer_mask.sum())
        missing_invoice_rows = int(
            (~missing_customer_mask & missing_invoice_mask).sum()
        )
        working = working.loc[~(missing_customer_mask | missing_invoice_mask)].copy()

        invalid_date_mask = working["InvoiceDate"].isna()
        invalid_date_rows = int(invalid_date_mask.sum())
        working = working.loc[~invalid_date_mask].copy()

        invalid_numeric_mask = working["Quantity"].isna() | working["UnitPrice"].isna()
        invalid_numeric_rows = int(invalid_numeric_mask.sum())
        working = working.loc[~invalid_numeric_mask].copy()

        zero_qty_mask = working["Quantity"] == 0
        zero_qty_rows = int(zero_qty_mask.sum())
        working = working.loc[~zero_qty_mask].copy()

        non_positive_price_mask = working["UnitPrice"] <= 0
        non_positive_price_rows = int(non_positive_price_mask.sum())
        working = working.loc[~non_positive_price_mask].copy()

        if working.empty:
            raise ValueError(
                "No valid transaction rows remain after removing missing IDs, "
                "invalid dates, and non-positive prices."
            )

        # Normalize optional text & retail fields safely
        if "StockCode" in working.columns:
            working["StockCode"] = cls._clean_optional_text(working["StockCode"], "UNKNOWN")
        if "Description" in working.columns:
            working["Description"] = cls._clean_optional_text(working["Description"], "No description")
        if "Category" in working.columns:
            working["Category"] = cls._clean_optional_text(working["Category"], "Uncategorized")
        if "City" in working.columns:
            working["City"] = cls._clean_optional_text(working["City"], "Unspecified")
        if "State" in working.columns:
            working["State"] = cls._clean_optional_text(working["State"], "Unspecified")
        if "Country" in working.columns:
            working["Country"] = cls._clean_optional_text(working["Country"], "Unspecified")
        elif "City" in working.columns:
            # Expose primary location cleanly for location-grouped summaries
            working["Country"] = working["City"]
        elif "State" in working.columns:
            working["Country"] = working["State"]

        if "PaymentMethod" in working.columns:
            working["PaymentMethod"] = cls._clean_optional_text(
                working["PaymentMethod"], "Unspecified"
            )

        if "Discount" in working.columns:
            disc_raw = (
                working["Discount"]
                .astype("string")
                .str.replace(r"[%,₹$£€\s]", "", regex=True)
            )
            working["Discount"] = pd.to_numeric(disc_raw, errors="coerce").fillna(0.0).clip(lower=0.0)

        if "Currency" in working.columns:
            working["Currency"] = (
                working["Currency"]
                .astype("string")
                .str.strip()
                .map(
                    lambda v: CURRENCY_ALIASES.get(str(v).strip().upper(), str(v).strip().upper())
                    if pd.notna(v) and str(v).strip()
                    else pd.NA
                )
            )

        currency_info = cls.inspect_currency_column(working, "Currency")
        if currency_info["status"] == "mixed_currency":
            joined = ", ".join(
                f"{code} ({cnt:,})" for code, cnt in currency_info["counts"].items()
            )
            warnings.append(
                f"Multiple currencies detected in dataset ({joined}). "
                "Select a reporting currency or filter to a single currency before comparing totals."
            )

        # Deduplicate exact records
        before_dedup = int(len(working))
        working = working.drop_duplicates().reset_index(drop=True)
        duplicates_removed = before_dedup - int(len(working))

        # Flag returns & cancellations without dropping net monetary adjustments
        is_cancelled = cls.is_cancelled_invoice(working["InvoiceNo"])
        is_return = working["Quantity"] < 0
        working["IsCancelled"] = is_cancelled.astype(bool)
        working["IsReturn"] = is_return.astype(bool)

        # Calculate LineTotal honoring optional TotalAmount or Discount safely
        base_total = working["Quantity"] * working["UnitPrice"]
        if "TotalAmount" in working.columns:
            ta_str = (
                working["TotalAmount"]
                .astype("string")
                .str.replace(r"[₹$£€,\s]", "", regex=True)
            )
            parsed_ta = pd.to_numeric(ta_str, errors="coerce")
            resolved_ta = parsed_ta.fillna(base_total)
            resolved_ta = resolved_ta.where(~(is_return & (resolved_ta > 0)), -resolved_ta.abs())
            working["LineTotal"] = resolved_ta.round(4)
        elif "Discount" in working.columns:
            disc = working["Discount"]
            max_d = float(disc.max()) if not disc.empty else 0.0
            if max_d <= 1.0:
                working["LineTotal"] = (base_total * (1.0 - disc)).round(4)
            elif max_d <= 95.0:
                working["LineTotal"] = (base_total * (1.0 - disc / 100.0)).round(4)
            else:
                working["LineTotal"] = (
                    base_total - np.sign(working["Quantity"]) * disc
                ).round(4)
        else:
            working["LineTotal"] = base_total.round(4)

        # Preserve untouched original transaction values and currency metadata
        working["OriginalUnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce").round(4)
        working["OriginalLineTotal"] = pd.to_numeric(working["LineTotal"], errors="coerce").round(4)
        if "Currency" in working.columns:
            working["OriginalCurrency"] = working["Currency"]

        cancelled_rows = int(is_cancelled.sum())
        return_rows = int(is_return.sum())
        rows_after_cleaning = int(len(working))
        total_excluded = original_rows - rows_after_cleaning

        if missing_customer_rows > 0:
            warnings.append(
                f"{missing_customer_rows:,} rows lacked a CustomerID and were excluded."
            )
        if duplicates_removed > 0:
            warnings.append(
                f"{duplicates_removed:,} exact duplicate rows were removed."
            )
        if return_rows > 0 or cancelled_rows > 0:
            warnings.append(
                f"Retained {return_rows:,} negative-quantity return rows and "
                f"{cancelled_rows:,} cancellation rows as net revenue adjustments; "
                "they are excluded from completed-order counts and recency."
            )

        quality_report: dict[str, Any] = {
            "original_rows": original_rows,
            "rows_after_cleaning": rows_after_cleaning,
            "retention_pct": round((rows_after_cleaning / original_rows) * 100, 2),
            "total_excluded_rows": total_excluded,
            "missing_customer_rows": missing_customer_rows,
            "missing_invoice_rows": missing_invoice_rows,
            "invalid_date_rows": invalid_date_rows,
            "invalid_numeric_rows": invalid_numeric_rows,
            "zero_quantity_rows": zero_qty_rows,
            "non_positive_price_rows": non_positive_price_rows,
            "duplicates_removed": duplicates_removed,
            "return_rows": return_rows,
            "cancelled_invoice_rows": cancelled_rows,
            "unique_customers": int(working["CustomerID"].nunique()),
            "unique_completed_invoices": int(
                working.loc[(~is_cancelled) & (~is_return), "InvoiceNo"].nunique()
            ),
            "date_min": str(working["InvoiceDate"].min().date()),
            "date_max": str(working["InvoiceDate"].max().date()),
            "optional_columns_present": [
                col for col in OPTIONAL_COLUMNS if col in working.columns
            ],
            "currency_info": currency_info,
            "warnings": warnings,
        }
        return working, quality_report
