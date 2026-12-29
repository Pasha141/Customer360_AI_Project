"""Retention health diagnostics, inactivity buckets, and hypothetical campaign ROI simulator."""

from __future__ import annotations

from typing import Any

import pandas as pd

from config.settings import SEGMENT_BY_KEY


class RetentionMarketing:
    """Analyze inactivity distributions, retention targets, and hypothetical marketing ROI."""

    @staticmethod
    def inactivity_buckets(rfm_df: pd.DataFrame) -> pd.DataFrame:
        """Bucket customers by days since last completed purchase."""
        if rfm_df is None or rfm_df.empty or "recency" not in rfm_df.columns:
            return pd.DataFrame()

        bins = [-1, 30, 60, 90, 180, 10**6]
        labels = ["0–30 days", "31–60 days", "61–90 days", "91–180 days", "180+ days"]
        working = rfm_df.copy()
        working["inactivity_bucket"] = pd.cut(
            pd.to_numeric(working["recency"], errors="coerce").fillna(0),
            bins=bins,
            labels=labels,
        )
        grouped = (
            working.groupby("inactivity_bucket", observed=False, as_index=False)
            .agg(
                customers=("customer_id", "count"),
                total_revenue=("monetary", "sum"),
                avg_monetary=("monetary", "mean"),
            )
        )
        total_cust = max(1, int(len(working)))
        grouped["customer_share_pct"] = (grouped["customers"] / total_cust * 100.0).round(2)
        grouped["total_revenue"] = grouped["total_revenue"].fillna(0.0).round(2)
        grouped["avg_monetary"] = grouped["avg_monetary"].fillna(0.0).round(2)
        return grouped

    @staticmethod
    def build_retention_playbook(segmented_df: pd.DataFrame) -> pd.DataFrame:
        """Pair each active RFM segment with population stats and retention guidance."""
        if segmented_df is None or segmented_df.empty:
            return pd.DataFrame()

        grouped = (
            segmented_df.groupby("segment", as_index=False)
            .agg(
                customers=("customer_id", "count"),
                revenue=("monetary", "sum"),
                avg_recency=("recency", "mean"),
                avg_monetary=("monetary", "mean"),
            )
        )
        rows: list[dict[str, Any]] = []
        for _, row in grouped.iterrows():
            key = str(row["segment"])
            meta = SEGMENT_BY_KEY.get(key, {})
            rows.append(
                {
                    "Segment": str(meta.get("name", key)),
                    "Priority": int(meta.get("priority", 99)),
                    "Customers": int(row["customers"]),
                    "Historical Revenue": round(float(row["revenue"]), 2),
                    "Avg Recency (d)": round(float(row["avg_recency"]), 1),
                    "Avg Spend": round(float(row["avg_monetary"]), 2),
                    "Recommended Campaign": str(meta.get("recommended_actions", "")),
                }
            )
        return pd.DataFrame(rows).sort_values("Priority").reset_index(drop=True)

    @staticmethod
    def simulate_campaign_roi(
        segmented_df: pd.DataFrame,
        target_segments: list[str],
        discount_pct: float = 10.0,
        outreach_cost_per_customer: float = 25.0,
        assumed_conversion_pct: float = 12.0,
        assumed_avg_orders_per_converter: float = 1.2,
        budget_cap: float | None = None,
    ) -> dict[str, Any]:
        """Run a clearly labeled hypothetical discount & retention campaign ROI simulation."""
        if segmented_df is None or segmented_df.empty or not target_segments:
            return {
                "is_simulation": True,
                "disclaimer": "Hypothetical Simulation – Not Actual Campaign Performance",
                "target_customers": 0,
                "historical_revenue_at_stake": 0.0,
                "avg_customer_order_value": 0.0,
                "outreach_cost": 0.0,
                "discount_cost": 0.0,
                "total_campaign_cost": 0.0,
                "budget_cap": float(budget_cap or 0.0),
                "budget_remaining": float(budget_cap or 0.0),
                "simulated_converters": 0,
                "simulated_gross_revenue": 0.0,
                "simulated_net_revenue_after_discount": 0.0,
                "simulated_net_gain": 0.0,
                "simulated_roi_pct": 0.0,
                "scenarios": [],
            }

        target = segmented_df.loc[segmented_df["segment"].isin(target_segments)].copy()
        n_cust = int(len(target))
        hist_rev = float(target["monetary"].sum()) if n_cust > 0 else 0.0
        total_orders = float(target["frequency"].sum()) if n_cust > 0 else 0.0
        avg_order_val = (hist_rev / total_orders) if total_orders > 0 else 0.0

        base_conv = max(0.0, min(100.0, float(assumed_conversion_pct)))
        disc_rate = max(0.0, min(80.0, float(discount_pct))) / 100.0
        orders_per_conv = max(0.5, float(assumed_avg_orders_per_converter))
        outreach_cost = n_cust * max(0.0, float(outreach_cost_per_customer))

        def _eval_scenario(label: str, factor: float) -> dict[str, Any]:
            rate_pct = min(80.0, round(base_conv * factor, 1))
            conv = int(round(n_cust * (rate_pct / 100.0)))
            g_rev = conv * orders_per_conv * max(0.0, avg_order_val)
            d_cost = g_rev * disc_rate
            t_cost = outreach_cost + d_cost
            n_rev = g_rev - d_cost
            n_gain = n_rev - outreach_cost
            roi = (n_gain / t_cost * 100.0) if t_cost > 0 else 0.0
            return {
                "Scenario": label,
                "Response (%)": rate_pct,
                "Est. Buyers": conv,
                "Proj. Gross Rev": round(g_rev, 2),
                "Total Cost": round(t_cost, 2),
                "Net Gain": round(n_gain, 2),
                "ROI (%)": round(roi, 1),
            }

        scenarios = [
            _eval_scenario("Conservative", 0.65),
            _eval_scenario("Expected", 1.0),
            _eval_scenario("Optimistic", 1.35),
        ]
        expected = scenarios[1]
        gross_rev = float(expected["Proj. Gross Rev"])
        discount_cost = gross_rev * disc_rate
        total_cost = float(expected["Total Cost"])
        net_rev_after_discount = gross_rev - discount_cost
        net_gain = float(expected["Net Gain"])
        roi_pct = float(expected["ROI (%)"])
        eff_budget = float(budget_cap) if budget_cap is not None else total_cost

        return {
            "is_simulation": True,
            "disclaimer": "Hypothetical Simulation – Not Actual Campaign Performance",
            "target_customers": n_cust,
            "historical_revenue_at_stake": round(hist_rev, 2),
            "avg_customer_order_value": round(avg_order_val, 2),
            "outreach_cost": round(outreach_cost, 2),
            "discount_cost": round(discount_cost, 2),
            "total_campaign_cost": round(total_cost, 2),
            "budget_cap": round(eff_budget, 2),
            "budget_remaining": round(eff_budget - total_cost, 2),
            "simulated_converters": int(expected["Est. Buyers"]),
            "simulated_gross_revenue": round(gross_rev, 2),
            "simulated_net_revenue_after_discount": round(net_rev_after_discount, 2),
            "simulated_net_gain": round(net_gain, 2),
            "simulated_roi_pct": round(roi_pct, 1),
            "scenarios": scenarios,
        }

    @staticmethod
    def evaluate_audience_eligibility(
        cleaned_df: pd.DataFrame | None,
        segmented_df: pd.DataFrame | None,
        target_segments: list[str],
        discount_pct: float = 10.0,
        budget_cap: float = 50000.0,
        total_campaign_cost: float = 0.0,
    ) -> dict[str, Any]:
        """Evaluate historical buyer eligibility, return-only exclusions, margin guardrail, and budget fit."""
        total_accounts = 0
        active_buyers = 0
        if cleaned_df is not None and not cleaned_df.empty and "CustomerID" in cleaned_df.columns:
            total_accounts = int(cleaned_df["CustomerID"].nunique())
        if segmented_df is not None and not segmented_df.empty:
            active_buyers = int(len(segmented_df))
        return_only_excluded = max(0, total_accounts - active_buyers)

        if segmented_df is None or segmented_df.empty or not target_segments:
            return {
                "eligible_customers": 0,
                "return_only_excluded": return_only_excluded,
                "avg_recency_days": 0.0,
                "avg_orders": 0.0,
                "margin_guardrail": "Pending target selection",
                "budget_fit": "Pending simulation",
                "status": "Caution",
            }

        target = segmented_df.loc[segmented_df["segment"].isin(target_segments)]
        eligible_cnt = int(len(target))
        avg_rec = float(target["recency"].mean()) if eligible_cnt > 0 else 0.0
        avg_freq = float(target["frequency"].mean()) if eligible_cnt > 0 else 0.0
        headroom = float(budget_cap) - float(total_campaign_cost)

        margin_note = (
            f"Caution: {discount_pct:.0f}% discount narrows gross margin; enforce minimum basket threshold."
            if discount_pct > 20
            else f"Margin guardrail healthy ({discount_pct:.0f}% discount within standard retail band)."
        )
        budget_note = (
            f"Within budget cap (+{headroom:,.0f} headroom)"
            if headroom >= 0
            else f"Over budget cap ({headroom:,.0f})"
        )
        status = "Eligible" if eligible_cnt > 0 and headroom >= 0 and discount_pct <= 25 else "Caution"
        return {
            "eligible_customers": eligible_cnt,
            "return_only_excluded": return_only_excluded,
            "avg_recency_days": round(avg_rec, 1),
            "avg_orders": round(avg_freq, 2),
            "margin_guardrail": margin_note,
            "budget_fit": budget_note,
            "status": status,
        }

    @staticmethod
    def build_ai_strategy_recommendation(
        segmented_df: pd.DataFrame | None,
        target_segments: list[str],
        simulation: dict[str, Any],
        discount_pct: float,
        currency_symbol: str = "",
    ) -> dict[str, Any]:
        """Generate structured AI Marketing Strategist guidance grounded in segment metrics."""
        del segmented_df, currency_symbol
        seg_names = [str(SEGMENT_BY_KEY.get(k, {}).get("name", k)) for k in target_segments]
        label = ", ".join(seg_names) if seg_names else "Selected Audience"
        if any(k in {"cannot_lose_them", "at_risk"} for k in target_segments):
            channel = "Direct Concierge Outreach + Time-Limited WhatsApp/SMS Win-Back"
            offer = f"{discount_pct:.0f}% reactivation incentive on top historical category (10-day expiry)"
            timing = "Immediate dispatch (within 48h) + 1 reminder on Day 5"
        elif any(k in {"champions", "loyal_customers"} for k in target_segments):
            channel = "VIP App/Email Early Access + Referral Perks"
            offer = "Priority stock access or express shipping above median basket (preserve full margin)"
            timing = "Monthly VIP preview aligned with peak buying weeks"
        else:
            channel = "Automated Lifecycle Email + SMS Nudge"
            offer = f"{discount_pct:.0f}% second-order milestone voucher"
            timing = "Trigger within 14–21 days of last completed order"

        return {
            "target_label": label,
            "channel_mix": channel,
            "offer_design": offer,
            "timing_cadence": timing,
            "action_plan": [
                f"Verify active buyer list ({simulation.get('target_customers', 0):,} customers) excluding return-only accounts.",
                f"Deploy {channel} featuring {offer}.",
                "Benchmark real campaign redemption against the Expected hypothetical scenario before scaling budget.",
            ],
        }

