"""Sales, product, category, payment, regional, and Pareto revenue analytics."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from config.settings import COLUMN_ALIASES
from core.data_cleaning import DataCleaning
from core.rfm_engine import RFMEngine


class SalesAnalytics:
    """Compute revenue trends, product/category/payment breakdowns, regional splits, and Pareto."""

    @staticmethod
    def prepare_sales_frame(df: pd.DataFrame) -> pd.DataFrame:
        """Return a standardized sales frame with parsed dates and LineTotal."""
        working = df.copy()
        working["InvoiceDate"] = pd.to_datetime(working["InvoiceDate"], errors="coerce")
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce")
        working["UnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")
        if "LineTotal" not in working.columns:
            working["LineTotal"] = (working["Quantity"] * working["UnitPrice"]).round(4)
        else:
            working["LineTotal"] = pd.to_numeric(working["LineTotal"], errors="coerce").fillna(
                working["Quantity"] * working["UnitPrice"]
            ).round(4)
        return working.loc[working["InvoiceDate"].notna()].copy()

    @classmethod
    def daily_revenue_trend(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Aggregate net revenue and completed orders per calendar day."""
        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame(columns=["date", "net_revenue", "completed_orders"])
        sales["date"] = sales["InvoiceDate"].dt.date
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)
        daily_rev = sales.groupby("date", as_index=False)["LineTotal"].sum().rename(
            columns={"LineTotal": "net_revenue"}
        )
        daily_orders = (
            sales.loc[eligible_mask]
            .groupby("date", as_index=False)["InvoiceNo"]
            .nunique()
            .rename(columns={"InvoiceNo": "completed_orders"})
        )
        merged = daily_rev.merge(daily_orders, on="date", how="left")
        merged["completed_orders"] = merged["completed_orders"].fillna(0).astype(int)
        merged["net_revenue"] = merged["net_revenue"].round(2)
        return merged.sort_values("date").reset_index(drop=True)

    @classmethod
    def monthly_revenue_trend(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Aggregate net revenue, orders, new customers, and month-over-month growth %."""
        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame(
                columns=[
                    "month",
                    "net_revenue",
                    "completed_orders",
                    "active_customers",
                    "new_customers",
                    "mom_growth_pct",
                ]
            )
        sales["CustomerID"] = DataCleaning.normalize_customer_id(sales["CustomerID"])
        sales["month"] = sales["InvoiceDate"].dt.to_period("M").astype(str)
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)
        monthly = sales.groupby("month", as_index=False)["LineTotal"].sum().rename(
            columns={"LineTotal": "net_revenue"}
        )
        eligible = sales.loc[eligible_mask].copy()
        orders = (
            eligible.groupby("month", as_index=False).agg(
                completed_orders=("InvoiceNo", "nunique"),
                active_customers=("CustomerID", "nunique"),
            )
        )
        if not eligible.empty:
            first_month = (
                eligible.groupby("CustomerID", as_index=False)["month"]
                .min()
                .groupby("month", as_index=False)["CustomerID"]
                .nunique()
                .rename(columns={"CustomerID": "new_customers"})
            )
        else:
            first_month = pd.DataFrame(columns=["month", "new_customers"])

        monthly = monthly.merge(orders, on="month", how="left").merge(
            first_month, on="month", how="left"
        ).sort_values("month")
        monthly["completed_orders"] = monthly["completed_orders"].fillna(0).astype(int)
        monthly["active_customers"] = monthly["active_customers"].fillna(0).astype(int)
        monthly["new_customers"] = monthly["new_customers"].fillna(0).astype(int)
        monthly["mom_growth_pct"] = (
            monthly["net_revenue"]
            .pct_change()
            .replace([np.inf, -np.inf], np.nan)
            * 100.0
        ).round(2)
        monthly["net_revenue"] = monthly["net_revenue"].round(2)
        return monthly.reset_index(drop=True)

    @classmethod
    def yearly_revenue_summary(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Aggregate net revenue and completed orders per calendar year."""
        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame(columns=["year", "net_revenue", "completed_orders"])
        sales["year"] = sales["InvoiceDate"].dt.year.astype(int)
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)
        yearly = sales.groupby("year", as_index=False)["LineTotal"].sum().rename(
            columns={"LineTotal": "net_revenue"}
        )
        orders = (
            sales.loc[eligible_mask]
            .groupby("year", as_index=False)["InvoiceNo"]
            .nunique()
            .rename(columns={"InvoiceNo": "completed_orders"})
        )
        yearly = yearly.merge(orders, on="year", how="left").sort_values("year")
        yearly["completed_orders"] = yearly["completed_orders"].fillna(0).astype(int)
        yearly["net_revenue"] = yearly["net_revenue"].round(2)
        return yearly.reset_index(drop=True)

    @classmethod
    def product_performance(
        cls,
        df: pd.DataFrame,
        top_n: int = 15,
    ) -> pd.DataFrame:
        """Analyze top products by net revenue, units sold, and return impact."""
        stock_col = DataCleaning.detect_column_variations(
            df, COLUMN_ALIASES["StockCode"]
        )
        desc_col = DataCleaning.detect_column_variations(
            df, COLUMN_ALIASES["Description"]
        )
        key_col = stock_col or desc_col
        if key_col is None:
            return pd.DataFrame()

        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame()

        sales["_gross"] = np.where(sales["Quantity"] > 0, sales["LineTotal"], 0.0)
        sales["_refund"] = np.where(sales["Quantity"] < 0, -sales["LineTotal"], 0.0)

        agg_spec: dict[str, tuple[str, str]] = {
            "net_revenue": ("LineTotal", "sum"),
            "gross_revenue": ("_gross", "sum"),
            "refund_value": ("_refund", "sum"),
            "net_units": ("Quantity", "sum"),
            "invoices": ("InvoiceNo", "nunique"),
        }
        if desc_col and desc_col != key_col:
            agg_spec["description"] = (desc_col, "first")
        if "Category" in sales.columns:
            agg_spec["category"] = ("Category", "first")

        summary = sales.groupby(key_col, as_index=False).agg(**agg_spec)
        summary = summary.rename(columns={key_col: "product_code"})
        summary["return_rate_pct"] = np.where(
            summary["gross_revenue"] > 0,
            (summary["refund_value"] / summary["gross_revenue"] * 100.0).round(2),
            0.0,
        )
        for col in ("net_revenue", "gross_revenue", "refund_value"):
            summary[col] = summary[col].round(2)

        ordered_cols = [
            col
            for col in (
                "product_code",
                "description",
                "category",
                "net_revenue",
                "gross_revenue",
                "refund_value",
                "return_rate_pct",
                "net_units",
                "invoices",
            )
            if col in summary.columns
        ]
        return (
            summary[ordered_cols]
            .sort_values("net_revenue", ascending=False)
            .head(int(top_n))
            .reset_index(drop=True)
        )

    @classmethod
    def country_performance(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Analyze net revenue, unique customers, and completed orders by location/region."""
        country_col = (
            "Country"
            if "Country" in df.columns
            else DataCleaning.detect_column_variations(df, COLUMN_ALIASES["Country"])
        )
        if country_col is None:
            country_col = DataCleaning.detect_column_variations(df, COLUMN_ALIASES["City"])
        if country_col is None:
            country_col = DataCleaning.detect_column_variations(df, COLUMN_ALIASES["State"])
        if country_col is None:
            return pd.DataFrame()

        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame()

        sales["CustomerID"] = DataCleaning.normalize_customer_id(sales["CustomerID"])
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)

        rev = sales.groupby(country_col, as_index=False).agg(
            net_revenue=("LineTotal", "sum"),
            customers=("CustomerID", "nunique"),
        )
        orders = (
            sales.loc[eligible_mask]
            .groupby(country_col, as_index=False)["InvoiceNo"]
            .nunique()
            .rename(columns={"InvoiceNo": "completed_orders"})
        )
        result = rev.merge(orders, on=country_col, how="left").rename(
            columns={country_col: "country"}
        )
        result["completed_orders"] = result["completed_orders"].fillna(0).astype(int)
        total_rev = float(result["net_revenue"].sum())
        result["revenue_share_pct"] = np.where(
            total_rev != 0,
            (result["net_revenue"] / total_rev * 100.0).round(2),
            0.0,
        )
        result["net_revenue"] = result["net_revenue"].round(2)
        return result.sort_values("net_revenue", ascending=False).reset_index(
            drop=True
        )

    @classmethod
    def category_performance(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Analyze revenue, units, and orders across optional Category values."""
        if df is None or df.empty or "Category" not in df.columns:
            return pd.DataFrame()
        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame()
        sales["CustomerID"] = DataCleaning.normalize_customer_id(sales["CustomerID"])
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)
        summary = sales.groupby("Category", as_index=False).agg(
            net_revenue=("LineTotal", "sum"),
            units=("Quantity", "sum"),
            customers=("CustomerID", "nunique"),
        )
        orders = (
            sales.loc[eligible_mask]
            .groupby("Category", as_index=False)["InvoiceNo"]
            .nunique()
            .rename(columns={"InvoiceNo": "completed_orders"})
        )
        summary = summary.merge(orders, on="Category", how="left").rename(
            columns={"Category": "category"}
        )
        summary["completed_orders"] = summary["completed_orders"].fillna(0).astype(int)
        total_rev = float(summary["net_revenue"].sum())
        summary["revenue_share_pct"] = np.where(
            total_rev != 0,
            (summary["net_revenue"] / total_rev * 100.0).round(2),
            0.0,
        )
        summary["net_revenue"] = summary["net_revenue"].round(2)
        return summary.sort_values("net_revenue", ascending=False).reset_index(drop=True)

    @classmethod
    def payment_method_performance(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Analyze order count, revenue, and share across optional PaymentMethod values."""
        if df is None or df.empty or "PaymentMethod" not in df.columns:
            return pd.DataFrame()
        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame()
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)
        summary = sales.groupby("PaymentMethod", as_index=False).agg(
            net_revenue=("LineTotal", "sum"),
            transactions=("InvoiceNo", "count"),
        )
        orders = (
            sales.loc[eligible_mask]
            .groupby("PaymentMethod", as_index=False)["InvoiceNo"]
            .nunique()
            .rename(columns={"InvoiceNo": "completed_orders"})
        )
        summary = summary.merge(orders, on="PaymentMethod", how="left").rename(
            columns={"PaymentMethod": "payment_method"}
        )
        summary["completed_orders"] = summary["completed_orders"].fillna(0).astype(int)
        total_rev = float(summary["net_revenue"].sum())
        summary["revenue_share_pct"] = np.where(
            total_rev != 0,
            (summary["net_revenue"] / total_rev * 100.0).round(2),
            0.0,
        )
        summary["net_revenue"] = summary["net_revenue"].round(2)
        return summary.sort_values("net_revenue", ascending=False).reset_index(drop=True)

    @classmethod
    def pareto_revenue_analysis(
        cls,
        df: pd.DataFrame,
    ) -> tuple[pd.DataFrame, dict[str, Any]]:
        """Compute cumulative customer revenue concentration (80/20 Pareto curve)."""
        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame(), {"top_20_pct_revenue_share": 0.0, "customers_for_80_pct": 0}

        sales["CustomerID"] = DataCleaning.normalize_customer_id(sales["CustomerID"])
        cust_rev = (
            sales.groupby("CustomerID", as_index=False)["LineTotal"]
            .sum()
            .rename(columns={"CustomerID": "customer_id", "LineTotal": "net_revenue"})
            .sort_values("net_revenue", ascending=False)
            .reset_index(drop=True)
        )
        total_rev = float(cust_rev["net_revenue"].sum())
        n_customers = len(cust_rev)
        if n_customers == 0 or total_rev <= 0:
            return pd.DataFrame(), {"top_20_pct_revenue_share": 0.0, "customers_for_80_pct": 0}

        cust_rev["customer_rank"] = np.arange(1, n_customers + 1)
        cust_rev["customer_pct"] = (cust_rev["customer_rank"] / n_customers * 100.0).round(2)
        cust_rev["cumulative_revenue"] = cust_rev["net_revenue"].cumsum()
        cust_rev["cumulative_revenue_pct"] = (
            cust_rev["cumulative_revenue"] / total_rev * 100.0
        ).round(2)

        top_20_idx = max(0, int(np.ceil(n_customers * 0.20)) - 1)
        top_20_share = float(cust_rev.loc[top_20_idx, "cumulative_revenue_pct"])
        reached_80 = cust_rev.loc[cust_rev["cumulative_revenue_pct"] >= 80.0]
        customers_80 = int(reached_80.iloc[0]["customer_rank"]) if not reached_80.empty else n_customers

        summary = {
            "top_20_pct_revenue_share": round(top_20_share, 2),
            "customers_for_80_pct": customers_80,
            "customers_for_80_pct_share": round(customers_80 / n_customers * 100.0, 2),
        }
        return cust_rev, summary

    INDIAN_CITY_TO_STATE: dict[str, str] = {
        "mumbai": "Maharashtra",
        "pune": "Maharashtra",
        "nagpur": "Maharashtra",
        "thane": "Maharashtra",
        "nashik": "Maharashtra",
        "ahmedabad": "Gujarat",
        "surat": "Gujarat",
        "vadodara": "Gujarat",
        "rajkot": "Gujarat",
        "bengaluru": "Karnataka",
        "bangalore": "Karnataka",
        "mysuru": "Karnataka",
        "mysore": "Karnataka",
        "hyderabad": "Telangana",
        "warangal": "Telangana",
        "chennai": "Tamil Nadu",
        "coimbatore": "Tamil Nadu",
        "madurai": "Tamil Nadu",
        "delhi": "Delhi NCR",
        "new delhi": "Delhi NCR",
        "gurugram": "Haryana",
        "gurgaon": "Haryana",
        "noida": "Uttar Pradesh",
        "lucknow": "Uttar Pradesh",
        "kanpur": "Uttar Pradesh",
        "jaipur": "Rajasthan",
        "udaipur": "Rajasthan",
        "kolkata": "West Bengal",
        "indore": "Madhya Pradesh",
        "bhopal": "Madhya Pradesh",
        "kochi": "Kerala",
        "thiruvananthapuram": "Kerala",
        "chandigarh": "Chandigarh",
        "patna": "Bihar",
        "bhubaneswar": "Odisha",
    }

    KNOWN_INDIAN_STATES: set[str] = {
        "maharashtra",
        "gujarat",
        "karnataka",
        "telangana",
        "tamil nadu",
        "delhi",
        "delhi ncr",
        "haryana",
        "uttar pradesh",
        "rajasthan",
        "west bengal",
        "madhya pradesh",
        "kerala",
        "chandigarh",
        "bihar",
        "odisha",
        "punjab",
        "andhra pradesh",
        "assam",
        "jharkhand",
        "uttarakhand",
        "goa",
    }

    @classmethod
    def indian_geo_performance(
        cls, df: pd.DataFrame
    ) -> tuple[pd.DataFrame, pd.DataFrame, bool, str]:
        """Compute Indian state-wise revenue and city-wise buyer footprint from active columns."""
        if df is None or df.empty:
            return pd.DataFrame(), pd.DataFrame(), False, "No dataset rows available."

        sales = cls.prepare_sales_frame(df)
        if sales.empty:
            return pd.DataFrame(), pd.DataFrame(), False, "No valid dated sales rows available."

        sales["CustomerID"] = DataCleaning.normalize_customer_id(sales["CustomerID"])
        eligible_mask = RFMEngine.eligible_purchases_mask(sales)

        state_col = "State" if "State" in sales.columns else DataCleaning.detect_column_variations(sales, COLUMN_ALIASES["State"])
        city_col = "City" if "City" in sales.columns else DataCleaning.detect_column_variations(sales, COLUMN_ALIASES["City"])
        country_col = "Country" if "Country" in sales.columns else DataCleaning.detect_column_variations(sales, COLUMN_ALIASES["Country"])

        resolved_states: list[str] = []
        resolved_cities: list[str] = []
        for idx, row in sales.iterrows():
            raw_state = str(row[state_col]).strip() if state_col and pd.notna(row[state_col]) else ""
            raw_city = str(row[city_col]).strip() if city_col and pd.notna(row[city_col]) else ""
            raw_loc = str(row[country_col]).strip() if country_col and pd.notna(row[country_col]) else ""

            city_val = raw_city or (
                raw_loc if raw_loc.lower() in cls.INDIAN_CITY_TO_STATE else ""
            )
            state_val = ""
            if raw_state and raw_state.lower() in cls.KNOWN_INDIAN_STATES:
                state_val = "Delhi NCR" if raw_state.lower() in {"delhi", "delhi ncr"} else raw_state
            elif city_val and city_val.lower() in cls.INDIAN_CITY_TO_STATE:
                state_val = cls.INDIAN_CITY_TO_STATE[city_val.lower()]
            elif raw_loc and raw_loc.lower() in cls.KNOWN_INDIAN_STATES:
                state_val = "Delhi NCR" if raw_loc.lower() in {"delhi", "delhi ncr"} else raw_loc

            resolved_states.append(state_val)
            resolved_cities.append(city_val)

        sales["_indian_state"] = resolved_states
        sales["_indian_city"] = resolved_cities
        matched = sales.loc[sales["_indian_state"] != ""].copy()

        if matched.empty:
            return (
                pd.DataFrame(),
                pd.DataFrame(),
                False,
                "Active dataset does not contain Indian State or City records (e.g., Legacy UK/global dataset).",
            )

        state_df = matched.groupby("_indian_state", as_index=False).agg(
            net_revenue=("LineTotal", "sum"),
            customers=("CustomerID", "nunique"),
        ).rename(columns={"_indian_state": "state"})
        state_orders = (
            matched.loc[eligible_mask.loc[matched.index]]
            .groupby("_indian_state", as_index=False)["InvoiceNo"]
            .nunique()
            .rename(columns={"_indian_state": "state", "InvoiceNo": "completed_orders"})
        )
        state_df = state_df.merge(state_orders, on="state", how="left")
        state_df["completed_orders"] = state_df["completed_orders"].fillna(0).astype(int)
        total_rev = float(state_df["net_revenue"].sum())
        state_df["revenue_share_pct"] = np.where(
            total_rev != 0,
            (state_df["net_revenue"] / total_rev * 100.0).round(2),
            0.0,
        )
        state_df["net_revenue"] = state_df["net_revenue"].round(2)
        state_df = state_df.sort_values("net_revenue", ascending=False).reset_index(drop=True)

        city_matched = matched.loc[matched["_indian_city"] != ""].copy()
        if city_matched.empty:
            city_df = pd.DataFrame()
        else:
            city_df = (
                city_matched.groupby(["_indian_city", "_indian_state"], as_index=False)
                .agg(
                    net_revenue=("LineTotal", "sum"),
                    customers=("CustomerID", "nunique"),
                )
                .rename(columns={"_indian_city": "city", "_indian_state": "state"})
            )
            city_df["net_revenue"] = city_df["net_revenue"].round(2)
            city_df["revenue_share_pct"] = np.where(
                total_rev != 0,
                (city_df["net_revenue"] / total_rev * 100.0).round(2),
                0.0,
            )
            city_df = city_df.sort_values("net_revenue", ascending=False).reset_index(drop=True)

        return state_df, city_df, True, ""

