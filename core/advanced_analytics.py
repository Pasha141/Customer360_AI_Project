"""Pure-Python Advanced AI/ML Analytics Engine (Market Basket, Anomalies, Seasonal Forecast, What-If) without Streamlit imports."""

from __future__ import annotations

import math
from statistics import median
from typing import Any

import pandas as pd


def compute_market_basket_rules(cleaned_df: pd.DataFrame, max_rules: int = 20) -> list[dict[str, Any]]:
    """Compute invoice-level Support, Confidence, Lift, and Cosine Similarity pairs."""
    if cleaned_df is None or cleaned_df.empty:
        return []

    item_col = "Description" if "Description" in cleaned_df.columns else (
        "StockCode" if "StockCode" in cleaned_df.columns else None
    )
    if not item_col or "InvoiceNo" not in cleaned_df.columns:
        return []

    valid = cleaned_df
    if "LineTotal" in valid.columns:
        valid = valid.loc[valid["LineTotal"] > 0]

    invoice_sets: dict[str, set[str]] = {}
    for inv, item in zip(valid["InvoiceNo"].astype(str), valid[item_col].astype(str)):
        item_clean = item.strip()
        if not item_clean:
            continue
        invoice_sets.setdefault(inv, set()).add(item_clean)

    total_invoices = len(invoice_sets)
    if total_invoices < 5:
        return []

    item_counts: dict[str, int] = {}
    pair_counts: dict[tuple[str, str], int] = {}
    for items in invoice_sets.values():
        for it in items:
            item_counts[it] = item_counts.get(it, 0) + 1
        if len(items) < 2:
            continue
        ordered = sorted(items)
        for i in range(len(ordered)):
            for j in range(i + 1, len(ordered)):
                pair = (ordered[i], ordered[j])
                pair_counts[pair] = pair_counts.get(pair, 0) + 1

    min_pair = max(2, int(total_invoices * 0.005))
    rules: list[dict[str, Any]] = []
    for (a, b), cnt in pair_counts.items():
        if cnt < min_pair:
            continue
        ca = item_counts.get(a, 1)
        cb = item_counts.get(b, 1)
        support = cnt / total_invoices
        cosine = cnt / math.sqrt(ca * cb)
        conf_ab = cnt / ca
        lift_ab = conf_ab / (cb / total_invoices)
        if lift_ab >= 1.05:
            rules.append(
                {
                    "antecedent": a,
                    "consequent": b,
                    "pair_orders": cnt,
                    "support_pct": round(support * 100, 1),
                    "confidence_pct": round(conf_ab * 100, 1),
                    "lift": round(lift_ab, 2),
                    "cosine_similarity": round(cosine, 3),
                }
            )

    rules.sort(key=lambda r: (r["lift"], r["confidence_pct"]), reverse=True)
    return rules[:max_rules]


def detect_mad_anomalies(monthly_df: pd.DataFrame) -> list[dict[str, Any]]:
    """Flag statistical revenue spikes and drops using MAD Modified Z-score."""
    if monthly_df is None or monthly_df.empty or len(monthly_df) < 4:
        return []
    rev_col = "net_revenue" if "net_revenue" in monthly_df.columns else (
        "NetRevenue" if "NetRevenue" in monthly_df.columns else None
    )
    if not rev_col:
        return []

    vals = [float(v) for v in monthly_df[rev_col].tolist()]
    med = float(median(vals))
    mad = float(median([abs(v - med) for v in vals])) or 1.0
    anomalies: list[dict[str, Any]] = []
    for month_val, rev in zip(monthly_df["month"].astype(str).tolist(), vals):
        z = 0.6745 * (rev - med) / mad
        if abs(z) >= 2.2:
            anomalies.append(
                {
                    "period": month_val,
                    "metric": "Monthly Revenue",
                    "observed": round(rev, 2),
                    "median_baseline": round(med, 2),
                    "modified_z_score": round(z, 2),
                    "direction": "Spike" if z > 0 else "Drop",
                }
            )
    anomalies.sort(key=lambda item: abs(item["modified_z_score"]), reverse=True)
    return anomalies


def simulate_what_if_scenario(
    base_revenue: float,
    repeat_rate_lift_pct: float = 5.0,
    aov_lift_pct: float = 4.0,
    churn_reduction_pct: float = 10.0,
    discount_pct: float = 5.0,
    gross_margin_pct: float = 32.0,
    fixed_program_cost: float = 20000.0,
) -> dict[str, float]:
    """Deterministic multi-lever business What-If simulator."""
    margin_ratio = max(0.05, min(0.95, gross_margin_pct / 100.0))
    baseline_profit = base_revenue * margin_ratio
    repeat_factor = 1.0 + (repeat_rate_lift_pct / 100.0) * 0.65
    aov_factor = 1.0 + aov_lift_pct / 100.0
    churn_factor = 1.0 + (churn_reduction_pct / 100.0) * 0.25
    projected_rev = base_revenue * repeat_factor * aov_factor * churn_factor
    discount_cost = projected_rev * (discount_pct / 100.0) * 0.35
    net_delta = (projected_rev * margin_ratio) - baseline_profit - discount_cost - fixed_program_cost
    return {
        "baseline_revenue": round(base_revenue, 2),
        "projected_revenue": round(projected_rev, 2),
        "incremental_revenue": round(projected_rev - base_revenue, 2),
        "discount_cost": round(discount_cost, 2),
        "net_profit_delta": round(net_delta, 2),
    }
