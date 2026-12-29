"""AI Business Intelligence assistant (9-area analyst, multi-turn Q&A, strategy) with strict PII isolation."""

from __future__ import annotations

import json
import os
import re
from typing import Any

import pandas as pd

from config.settings import format_currency_value

_PII_KEYS: set[str] = {
    "customerid",
    "customer_id",
    "customerids",
    "email",
    "phone",
    "mobile",
    "address",
    "raw_rows",
    "cleaned_rows",
    "predictions_df",
}


def scrub_pii_text(text: str) -> str:
    """Redact emails, phone numbers, and customer ID tokens before external API transmission."""
    cleaned = re.sub(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", "[REDACTED_EMAIL]", str(text))
    cleaned = re.sub(r"(?:\+?\d[\d\s\-()]{7,}\d)", "[REDACTED_PHONE]", cleaned)
    cleaned = re.sub(r"\b(?:CUST[-_]?\d+|C\d{3,})\b", "[REDACTED_ID]", cleaned, flags=re.IGNORECASE)
    return cleaned


def sanitize_analytics_payload(value: Any, depth: int = 0) -> Any:
    """Recursively strip PII keys and scrub sensitive patterns from aggregate payloads."""
    if depth > 5 or value is None:
        return value
    if isinstance(value, str):
        return scrub_pii_text(value)
    if isinstance(value, list):
        return [sanitize_analytics_payload(v, depth + 1) for v in value[:30]]
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for k, v in value.items():
            if str(k).lower() in _PII_KEYS:
                continue
            out[str(k)] = sanitize_analytics_payload(v, depth + 1)
        return out
    return value


def build_sanitized_analytics_context(
    source_name: str,
    currency_code: str | None,
    currency_symbol: str,
    kpis: dict[str, Any],
    segment_summary: pd.DataFrame | None = None,
    monthly_trend: pd.DataFrame | None = None,
    top_products: pd.DataFrame | None = None,
    location_summary: pd.DataFrame | None = None,
    category_summary: pd.DataFrame | None = None,
    predictive_summary: dict[str, Any] | None = None,
    pareto_summary: dict[str, Any] | None = None,
    period_comparison: dict[str, Any] | None = None,
    repeat_stats: dict[str, Any] | None = None,
    state_summary: pd.DataFrame | None = None,
    data_period: str | None = None,
    active_filters: dict[str, Any] | None = None,
    product_demand_summary: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Assemble strictly aggregated, non-PII dataset metrics safe to pass to an LLM."""
    del currency_symbol
    inferred_period = data_period
    if not inferred_period and monthly_trend is not None and not monthly_trend.empty:
        inferred_period = f"{monthly_trend['month'].iloc[0]} to {monthly_trend['month'].iloc[-1]} ({len(monthly_trend)} months)"

    context: dict[str, Any] = {
        "dataset_name": str(source_name),
        "currency_code": currency_code or "Unset",
        "data_period": inferred_period or "Active dataset timeline",
        "active_filters": sanitize_analytics_payload(active_filters or {"location": "All Locations"}),
        "kpis": {
            "total_net_revenue": round(float(kpis.get("total_net_revenue", 0.0)), 2),
            "gross_sales_revenue": round(float(kpis.get("gross_sales_revenue", 0.0)), 2),
            "refund_amount": round(float(kpis.get("refund_amount", 0.0)), 2),
            "total_completed_orders": int(kpis.get("total_completed_orders", 0)),
            "completed_order_customers": int(kpis.get("completed_order_customers", 0)),
            "return_only_customers": int(kpis.get("return_only_customers", 0)),
            "aov": round(float(kpis.get("aov", 0.0)), 2),
            "avg_customer_spend": round(float(kpis.get("avg_customer_spend", 0.0)), 2),
            "repeat_customer_rate_pct": round(float(kpis.get("repeat_customer_rate", 0.0)) * 100.0, 2),
        },
        "available_dimensions": {
            "has_products": bool(top_products is not None and not top_products.empty),
            "has_categories": bool(category_summary is not None and not category_summary.empty),
            "has_locations": bool(location_summary is not None and not location_summary.empty),
            "has_india_states": bool(state_summary is not None and not state_summary.empty),
        },
    }

    if pareto_summary:
        context["pareto"] = {
            "top_20_pct_revenue_share": round(float(pareto_summary.get("top_20_pct_revenue_share", 0.0)), 2),
            "customers_for_80_pct": int(pareto_summary.get("customers_for_80_pct", 0)),
        }

    if period_comparison:
        context["period_comparison"] = {
            "available": bool(period_comparison.get("available")),
            "current_label": period_comparison.get("current_label"),
            "previous_label": period_comparison.get("previous_label"),
            "revenue_delta_pct": period_comparison.get("revenue_delta_pct"),
            "orders_delta_pct": period_comparison.get("orders_delta_pct"),
            "aov_delta_pct": period_comparison.get("aov_delta_pct"),
        }

    if repeat_stats:
        context["repeat_stats"] = {
            "repeat_buyers": int(repeat_stats.get("repeat_buyers", 0)),
            "one_time_buyers": int(repeat_stats.get("one_time_buyers", 0)),
            "median_days_between_orders": repeat_stats.get("median_days_between_orders"),
        }

    if segment_summary is not None and not segment_summary.empty:
        active = segment_summary.loc[segment_summary["Customers"] > 0]
        context["segments"] = [
            {
                "segment": str(r["Segment"]),
                "customers": int(r["Customers"]),
                "customer_share_pct": float(r["Customer Share (%)"]),
                "revenue": float(r["Revenue Contribution"]),
                "revenue_share_pct": float(r["Revenue Share (%)"]),
                "avg_recency_days": float(r["Avg Recency (days)"]),
                "avg_frequency": float(r["Avg Frequency"]),
            }
            for _, r in active.iterrows()
        ]

    if monthly_trend is not None and not monthly_trend.empty:
        context["monthly_trend"] = [
            {
                "month": str(r["month"]),
                "net_revenue": float(r["net_revenue"]),
                "completed_orders": int(r["completed_orders"]),
                "mom_growth_pct": (
                    float(r["mom_growth_pct"]) if pd.notna(r.get("mom_growth_pct")) else None
                ),
            }
            for _, r in monthly_trend.tail(14).iterrows()
        ]

    if top_products is not None and not top_products.empty:
        context["top_products"] = [
            {
                "product": str(r.get("description") or r.get("product_code") or "Item"),
                "net_revenue": float(r["net_revenue"]),
                "return_rate_pct": float(r.get("return_rate_pct", 0.0)),
            }
            for _, r in top_products.head(8).iterrows()
        ]

    if location_summary is not None and not location_summary.empty:
        context["top_locations"] = [
            {
                "location": str(r["country"]),
                "net_revenue": float(r["net_revenue"]),
                "share_pct": float(r["revenue_share_pct"]),
                "customers": int(r["customers"]),
            }
            for _, r in location_summary.head(8).iterrows()
        ]

    if state_summary is not None and not state_summary.empty:
        context["top_states"] = [
            {
                "state": str(r["state"]),
                "net_revenue": float(r["net_revenue"]),
                "share_pct": float(r["revenue_share_pct"]),
            }
            for _, r in state_summary.head(6).iterrows()
        ]

    if category_summary is not None and not category_summary.empty:
        context["categories"] = [
            {
                "category": str(r["category"]),
                "net_revenue": float(r["net_revenue"]),
                "share_pct": float(r["revenue_share_pct"]),
            }
            for _, r in category_summary.head(8).iterrows()
        ]

    if predictive_summary and predictive_summary.get("available"):
        preds_df = predictive_summary.get("predictions_df")
        high_risk_cnt = 0
        if isinstance(preds_df, pd.DataFrame) and "churn_risk_tier" in preds_df.columns:
            high_risk_cnt = int((preds_df["churn_risk_tier"] == "High Risk").sum())
        context["churn_model"] = {
            "best_model": predictive_summary.get("best_model_name"),
            "cutoff_date": predictive_summary.get("cutoff_date"),
            "observed_churn_rate_pct": round(
                float(predictive_summary.get("observed_churn_rate", 0.0)) * 100.0, 1
            ),
            "high_risk_customers": high_risk_cnt,
        }

    if product_demand_summary and product_demand_summary.get("available"):
        fc_df = product_demand_summary.get("forecast_df")
        if isinstance(fc_df, pd.DataFrame) and not fc_df.empty:
            context["product_demand_forecast"] = fc_df.head(5).to_dict(orient="records")

    return sanitize_analytics_payload(context)


class AIBusinessIntelligence:
    """Provide grounded 9-area AI Business Analyst, multi-turn Q&A, and strategy without leaking PII."""

    @staticmethod
    def generate_nine_area_findings(
        context: dict[str, Any],
        currency_code: str | None = None,
        currency_symbol: str = "",
    ) -> list[dict[str, Any]]:
        """Generate all 9 structured 5-part analyst findings deterministically from sanitized metrics."""
        kpis = context.get("kpis", {})
        fmt = lambda v, dec=0: format_currency_value(float(v), currency_code, currency_symbol, decimals=dec)

        net_rev = fmt(kpis.get("total_net_revenue", 0.0))
        gross_rev = fmt(kpis.get("gross_sales_revenue", 0.0))
        refund_amt = fmt(kpis.get("refund_amount", 0.0))
        aov_fmt = fmt(kpis.get("aov", 0.0), dec=2)
        orders_cnt = int(kpis.get("total_completed_orders", 0))
        buyers_cnt = int(kpis.get("completed_order_customers", 0))
        ret_only = int(kpis.get("return_only_customers", 0))
        repeat_pct = float(kpis.get("repeat_customer_rate_pct", 0.0))

        months = context.get("monthly_trend", [])
        latest_m = months[-1] if months else None
        peak_m = max(months, key=lambda m: float(m.get("net_revenue", 0.0))) if months else None

        pc = context.get("period_comparison") or {}
        segments = context.get("segments", [])
        top_seg = max(segments, key=lambda s: s["revenue"]) if segments else None
        risk_segs = [s for s in segments if s["segment"] in {"Cannot Lose Them", "At Risk"}]
        risk_cust = sum(int(s["customers"]) for s in risk_segs)
        risk_rev = fmt(sum(float(s["revenue"]) for s in risk_segs))

        products = context.get("top_products", [])
        top_prod = products[0] if products else None
        high_ret_prod = max(products, key=lambda p: float(p.get("return_rate_pct", 0.0))) if products else None
        categories = context.get("categories", [])
        top_cat = categories[0] if categories else None
        locations = context.get("top_locations", [])
        top_loc = locations[0] if locations else None
        states = context.get("top_states", [])
        top_state = states[0] if states else None

        pareto = context.get("pareto") or {}
        top_20_share = float(pareto.get("top_20_pct_revenue_share", 0.0))
        cust_80 = int(pareto.get("customers_for_80_pct", 0))

        rep = context.get("repeat_stats") or {}
        one_time = int(rep.get("one_time_buyers", max(0, buyers_cnt - int(buyers_cnt * repeat_pct / 100.0))))
        med_gap = rep.get("median_days_between_orders")

        churn_m = context.get("churn_model")
        pot_loyal = next((s for s in segments if s["segment"] == "Potential Loyalists"), None)

        return [
            {
                "area_number": 1,
                "area_title": "1. Revenue & Growth Momentum",
                "what_happened": (
                    f"Net revenue reached {net_rev} across {orders_cnt:,} completed orders"
                    + (
                        f" ({pc['revenue_delta_pct']:+.1f}% vs {pc['previous_label']})."
                        if pc.get("available") and pc.get("revenue_delta_pct") is not None
                        else "."
                    )
                ),
                "verified_data_facts": [
                    f"Net Revenue: {net_rev} (Gross Sales {gross_rev} minus Refunds {refund_amt}).",
                    f"Average Order Value: {aov_fmt} across {orders_cnt:,} orders.",
                    (
                        f"Peak month: {peak_m['month']} ({fmt(peak_m['net_revenue'])}); Latest month: {latest_m['month']} ({fmt(latest_m['net_revenue'])})."
                        if peak_m and latest_m
                        else "Single-period timeline."
                    ),
                ],
                "ai_interpretation": "Tracking net revenue alongside AOV reveals whether sales shifts stem from basket size or checkout volume.",
                "affected_entities": [str(context.get("data_period", "Active Timeline")), f"Currency: {context.get('currency_code', 'Unset')}"],
                "recommended_actions": [
                    "Align stock & promo bursts ahead of peak seasonal months visible in the trend.",
                    "Use minimum-order bundle thresholds to lift AOV during slower periods.",
                ],
            },
            {
                "area_number": 2,
                "area_title": "2. Customer Acquisition & Repeat Retention",
                "what_happened": f"{buyers_cnt:,} purchasing buyers achieved a {repeat_pct:.1f}% repeat rate, leaving {one_time:,} one-time shoppers.",
                "verified_data_facts": [
                    f"Purchasing customers: {buyers_cnt:,} ({ret_only:,} return-only accounts excluded).",
                    f"Repeat customer rate: {repeat_pct:.1f}%.",
                    f"Median reorder gap: {f'{med_gap:.1f} days' if med_gap is not None else 'Single-order baseline'}.",
                ],
                "ai_interpretation": "Converting single-order buyers into second-order repeat shoppers lowers dependence on expensive acquisition.",
                "affected_entities": [f"One-time buyers ({one_time:,})", "New & Promising tiers"],
                "recommended_actions": [
                    "Launch automated second-order reminders timed to the median inter-order interval.",
                    "Follow up with New Customers within 14–21 days of initial delivery.",
                ],
            },
            {
                "area_number": 3,
                "area_title": "3. 11-Segment Lifecycle Performance",
                "what_happened": (
                    f"{top_seg['segment']} leads at {top_seg['revenue_share_pct']}% of RFM revenue ({fmt(top_seg['revenue'])})."
                    if top_seg
                    else "Run RFM Analytics to populate all 11 lifecycle segments."
                ),
                "verified_data_facts": [
                    (
                        f"Top segment: {top_seg['segment']} ({top_seg['customers']:,} buyers, {top_seg['revenue_share_pct']}% revenue)."
                        if top_seg
                        else "Segment distribution pending RFM scoring."
                    ),
                    f"At Risk + Cannot Lose Them count: {risk_cust:,} customers ({risk_rev} historical spend).",
                ],
                "ai_interpretation": "Separating loyal VIPs from slipping high-value tiers prevents margin waste from uniform discounting.",
                "affected_entities": [top_seg["segment"] if top_seg else "RFM Pending", f"Win-back pool ({risk_cust:,})"],
                "recommended_actions": [
                    "Reward Champions with exclusive access rather than deep price cuts.",
                    "Direct time-bound reactivation offers to At Risk & Cannot Lose Them.",
                ],
            },
            {
                "area_number": 4,
                "area_title": "4. High-Value & Declining Accounts",
                "what_happened": f"{risk_cust:,} high-priority at-risk buyers represent {risk_rev} in historical spend.",
                "verified_data_facts": [
                    f"Avg buyer spend: {fmt(kpis.get('avg_customer_spend', 0.0))}.",
                    f"At Risk & Cannot Lose historical spend: {risk_rev}.",
                ],
                "ai_interpretation": "Rising recency among multi-order spenders is an early warning of silent brand defection.",
                "affected_entities": ["Cannot Lose Them", "At Risk tier"],
                "recommended_actions": [
                    "Inspect individual high-spend buyers locally in Customer 360° (on-device) before outreach.",
                    "Deploy personalized win-back incentives matched to top historical categories.",
                ],
            },
            {
                "area_number": 5,
                "area_title": "5. Product Performance & Returns Impact",
                "what_happened": (
                    f"Top SKU '{top_prod['product']}' generated {fmt(top_prod['net_revenue'])}; total refunds reached {refund_amt}."
                    if top_prod
                    else f"Refunds totaled {refund_amt}; SKU columns were not mapped."
                ),
                "verified_data_facts": [
                    f"Top SKU: {top_prod['product']} ({fmt(top_prod['net_revenue'])}, {top_prod['return_rate_pct']:.2f}% return rate)." if top_prod else "No SKU column mapped.",
                    f"Highest return SKU: {high_ret_prod['product']} ({high_ret_prod['return_rate_pct']:.2f}%)." if high_ret_prod else f"Dataset refunds: {refund_amt}.",
                    f"Top Category: {top_cat['category']} ({top_cat['share_pct']}% share)." if top_cat else "Category column unmapped.",
                ],
                "ai_interpretation": "Net SKU ranking prevents high-return items from masking margin erosion.",
                "affected_entities": [top_prod["product"] if top_prod else "Catalog SKUs"],
                "recommended_actions": [
                    "Cross-merchandise hero SKUs with slower inventory items.",
                    "Review product fit/packaging on elevated return-rate items.",
                ],
            },
            {
                "area_number": 6,
                "area_title": "6. Regional, State & City Footprint",
                "what_happened": (
                    f"{top_loc['location']} leads market revenue at {fmt(top_loc['net_revenue'])} ({top_loc['share_pct']}% share)."
                    if top_loc
                    else "Location columns not populated in active dataset."
                ),
                "verified_data_facts": [
                    f"Leading location: {top_loc['location']} ({fmt(top_loc['net_revenue'])}, {top_loc['customers']:,} buyers)." if top_loc else "No location column mapped.",
                    f"Leading Indian state: {top_state['state']} ({fmt(top_state['net_revenue'])}, {top_state['share_pct']}% share)." if top_state else "Indian state columns unmapped or non-India dataset.",
                ],
                "ai_interpretation": "Geographic share highlights proven fulfillment hubs vs under-penetrated growth territories.",
                "affected_entities": [top_loc["location"] if top_loc else "Markets", top_state["state"] if top_state else "Regions"],
                "recommended_actions": [
                    "Maintain fast dispatch & safety stock in leading cities/states.",
                    "Test localized shipping perks in mid-share markets.",
                ],
            },
            {
                "area_number": 7,
                "area_title": "7. Pareto 80/20 Revenue Concentration",
                "what_happened": f"Top 20% of buyers generate {top_20_share:.1f}% of net revenue ({cust_80:,} buyers drive 80% of sales).",
                "verified_data_facts": [
                    f"Top 20% buyer revenue share: {top_20_share:.1f}%.",
                    f"Customers reaching 80% net revenue: {cust_80:,}.",
                ],
                "ai_interpretation": "High concentration makes proactive retention on top-decile accounts critical for revenue stability.",
                "affected_entities": [f"Top {cust_80:,} accounts"],
                "recommended_actions": [
                    "Set early recency alerts whenever top-20% buyers pass their typical reorder window.",
                ],
            },
            {
                "area_number": 8,
                "area_title": "8. Churn Risk & Reorder Cadence Alerts",
                "what_happened": (
                    f"{churn_m['best_model']} flagged {churn_m['high_risk_customers']:,} High-risk buyers (cutoff {churn_m['cutoff_date']})."
                    if churn_m
                    else "Run Predictive Analytics to train chronological holdout churn scores."
                ),
                "verified_data_facts": [
                    (
                        f"Observed holdout churn rate: {churn_m['observed_churn_rate_pct']}% · High-risk cohort: {churn_m['high_risk_customers']:,}."
                        if churn_m
                        else "Holdout churn model pending execution on Predictive Analytics page."
                    ),
                ],
                "ai_interpretation": "Chronological split prevents data leakage and targets interventions where churn risk is genuinely elevated.",
                "affected_entities": ["High-risk ML cohort", "Overdue repeat buyers"],
                "recommended_actions": [
                    "Route High-risk buyers into Retention & Marketing ROI simulation before launching discounts.",
                ],
            },
            {
                "area_number": 9,
                "area_title": "9. Revenue Expansion & Cross-Sell Opportunities",
                "what_happened": (
                    f"{pot_loyal['customers']:,} Potential Loyalists and {one_time:,} one-time buyers present the top expansion opportunity."
                    if pot_loyal
                    else f"{one_time:,} one-time buyers offer immediate repeat-purchase upside."
                ),
                "verified_data_facts": [
                    f"Potential Loyalists: {pot_loyal['customers']:,} buyers." if pot_loyal else "Potential Loyalists pending RFM run.",
                    f"Product Demand Forecast rows ready: {len(context.get('product_demand_forecast', []))}." if context.get("product_demand_forecast") else "Product Demand Forecast available on Predictive Analytics (>=4 months + SKU).",
                ],
                "ai_interpretation": "Upselling engaged repeat shoppers delivers higher ROI than cold customer acquisition.",
                "affected_entities": ["Potential Loyalists", "Single-order cohort"],
                "recommended_actions": [
                    "Pair growing-trend SKUs with complementary categories in next-order bundles.",
                ],
            },
        ]

    @staticmethod
    def generate_deterministic_response(
        question: str,
        context: dict[str, Any],
        currency_code: str | None = None,
        currency_symbol: str = "",
        history: list[dict[str, str]] | None = None,
    ) -> dict[str, str]:
        """Deterministic analytics-only answer separating Verified Data Facts vs AI Recommendations."""
        del history
        kpis = context.get("kpis", {})
        net_rev = format_currency_value(
            float(kpis.get("total_net_revenue", 0.0)), currency_code, currency_symbol, decimals=0
        )
        aov = format_currency_value(
            float(kpis.get("aov", 0.0)), currency_code, currency_symbol, decimals=2
        )
        refund = format_currency_value(
            float(kpis.get("refund_amount", 0.0)), currency_code, currency_symbol, decimals=0
        )
        repeat_pct = float(kpis.get("repeat_customer_rate_pct", 0.0))
        period_lbl = str(context.get("data_period", "Active timeline"))
        filters_lbl = json.dumps(context.get("active_filters", {}))

        q_lower = question.lower()
        dims = context.get("available_dimensions", {})
        missing_notes: list[str] = []
        if not dims.get("has_categories") and "categor" in q_lower:
            missing_notes.append("Category column is not mapped in this dataset.")
        if not dims.get("has_products") and any(w in q_lower for w in ("product", "sku", "demand")):
            missing_notes.append("StockCode / Description columns are not mapped in this dataset.")
        if not dims.get("has_india_states") and any(w in q_lower for w in ("state", "city", "india")):
            missing_notes.append("Indian State/City columns are unavailable in this dataset.")

        segments = context.get("segments", [])
        top_seg = max(segments, key=lambda s: s["revenue"]) if segments else None
        risk_segs = [
            s for s in segments if s["segment"] in {"Cannot Lose Them", "At Risk", "About to Sleep"}
        ]
        risk_cust = sum(int(s["customers"]) for s in risk_segs)
        risk_rev = format_currency_value(
            sum(float(s["revenue"]) for s in risk_segs), currency_code, currency_symbol, decimals=0
        )

        months = context.get("monthly_trend", [])
        latest_m = months[-1] if months else None
        top_loc = (context.get("top_locations") or [None])[0]
        top_prod = (context.get("top_products") or [None])[0]

        facts: list[str] = [
            f"Active dataset ({context.get('dataset_name')}) generated {net_rev} net revenue across {kpis.get('total_completed_orders', 0):,} completed orders (AOV {aov}, repeat rate {repeat_pct:.1f}%).",
        ]
        if top_seg:
            top_seg_rev = format_currency_value(top_seg["revenue"], currency_code, currency_symbol, decimals=0)
            facts.append(
                f"Top revenue segment is {top_seg['segment']} with {top_seg['customers']:,} customers driving {top_seg_rev} ({top_seg['revenue_share_pct']}% of spend)."
            )
        if risk_cust > 0:
            facts.append(
                f"{risk_cust:,} customers in Cannot Lose Them, At Risk, and About to Sleep represent {risk_rev} of historical spend."
            )
        if latest_m and latest_m.get("mom_growth_pct") is not None:
            g = float(latest_m["mom_growth_pct"])
            facts.append(
                f"Latest month ({latest_m['month']}) shifted {g:+.1f}% MoM; returns/cancellations total {refund}."
            )
        if top_prod:
            prod_rev = format_currency_value(top_prod["net_revenue"], currency_code, currency_symbol, decimals=0)
            facts.append(
                f"Top SKU '{top_prod['product']}' generated {prod_rev} (return rate {top_prod['return_rate_pct']:.2f}%)."
            )
        if top_loc:
            loc_rev = format_currency_value(top_loc["net_revenue"], currency_code, currency_symbol, decimals=0)
            facts.append(
                f"Leading region is {top_loc['location']} at {loc_rev} ({top_loc['share_pct']}% share)."
            )

        recs = [
            "Protect top-decile VIPs with non-discount perks while targeting At Risk & Cannot Lose Them with time-limited win-back incentives.",
            "Trigger second-order replenishment outreach for one-time buyers within the median reorder interval.",
        ]

        sections = [
            f"**Data Period:** {period_lbl} · **Active Filters:** {filters_lbl}",
        ]
        if missing_notes:
            sections.append("**Column Availability Note:** " + " ".join(missing_notes))
        sections.append("**Verified Data Facts:**\n• " + "\n• ".join(facts))
        sections.append("**AI Interpretation & Recommended Actions:**\n• " + "\n• ".join(recs))

        return {
            "source": "deterministic_fallback",
            "answer": "\n\n".join(sections),
            "notice": "Generated deterministically from computed dataset metrics (GEMINI_API_KEY not configured or unreachable).",
        }

    @classmethod
    def ask(
        cls,
        question: str,
        context: dict[str, Any],
        currency_code: str | None = None,
        currency_symbol: str = "",
        history: list[dict[str, str]] | None = None,
    ) -> dict[str, str]:
        """Query Gemini API with anonymized aggregate analytics JSON, falling back cleanly."""
        sanitized_context = sanitize_analytics_payload(context)
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key:
            return cls.generate_deterministic_response(
                question, sanitized_context, currency_code=currency_code, currency_symbol=currency_symbol, history=history
            )

        try:
            from google import genai
        except ImportError:
            return cls.generate_deterministic_response(
                question, sanitized_context, currency_code=currency_code, currency_symbol=currency_symbol, history=history
            )

        safe_question = scrub_pii_text(question)
        safe_history = [
            {"role": t.get("role", "user"), "content": scrub_pii_text(str(t.get("content", "")))[:600]}
            for t in (history or [])[-6:]
        ]

        prompt = (
            "You are a senior retail analytics advisor for Customer360 AI. "
            "Answer strictly using the aggregated metrics JSON below. Never invent numbers, "
            "always state the Data Period and Active Filters used, explicitly separate "
            "'Verified Data Facts:' from 'AI Interpretation & Recommended Actions:', "
            "and clearly state when any requested column or period is unavailable.\n\n"
            f"Aggregated Analytics Context:\n{json.dumps(sanitized_context, indent=2)}\n\n"
            f"Conversation History:\n{json.dumps(safe_history, indent=2)}\n\n"
            f"User Question: {safe_question}\n"
        )

        try:
            client = genai.Client(api_key=api_key)
            resp = client.models.generate_content(
                model="gemini-4-hydrogen",
                contents=prompt,
            )
            text = (getattr(resp, "text", None) or "").strip()
            if not text:
                raise ValueError("Empty response from Gemini API.")
            return {
                "source": "gemini_api",
                "answer": text,
                "notice": "Generated via Gemini API using aggregated, non-PII analytics.",
            }
        except Exception as exc:
            fallback = cls.generate_deterministic_response(
                question, sanitized_context, currency_code=currency_code, currency_symbol=currency_symbol, history=history
            )
            fallback["notice"] = f"Gemini API fallback ({exc.__class__.__name__}): displaying deterministic metrics."
            return fallback
