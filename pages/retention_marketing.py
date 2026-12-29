"""Module 7: Retention & Marketing Intelligence — inactivity, cohorts, playbooks, and hypothetical ROI simulator."""

from __future__ import annotations

import pandas as pd
import streamlit as st

from components.cards import render_chart_story, render_empty_state, render_kpi_row
from components.charts import plot_cohort_heatmap
from components.layout import format_money, render_page_header, require_currency_selection
from config.settings import SEGMENT_DEFINITIONS
from core.customer_analytics import CustomerAnalytics
from core.retention_marketing import RetentionMarketing
from database.operations import DatabaseOperations


def render(db_ops: DatabaseOperations) -> None:
    """Render Retention & Marketing Intelligence page."""
    render_page_header(
        "Retention & Marketing Intelligence",
        "Analyze repeat purchase rates, inactivity buckets, cohort retention, at-risk accounts, and 3-scenario campaign ROI.",
    )

    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        render_empty_state(
            "Dataset Required",
            "Upload or load a dataset in Data Management to explore retention intelligence.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    data: pd.DataFrame = st.session_state.cleaned_data
    segmented_df: pd.DataFrame | None = st.session_state.segmented_data
    repeat_metrics = CustomerAnalytics.calculate_repeat_purchase_metrics(data)

    avg_gap = repeat_metrics["avg_days_between_orders"]
    med_gap = repeat_metrics["median_days_between_orders"]
    render_kpi_row(
        [
            {
                "label": "Repeat Purchase Rate",
                "value": f"{repeat_metrics['repeat_rate']:.1%}",
                "subtext": f"{repeat_metrics['repeat_buyers']:,} repeat buyers",
            },
            {
                "label": "One-Time Buyers",
                "value": f"{repeat_metrics['one_time_buyers']:,}",
                "subtext": "Priority second-order conversion targets",
            },
            {
                "label": "Avg Reorder Gap",
                "value": f"{avg_gap:.1f} days" if avg_gap is not None else "N/A",
                "subtext": f"Median: {med_gap:.1f}d" if med_gap is not None else "N/A",
            },
        ]
    )

    if segmented_df is not None and not segmented_df.empty:
        st.subheader("Inactivity Analysis & Segment Retention Playbooks")
        col_inact, col_play = st.columns([1, 2])
        with col_inact:
            inact_df = RetentionMarketing.inactivity_buckets(segmented_df)
            st.dataframe(inact_df, width="stretch", hide_index=True)
        with col_play:
            playbook_df = RetentionMarketing.build_retention_playbook(segmented_df)
            st.dataframe(playbook_df, width="stretch", height=320, hide_index=True)

        if not inact_df.empty:
            dormant_df = inact_df.loc[inact_df["inactivity_bucket"].astype(str).str.contains("91|180")]
            dormant_cust = int(dormant_df["customers"].sum()) if not dormant_df.empty else 0
            dormant_rev = float(dormant_df["total_revenue"].sum()) if not dormant_df.empty else 0.0
            render_chart_story(
                what_shows="Breaks customers into inactivity bands based on days since their last completed purchase.",
                observation=f"{dormant_cust:,} customers have been inactive for 91+ days, representing {format_money(dormant_rev, decimals=0)} in historical spend.",
                why_matters="Customers crossing 90 days of inactivity rarely return organically without an incentive.",
                action="Prioritize win-back campaigns for 61–90 day buyers before they become dormant.",
            )

        st.markdown("---")
        st.subheader("Marketing Campaign Simulator (Assumptions vs 3-Scenario ROI)")
        st.warning(
            "**Hypothetical Simulation – Not Actual Campaign Performance:** "
            "Set your campaign budget, discount, outreach cost, and assumed response rate to compare Conservative, Expected, and Optimistic ROI."
        )
        seg_key_to_name = {str(s["key"]): str(s["name"]) for s in SEGMENT_DEFINITIONS}
        default_targets = [
            k for k in ("cannot_lose_them", "at_risk", "about_to_sleep") if k in seg_key_to_name
        ]
        target_segs = st.multiselect(
            "Target RFM Segments",
            options=list(seg_key_to_name.keys()),
            default=default_targets,
            format_func=lambda k: seg_key_to_name.get(k, k),
            key="sim_target_segments",
        )
        s1, s2, s3, s4, s5 = st.columns(5)
        disc_pct = s1.slider("Discount Offer (%)", 0, 50, 10, key="sim_disc_pct")
        cost_per_cust = s2.number_input(
            f"Outreach Cost / Cust ({cur.strip() or 'Units'})",
            min_value=0.0,
            value=25.0,
            step=5.0,
            key="sim_cost_cust",
        )
        conv_pct = s3.slider("Base Response (%)", 1, 60, 12, key="sim_conv_pct")
        orders_per_conv = s4.slider(
            "Orders / Converter",
            min_value=1.0,
            max_value=4.0,
            value=1.2,
            step=0.1,
            key="sim_orders_conv",
        )
        budget_cap = s5.number_input(
            f"Campaign Budget ({cur.strip() or 'Units'})",
            min_value=0.0,
            value=50000.0,
            step=5000.0,
            key="sim_budget_cap",
        )

        sim = RetentionMarketing.simulate_campaign_roi(
            segmented_df=segmented_df,
            target_segments=target_segs,
            discount_pct=disc_pct,
            outreach_cost_per_customer=cost_per_cust,
            assumed_conversion_pct=conv_pct,
            assumed_avg_orders_per_converter=orders_per_conv,
            budget_cap=budget_cap,
        )
        headroom = float(sim.get("budget_remaining", 0.0))
        render_kpi_row(
            [
                {
                    "label": "Target Audience",
                    "value": f"{sim['target_customers']:,}",
                    "subtext": f"Historical revenue: {format_money(sim['historical_revenue_at_stake'], decimals=0)}",
                },
                {
                    "label": "Estimated Campaign Cost",
                    "value": format_money(sim["total_campaign_cost"], decimals=0),
                    "subtext": (
                        f"Within budget (+{format_money(headroom, decimals=0)})"
                        if headroom >= 0
                        else f"Over budget ({format_money(headroom, decimals=0)})"
                    ),
                },
                {
                    "label": "Simulated Net Revenue",
                    "value": format_money(sim["simulated_net_revenue_after_discount"], decimals=0),
                    "subtext": f"Assumed {sim['simulated_converters']:,} converting buyers",
                },
                {
                    "label": "Expected ROI (Hypothetical)",
                    "value": f"{sim['simulated_roi_pct']:.1f}%",
                    "subtext": f"Simulated Net Gain: {format_money(sim['simulated_net_gain'], decimals=0)}",
                },
            ]
        )

        scenarios = sim.get("scenarios") or []
        if scenarios:
            st.markdown("**3-Scenario ROI Comparison (Hypothetical Simulation)**")
            st.dataframe(pd.DataFrame(scenarios), width="stretch", hide_index=True)

        elig = RetentionMarketing.evaluate_audience_eligibility(
            cleaned_df=data,
            segmented_df=segmented_df,
            target_segments=target_segs,
            discount_pct=disc_pct,
            budget_cap=budget_cap,
            total_campaign_cost=float(sim.get("total_campaign_cost", 0.0)),
        )
        strategy = RetentionMarketing.build_ai_strategy_recommendation(
            segmented_df=segmented_df,
            target_segments=target_segs,
            simulation=sim,
            discount_pct=disc_pct,
            currency_symbol=cur,
        )
        st.markdown("---")
        st.subheader("Audience Eligibility (Historical) & AI Marketing Strategist")
        ec1, ec2 = st.columns(2)
        with ec1:
            with st.container(border=True):
                st.markdown(f"**Audience Eligibility Status: {elig['status']}**")
                st.markdown(f"- Eligible active buyers: **{elig['eligible_customers']:,}** (Return-only excluded: **{elig['return_only_excluded']:,}**)")
                st.markdown(f"- Avg Recency: **{elig['avg_recency_days']}d** · Avg Orders: **{elig['avg_orders']}**")
                st.markdown(f"- Margin Guardrail: {elig['margin_guardrail']}")
                st.markdown(f"- Budget Fit: {elig['budget_fit']}")
        with ec2:
            with st.container(border=True):
                st.markdown(f"**AI Marketing Strategist — {strategy['target_label']}**")
                st.markdown(f"- **Channel Mix:** {strategy['channel_mix']}")
                st.markdown(f"- **Offer Design:** {strategy['offer_design']}")
                st.markdown(f"- **Timing Cadence:** {strategy['timing_cadence']}")
                for step in strategy["action_plan"]:
                    st.markdown(f"- {step}")
    else:
        st.info("Run **RFM Analytics** first to unlock inactivity buckets, playbooks, and the Campaign ROI Simulator.")

    st.markdown("---")
    st.subheader("Monthly Cohort Retention Matrix")
    cohorts_df, matrix = CustomerAnalytics.calculate_cohort_retention(data)
    if cohorts_df.empty or matrix.empty:
        st.info("Insufficient multi-month orders for cohort retention.")
    else:
        st.plotly_chart(plot_cohort_heatmap(matrix), width="stretch")
        m1_avg = float(matrix[1].dropna().mean()) if 1 in matrix.columns else 0.0
        render_chart_story(
            what_shows="Shows the percentage of customers from each acquisition month who return in following months.",
            observation=f"Average Month +1 retention across observed cohorts is {m1_avg:.1f}%.",
            why_matters="Retaining new customers past Month +1 multiplies lifetime revenue without extra ad spend.",
            action="Send a tailored second-purchase incentive within the median reorder window.",
        )
