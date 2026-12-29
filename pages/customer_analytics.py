"""Module 5: Customer 360° Intelligence — individual profiles, Historical vs Estimated Future CLV, repeat cadence & cohorts."""

from __future__ import annotations

import pandas as pd
import streamlit as st

from components.cards import render_chart_story, render_empty_state, render_kpi_row
from components.charts import (
    plot_cohort_heatmap,
    plot_order_count_distribution,
    plot_top_customers,
)
from components.layout import format_money, render_page_header, require_currency_selection
from core.customer_analytics import CustomerAnalytics
from core.report_generator import ReportGenerator
from database.operations import DatabaseOperations


@st.cache_data(show_spinner=False)
def _cached_customer_analytics(
    data: pd.DataFrame,
    dataset_key: str,
    n_top: int,
) -> tuple[pd.DataFrame, dict, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    del dataset_key
    top_df = CustomerAnalytics.get_top_customers(data, n=n_top)
    repeat_metrics = CustomerAnalytics.calculate_repeat_purchase_metrics(data)
    clv_df = CustomerAnalytics.calculate_clv_estimates(data)
    cohorts_df, cohort_matrix = CustomerAnalytics.calculate_cohort_retention(data)
    return top_df, repeat_metrics, clv_df, cohorts_df, cohort_matrix


def render(db_ops: DatabaseOperations) -> None:
    """Render the Customer 360° Intelligence page."""
    render_page_header(
        "Customer 360° Intelligence",
        "Inspect individual customer 360° profiles, Historical vs Estimated Future CLV, churn risk, and cohort retention.",
    )

    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        render_empty_state(
            "Dataset Required",
            "Upload a dataset or load the Synthetic Indian Retail Demo in Data Management first.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    data: pd.DataFrame = st.session_state.cleaned_data
    dataset_key = str(st.session_state.upload_fingerprint or len(data))
    segmented_df: pd.DataFrame | None = st.session_state.segmented_data

    # 1. Customer 360 Lookup
    st.subheader("Customer 360° Profile Lookup")
    sample_id = str(data["CustomerID"].iloc[0]) if not data.empty else ""
    customer_query = st.text_input(
        "Search by Customer ID",
        placeholder=f"e.g., {sample_id}" if sample_id else "Enter Customer ID...",
        key="customer_lookup_input",
    ).strip()

    if customer_query:
        profile = CustomerAnalytics.lookup_customer(
            data,
            customer_id=customer_query,
            rfm_df=segmented_df,
            analysis_date=st.session_state.analysis_date,
        )
        if not profile["found"]:
            st.warning(f"No transactions found for Customer ID '{customer_query}'.")
        else:
            rfm_info = profile.get("rfm_profile")
            seg_badge = (
                str(rfm_info.get("segment_label", "Unscored"))
                if rfm_info
                else "Run RFM Analytics"
            )
            loc_parts = [p for p in (profile.get("city"), profile.get("state"), profile.get("country")) if p and p != "Unspecified"]
            loc_str = ", ".join(dict.fromkeys(loc_parts)) if loc_parts else "N/A"
            render_kpi_row(
                [
                    {
                        "label": f"Customer {profile['customer_id']}",
                        "value": seg_badge,
                        "subtext": f"Location: {loc_str} · Churn: {profile['churn_risk']}",
                    },
                    {
                        "label": "Completed Orders",
                        "value": f"{profile['completed_orders']:,}",
                        "subtext": f"AOV: {format_money(profile['avg_order_value'], decimals=2)}",
                    },
                    {
                        "label": "Observed Net Spend (Historical CLV)",
                        "value": format_money(profile["net_spend"], decimals=2),
                        "subtext": f"Historical CLV: {format_money(profile['estimated_clv'], decimals=0)}",
                    },
                    {
                        "label": "Estimated Future CLV (12M)",
                        "value": format_money(profile["estimated_future_clv"], decimals=0),
                        "subtext": (
                            f"Recency: {profile['recency_days']}d"
                            if profile["recency_days"] is not None
                            else "Recency: N/A"
                        )
                        + (
                            f" · Avg gap: {profile['avg_gap_days']}d"
                            if profile.get("avg_gap_days") is not None
                            else ""
                        ),
                    },
                ]
            )
            if rfm_info:
                r_sc = int(rfm_info.get("R_score", 0))
                f_sc = int(rfm_info.get("F_score", 0))
                m_sc = int(rfm_info.get("M_score", 0))
                b1, b2, b3 = st.columns(3)
                b1.progress(min(1.0, max(0.0, r_sc / 5.0)), text=f"Recency Score: {r_sc}/5")
                b2.progress(min(1.0, max(0.0, f_sc / 5.0)), text=f"Frequency Score: {f_sc}/5")
                b3.progress(min(1.0, max(0.0, m_sc / 5.0)), text=f"Monetary Score: {m_sc}/5")

            st.info(
                f"**Recommended Next Action:** {profile['recommended_action']}  "
                f"| **Top Category:** {profile.get('top_category') or 'N/A'}  "
                f"| **Preferred Payment:** {profile.get('preferred_payment_method') or 'N/A'}"
            )

            tab_orders, tab_products, tab_lines = st.tabs(
                ["Chronological Purchase Timeline", "Top Purchased Products", "Transaction Lines"]
            )
            with tab_orders:
                st.dataframe(profile["order_summary"], width="stretch", hide_index=True)
            with tab_products:
                if not profile["top_products"].empty:
                    st.dataframe(profile["top_products"], width="stretch", hide_index=True)
                else:
                    st.info("Map Product ID / SKU in Data Management to view per-product customer spend.")
            with tab_lines:
                st.dataframe(profile["transactions"], width="stretch", hide_index=True)

    # 2. Top Customers & Repeat Purchase Behavior
    st.markdown("---")
    n_top = st.slider("Top Customers to Display", 5, 50, 15, key="top_cust_slider")
    top_df, repeat_metrics, clv_df, cohorts_df, cohort_matrix = (
        _cached_customer_analytics(data, dataset_key, n_top)
    )

    st.subheader("Repeat Purchase & Inter-Purchase Cadence")
    avg_gap = repeat_metrics["avg_days_between_orders"]
    med_gap = repeat_metrics["median_days_between_orders"]
    render_kpi_row(
        [
            {
                "label": "Repeat Customer Rate",
                "value": f"{repeat_metrics['repeat_rate']:.1%}",
                "subtext": f"{repeat_metrics['repeat_buyers']:,} repeat vs {repeat_metrics['one_time_buyers']:,} one-time",
            },
            {
                "label": "Avg Days Between Orders",
                "value": f"{avg_gap:.1f} days" if avg_gap is not None else "N/A",
                "subtext": "Across repeat completed purchases",
            },
            {
                "label": "Median Inter-Order Gap",
                "value": f"{med_gap:.1f} days" if med_gap is not None else "N/A",
                "subtext": "Typical reorder cycle",
            },
        ]
    )

    col_top, col_freq = st.columns(2)
    with col_top:
        if not top_df.empty:
            st.plotly_chart(
                plot_top_customers(top_df.head(10), currency_symbol=cur),
                width="stretch",
            )
    with col_freq:
        if not repeat_metrics["order_count_distribution"].empty:
            st.plotly_chart(
                plot_order_count_distribution(repeat_metrics["order_count_distribution"]),
                width="stretch",
            )
    if not top_df.empty:
        lead_cust = top_df.iloc[0]
        render_chart_story(
            what_shows="Highlights your highest-spending individual customers alongside order-frequency distribution.",
            observation=f"Top account '{lead_cust.get('customer_id', '')}' generated {format_money(float(lead_cust.get('net_spend', 0.0)), decimals=0)}; overall repeat purchase rate is {repeat_metrics['repeat_rate']:.1%}.",
            why_matters="Understanding top-buyer spend vs one-time shoppers helps tailor VIP vs conversion campaigns.",
            action="Look up top accounts above to check recency and send personalized thank-you outreach.",
        )

    if not top_df.empty:
        st.subheader("Top Customers Ranking")
        st.dataframe(top_df, width="stretch", height=300, hide_index=True)
        dl1, dl2 = st.columns(2)
        dl1.download_button(
            "Download Top Customers (CSV)",
            data=ReportGenerator.to_csv_bytes(top_df),
            file_name="customer360_top_customers.csv",
            mime="text/csv",
        )
        dl2.download_button(
            "Download Top Customers (Excel)",
            data=ReportGenerator.to_excel_bytes(top_df, sheet_name="Top Customers"),
            file_name="customer360_top_customers.xlsx",
            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

    # 3. Historical vs Estimated Future CLV Table
    st.markdown("---")
    st.subheader("Customer Lifetime Value — Historical vs Estimated Future (12M)")
    st.caption(
        "Observed Net Spend & Historical CLV (dataset AOV × orders) are descriptive metrics. "
        "Estimated Future CLV (12M) applies annualized order pace × customer AOV × conservative recency retention weight."
    )
    if not clv_df.empty:
        st.dataframe(clv_df.head(100), width="stretch", height=280, hide_index=True)

    # 4. Cohort Retention Heatmap
    st.markdown("---")
    st.subheader("Monthly Customer Cohort Retention")
    if cohorts_df.empty or cohort_matrix.empty:
        st.info("Not enough completed purchases across months to build retention cohorts.")
    else:
        st.plotly_chart(plot_cohort_heatmap(cohort_matrix), width="stretch")
        m1_col = 1 if 1 in cohort_matrix.columns else None
        m1_avg = float(cohort_matrix[m1_col].dropna().mean()) if m1_col is not None else 0.0
        render_chart_story(
            what_shows="Groups customers by their first purchase month and tracks what % return in Month +1, +2, and beyond.",
            observation=f"Across {len(cohort_matrix)} monthly cohorts, Month +1 retention averages {m1_avg:.1f}%.",
            why_matters="Shows how quickly newly acquired shoppers drop off after their first order.",
            action="Send an onboarding offer within 30 days of first purchase to raise Month +1 retention.",
        )
