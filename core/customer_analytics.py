"""Customer behavior, lifetime value, repeat cadence, churn risk, and cohort analytics."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from config.settings import SEGMENT_BY_KEY
from core.data_cleaning import DataCleaning
from core.rfm_engine import RFMEngine


class CustomerAnalytics:
    """Compute observed customer metrics, cohort retention, and documented estimates."""

    @staticmethod
    def _line_total_series(df: pd.DataFrame) -> pd.Series:
        if "LineTotal" in df.columns:
            lt = pd.to_numeric(df["LineTotal"], errors="coerce")
            if lt.notna().all():
                return lt
        return pd.to_numeric(df["Quantity"], errors="coerce") * pd.to_numeric(
            df["UnitPrice"], errors="coerce"
        )

    @staticmethod
    def get_overview_kpis(df: pd.DataFrame) -> dict[str, Any]:
        """Single source of truth for top-level customer & revenue KPIs."""
        if df is None or df.empty:
            return {
                "total_customers": 0,
                "completed_order_customers": 0,
                "return_only_customers": 0,
                "total_net_revenue": 0.0,
                "gross_sales_revenue": 0.0,
                "refund_amount": 0.0,
                "total_completed_orders": 0,
                "aov": 0.0,
                "avg_customer_spend": 0.0,
                "repeat_customer_rate": 0.0,
            }

        working = df.copy()
        working["CustomerID"] = DataCleaning.normalize_customer_id(working["CustomerID"])
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce")
        working["UnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")
        working["LineTotal"] = CustomerAnalytics._line_total_series(working)

        eligible_mask = RFMEngine.eligible_purchases_mask(working)
        eligible = working.loc[eligible_mask]

        total_customers = int(working["CustomerID"].nunique())
        completed_customers = int(eligible["CustomerID"].nunique())
        return_only_customers = max(0, total_customers - completed_customers)

        total_net_revenue = float(working["LineTotal"].sum())
        gross_sales_revenue = float(eligible["LineTotal"].sum())
        refund_amount = float(
            abs(working.loc[working["Quantity"] < 0, "LineTotal"].sum())
        )
        total_orders = int(eligible["InvoiceNo"].nunique())
        aov = gross_sales_revenue / total_orders if total_orders > 0 else 0.0
        avg_customer_spend = (
            total_net_revenue / total_customers if total_customers > 0 else 0.0
        )

        orders_per_customer = eligible.groupby("CustomerID")["InvoiceNo"].nunique()
        repeat_buyers = int((orders_per_customer >= 2).sum())
        repeat_rate = (
            repeat_buyers / completed_customers if completed_customers > 0 else 0.0
        )

        return {
            "total_customers": total_customers,
            "completed_order_customers": completed_customers,
            "return_only_customers": return_only_customers,
            "total_net_revenue": round(total_net_revenue, 2),
            "gross_sales_revenue": round(gross_sales_revenue, 2),
            "refund_amount": round(refund_amount, 2),
            "total_completed_orders": total_orders,
            "aov": round(aov, 2),
            "avg_customer_spend": round(avg_customer_spend, 2),
            "repeat_customer_rate": round(repeat_rate, 4),
        }

    @staticmethod
    def get_top_customers(df: pd.DataFrame, n: int = 20) -> pd.DataFrame:
        """Return top customers ranked by observed net monetary spend."""
        if df is None or df.empty:
            return pd.DataFrame()

        working = df.copy()
        working["CustomerID"] = DataCleaning.normalize_customer_id(working["CustomerID"])
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce")
        working["UnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")
        working["LineTotal"] = CustomerAnalytics._line_total_series(working)
        eligible_mask = RFMEngine.eligible_purchases_mask(working)

        net_summary = (
            working.groupby("CustomerID", as_index=False)
            .agg(
                net_monetary_value=("LineTotal", "sum"),
                total_units=("Quantity", "sum"),
                last_activity=("InvoiceDate", "max"),
            )
            .rename(columns={"CustomerID": "customer_id"})
        )
        completed_orders = (
            working.loc[eligible_mask]
            .groupby("CustomerID")["InvoiceNo"]
            .nunique()
            .rename("completed_orders")
        )
        result = net_summary.merge(
            completed_orders,
            left_on="customer_id",
            right_index=True,
            how="left",
        )
        result["completed_orders"] = result["completed_orders"].fillna(0).astype(int)
        result["avg_order_value"] = np.where(
            result["completed_orders"] > 0,
            result["net_monetary_value"] / result["completed_orders"],
            0.0,
        )
        result["net_monetary_value"] = result["net_monetary_value"].round(2)
        result["avg_order_value"] = result["avg_order_value"].round(2)
        return (
            result.sort_values("net_monetary_value", ascending=False)
            .head(int(n))
            .reset_index(drop=True)
        )

    @staticmethod
    def _recency_retention_weight(recency_days: float | None, avg_gap_days: float | None) -> float:
        """Conservative empirical persistence weight used only for future CLV estimates."""
        if recency_days is None:
            return 0.25
        if avg_gap_days and avg_gap_days > 0:
            ratio = recency_days / avg_gap_days
            if ratio <= 1.2:
                return 0.85
            if ratio <= 2.0:
                return 0.60
            if ratio <= 3.0:
                return 0.35
            return 0.15
        if recency_days <= 30:
            return 0.80
        if recency_days <= 90:
            return 0.55
        if recency_days <= 180:
            return 0.30
        return 0.12

    @staticmethod
    def lookup_customer(
        df: pd.DataFrame,
        customer_id: str,
        rfm_df: pd.DataFrame | None = None,
        analysis_date: pd.Timestamp | str | None = None,
    ) -> dict[str, Any]:
        """Return complete Customer 360 profile using normalized ID matching."""
        cleaned_id = str(customer_id).strip()
        if cleaned_id.endswith(".0"):
            cleaned_id = cleaned_id[:-2]
        if not cleaned_id or df is None or df.empty:
            return {"found": False, "customer_id": cleaned_id}

        cust_series = DataCleaning.normalize_customer_id(df["CustomerID"])
        matches = df.loc[cust_series == cleaned_id].copy()
        if matches.empty:
            return {"found": False, "customer_id": cleaned_id}

        matches["InvoiceDate"] = pd.to_datetime(matches["InvoiceDate"], errors="coerce")
        matches["Quantity"] = pd.to_numeric(matches["Quantity"], errors="coerce")
        matches["UnitPrice"] = pd.to_numeric(matches["UnitPrice"], errors="coerce")
        matches["LineTotal"] = CustomerAnalytics._line_total_series(matches).round(2)

        eligible_mask = RFMEngine.eligible_purchases_mask(matches)
        eligible = matches.loc[eligible_mask].sort_values("InvoiceDate")

        ref_day = (
            pd.Timestamp(analysis_date).normalize()
            if analysis_date is not None
            else pd.to_datetime(df["InvoiceDate"], errors="coerce").dt.normalize().max()
        )
        recency_days = (
            int(max(0, (ref_day - eligible["InvoiceDate"].dt.normalize().max()).days))
            if not eligible.empty and pd.notna(ref_day)
            else None
        )

        overview = CustomerAnalytics.get_overview_kpis(df)
        completed_orders = int(eligible["InvoiceNo"].nunique())
        net_spend = round(float(matches["LineTotal"].sum()), 2)
        avg_order_val = round(net_spend / completed_orders, 2) if completed_orders > 0 else 0.0
        estimated_historical_clv = round(overview["aov"] * completed_orders, 2)

        # Inter-purchase gap & estimated 12M future CLV (explicitly labeled as heuristic estimate)
        avg_gap_days: float | None = None
        if not eligible.empty:
            order_days = (
                eligible.groupby("InvoiceNo", as_index=False)["InvoiceDate"]
                .min()["InvoiceDate"]
                .dt.normalize()
                .sort_values()
                .drop_duplicates()
            )
            if len(order_days) >= 2:
                gaps = order_days.diff().dt.days.dropna()
                gaps = gaps[gaps >= 0]
                if not gaps.empty:
                    avg_gap_days = round(float(gaps.mean()), 1)

        first_purchase = eligible["InvoiceDate"].min() if not eligible.empty else None
        last_purchase = eligible["InvoiceDate"].max() if not eligible.empty else None
        span_days = (
            max(30, int((last_purchase - first_purchase).days))
            if first_purchase is not None and last_purchase is not None
            else 90
        )
        annual_orders_est = min(24.0, (completed_orders / max(span_days, 30)) * 365.0) if completed_orders > 0 else 0.0
        retention_weight = CustomerAnalytics._recency_retention_weight(recency_days, avg_gap_days)
        estimated_future_clv = round(max(0.0, avg_order_val) * annual_orders_est * retention_weight, 2)

        order_summary = (
            matches.groupby("InvoiceNo", as_index=False)
            .agg(
                order_date=("InvoiceDate", "min"),
                items=("Quantity", "sum"),
                order_total=("LineTotal", "sum"),
            )
            .sort_values("order_date", ascending=False)
        )
        order_summary["order_total"] = order_summary["order_total"].round(2)

        top_products = pd.DataFrame()
        if "StockCode" in matches.columns or "Description" in matches.columns:
            group_cols = [
                c for c in ("StockCode", "Description", "Category") if c in matches.columns
            ]
            top_products = (
                matches.groupby(group_cols, as_index=False)
                .agg(
                    units=("Quantity", "sum"),
                    net_spend=("LineTotal", "sum"),
                )
                .sort_values("net_spend", ascending=False)
                .head(10)
            )
            top_products["net_spend"] = top_products["net_spend"].round(2)

        rfm_profile = None
        recommended_action = "Encourage repeat order with curated product recommendations."
        churn_risk = "Unscored"
        if rfm_df is not None and not rfm_df.empty and "customer_id" in rfm_df.columns:
            norm_rfm_ids = DataCleaning.normalize_customer_id(rfm_df["customer_id"])
            rfm_match = rfm_df.loc[norm_rfm_ids == cleaned_id]
            if not rfm_match.empty:
                rfm_profile = rfm_match.iloc[0].to_dict()
                seg_key = str(rfm_profile.get("segment", ""))
                seg_meta = SEGMENT_BY_KEY.get(seg_key)
                if seg_meta:
                    recommended_action = str(seg_meta["recommended_actions"])
                if seg_key in {"cannot_lose_them", "at_risk"}:
                    churn_risk = "High Risk"
                elif seg_key in {"about_to_sleep", "customers_needing_attention", "hibernating"}:
                    churn_risk = "Medium Risk"
                elif seg_key == "lost_customers":
                    churn_risk = "Churned / Lost"
                else:
                    churn_risk = "Low Risk"

        def _first_non_null(col_name: str) -> str | None:
            if col_name in matches.columns and not matches[col_name].dropna().empty:
                return str(matches[col_name].dropna().iloc[0])
            return None

        top_category = (
            str(matches.groupby("Category")["LineTotal"].sum().idxmax())
            if "Category" in matches.columns and not matches["Category"].dropna().empty
            else None
        )
        preferred_payment = (
            str(matches["PaymentMethod"].dropna().mode().iloc[0])
            if "PaymentMethod" in matches.columns and not matches["PaymentMethod"].dropna().empty
            else None
        )

        return {
            "found": True,
            "customer_id": cleaned_id,
            "completed_orders": completed_orders,
            "net_spend": net_spend,
            "recency_days": recency_days,
            "avg_gap_days": avg_gap_days,
            "estimated_clv": estimated_historical_clv,
            "estimated_future_clv": estimated_future_clv,
            "avg_order_value": avg_order_val,
            "first_purchase": first_purchase,
            "last_purchase": last_purchase,
            "country": _first_non_null("Country"),
            "city": _first_non_null("City"),
            "state": _first_non_null("State"),
            "top_category": top_category,
            "preferred_payment_method": preferred_payment,
            "churn_risk": churn_risk,
            "recommended_action": recommended_action,
            "rfm_profile": rfm_profile,
            "order_summary": order_summary,
            "top_products": top_products,
            "transactions": matches.sort_values("InvoiceDate", ascending=False),
        }

    @staticmethod
    def calculate_repeat_purchase_metrics(df: pd.DataFrame) -> dict[str, Any]:
        """Compute one-time vs repeat buyer breakdown and inter-purchase day gaps."""
        if df is None or df.empty:
            return {
                "one_time_buyers": 0,
                "repeat_buyers": 0,
                "repeat_rate": 0.0,
                "avg_days_between_orders": None,
                "median_days_between_orders": None,
                "order_count_distribution": pd.DataFrame(),
            }

        eligible = df.loc[RFMEngine.eligible_purchases_mask(df)].copy()
        eligible["CustomerID"] = DataCleaning.normalize_customer_id(eligible["CustomerID"])
        eligible["PurchaseDay"] = pd.to_datetime(
            eligible["InvoiceDate"], errors="coerce"
        ).dt.normalize()

        orders = (
            eligible.groupby(["CustomerID", "InvoiceNo"], as_index=False)["PurchaseDay"]
            .min()
            .sort_values(["CustomerID", "PurchaseDay"])
        )
        counts = orders.groupby("CustomerID")["InvoiceNo"].count()
        one_time = int((counts == 1).sum())
        repeat = int((counts >= 2).sum())
        total = one_time + repeat

        orders["prev_day"] = orders.groupby("CustomerID")["PurchaseDay"].shift(1)
        gaps = (orders["PurchaseDay"] - orders["prev_day"]).dt.days.dropna()
        gaps = gaps[gaps >= 0]

        dist = (
            counts.clip(upper=10)
            .value_counts()
            .sort_index()
            .rename_axis("completed_orders_bucket")
            .reset_index(name="customers")
        )
        dist["completed_orders_bucket"] = dist["completed_orders_bucket"].map(
            lambda x: "10+" if int(x) == 10 else str(int(x))
        )

        return {
            "one_time_buyers": one_time,
            "repeat_buyers": repeat,
            "repeat_rate": round(repeat / total, 4) if total > 0 else 0.0,
            "avg_days_between_orders": round(float(gaps.mean()), 1)
            if not gaps.empty
            else None,
            "median_days_between_orders": round(float(gaps.median()), 1)
            if not gaps.empty
            else None,
            "order_count_distribution": dist,
        }

    @staticmethod
    def calculate_clv_estimates(
        df: pd.DataFrame,
        rfm_df: pd.DataFrame | None = None,
    ) -> pd.DataFrame:
        """Compute historical heuristic CLV alongside estimated 12M future CLV."""
        if df is None or df.empty:
            return pd.DataFrame()

        overview = CustomerAnalytics.get_overview_kpis(df)
        dataset_aov = overview["aov"]

        working = df.copy()
        working["CustomerID"] = DataCleaning.normalize_customer_id(working["CustomerID"])
        working["InvoiceDate"] = pd.to_datetime(working["InvoiceDate"], errors="coerce")
        working["LineTotal"] = CustomerAnalytics._line_total_series(working)
        eligible = working.loc[RFMEngine.eligible_purchases_mask(working)]

        max_day = eligible["InvoiceDate"].dt.normalize().max()

        cust_orders = eligible.groupby("CustomerID", as_index=False).agg(
            completed_orders=("InvoiceNo", "nunique"),
            first_purchase=("InvoiceDate", "min"),
            last_purchase=("InvoiceDate", "max"),
        )
        cust_net = (
            working.groupby("CustomerID", as_index=False)["LineTotal"]
            .sum()
            .rename(columns={"LineTotal": "observed_net_spend"})
        )
        clv = cust_orders.merge(cust_net, on="CustomerID", how="left").rename(
            columns={"CustomerID": "customer_id"}
        )
        clv["lifespan_days"] = (
            (clv["last_purchase"] - clv["first_purchase"]).dt.days.clip(lower=1)
        )
        clv["recency_days"] = (
            (max_day - clv["last_purchase"].dt.normalize()).dt.days.clip(lower=0)
            if pd.notna(max_day)
            else 0
        )
        clv["observed_net_spend"] = clv["observed_net_spend"].round(2)
        clv["customer_aov"] = np.where(
            clv["completed_orders"] > 0,
            (clv["observed_net_spend"] / clv["completed_orders"]).clip(lower=0.0),
            0.0,
        ).round(2)
        clv["estimated_historical_clv"] = (
            clv["completed_orders"] * dataset_aov
        ).round(2)

        # Conservative 12M future CLV heuristic (explicitly labeled as estimate)
        annualized_orders = (
            (clv["completed_orders"] / clv["lifespan_days"].clip(lower=30)) * 365.0
        ).clip(upper=24.0)
        weights = [
            CustomerAnalytics._recency_retention_weight(float(r), None)
            for r in clv["recency_days"]
        ]
        clv["estimated_future_clv_12m"] = (
            clv["customer_aov"] * annualized_orders * pd.Series(weights, index=clv.index)
        ).round(2)

        if rfm_df is not None and not rfm_df.empty and "segment_label" in rfm_df.columns:
            seg_lookup = rfm_df[["customer_id", "segment_label"]].drop_duplicates("customer_id")
            clv = clv.merge(seg_lookup, on="customer_id", how="left")

        return clv.sort_values("observed_net_spend", ascending=False).reset_index(
            drop=True
        )

    @staticmethod
    def identify_churn_risk(
        rfm_df: pd.DataFrame | None,
        df: pd.DataFrame,
    ) -> pd.DataFrame:
        """Identify customers at high/medium churn risk using RFM segment & order cadence."""
        if rfm_df is None or rfm_df.empty:
            return pd.DataFrame()

        eligible = df.loc[RFMEngine.eligible_purchases_mask(df)].copy()
        eligible["CustomerID"] = DataCleaning.normalize_customer_id(eligible["CustomerID"])
        eligible["PurchaseDay"] = pd.to_datetime(
            eligible["InvoiceDate"], errors="coerce"
        ).dt.normalize()
        orders = (
            eligible.groupby(["CustomerID", "InvoiceNo"], as_index=False)["PurchaseDay"]
            .min()
            .sort_values(["CustomerID", "PurchaseDay"])
        )
        orders["prev_day"] = orders.groupby("CustomerID")["PurchaseDay"].shift(1)
        orders["gap"] = (orders["PurchaseDay"] - orders["prev_day"]).dt.days
        avg_gap = (
            orders.groupby("CustomerID")["gap"]
            .mean()
            .rename("avg_gap_days")
            .reset_index()
            .rename(columns={"CustomerID": "customer_id"})
        )

        merged = rfm_df.merge(avg_gap, on="customer_id", how="left")
        merged["cadence_ratio"] = np.where(
            merged["avg_gap_days"].notna() & (merged["avg_gap_days"] > 0),
            (merged["recency"] / merged["avg_gap_days"]).round(2),
            np.nan,
        )

        def _classify_risk(row: pd.Series) -> str:
            seg = row.get("segment", "")
            ratio = row.get("cadence_ratio", np.nan)
            if seg in {"cannot_lose_them", "at_risk"} or (
                pd.notna(ratio) and ratio >= 2.5 and row["R_score"] <= 2
            ):
                return "High Risk"
            if seg in {"about_to_sleep", "customers_needing_attention", "hibernating"} or (
                pd.notna(ratio) and ratio >= 1.5
            ):
                return "Medium Risk"
            if seg == "lost_customers":
                return "Churned / Lost"
            return "Low Risk"

        merged["churn_risk"] = merged.apply(_classify_risk, axis=1)
        risk_cols = [
            col
            for col in (
                "customer_id",
                "segment_label",
                "churn_risk",
                "recency",
                "frequency",
                "monetary",
                "avg_gap_days",
                "cadence_ratio",
            )
            if col in merged.columns
        ]
        risk_df = merged[risk_cols].copy()
        if "avg_gap_days" in risk_df.columns:
            risk_df["avg_gap_days"] = risk_df["avg_gap_days"].round(1)
        return risk_df.sort_values(
            ["churn_risk", "monetary"], ascending=[True, False]
        ).reset_index(drop=True)

    @staticmethod
    def calculate_cohort_retention(
        df: pd.DataFrame,
    ) -> tuple[pd.DataFrame, pd.DataFrame]:
        """Compute monthly acquisition cohort retention table and pivot matrix."""
        if df is None or df.empty:
            return pd.DataFrame(), pd.DataFrame()

        eligible = df.loc[RFMEngine.eligible_purchases_mask(df)].copy()
        if eligible.empty:
            return pd.DataFrame(), pd.DataFrame()

        eligible["CustomerID"] = DataCleaning.normalize_customer_id(eligible["CustomerID"])
        eligible["InvoiceDate"] = pd.to_datetime(eligible["InvoiceDate"], errors="coerce")
        eligible = eligible.loc[
            eligible["CustomerID"].notna() & eligible["InvoiceDate"].notna()
        ].copy()
        if eligible.empty:
            return pd.DataFrame(), pd.DataFrame()

        eligible["order_month"] = eligible["InvoiceDate"].dt.to_period("M")
        first_month = eligible.groupby("CustomerID")["order_month"].transform("min")
        eligible["cohort_month"] = first_month
        eligible["cohort_index"] = (
            (eligible["order_month"].dt.year - eligible["cohort_month"].dt.year) * 12
            + (eligible["order_month"].dt.month - eligible["cohort_month"].dt.month)
        ).astype(int)

        counts = (
            eligible.groupby(["cohort_month", "cohort_index"], as_index=False)[
                "CustomerID"
            ]
            .nunique()
            .rename(columns={"CustomerID": "active_customers"})
        )
        cohort_sizes = (
            counts.loc[counts["cohort_index"] == 0, ["cohort_month", "active_customers"]]
            .rename(columns={"active_customers": "cohort_size"})
        )
        cohorts = counts.merge(cohort_sizes, on="cohort_month", how="left")
        cohorts["retention_rate"] = (
            cohorts["active_customers"] / cohorts["cohort_size"]
        ).round(4)
        cohorts["cohort_month"] = cohorts["cohort_month"].astype(str)
        cohorts = cohorts.sort_values(["cohort_month", "cohort_index"]).reset_index(
            drop=True
        )

        matrix = cohorts.pivot(
            index="cohort_month",
            columns="cohort_index",
            values="retention_rate",
        )
        return cohorts, matrix
