"""Deterministic plain-English business insights derived strictly from observed metrics."""

from __future__ import annotations

from typing import Any

import pandas as pd


class InsightsEngine:
    """Generate factual, data-backed executive insights without synthetic placeholders."""

    @staticmethod
    def generate_executive_insights(
        kpis: dict[str, Any],
        segment_summary: pd.DataFrame | None = None,
        monthly_trend: pd.DataFrame | None = None,
        pareto_summary: dict[str, Any] | None = None,
        country_summary: pd.DataFrame | None = None,
        currency: str = "",
    ) -> list[dict[str, str]]:
        """Produce structured insight cards strictly from calculated analytics."""
        insights: list[dict[str, str]] = []

        if not kpis or kpis.get("total_customers", 0) == 0:
            return insights

        # 1. Repeat vs one-time buyer insight
        repeat_pct = float(kpis.get("repeat_customer_rate", 0.0)) * 100.0
        completed_cust = int(kpis.get("completed_order_customers", 0))
        if completed_cust > 0:
            category = "positive" if repeat_pct >= 50.0 else "info"
            insights.append(
                {
                    "category": category,
                    "title": f"Repeat Purchase Rate: {repeat_pct:.1f}%",
                    "body": (
                        f"{repeat_pct:.1f}% of the {completed_cust:,} purchasing customers "
                        "placed 2 or more completed orders. "
                        + (
                            "Focus retention offers on converting recent single-order buyers."
                            if repeat_pct < 50.0
                            else "Strong repeat loyalty provides a solid base for upsell bundles."
                        )
                    ),
                }
            )

        # 2. Revenue concentration (Pareto)
        if pareto_summary and pareto_summary.get("top_20_pct_revenue_share", 0.0) > 0:
            share_20 = pareto_summary["top_20_pct_revenue_share"]
            pct_for_80 = pareto_summary.get("customers_for_80_pct_share", 0.0)
            insights.append(
                {
                    "category": "info",
                    "title": f"Top 20% of Customers Drive {share_20:.1f}% of Net Revenue",
                    "body": (
                        f"{pct_for_80:.1f}% of customers account for 80% of total net revenue. "
                        "Protecting top-tier buyers from churn directly safeguards cash flow."
                    ),
                }
            )

        # 3. Segment revenue leader & churn-risk exposure
        if segment_summary is not None and not segment_summary.empty:
            active_segs = segment_summary.loc[segment_summary["Customers"] > 0]
            if not active_segs.empty:
                top_seg = active_segs.sort_values(
                    "Revenue Contribution", ascending=False
                ).iloc[0]
                insights.append(
                    {
                        "category": "positive",
                        "title": f"Top Revenue Segment: {top_seg['Segment']}",
                        "body": (
                            f"{top_seg['Segment']} ({int(top_seg['Customers']):,} customers, "
                            f"{top_seg['Customer Share (%)']:.1f}%) contributes "
                            f"{currency}{top_seg['Revenue Contribution']:,.2f} "
                            f"({top_seg['Revenue Share (%)']:.1f}% of RFM net revenue)."
                        ),
                    }
                )

                risk_segs = active_segs.loc[
                    active_segs["segment_key"].isin(["at_risk", "cannot_lose_them"])
                ]
                if not risk_segs.empty:
                    risk_count = int(risk_segs["Customers"].sum())
                    risk_rev = float(risk_segs["Revenue Contribution"].sum())
                    insights.append(
                        {
                            "category": "risk",
                            "title": f"Churn Exposure: {risk_count:,} At-Risk & Cannot-Lose Customers",
                            "body": (
                                f"These high-priority retention segments represent "
                                f"{currency}{risk_rev:,.2f} in historical net spend and require "
                                "targeted win-back outreach."
                            ),
                        }
                    )

        # 4. Return / refund drag
        gross = float(kpis.get("gross_sales_revenue", 0.0))
        refund = float(kpis.get("refund_amount", 0.0))
        if gross > 0 and refund > 0:
            refund_pct = refund / gross * 100.0
            insights.append(
                {
                    "category": "risk" if refund_pct >= 5.0 else "info",
                    "title": f"Returns & Cancellations Offset {refund_pct:.1f}% of Gross Sales",
                    "body": (
                        f"Negative-quantity returns total {currency}{refund:,.2f} against "
                        f"{currency}{gross:,.2f} in gross completed sales."
                    ),
                }
            )

        # 5. Latest month trajectory or top market
        if monthly_trend is not None and len(monthly_trend) >= 2:
            latest = monthly_trend.iloc[-1]
            if pd.notna(latest.get("mom_growth_pct")):
                growth = float(latest["mom_growth_pct"])
                direction = "grew" if growth >= 0 else "declined"
                insights.append(
                    {
                        "category": "positive" if growth >= 0 else "risk",
                        "title": f"Latest Month ({latest['month']}) {direction.title()} {abs(growth):.1f}% MoM",
                        "body": (
                            f"Net revenue in {latest['month']} reached "
                            f"{currency}{latest['net_revenue']:,.2f} across "
                            f"{int(latest['completed_orders']):,} completed orders."
                        ),
                    }
                )
        elif country_summary is not None and not country_summary.empty:
            top_country = country_summary.iloc[0]
            insights.append(
                {
                    "category": "info",
                    "title": f"Leading Market: {top_country['country']}",
                    "body": (
                        f"{top_country['country']} generates {top_country['revenue_share_pct']:.1f}% "
                        f"of net revenue ({currency}{top_country['net_revenue']:,.2f})."
                    ),
                }
            )

        return insights

    @staticmethod
    def build_period_comparison(monthly_trend: pd.DataFrame | None) -> dict[str, Any]:
        """Compare latest observed month against the prior month for KPI growth indicators."""
        if monthly_trend is None or len(monthly_trend) < 2:
            return {
                "available": False,
                "current_label": "",
                "previous_label": "",
                "revenue_delta_pct": None,
                "orders_delta_pct": None,
                "aov_delta_pct": None,
                "customers_delta_pct": None,
            }

        prev = monthly_trend.iloc[-2]
        curr = monthly_trend.iloc[-1]

        def _pct(curr_v: float, prev_v: float) -> float | None:
            if prev_v <= 0:
                return None
            return round((curr_v - prev_v) / prev_v * 100.0, 1)

        curr_rev = float(curr.get("net_revenue", 0.0))
        prev_rev = float(prev.get("net_revenue", 0.0))
        curr_ord = float(curr.get("completed_orders", 0.0))
        prev_ord = float(prev.get("completed_orders", 0.0))
        curr_aov = curr_rev / curr_ord if curr_ord > 0 else 0.0
        prev_aov = prev_rev / prev_ord if prev_ord > 0 else 0.0
        curr_cust = float(curr.get("active_customers", 0.0))
        prev_cust = float(prev.get("active_customers", 0.0))

        return {
            "available": True,
            "current_label": str(curr.get("month", "")),
            "previous_label": str(prev.get("month", "")),
            "revenue_delta_pct": _pct(curr_rev, prev_rev),
            "orders_delta_pct": _pct(curr_ord, prev_ord),
            "aov_delta_pct": _pct(curr_aov, prev_aov),
            "customers_delta_pct": _pct(curr_cust, prev_cust),
        }

    @staticmethod
    def build_executive_story(
        kpis: dict[str, Any],
        period_comparison: dict[str, Any],
        segment_summary: pd.DataFrame | None = None,
        products_df: pd.DataFrame | None = None,
        country_summary: pd.DataFrame | None = None,
        currency: str = "",
    ) -> dict[str, str]:
        """Answer the 5 core non-technical executive questions directly from dataset values."""
        net_rev = float(kpis.get("total_net_revenue", 0.0))
        buyers = int(kpis.get("completed_order_customers", 0))
        orders = int(kpis.get("total_completed_orders", 0))
        repeat_pct = float(kpis.get("repeat_customer_rate", 0.0)) * 100.0

        if period_comparison.get("available") and period_comparison.get("revenue_delta_pct") is not None:
            delta = float(period_comparison["revenue_delta_pct"])
            direction = "increased" if delta >= 0 else "declined"
            what = (
                f"Active data recorded {currency}{net_rev:,.0f} net revenue across {orders:,} orders "
                f"from {buyers:,} customers. In {period_comparison['current_label']}, sales {direction} "
                f"{delta:+.1f}% vs {period_comparison['previous_label']}."
            )
        else:
            what = (
                f"Active data recorded {currency}{net_rev:,.0f} net revenue across {orders:,} "
                f"completed orders from {buyers:,} buying customers."
            )

        why_parts: list[str] = []
        if segment_summary is not None and not segment_summary.empty:
            active_segs = segment_summary.loc[segment_summary["Customers"] > 0]
            if not active_segs.empty:
                top_seg = active_segs.sort_values("Revenue Contribution", ascending=False).iloc[0]
                why_parts.append(
                    f"{top_seg['Segment']} ({top_seg['Customer Share (%)']:.1f}% of buyers) "
                    f"contribute {top_seg['Revenue Share (%)']:.1f}% of RFM revenue."
                )
        if products_df is not None and not products_df.empty:
            top_p = products_df.iloc[0]
            p_name = str(top_p.get("description") or top_p.get("product_code") or "Top SKU")
            why_parts.append(f"Top product '{p_name}' leads with {currency}{float(top_p['net_revenue']):,.0f}.")
        refund_amt = float(kpis.get("refund_amount", 0.0))
        if refund_amt > 0:
            why_parts.append(f"Returns offset gross revenue by {currency}{refund_amt:,.0f}.")
        why = " ".join(why_parts) if why_parts else "Driven by active order volume and basket mix."

        risk_cust = 0
        risk_rev = 0.0
        champions_cust = 0
        if segment_summary is not None and not segment_summary.empty:
            risk_rows = segment_summary.loc[
                segment_summary["segment_key"].isin(["at_risk", "cannot_lose_them"])
            ]
            risk_cust = int(risk_rows["Customers"].sum())
            risk_rev = float(risk_rows["Revenue Contribution"].sum())
            champ_rows = segment_summary.loc[segment_summary["segment_key"] == "champions"]
            if not champ_rows.empty:
                champions_cust = int(champ_rows["Customers"].sum())

        who = (
            f"{risk_cust:,} customers in At Risk & Cannot Lose Them ({currency}{risk_rev:,.0f} historical spend) "
            "need urgent win-back outreach."
            if risk_cust > 0
            else f"Focus on nurturing recent buyers (repeat rate currently {repeat_pct:.1f}%)."
        )

        top_loc_txt = ""
        if country_summary is not None and not country_summary.empty:
            top_loc = country_summary.iloc[0]
            top_loc_txt = (
                f"{top_loc['country']} leads regional sales ({top_loc['revenue_share_pct']:.1f}% share). "
            )
        where = (
            f"{top_loc_txt}Converting one-time buyers (repeat rate {repeat_pct:.1f}%) and "
            "cross-selling Potential Loyalists offer immediate growth."
        )
        next_step = (
            f"Run targeted win-back offers for {risk_cust:,} at-risk frequent buyers, "
            f"retain {champions_cust:,} Champions with VIP perks, and automate second-order nudges."
        )
        return {
            "what": what,
            "why": why,
            "who": who,
            "where": where,
            "next_step": next_step,
        }

    @staticmethod
    def build_action_center_signals(
        kpis: dict[str, Any],
        period_comparison: dict[str, Any],
        segment_summary: pd.DataFrame | None = None,
        products_df: pd.DataFrame | None = None,
        pareto_summary: dict[str, Any] | None = None,
        country_summary: pd.DataFrame | None = None,
        state_summary: pd.DataFrame | None = None,
        currency: str = "",
    ) -> list[dict[str, str]]:
        """Build 8 concrete, non-technical Business Action Center signals from active data."""
        signals: list[dict[str, str]] = []
        if not kpis:
            return signals

        # 1. Revenue Decline / Momentum
        rev_delta = period_comparison.get("revenue_delta_pct")
        if period_comparison.get("available") and rev_delta is not None:
            declining = float(rev_delta) < 0
            signals.append(
                {
                    "topic": "Revenue Decline" if declining else "Revenue Momentum",
                    "tone": "warning" if declining else "positive",
                    "headline": (
                        f"Sales softened {abs(float(rev_delta)):.1f}% in {period_comparison['current_label']}"
                        if declining
                        else f"Sales grew +{float(rev_delta):.1f}% in {period_comparison['current_label']}"
                    ),
                    "metric_label": f"vs {period_comparison['previous_label']}",
                    "metric_value": f"{float(rev_delta):+.1f}%",
                    "detail": "Latest month revenue shift vs the preceding period.",
                    "recommended_action": (
                        "Launch a win-back offer to lapsed buyers and promote top repeat SKUs."
                        if declining
                        else "Protect momentum by reinforcing stock on hero categories."
                    ),
                }
            )

        # 2. High-Performing Product & 3. Low-Performing Product
        if products_df is not None and not products_df.empty:
            top_p = products_df.iloc[0]
            top_name = str(top_p.get("description") or top_p.get("product_code") or "Top SKU")
            signals.append(
                {
                    "topic": "High-Performing Product",
                    "tone": "positive",
                    "headline": f"Star SKU: {top_name[:38]}",
                    "metric_label": "Net Revenue",
                    "metric_value": f"{currency}{float(top_p['net_revenue']):,.0f}",
                    "detail": f"{int(top_p['net_units']):,} net units across {int(top_p['invoices']):,} invoices.",
                    "recommended_action": "Feature as an anchor item in bundles and keep safety stock high.",
                }
            )
            high_ret = products_df.sort_values("return_rate_pct", ascending=False).iloc[0]
            ret_pct = float(high_ret.get("return_rate_pct", 0.0))
            low_name = str(high_ret.get("description") or high_ret.get("product_code") or "Watch SKU")
            signals.append(
                {
                    "topic": "Low-Performing / Return Watch",
                    "tone": "warning" if ret_pct >= 5.0 else "opportunity",
                    "headline": f"Watch SKU: {low_name[:38]}",
                    "metric_label": "Return Rate",
                    "metric_value": f"{ret_pct:.1f}%",
                    "detail": "Highest return ratio among top tracked SKUs.",
                    "recommended_action": (
                        "Audit sizing, quality, or product descriptions to trim refund drag."
                        if ret_pct > 0
                        else "Bundle slower SKUs with fast-moving hero items."
                    ),
                }
            )

        # 4. High-Value Customers & 5. Customers at Risk
        if segment_summary is not None and not segment_summary.empty:
            champ = segment_summary.loc[segment_summary["segment_key"] == "champions"]
            if not champ.empty:
                c_row = champ.iloc[0]
                signals.append(
                    {
                        "topic": "High-Value Customers",
                        "tone": "positive",
                        "headline": f"{int(c_row['Customers']):,} Champions drive {c_row['Revenue Share (%)']:.1f}% of revenue",
                        "metric_label": "Avg Spend",
                        "metric_value": f"{currency}{float(c_row['Avg Spend']):,.0f}",
                        "detail": "Most loyal, high-spend buyers in the active dataset.",
                        "recommended_action": "Reward with VIP early access and referrals instead of margin-eroding discounts.",
                    }
                )
            risk_rows = segment_summary.loc[
                segment_summary["segment_key"].isin(["at_risk", "cannot_lose_them"])
            ]
            risk_cnt = int(risk_rows["Customers"].sum())
            risk_rev = float(risk_rows["Revenue Contribution"].sum())
            signals.append(
                {
                    "topic": "Customers at Risk",
                    "tone": "warning" if risk_cnt > 0 else "positive",
                    "headline": f"{risk_cnt:,} frequent buyers are slipping away",
                    "metric_label": "Spend Exposed",
                    "metric_value": f"{currency}{risk_rev:,.0f}",
                    "detail": "Combined At Risk & Cannot Lose Them retention pool.",
                    "recommended_action": "Send personalized reactivation offers within 7 days.",
                }
            )
            pot = segment_summary.loc[segment_summary["segment_key"] == "potential_loyalists"]
            pot_cnt = int(pot["Customers"].sum()) if not pot.empty else 0
            signals.append(
                {
                    "topic": "Marketing Opportunity",
                    "tone": "opportunity",
                    "headline": f"{pot_cnt:,} Potential Loyalists ready to upgrade",
                    "metric_label": "Pareto Top 20%",
                    "metric_value": f"{(pareto_summary or {}).get('top_20_pct_revenue_share', 0.0):.1f}%",
                    "detail": "Recent 2–3 order shoppers likely to respond to loyalty perks.",
                    "recommended_action": "Simulate a targeted cross-sell bundle in Retention & Marketing.",
                }
            )

        # 6. Repeat Purchase Opportunity
        repeat_pct = float(kpis.get("repeat_customer_rate", 0.0)) * 100.0
        comp_cust = int(kpis.get("completed_order_customers", 0))
        one_time = max(0, round(comp_cust * (1.0 - float(kpis.get("repeat_customer_rate", 0.0)))))
        signals.append(
            {
                "topic": "Repeat Purchase Opportunity",
                "tone": "opportunity",
                "headline": f"{one_time:,} one-time buyers await a second order",
                "metric_label": "Repeat Rate",
                "metric_value": f"{repeat_pct:.1f}%",
                "detail": "Converting first-time shoppers into second orders compounds LTV.",
                "recommended_action": "Automate a post-purchase thank-you + replenishment nudge.",
            }
        )

        # 7. Regional Growth Opportunity
        geo_df = state_summary if state_summary is not None and not state_summary.empty else country_summary
        if geo_df is not None and not geo_df.empty:
            top_g = geo_df.iloc[0]
            name_col = "state" if "state" in geo_df.columns else "country"
            signals.append(
                {
                    "topic": "Regional Growth Opportunity",
                    "tone": "opportunity",
                    "headline": f"{top_g[name_col]} leads demand ({top_g['revenue_share_pct']:.1f}% share)",
                    "metric_label": "Top Market Rev",
                    "metric_value": f"{currency}{float(top_g['net_revenue']):,.0f}",
                    "detail": f"Active footprint spans {len(geo_df):,} tracked markets.",
                    "recommended_action": "Expand stock availability in leading hubs and test promos in mid-tier cities.",
                }
            )

        return signals[:8]

