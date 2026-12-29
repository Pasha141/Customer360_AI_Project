"""Page 4: Customer Segmentation — 10 priority-ordered segments, matrix & filtered customer explorer."""

from __future__ import annotations

import html

import pandas as pd
import streamlit as st

from components.cards import render_chart_story, render_empty_state, render_kpi_row
from components.charts import (
    plot_segment_distribution_pie,
    plot_segment_matrix,
    plot_segment_revenue_bar,
    plot_segment_rfm_profile,
)
from components.layout import format_money, render_page_header, require_currency_selection
from config.settings import SEGMENT_BY_KEY
from core.report_generator import ReportGenerator
from core.segmentation import CustomerSegmentation
from database.operations import DatabaseOperations


def render(db_ops: DatabaseOperations) -> None:
    """Render the Customer Segmentation page."""
    render_page_header(
        "Customer Segmentation",
        "Visual 11-segment RFM breakdown with plain-English business meanings, retention priorities, and marketing actions.",
    )

    segmented_df: pd.DataFrame | None = st.session_state.segmented_data
    if segmented_df is None or segmented_df.empty:
        render_empty_state(
            "RFM Segmentation Not Yet Calculated",
            "Run the RFM Analytics Engine first to assign each customer to one of the 11 transparent RFM segments.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    summary = CustomerSegmentation.summarize_segments(segmented_df)
    total_customers = int(len(segmented_df))
    reconciled_count = int(summary["Customers"].sum())
    if reconciled_count != total_customers:
        st.error(
            f"Reconciliation error: {reconciled_count} segmented vs {total_customers} RFM rows."
        )
        return

    top_seg = summary.sort_values("Revenue Contribution", ascending=False).iloc[0]
    champions_row = summary.loc[summary["segment_key"] == "champions"].iloc[0]
    risk_rows = summary.loc[summary["segment_key"].isin(["at_risk", "cannot_lose_them"])]
    render_kpi_row(
        [
            {
                "label": "Segmented Customers",
                "value": f"{reconciled_count:,}",
                "subtext": f"Share sum: {summary['Customer Share (%)'].sum():.1f}% across 11 segments",
            },
            {
                "label": "Champions",
                "value": f"{int(champions_row['Customers']):,}",
                "subtext": f"{format_money(float(champions_row['Revenue Contribution']), decimals=0)} revenue",
            },
            {
                "label": "Highest-Revenue Segment",
                "value": str(top_seg["Segment"]),
                "subtext": f"{top_seg['Revenue Share (%)']:.1f}% of net RFM revenue",
            },
            {
                "label": "At-Risk + Cannot-Lose",
                "value": f"{int(risk_rows['Customers'].sum()):,}",
                "subtext": f"{format_money(float(risk_rows['Revenue Contribution'].sum()), decimals=0)} exposed spend",
            },
        ]
    )

    st.subheader("Visual Customer Segment Cards")
    priority_labels = {
        "champions": "Critical",
        "loyal_customers": "High",
        "cannot_lose_them": "Critical",
        "at_risk": "High",
        "potential_loyalists": "Growth",
        "new_customers": "Growth",
        "promising_customers": "Growth",
        "about_to_sleep": "Nurture",
        "customers_needing_attention": "Nurture",
        "hibernating": "Monitor",
        "lost_customers": "Monitor",
    }
    card_cols = st.columns(3)
    for idx, (_, seg_row) in enumerate(summary.iterrows()):
        s_key = str(seg_row["segment_key"])
        meta = SEGMENT_BY_KEY.get(s_key, {})
        priority_tag = priority_labels.get(s_key, "Monitor")
        meaning = str(meta.get("business_meaning") or meta.get("description") or "")
        action = str(meta.get("recommended_actions") or seg_row.get("Recommended Action", ""))
        with card_cols[idx % 3]:
            st.markdown(
                "<div style='background:#F8F4E9;border:1px solid #D5C8AF;border-radius:10px;"
                "padding:12px 14px;margin-bottom:10px;font-size:0.82rem;'>"
                "<div style='display:flex;justify-content:space-between;align-items:center;'>"
                f"<strong style='font-size:0.95rem;color:#343126;'>{html.escape(str(seg_row['Segment']))}</strong>"
                f"<span style='font-size:0.72rem;font-weight:700;color:#76543B;'>Priority: {html.escape(priority_tag)}</span>"
                "</div>"
                f"<div style='color:#827968;margin:4px 0 8px 0;'>{html.escape(meaning)}</div>"
                "<div style='display:grid;grid-template-columns:repeat(3,1fr);gap:6px;background:#E9DFC9;padding:6px 8px;border-radius:6px;margin-bottom:6px;'>"
                f"<div><span style='color:#827968;font-size:0.72rem;'>Customers</span><br><strong>{int(seg_row['Customers']):,} ({seg_row['Customer Share (%)']:.1f}%)</strong></div>"
                f"<div><span style='color:#827968;font-size:0.72rem;'>Revenue</span><br><strong>{html.escape(format_money(float(seg_row['Revenue Contribution']), decimals=0))} ({seg_row['Revenue Share (%)']:.1f}%)</strong></div>"
                f"<div><span style='color:#827968;font-size:0.72rem;'>Avg Spend</span><br><strong>{html.escape(format_money(float(seg_row['Avg Monetary']), decimals=0))}</strong></div>"
                "</div>"
                f"<div style='color:#343126;'><strong>Action:</strong> {html.escape(action)}</div>"
                "</div>",
                unsafe_allow_html=True,
            )

    st.subheader("11-Segment Performance & Playbook Table")
    display_summary = summary.drop(columns=["priority", "segment_key"])
    st.dataframe(display_summary, width="stretch", hide_index=True)

    c1, c2 = st.columns(2)
    with c1:
        st.plotly_chart(plot_segment_distribution_pie(summary), width="stretch")
    with c2:
        st.plotly_chart(
            plot_segment_revenue_bar(summary, currency_symbol=cur), width="stretch"
        )
    render_chart_story(
        what_shows="Compares how many shoppers belong to each segment against how much total revenue each segment earns.",
        observation=f"{top_seg['Segment']} accounts for {top_seg['Revenue Share (%)']:.1f}% of revenue, while {int(risk_rows['Customers'].sum()):,} customers sit in At Risk & Cannot Lose Them.",
        why_matters="Highlights the revenue imbalance between core loyalists and fading repeat buyers.",
        action="Select a segment below to inspect individual customer IDs and export targeted outreach lists.",
    )

    c3, c4 = st.columns(2)
    with c3:
        st.plotly_chart(plot_segment_rfm_profile(summary), width="stretch")
    with c4:
        st.plotly_chart(plot_segment_matrix(segmented_df), width="stretch")

    st.markdown("---")
    st.subheader("Customer Segment Explorer & Filtering")
    seg_options = ["All Segments"] + summary["Segment"].tolist()
    f1, f2, f3, f4 = st.columns(4)
    selected_seg = f1.selectbox("Segment", seg_options, key="seg_filter_name")
    r_range = f2.slider("R Score Range", 1, 5, (1, 5), key="seg_filter_r")
    f_range = f3.slider("F Score Range", 1, 5, (1, 5), key="seg_filter_f")
    m_range = f4.slider("M Score Range", 1, 5, (1, 5), key="seg_filter_m")

    search_id = st.text_input(
        "Filter by Customer ID (contains)",
        placeholder="Type full or partial customer ID...",
        key="seg_filter_search",
    ).strip()

    filtered = segmented_df.copy()
    if selected_seg != "All Segments":
        filtered = filtered.loc[filtered["segment_label"] == selected_seg]
    filtered = filtered.loc[
        filtered["R_score"].between(r_range[0], r_range[1])
        & filtered["F_score"].between(f_range[0], f_range[1])
        & filtered["M_score"].between(m_range[0], m_range[1])
    ]
    if search_id:
        filtered = filtered.loc[
            filtered["customer_id"].astype(str).str.contains(search_id, case=False, na=False)
        ]

    export_table = ReportGenerator.build_rfm_report_table(
        filtered, currency_symbol=cur
    )
    st.caption(f"Showing {len(export_table):,} matching customers.")
    st.dataframe(export_table, width="stretch", height=380, hide_index=True)

    dl1, dl2 = st.columns(2)
    dl1.download_button(
        "Download Filtered Segments (CSV)",
        data=ReportGenerator.to_csv_bytes(export_table),
        file_name="customer360_segments.csv",
        mime="text/csv",
    )
    dl2.download_button(
        "Download Filtered Segments (Excel)",
        data=ReportGenerator.to_excel_bytes(
            {
                "Segment Summary": display_summary,
                "Customer List": export_table,
            }
        ),
        file_name="customer360_segments.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
