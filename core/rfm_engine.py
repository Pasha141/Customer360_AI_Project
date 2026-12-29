"""Mathematically sound RFM (Recency, Frequency, Monetary) calculation engine."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from core.data_cleaning import DataCleaning


class RFMEngine:
    """Calculate customer-level R, F, M metrics and 1-5 scores."""

    VALID_METHODS: frozenset[str] = frozenset({"percentile", "quantile"})

    def __init__(
        self,
        analysis_date: pd.Timestamp | str | None = None,
        scoring_method: str = "percentile",
    ) -> None:
        if scoring_method not in self.VALID_METHODS:
            raise ValueError(
                f"Invalid scoring_method '{scoring_method}'. "
                f"Expected one of: {sorted(self.VALID_METHODS)}."
            )
        self.analysis_date = (
            pd.Timestamp(analysis_date).normalize()
            if analysis_date is not None
            else None
        )
        self.scoring_method = scoring_method

    @staticmethod
    def eligible_purchases_mask(df: pd.DataFrame) -> pd.Series:
        """Return mask for completed positive purchases (excludes returns/cancellations)."""
        is_cancelled = DataCleaning.is_cancelled_invoice(df["InvoiceNo"])
        qty_pos = pd.to_numeric(df["Quantity"], errors="coerce") > 0
        price_pos = pd.to_numeric(df["UnitPrice"], errors="coerce") > 0
        date_ok = pd.to_datetime(df["InvoiceDate"], errors="coerce").notna()
        return (~is_cancelled) & qty_pos & price_pos & date_ok

    @staticmethod
    def _score_series(
        series: pd.Series,
        higher_is_better: bool,
        method: str,
    ) -> pd.Series:
        """Score a numeric series onto integer scale 1..5 cleanly across edge cases."""
        if series.empty:
            return pd.Series(dtype="int64", index=series.index)

        numeric = pd.to_numeric(series, errors="coerce").fillna(0.0)
        if numeric.nunique(dropna=True) <= 1:
            return pd.Series(3, index=series.index, dtype="int64")

        if method == "percentile":
            # Tie-safe average percentile rank in (0, 1]
            pct = numeric.rank(method="average", pct=True, ascending=higher_is_better)
            scores = np.ceil(pct * 5.0).clip(1, 5).astype("int64")
            return pd.Series(scores, index=series.index, dtype="int64")

        # Equal-frequency quintiles (ties broken deterministically by rank order)
        ordered = numeric.rank(method="first", ascending=higher_is_better)
        bins = min(5, int(ordered.nunique()))
        if bins < 2:
            return pd.Series(3, index=series.index, dtype="int64")
        labels = list(range(1, bins + 1))
        if bins < 5:
            # Stretch evenly onto 1..5 when fewer than 5 unique items exist
            scaled = pd.qcut(ordered, q=bins, labels=False)
            mapped = (1 + (scaled * 4) // max(1, bins - 1)).astype("int64")
            return pd.Series(mapped, index=series.index, dtype="int64")
        return pd.qcut(ordered, q=5, labels=labels).astype("int64")

    def calculate_rfm(
        self,
        df: pd.DataFrame,
    ) -> tuple[pd.DataFrame, dict[str, Any]]:
        """Compute Recency, Frequency, Monetary, 1-5 scores, and exclusion metadata."""
        required = {"CustomerID", "InvoiceNo", "InvoiceDate", "Quantity", "UnitPrice"}
        missing = required - set(df.columns)
        if missing:
            raise ValueError(f"RFM calculation missing required columns: {sorted(missing)}")

        working = df.copy()
        working["CustomerID"] = DataCleaning.normalize_customer_id(working["CustomerID"])
        working = working.loc[working["CustomerID"].notna()].copy()
        working["InvoiceDate"] = pd.to_datetime(working["InvoiceDate"], errors="coerce")
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce")
        working["UnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")
        fallback_total = working["Quantity"] * working["UnitPrice"]
        if "LineTotal" in working.columns:
            existing_lt = pd.to_numeric(working["LineTotal"], errors="coerce")
            working["LineTotal"] = existing_lt.fillna(fallback_total)
        else:
            working["LineTotal"] = fallback_total

        eligible_mask = self.eligible_purchases_mask(working)
        eligible = working.loc[eligible_mask].copy()
        if eligible.empty:
            raise ValueError(
                "No eligible completed purchases found for RFM analysis."
            )

        max_purchase_day = eligible["InvoiceDate"].dt.normalize().max()
        reference_date = (
            self.analysis_date
            if self.analysis_date is not None
            else max_purchase_day
        )

        # Recency & Frequency from completed purchases only
        eligible["PurchaseDay"] = eligible["InvoiceDate"].dt.normalize()
        rf_stats = eligible.groupby("CustomerID", as_index=True).agg(
            last_purchase_date=("PurchaseDay", "max"),
            frequency=("InvoiceNo", "nunique"),
        )
        rf_stats["recency"] = (
            (reference_date - rf_stats["last_purchase_date"])
            .dt.days.clip(lower=0)
            .astype("int64")
        )

        # Net Monetary across all cleaned rows for eligible customers (accounts for returns)
        eligible_ids = set(rf_stats.index)
        net_monetary = (
            working.loc[working["CustomerID"].isin(eligible_ids)]
            .groupby("CustomerID")["LineTotal"]
            .sum()
        )
        rf_stats["monetary"] = net_monetary.reindex(rf_stats.index).fillna(0.0).round(2)

        # Identify customers excluded from RFM (returns/cancellations only)
        all_customer_ids = set(working["CustomerID"].unique())
        excluded_ids = sorted(all_customer_ids - eligible_ids)
        excluded_df = pd.DataFrame(columns=["customer_id", "net_monetary", "row_count"])
        if excluded_ids:
            excl_rows = working.loc[working["CustomerID"].isin(excluded_ids)]
            excluded_df = (
                excl_rows.groupby("CustomerID", as_index=False)
                .agg(
                    net_monetary=("LineTotal", "sum"),
                    row_count=("InvoiceNo", "count"),
                )
                .rename(columns={"CustomerID": "customer_id"})
            )
            excluded_df["net_monetary"] = excluded_df["net_monetary"].round(2)

        rfm = rf_stats.reset_index().rename(columns={"CustomerID": "customer_id"})
        rfm["frequency"] = rfm["frequency"].astype("int64")

        # Score 1..5 (lower recency days => higher R_score; higher F/M => higher score)
        rfm["R_score"] = self._score_series(
            rfm["recency"], higher_is_better=False, method=self.scoring_method
        )
        rfm["F_score"] = self._score_series(
            rfm["frequency"], higher_is_better=True, method=self.scoring_method
        )
        rfm["M_score"] = self._score_series(
            rfm["monetary"], higher_is_better=True, method=self.scoring_method
        )
        rfm["RFM_Score"] = (
            rfm["R_score"] + rfm["F_score"] + rfm["M_score"]
        ).astype("int64")
        rfm["RFM_Code"] = (
            rfm["R_score"].astype(str)
            + rfm["F_score"].astype(str)
            + rfm["M_score"].astype(str)
        )

        metadata: dict[str, Any] = {
            "analysis_date": str(reference_date.date()),
            "dataset_latest_purchase_date": str(max_purchase_day.date()),
            "scoring_method": self.scoring_method,
            "total_customers_in_data": len(all_customer_ids),
            "eligible_customers": int(len(rfm)),
            "excluded_customers_count": len(excluded_ids),
            "excluded_net_monetary": round(
                float(excluded_df["net_monetary"].sum()) if not excluded_df.empty else 0.0,
                2,
            ),
            "excluded_customers_df": excluded_df,
        }
        return rfm, metadata
