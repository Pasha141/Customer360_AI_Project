"""Predictive ML analytics: leakage-free churn modeling, next-purchase timing, and revenue trend forecasting."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from core.data_cleaning import DataCleaning
from core.rfm_engine import RFMEngine

FEATURE_COLUMNS: list[str] = [
    "obs_recency_days",
    "obs_frequency",
    "obs_monetary",
    "obs_aov",
    "obs_tenure_days",
    "obs_avg_gap_days",
    "obs_return_rate",
]


class PredictiveAnalytics:
    """Leakage-free supervised churn prediction, reorder timing, and revenue trend forecasting."""

    MIN_SPAN_DAYS = 60
    MIN_OBSERVATION_CUSTOMERS = 30
    MIN_CLASS_EXAMPLES = 5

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
    def _build_window_features(
        all_rows: pd.DataFrame,
        eligible_rows: pd.DataFrame,
        reference_date: pd.Timestamp,
    ) -> pd.DataFrame:
        """Compute strictly backward-looking customer features up to `reference_date`."""
        if eligible_rows.empty:
            return pd.DataFrame()

        elig = eligible_rows.copy()
        elig["PurchaseDay"] = elig["InvoiceDate"].dt.normalize()

        cust_orders = elig.groupby("CustomerID", as_index=False).agg(
            last_purchase=("PurchaseDay", "max"),
            first_purchase=("PurchaseDay", "min"),
            obs_frequency=("InvoiceNo", "nunique"),
        )
        cust_orders["obs_recency_days"] = (
            (reference_date - cust_orders["last_purchase"]).dt.days.clip(lower=0)
        )
        cust_orders["obs_tenure_days"] = (
            (cust_orders["last_purchase"] - cust_orders["first_purchase"]).dt.days.clip(lower=0)
        )

        # Inter-order gap per customer
        distinct_orders = (
            elig.groupby(["CustomerID", "InvoiceNo"], as_index=False)["PurchaseDay"]
            .min()
            .sort_values(["CustomerID", "PurchaseDay"])
        )
        distinct_orders["prev_day"] = distinct_orders.groupby("CustomerID")["PurchaseDay"].shift(1)
        distinct_orders["gap"] = (distinct_orders["PurchaseDay"] - distinct_orders["prev_day"]).dt.days
        gap_agg = (
            distinct_orders.groupby("CustomerID")["gap"]
            .mean()
            .rename("obs_avg_gap_days")
            .reset_index()
        )

        # Net monetary and return ratio across all transactions in observation window
        net_agg = all_rows.groupby("CustomerID", as_index=False).agg(
            obs_monetary=("LineTotal", "sum"),
            total_lines=("InvoiceNo", "count"),
            return_lines=("Quantity", lambda s: int((s < 0).sum())),
        )
        net_agg["obs_return_rate"] = np.where(
            net_agg["total_lines"] > 0,
            net_agg["return_lines"] / net_agg["total_lines"],
            0.0,
        )

        feats = cust_orders.merge(gap_agg, on="CustomerID", how="left").merge(
            net_agg[["CustomerID", "obs_monetary", "obs_return_rate"]],
            on="CustomerID",
            how="left",
        )
        feats["obs_monetary"] = feats["obs_monetary"].fillna(0.0).round(2)
        feats["obs_aov"] = np.where(
            feats["obs_frequency"] > 0,
            (feats["obs_monetary"] / feats["obs_frequency"]).clip(lower=0.0),
            0.0,
        ).round(2)
        median_gap = float(feats["obs_avg_gap_days"].median()) if feats["obs_avg_gap_days"].notna().any() else float(
            feats["obs_recency_days"].median()
        )
        feats["obs_avg_gap_days"] = feats["obs_avg_gap_days"].fillna(max(7.0, median_gap)).round(1)
        feats["obs_return_rate"] = feats["obs_return_rate"].fillna(0.0).round(4)
        return feats.rename(columns={"CustomerID": "customer_id"})

    @classmethod
    def train_and_evaluate_churn_models(
        cls,
        df: pd.DataFrame,
        dataset_id: str = "active",
        prediction_window_days: int | None = None,
        save_model: bool = False,
        model_dir: str | Path | None = None,
    ) -> dict[str, Any]:
        """Train Logistic Regression & Random Forest using an observation/prediction split.

        Explicitly refuses to fabricate probabilities when historical depth or class
        balance is insufficient.
        """
        if df is None or df.empty:
            return {
                "available": False,
                "reason": "No cleaned transactions available for churn modeling.",
            }

        working = df.copy()
        working["CustomerID"] = DataCleaning.normalize_customer_id(working["CustomerID"])
        working["InvoiceDate"] = pd.to_datetime(working["InvoiceDate"], errors="coerce")
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce")
        working["UnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")
        working["LineTotal"] = cls._line_total_series(working)
        working = working.loc[working["CustomerID"].notna() & working["InvoiceDate"].notna()].copy()

        eligible_mask = RFMEngine.eligible_purchases_mask(working)
        eligible = working.loc[eligible_mask].copy()
        if eligible.empty:
            return {
                "available": False,
                "reason": "No completed purchases found for predictive modeling.",
            }

        min_day = eligible["InvoiceDate"].dt.normalize().min()
        max_day = eligible["InvoiceDate"].dt.normalize().max()
        span_days = int((max_day - min_day).days)

        if span_days < cls.MIN_SPAN_DAYS:
            return {
                "available": False,
                "reason": (
                    f"Insufficient historical span ({span_days} days). At least "
                    f"{cls.MIN_SPAN_DAYS} days of completed purchases are required to "
                    "separate observation and prediction windows without data leakage."
                ),
                "span_days": span_days,
            }

        win_days = (
            int(prediction_window_days)
            if prediction_window_days is not None
            else max(30, min(90, int(round(span_days * 0.25))))
        )
        if span_days - win_days < 30:
            win_days = max(21, span_days // 3)
        cutoff_day = max_day - pd.Timedelta(days=win_days)

        obs_all = working.loc[working["InvoiceDate"].dt.normalize() <= cutoff_day].copy()
        obs_elig = eligible.loc[eligible["InvoiceDate"].dt.normalize() <= cutoff_day].copy()
        pred_elig = eligible.loc[eligible["InvoiceDate"].dt.normalize() > cutoff_day].copy()

        obs_features = cls._build_window_features(obs_all, obs_elig, cutoff_day)
        if len(obs_features) < cls.MIN_OBSERVATION_CUSTOMERS:
            return {
                "available": False,
                "reason": (
                    f"Insufficient customers in observation window ({len(obs_features)}). "
                    f"At least {cls.MIN_OBSERVATION_CUSTOMERS} customers prior to {cutoff_day.date()} "
                    "are needed to fit a validated churn model."
                ),
                "span_days": span_days,
            }

        returned_customers = set(pred_elig["CustomerID"].unique())
        obs_features["churned"] = (~obs_features["customer_id"].isin(returned_customers)).astype(int)

        pos_count = int((obs_features["churned"] == 1).sum())
        neg_count = int((obs_features["churned"] == 0).sum())
        if pos_count < cls.MIN_CLASS_EXAMPLES or neg_count < cls.MIN_CLASS_EXAMPLES:
            return {
                "available": False,
                "reason": (
                    f"Class imbalance prevents reliable supervised training "
                    f"(churned={pos_count}, retained={neg_count} across prediction window "
                    f"after {cutoff_day.date()}). Minimum {cls.MIN_CLASS_EXAMPLES} in each class required."
                ),
                "span_days": span_days,
            }

        X = obs_features[FEATURE_COLUMNS].astype(float)
        y = obs_features["churned"].astype(int)

        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.25, random_state=42, stratify=y
        )

        candidates: dict[str, Any] = {
            "Logistic Regression (Baseline)": Pipeline(
                [
                    ("scaler", StandardScaler()),
                    ("clf", LogisticRegression(max_iter=1000, random_state=42, class_weight="balanced")),
                ]
            ),
            "Random Forest Classifier": RandomForestClassifier(
                n_estimators=160,
                max_depth=6,
                min_samples_leaf=3,
                random_state=42,
                class_weight="balanced",
            ),
        }

        comparison_rows: list[dict[str, Any]] = []
        fitted_models: dict[str, Any] = {}
        conf_matrices: dict[str, list[list[int]]] = {}

        for name, model in candidates.items():
            model.fit(X_train, y_train)
            y_pred = model.predict(X_test)
            y_prob = model.predict_proba(X_test)[:, 1]
            cm = confusion_matrix(y_test, y_pred, labels=[0, 1]).tolist()
            conf_matrices[name] = cm
            fitted_models[name] = model
            comparison_rows.append(
                {
                    "Model": name,
                    "Accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
                    "Precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
                    "Recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
                    "F1 Score": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
                    "ROC-AUC": round(float(roc_auc_score(y_test, y_prob)), 4),
                }
            )

        comparison_df = pd.DataFrame(comparison_rows).sort_values(
            ["ROC-AUC", "F1 Score"], ascending=False
        ).reset_index(drop=True)
        best_name = str(comparison_df.iloc[0]["Model"])
        best_model = fitted_models[best_name]

        # Feature importance / standardized coefficients
        rf_model = fitted_models["Random Forest Classifier"]
        lr_pipe = fitted_models["Logistic Regression (Baseline)"]
        lr_coefs = np.abs(lr_pipe.named_steps["clf"].coef_[0])
        importance_df = pd.DataFrame(
            {
                "Feature": FEATURE_COLUMNS,
                "RF Importance": np.round(rf_model.feature_importances_, 4),
                "LR |Coef|": np.round(lr_coefs, 4),
            }
        ).sort_values("RF Importance", ascending=False).reset_index(drop=True)

        # Optional temporary session artifact only (never persisted permanently when model_dir is temporary)
        model_path_str: str | None = None
        if save_model and model_dir is not None:
            target_dir = Path(model_dir)
            target_dir.mkdir(parents=True, exist_ok=True)
            safe_id = "".join(c for c in str(dataset_id)[:16] if c.isalnum() or c in {"_", "-"}) or "active"
            model_path = target_dir / f"churn_model_{safe_id}.joblib"
            joblib.dump(
                {
                    "model_name": best_name,
                    "model": best_model,
                    "features": FEATURE_COLUMNS,
                    "cutoff_date": str(cutoff_day.date()),
                    "prediction_window_days": win_days,
                },
                model_path,
            )
            model_path_str = str(model_path)

        # Score all current active customers on full-history features up to max_day
        current_features = cls._build_window_features(working, eligible, max_day)
        probs = best_model.predict_proba(current_features[FEATURE_COLUMNS].astype(float))[:, 1]
        scored = current_features.copy()
        scored["churn_probability"] = np.round(probs, 4)
        scored["churn_risk_tier"] = pd.cut(
            scored["churn_probability"],
            bins=[-0.01, 0.35, 0.65, 1.01],
            labels=["Low Risk", "Medium Risk", "High Risk"],
        ).astype(str)
        scored = scored.sort_values("churn_probability", ascending=False).reset_index(drop=True)

        return {
            "available": True,
            "best_model_name": best_name,
            "model_path": model_path_str,
            "span_days": span_days,
            "observation_start": str(min_day.date()),
            "cutoff_date": str(cutoff_day.date()),
            "prediction_end": str(max_day.date()),
            "prediction_window_days": win_days,
            "training_customers": int(len(X_train)),
            "validation_customers": int(len(X_test)),
            "observed_churn_rate": round(pos_count / len(obs_features), 4),
            "comparison_df": comparison_df,
            "confusion_matrices": conf_matrices,
            "feature_importance_df": importance_df,
            "predictions_df": scored,
        }

    @classmethod
    def estimate_next_purchase_timing(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Estimate expected next purchase window from empirical repeat inter-order cadence."""
        if df is None or df.empty:
            return pd.DataFrame()

        eligible = df.loc[RFMEngine.eligible_purchases_mask(df)].copy()
        if eligible.empty:
            return pd.DataFrame()

        eligible["CustomerID"] = DataCleaning.normalize_customer_id(eligible["CustomerID"])
        eligible["PurchaseDay"] = pd.to_datetime(eligible["InvoiceDate"], errors="coerce").dt.normalize()
        eligible = eligible.loc[eligible["CustomerID"].notna() & eligible["PurchaseDay"].notna()].copy()
        if eligible.empty:
            return pd.DataFrame()

        ref_day = eligible["PurchaseDay"].max()
        orders = (
            eligible.groupby(["CustomerID", "InvoiceNo"], as_index=False)["PurchaseDay"]
            .min()
            .sort_values(["CustomerID", "PurchaseDay"])
        )
        orders["prev_day"] = orders.groupby("CustomerID")["PurchaseDay"].shift(1)
        orders["gap"] = (orders["PurchaseDay"] - orders["prev_day"]).dt.days

        summary = orders.groupby("CustomerID", as_index=False).agg(
            completed_orders=("InvoiceNo", "nunique"),
            last_purchase=("PurchaseDay", "max"),
            avg_gap_days=("gap", "mean"),
        )
        summary["days_since_last"] = (ref_day - summary["last_purchase"]).dt.days.clip(lower=0)
        global_median_gap = float(summary["avg_gap_days"].median()) if summary["avg_gap_days"].notna().any() else 45.0
        summary["expected_cycle_days"] = summary["avg_gap_days"].fillna(round(global_median_gap, 1)).round(1)
        summary["days_until_expected"] = (summary["expected_cycle_days"] - summary["days_since_last"]).round(1)
        summary["expected_next_date"] = summary.apply(
            lambda r: str((r["last_purchase"] + pd.Timedelta(days=float(r["expected_cycle_days"]))).date()),
            axis=1,
        )

        def _timing_status(row: pd.Series) -> str:
            if int(row["completed_orders"]) < 2:
                return "Single-Order Baseline"
            if float(row["days_until_expected"]) < -7:
                return "Overdue for Reorder"
            if float(row["days_until_expected"]) <= 14:
                return "Due Soon"
            return "On Track"

        summary["reorder_status"] = summary.apply(_timing_status, axis=1)
        summary["last_purchase"] = summary["last_purchase"].dt.date.astype(str)
        return (
            summary.rename(columns={"CustomerID": "customer_id"})
            .sort_values(["days_until_expected", "completed_orders"], ascending=[True, False])
            .reset_index(drop=True)
        )

    @classmethod
    def forecast_monthly_revenue(
        cls,
        monthly_df: pd.DataFrame,
        horizon_months: int = 3,
    ) -> dict[str, Any]:
        """Statistical OLS linear trend revenue forecast with residual bounds (requires >= 4 months)."""
        if monthly_df is None or len(monthly_df) < 4:
            return {
                "available": False,
                "reason": "At least 4 monthly periods are needed for linear trend revenue forecasting.",
                "forecast_df": pd.DataFrame(),
            }

        df = monthly_df.copy().reset_index(drop=True)
        y = pd.to_numeric(df["net_revenue"], errors="coerce").fillna(0.0).to_numpy(dtype=float)
        x = np.arange(len(y), dtype=float)

        slope, intercept = np.polyfit(x, y, 1)
        fitted = slope * x + intercept
        residuals = y - fitted
        rmse = float(np.sqrt(np.mean(residuals ** 2))) if len(residuals) > 0 else 0.0
        ss_tot = float(np.sum((y - np.mean(y)) ** 2))
        r2 = float(1.0 - np.sum(residuals ** 2) / ss_tot) if ss_tot > 0 else 0.0

        last_period = pd.Period(str(df["month"].iloc[-1]), freq="M")
        fc_rows: list[dict[str, Any]] = []
        for step in range(1, int(horizon_months) + 1):
            idx = len(y) - 1 + step
            pred = max(0.0, float(slope * idx + intercept))
            fc_rows.append(
                {
                    "month": str(last_period + step),
                    "forecast_revenue": round(pred, 2),
                    "lower_bound": round(max(0.0, pred - rmse), 2),
                    "upper_bound": round(pred + rmse, 2),
                }
            )

        return {
            "available": True,
            "slope_per_month": round(float(slope), 2),
            "r_squared": round(r2, 4),
            "rmse": round(rmse, 2),
            "forecast_df": pd.DataFrame(fc_rows),
        }

    @classmethod
    def forecast_product_demand(
        cls,
        df: pd.DataFrame,
        top_n: int = 10,
        horizon_months: int = 3,
    ) -> dict[str, Any]:
        """Forecast next-3-month units & revenue (with 90% band) for top SKUs when >= 4 months exist."""
        if df is None or df.empty:
            return {
                "available": False,
                "reason": "No transactions loaded for product demand forecasting.",
                "forecast_df": pd.DataFrame(),
            }

        has_sku = "StockCode" in df.columns or "Description" in df.columns
        if not has_sku:
            return {
                "available": False,
                "reason": "Map StockCode or Description in Data Management to unlock Product Demand Forecasting.",
                "forecast_df": pd.DataFrame(),
            }

        working = df.copy()
        working["InvoiceDate"] = pd.to_datetime(working["InvoiceDate"], errors="coerce")
        working["Quantity"] = pd.to_numeric(working["Quantity"], errors="coerce").fillna(0.0)
        working["LineTotal"] = cls._line_total_series(working)
        eligible = working.loc[
            RFMEngine.eligible_purchases_mask(working) & working["InvoiceDate"].notna()
        ].copy()
        if eligible.empty:
            return {
                "available": False,
                "reason": "No completed purchase records found for product demand forecasting.",
                "forecast_df": pd.DataFrame(),
            }

        eligible["MonthPeriod"] = eligible["InvoiceDate"].dt.to_period("M")
        all_months = sorted(eligible["MonthPeriod"].unique())
        if len(all_months) < 4:
            return {
                "available": False,
                "reason": (
                    f"Only {len(all_months)} monthly period(s) detected. At least 4 monthly periods "
                    "are needed to fit SKU-level demand trends."
                ),
                "forecast_df": pd.DataFrame(),
            }

        eligible["ProductKey"] = (
            eligible["StockCode"].astype(str)
            if "StockCode" in eligible.columns
            else eligible["Description"].astype(str)
        )
        eligible["ProductName"] = (
            eligible["Description"].astype(str)
            if "Description" in eligible.columns
            else eligible["ProductKey"]
        )
        eligible["CategoryLabel"] = (
            eligible["Category"].astype(str)
            if "Category" in eligible.columns
            else "General"
        )

        sku_totals = (
            eligible.groupby("ProductKey", as_index=False)
            .agg(
                total_rev=("LineTotal", "sum"),
                ProductName=("ProductName", "first"),
                CategoryLabel=("CategoryLabel", "first"),
            )
            .sort_values("total_rev", ascending=False)
            .head(int(top_n))
        )

        month_index = {m: idx for idx, m in enumerate(all_months)}
        rows: list[dict[str, Any]] = []
        for _, sku in sku_totals.iterrows():
            key = sku["ProductKey"]
            sub = eligible.loc[eligible["ProductKey"] == key]
            monthly_sku = sub.groupby("MonthPeriod", as_index=False).agg(
                units=("Quantity", "sum"),
                rev=("LineTotal", "sum"),
            )
            obs_months = int(len(monthly_sku))
            if obs_months < 3:
                continue

            u_map = dict(zip(monthly_sku["MonthPeriod"], monthly_sku["units"]))
            r_map = dict(zip(monthly_sku["MonthPeriod"], monthly_sku["rev"]))
            x = np.arange(len(all_months), dtype=float)
            y_u = np.array([float(u_map.get(m, 0.0)) for m in all_months], dtype=float)
            y_r = np.array([float(r_map.get(m, 0.0)) for m in all_months], dtype=float)

            slope_u, int_u = np.polyfit(x, y_u, 1)
            slope_r, int_r = np.polyfit(x, y_r, 1)
            resid_r = y_r - (slope_r * x + int_r)
            rmse_r = float(np.sqrt(np.mean(resid_r ** 2))) if len(resid_r) > 0 else 0.0

            proj_units_list = [
                max(0.0, float(slope_u * (len(all_months) + step - 1) + int_u))
                for step in range(1, int(horizon_months) + 1)
            ]
            proj_rev_list = [
                max(0.0, float(slope_r * (len(all_months) + step - 1) + int_r))
                for step in range(1, int(horizon_months) + 1)
            ]
            proj_3m_rev = sum(proj_rev_list)
            band_90 = 1.645 * rmse_r * np.sqrt(float(horizon_months))
            recent_u = float(y_u[-1]) if len(y_u) > 0 else 0.0
            rel_slope = (slope_u / max(1.0, float(np.mean(y_u))))
            if rel_slope > 0.03:
                direction = "Growing"
            elif rel_slope < -0.03:
                direction = "Softening"
            else:
                direction = "Stable"

            rows.append(
                {
                    "product_code": str(key),
                    "description": str(sku["ProductName"]),
                    "category": str(sku["CategoryLabel"]),
                    "observed_months": obs_months,
                    "recent_month_units": int(round(recent_u)),
                    "projected_next_month_units": int(round(proj_units_list[0])),
                    "projected_3m_units": int(round(sum(proj_units_list))),
                    "projected_3m_revenue": round(proj_3m_rev, 2),
                    "lower_90_3m_revenue": round(max(0.0, proj_3m_rev - band_90), 2),
                    "upper_90_3m_revenue": round(proj_3m_rev + band_90, 2),
                    "trend_direction": direction,
                }
            )

        if not rows:
            return {
                "available": False,
                "reason": "Top SKUs lacked at least 3 active months of unit history for trend fitting.",
                "forecast_df": pd.DataFrame(),
            }

        return {
            "available": True,
            "horizon_months": int(horizon_months),
            "forecast_df": pd.DataFrame(rows),
        }

