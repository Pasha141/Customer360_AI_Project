"""Pure-Python Dataset Diagnostic Engine (Sections A–G) without UI imports."""

from __future__ import annotations

from typing import Any

import pandas as pd


def _iqr_outlier_summary(series: pd.Series, metric_name: str) -> dict[str, Any]:
    clean = pd.to_numeric(series, errors="coerce").dropna()
    clean = clean.loc[clean > 0]
    if len(clean) < 8:
        return {
            "metric": metric_name,
            "method": "Tukey IQR (1.5x)",
            "lower_fence": 0.0,
            "upper_fence": float(clean.max()) if not clean.empty else 0.0,
            "outlier_count": 0,
            "max_observed": float(clean.max()) if not clean.empty else 0.0,
        }
    q1 = float(clean.quantile(0.25))
    q3 = float(clean.quantile(0.75))
    iqr = max(0.01, q3 - q1)
    lower = max(0.0, round(q1 - 1.5 * iqr, 2))
    upper = round(q3 + 1.5 * iqr, 2)
    outliers = int(((clean > upper) | (clean < lower)).sum())
    return {
        "metric": metric_name,
        "method": "Tukey IQR (1.5x)",
        "lower_fence": lower,
        "upper_fence": upper,
        "outlier_count": outliers,
        "max_observed": round(float(clean.max()), 2),
    }


def build_dataset_diagnostic_report(
    cleaned_df: pd.DataFrame,
    quality_report: dict[str, Any],
    kpis: dict[str, Any],
    segment_summary: pd.DataFrame | None = None,
    currency_symbol: str = "",
) -> dict[str, Any]:
    """Generate a structured 7-part (A–G) dataset diagnostic report."""
    orig_rows = int(quality_report.get("original_rows", len(cleaned_df)))
    clean_rows = int(quality_report.get("rows_after_cleaning", len(cleaned_df)))
    retention_pct = round((clean_rows / max(1, orig_rows)) * 100.0, 1)

    line_col = "LineTotal" if "LineTotal" in cleaned_df.columns else None
    outliers = []
    if line_col:
        pos_lines = cleaned_df.loc[cleaned_df[line_col] > 0, line_col]
        outliers.append(_iqr_outlier_summary(pos_lines, "Completed Line Total"))
    if "Quantity" in cleaned_df.columns:
        pos_qty = cleaned_df.loc[cleaned_df["Quantity"] > 0, "Quantity"]
        outliers.append(_iqr_outlier_summary(pos_qty, "Order Line Quantity"))

    health_score = 100
    if retention_pct < 90:
        health_score -= min(25, round((90 - retention_pct) * 0.7))
    dups = int(quality_report.get("exact_duplicates_removed", 0))
    if dups > 0:
        health_score -= min(10, int((dups / max(1, orig_rows)) * 100) + 1)
    health_score = max(20, min(100, int(health_score)))

    net_rev = float(kpis.get("total_net_revenue", 0.0))
    gross_rev = float(kpis.get("gross_sales_revenue", 0.0))
    refunds = float(kpis.get("refund_amount", 0.0))
    repeat_rate = float(kpis.get("repeat_customer_rate", 0.0))
    sym = str(currency_symbol or "")

    problems: list[dict[str, str]] = []
    if repeat_rate < 0.55:
        problems.append(
            {
                "severity": "High" if repeat_rate < 0.35 else "Medium",
                "title": "Single-Order Drop-Off Ceiling",
                "evidence": f"Repeat purchase rate is {repeat_rate:.1%}",
            }
        )
    if gross_rev > 0 and (refunds / gross_rev) >= 0.025:
        problems.append(
            {
                "severity": "High" if (refunds / gross_rev) >= 0.06 else "Medium",
                "title": "Returns & Refund Drag",
                "evidence": f"{sym}{refunds:,.0f} refunded ({refunds / gross_rev:.2%} of gross sales)",
            }
        )
    if segment_summary is not None and not segment_summary.empty and "Segment" in segment_summary.columns:
        risk = segment_summary.loc[segment_summary["Segment"].isin(["At Risk", "Cannot Lose Them"])]
        risk_count = int(risk["Customers"].sum()) if not risk.empty else 0
        if risk_count > 0:
            problems.append(
                {
                    "severity": "High",
                    "title": "At Risk & Cannot Lose Them Churn Exposure",
                    "evidence": f"{risk_count:,} formerly repeat accounts overdue",
                }
            )

    verified_facts = [
        f"Retained {clean_rows:,} cleaned rows out of {orig_rows:,} source rows ({retention_pct:.1f}%).",
        f"Net revenue is {sym}{net_rev:,.2f} across {int(kpis.get('total_completed_orders', 0)):,} completed orders.",
        f"Repeat customer rate is {repeat_rate:.1%}; average order value is {sym}{float(kpis.get('aov', 0.0)):,.2f}.",
    ]
    ai_hypotheses = [
        "One-time buyer attrition often signals missing automated post-purchase follow-ups around median reorder cadence.",
        "Return concentration generally reflects sizing/description expectations or transit packaging gaps on top SKUs.",
    ]

    return {
        "health_score": health_score,
        "health_grade": "Strong" if health_score >= 82 else ("Moderate" if health_score >= 62 else "Needs Attention"),
        "section_a_health": {
            "source_rows": orig_rows,
            "cleaned_rows": clean_rows,
            "retention_pct": retention_pct,
            "duplicates_removed": dups,
            "outliers": outliers,
        },
        "section_b_performance": kpis,
        "section_c_problems": problems,
        "section_d_root_cause": {
            "verified_facts": verified_facts,
            "ai_hypotheses": ai_hypotheses,
        },
        "section_g_action_plan": {
            "immediate_0_7_days": ["Contact highest-CLV At Risk and Cannot Lose Them buyers."],
            "30_days": ["Automate post-purchase second-order reminders and bundle cross-sells."],
            "60_days": ["Rebalance replenishment toward fast-growing SKUs."],
            "90_days": ["Re-train chronological holdout churn model on fresh transactions."],
        },
    }
