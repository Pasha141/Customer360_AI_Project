"""Module 1: Executive Dashboard — KPIs, Revenue/Sales/Regional intelligence, and AI Business Intelligence."""

from __future__ import annotations

import pandas as pd
import streamlit as st

from components.cards import (
    render_action_center,
    render_chart_story,
    render_empty_state,
    render_executive_story_banner,
    render_glossary_section,
    render_insight_cards,
    render_kpi_row,
)
from components.charts import (
    plot_country_revenue,
    plot_daily_revenue,
    plot_frequency_distribution,
    plot_monthly_revenue,
    plot_pareto_curve,
    plot_recency_distribution,
    plot_segment_distribution_pie,
    plot_segment_revenue_bar,
    plot_top_products,
)
from components.layout import (
    format_money,
    get_display_dataframe,
    get_workspace_store,
    render_page_header,
    require_currency_selection,
)
from config.settings import SUPPORTED_CURRENCIES
from core.ai_bi import AIBusinessIntelligence, build_sanitized_analytics_context
from core.customer_analytics import CustomerAnalytics
from core.insights import InsightsEngine
from core.report_generator import ReportGenerator
from core.sales_analytics import SalesAnalytics
from core.segmentation import CustomerSegmentation
from database.operations import DatabaseOperations


@st.cache_data(show_spinner=False)
def _cached_dashboard_metrics(
    data: pd.DataFrame,
    dataset_key: str,
) -> tuple[
    dict,
    pd.DataFrame,
    pd.DataFrame,
    pd.DataFrame,
    dict,
    pd.DataFrame,
    pd.DataFrame,
    pd.DataFrame,
    pd.DataFrame,
    pd.DataFrame,
    pd.DataFrame,
    bool,
    str,
]:
    del dataset_key
    kpis = CustomerAnalytics.get_overview_kpis(data)
    daily = SalesAnalytics.daily_revenue_trend(data)
    monthly = SalesAnalytics.monthly_revenue_trend(data)
    pareto_df, pareto_summary = SalesAnalytics.pareto_revenue_analysis(data)
    countries = SalesAnalytics.country_performance(data)
    products = SalesAnalytics.product_performance(data, top_n=15)
    categories = SalesAnalytics.category_performance(data)
    payments = SalesAnalytics.payment_method_performance(data)
    state_df, city_df, india_ok, india_reason = SalesAnalytics.indian_geo_performance(data)
    return (
        kpis,
        daily,
        monthly,
        pareto_df,
        pareto_summary,
        countries,
        products,
        categories,
        payments,
        state_df,
        city_df,
        india_ok,
        india_reason,
    )


def render(db_ops: DatabaseOperations) -> None:
    """Render the Executive Dashboard page with integrated Sales Analytics and AI Business Intelligence."""
    render_page_header(
        "Executive Dashboard",
        "Plain-English business overview, period growth comparison, Action Center, regional breakdown, and AI Business Intelligence.",
    )

    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        render_empty_state(
            "No Cleaned Dataset Loaded",
            "Go to Data Management in the sidebar to load the Synthetic Indian Retail Demo "
            "or upload a CSV/Excel file for temporary in-session analysis.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    raw_clean_data: pd.DataFrame = st.session_state.cleaned_data
    active_code = str(st.session_state.get("active_currency_code") or "INR")
    custom_fx = st.session_state.get("custom_fx_rates") or {}

    fx_c1, fx_c2 = st.columns([3, 1])
    with fx_c2:
        disp_options = list(SUPPORTED_CURRENCIES.keys())
        if active_code not in disp_options:
            disp_options.append(active_code)
        selected_disp = st.selectbox(
            "Display Currency",
            disp_options,
            index=disp_options.index(active_code),
            format_func=lambda k: (
                f"{k} ({SUPPORTED_CURRENCIES[k]['symbol'].strip()})"
                if k in SUPPORTED_CURRENCIES
                else k
            ),
            key="exec_dash_display_currency",
        )
        if selected_disp != active_code:
            if (
                not st.session_state.get("source_currency_code")
                and st.session_state.get("currency_status") == "detected_single"
            ):
                st.session_state.source_currency_code = active_code
            st.session_state.active_currency_code = selected_disp
            st.session_state.active_currency_symbol = SUPPORTED_CURRENCIES.get(
                selected_disp, {}
            ).get("symbol", f"{selected_disp} ")
            st.session_state.currency_status = "user_selected"
            ds_id = st.session_state.get("upload_fingerprint")
            workspace = get_workspace_store()
            if ds_id and workspace.dataset_exists(str(ds_id)):
                workspace.update_dataset_metadata(
                    str(ds_id),
                    currency_code=selected_disp,
                    currency_symbol=st.session_state.active_currency_symbol,
                    currency_status="user_selected",
                )
            st.rerun()

    display_data, fx_prov = get_display_dataframe(raw_clean_data)
    data = display_data if display_data is not None else raw_clean_data
    orig_label = ", ".join(fx_prov.get("original_currencies") or []) or (
        st.session_state.get("source_currency_code") or "Unspecified"
    )
    fx_c1.info(
        f"**Original Currency:** {orig_label} · **Display Currency:** {active_code} · {fx_prov.get('note', '')}"
    )

    dataset_key = f"{st.session_state.upload_fingerprint or len(data)}:{active_code}:{len(custom_fx)}"
    (
        kpis,
        daily_df,
        monthly_df,
        pareto_df,
        pareto_summary,
        country_df,
        products_df,
        category_df,
        payment_df,
        state_df,
        city_df,
        india_ok,
        india_reason,
    ) = _cached_dashboard_metrics(data, dataset_key)

    segmented_df = st.session_state.segmented_data
    rfm_df = st.session_state.rfm_results
    segment_summary = (
        CustomerSegmentation.summarize_segments(segmented_df)
        if segmented_df is not None and not segmented_df.empty
        else None
    )

    period_cmp = InsightsEngine.build_period_comparison(monthly_df)
    exec_story = InsightsEngine.build_executive_story(
        kpis=kpis,
        period_comparison=period_cmp,
        segment_summary=segment_summary,
        products_df=products_df,
        country_summary=country_df,
        currency=cur,
    )
    action_signals = InsightsEngine.build_action_center_signals(
        kpis=kpis,
        period_comparison=period_cmp,
        segment_summary=segment_summary,
        products_df=products_df,
        pareto_summary=pareto_summary,
        country_summary=country_df,
        state_summary=state_df if india_ok else None,
        currency=cur,
    )

    at_risk_count = 0
    if segmented_df is not None and "segment" in segmented_df.columns:
        at_risk_count = int(
            segmented_df["segment"].isin(["at_risk", "cannot_lose_them"]).sum()
        )

    rev_delta = period_cmp.get("revenue_delta_pct")
    ord_delta = period_cmp.get("orders_delta_pct")
    cust_delta = period_cmp.get("customers_delta_pct")

    render_executive_story_banner(exec_story)

    pdf_col1, pdf_col2 = st.columns([3, 1])
    pdf_col1.caption("Export a boardroom-ready PDF summarizing KPIs, currency provenance, 9-area AI findings, segments, and recommended actions.")
    try:
        exec_pdf_bytes = ReportGenerator.export_executive_summary_pdf(
            filtered_df=data,
            segmented_df=segmented_df,
            source_name=str(st.session_state.source_name or "Active Dataset"),
            currency_code=active_code,
            currency_symbol=cur,
            fx_note=str(fx_prov.get("note") or ""),
            predictive_result=st.session_state.get("predictive_result"),
        )
        if pdf_col2.download_button(
            "Export Executive Summary (PDF)",
            data=exec_pdf_bytes,
            file_name="customer360_executive_summary.pdf",
            mime="application/pdf",
            key="dash_export_exec_pdf_btn",
        ):
            ds_id = st.session_state.get("upload_fingerprint")
            workspace = get_workspace_store()
            workspace.create_report_history(
                "Executive Summary Report",
                "pdf",
                int(kpis.get("completed_order_customers", 0)),
                str(ds_id) if ds_id and workspace.dataset_exists(str(ds_id)) else None,
            )
    except ValueError:
        pass

    render_kpi_row(
        [
            {
                "label": "Total Net Revenue",
                "value": format_money(kpis["total_net_revenue"], decimals=0),
                "subtext": f"Gross sales: {format_money(kpis['gross_sales_revenue'], decimals=0)}",
                "badge": (
                    f"{rev_delta:+.1f}% vs {period_cmp['previous_label']}"
                    if rev_delta is not None
                    else (st.session_state.get("active_currency_code") or "Net")
                ),
            },
            {
                "label": "Completed Orders",
                "value": f"{kpis['total_completed_orders']:,}",
                "subtext": f"Avg Order Value: {format_money(kpis['aov'], decimals=2)}",
                "badge": (
                    f"{ord_delta:+.1f}% orders"
                    if ord_delta is not None
                    else "Orders"
                ),
            },
            {
                "label": "Purchasing Customers",
                "value": f"{kpis['completed_order_customers']:,}",
                "subtext": (
                    f"{kpis['return_only_customers']:,} return-only accounts"
                    if kpis["return_only_customers"] > 0
                    else "All accounts have completed orders"
                ),
                "badge": f"{cust_delta:+.1f}% active" if cust_delta is not None else "Active",
            },
            {
                "label": "Repeat Customer Rate",
                "value": f"{kpis['repeat_customer_rate']:.1%}",
                "subtext": f"Avg spend: {format_money(kpis['avg_customer_spend'], decimals=0)}/customer",
                "badge": "Retention",
            },
        ]
    )

    render_kpi_row(
        [
            {
                "label": "At-Risk & Cannot-Lose",
                "value": f"{at_risk_count:,}" if segmented_df is not None else "Pending",
                "subtext": (
                    "Priority win-back segments"
                    if segmented_df is not None
                    else "Run RFM Analytics to calculate"
                ),
            },
            {
                "label": "Returns & Refunds",
                "value": format_money(kpis["refund_amount"], decimals=0),
                "subtext": "Negative-quantity adjustments",
            },
            {
                "label": "Top 20% Revenue Share",
                "value": f"{pareto_summary.get('top_20_pct_revenue_share', 0.0):.1f}%",
                "subtext": "Pareto customer concentration",
            },
            {
                "label": "Total Accounts in Data",
                "value": f"{kpis['total_customers']:,}",
                "subtext": "Includes return-only accounts",
            },
        ]
    )

    with st.expander("Guided Dashboard Tour & Plain-English Business Glossary"):
        st.caption(
            "Start on Executive Dashboard for the business story, open RFM Analytics to score buyers, "
            "explore Customer Segmentation & Customer 360° for individuals, and test offers in Retention & Marketing."
        )
        render_glossary_section()

    tab_exec, tab_sales, tab_ai = st.tabs(
        ["Executive Overview & Action Center", "Sales, Products & India Geo Drilldown", "AI Business Intelligence"]
    )

    with tab_exec:
        if action_signals:
            st.subheader("Business Action Center — Key Signals & Next Steps")
            render_action_center(action_signals)

        insights = InsightsEngine.generate_executive_insights(
            kpis=kpis,
            segment_summary=segment_summary,
            monthly_trend=monthly_df,
            pareto_summary=pareto_summary,
            country_summary=country_df,
            currency=cur,
        )
        if insights:
            st.subheader("Automated Executive Insights")
            render_insight_cards(insights)

        st.markdown("---")
        st.subheader("Revenue & Customer Acquisition Trends")
        col_daily, col_monthly = st.columns(2)
        with col_daily:
            st.plotly_chart(plot_daily_revenue(daily_df, currency_symbol=cur), width="stretch")
        with col_monthly:
            st.plotly_chart(plot_monthly_revenue(monthly_df, currency_symbol=cur), width="stretch")

        if not monthly_df.empty:
            peak_m = monthly_df.sort_values("net_revenue", ascending=False).iloc[0]
            latest_m = monthly_df.iloc[-1]
            render_chart_story(
                what_shows="Tracks net monthly sales revenue across the active dataset timeline.",
                observation=f"Peak revenue reached {format_money(float(peak_m['net_revenue']), decimals=0)} in {peak_m['month']}; latest month ({latest_m['month']}) closed at {format_money(float(latest_m['net_revenue']), decimals=0)}.",
                why_matters="Shows whether overall demand is growing steadily or slowing down.",
                action="Plan inventory and retention campaigns ahead of seasonal dips visible on this trend.",
            )

        if rfm_df is not None and not rfm_df.empty:
            st.subheader("RFM Behavioral Distributions")
            col_r, col_f = st.columns(2)
            with col_r:
                st.plotly_chart(plot_recency_distribution(rfm_df), width="stretch")
            with col_f:
                st.plotly_chart(plot_frequency_distribution(rfm_df), width="stretch")
            render_chart_story(
                what_shows="Distributes buyers by days since last purchase (Recency) and completed order count (Frequency).",
                observation=f"Average customer last ordered {rfm_df['recency'].mean():.1f} days ago and averages {rfm_df['frequency'].mean():.2f} completed orders.",
                why_matters="Long recency gaps highlight silent churn before revenue visibly drops.",
                action="Send timely reorder nudges once customers pass the typical repeat-purchase window.",
            )

        if segment_summary is not None and not segment_summary.empty:
            st.subheader("Segment Overview")
            col_pie, col_bar = st.columns(2)
            with col_pie:
                st.plotly_chart(plot_segment_distribution_pie(segment_summary), width="stretch")
            with col_bar:
                st.plotly_chart(
                    plot_segment_revenue_bar(segment_summary, currency_symbol=cur),
                    width="stretch",
                )
            top_seg = segment_summary.sort_values("Revenue Contribution", ascending=False).iloc[0]
            render_chart_story(
                what_shows="Compares customer population share vs total revenue contribution across all 11 lifecycle segments.",
                observation=f"{top_seg['Segment']} ({top_seg['Customer Share (%)']:.1f}% of buyers) drives {top_seg['Revenue Share (%)']:.1f}% of RFM net revenue.",
                why_matters="Customer count alone hides where profits come from — small VIP groups often anchor revenue.",
                action="Protect top revenue segments with perks while reactivating At Risk & Cannot Lose Them.",
            )
        else:
            st.info(
                "Open **RFM Analytics** in the sidebar to score customers across all 11 segments."
            )

    with tab_sales:
        st.subheader("Product, Category, Payment & Regional Breakdown")
        if not pareto_df.empty:
            st.plotly_chart(plot_pareto_curve(pareto_df), width="stretch")
            render_chart_story(
                what_shows="Shows cumulative revenue contributed when ranking customers from highest spender to lowest.",
                observation=f"Top 20% of customers generate {pareto_summary.get('top_20_pct_revenue_share', 0.0):.1f}% of net revenue ({pareto_summary.get('customers_for_80_pct', 0):,} customers reach 80%).",
                why_matters="Heavy revenue concentration means losing top buyers quickly impacts total sales.",
                action="Assign VIP retention perks to top-decile accounts and cultivate Potential Loyalists.",
            )

        if not products_df.empty:
            st.plotly_chart(
                plot_top_products(products_df.head(12), currency_symbol=cur),
                width="stretch",
            )
            top_p = products_df.iloc[0]
            render_chart_story(
                what_shows="Ranks highest-earning products after deducting returns.",
                observation=f"Top SKU '{top_p.get('description') or top_p.get('product_code')}' delivered {format_money(float(top_p['net_revenue']), decimals=0)} across {int(top_p['net_units']):,} net units.",
                why_matters="Hero products attract repeat baskets and anchor promotional bundles.",
                action="Pair hero SKUs with slower items to lift average order value.",
            )
            st.dataframe(products_df, width="stretch", height=280, hide_index=True)

        c_left, c_right = st.columns(2)
        with c_left:
            if not category_df.empty:
                st.markdown("**Category Performance**")
                st.dataframe(category_df, width="stretch", hide_index=True)
            else:
                st.caption("Map a Category column in Data Management to view category revenue.")
        with c_right:
            if not payment_df.empty:
                st.markdown("**Payment Method Mix**")
                st.dataframe(payment_df, width="stretch", hide_index=True)
            else:
                st.caption("Map a PaymentMethod column in Data Management to view tender shares.")

        st.markdown("---")
        st.subheader("India State & City Geographic Breakdown")
        if india_ok and not state_df.empty:
            top_st = state_df.iloc[0]
            st.caption(
                f"Active dataset spans {len(state_df)} Indian states/regions. "
                f"Leading state: **{top_st['state']}** ({format_money(float(top_st['net_revenue']), decimals=0)}, {top_st['revenue_share_pct']:.1f}% share)."
            )
            g1, g2 = st.columns(2)
            with g1:
                st.markdown("**State-Wise Revenue & Customers**")
                st.dataframe(state_df, width="stretch", hide_index=True)
            with g2:
                if not city_df.empty:
                    st.markdown("**City-Wise Customer Footprint**")
                    st.dataframe(city_df, width="stretch", hide_index=True)
                else:
                    st.info("No Indian city column mapped for city-level breakdown.")
        else:
            st.info(india_reason or "Indian geographic breakdown is unavailable for this dataset.")

        if not country_df.empty:
            st.subheader("Overall Location / Market Revenue")
            st.plotly_chart(
                plot_country_revenue(country_df, currency_symbol=cur),
                width="stretch",
            )
            st.dataframe(country_df, width="stretch", hide_index=True)

    with tab_ai:
        period_lbl = (
            f"{monthly_df['month'].iloc[0]} to {monthly_df['month'].iloc[-1]} ({len(monthly_df)} months)"
            if not monthly_df.empty
            else "Active Dataset Timeline"
        )
        ai_ctx = build_sanitized_analytics_context(
            source_name=str(st.session_state.source_name or "Active Dataset"),
            currency_code=st.session_state.get("active_currency_code"),
            currency_symbol=cur,
            kpis=kpis,
            segment_summary=segment_summary,
            monthly_trend=monthly_df,
            top_products=products_df,
            location_summary=country_df,
            category_summary=category_df,
            predictive_summary=st.session_state.get("predictive_result"),
            pareto_summary=pareto_summary,
            period_comparison=period_cmp,
            state_summary=state_df if india_ok else None,
            data_period=period_lbl,
            active_filters={"location": "All Locations", "currency": active_code},
        )

        st.subheader("AI Business Analyst — 9 Strategic Areas")
        st.caption(
            f"Data Period: **{period_lbl}** · Display Currency: **{active_code}** · "
            "Verified Data Facts are separated cleanly from AI Interpretation and Recommended Actions."
        )
        findings = AIBusinessIntelligence.generate_nine_area_findings(
            ai_ctx,
            currency_code=st.session_state.get("active_currency_code"),
            currency_symbol=cur,
        )
        for idx in range(0, len(findings), 2):
            cols = st.columns(2)
            for col_idx, finding in enumerate(findings[idx : idx + 2]):
                with cols[col_idx]:
                    with st.container(border=True):
                        st.markdown(f"**{finding['area_title']}**")
                        st.markdown(f"*1. What happened:* {finding['what_happened']}")
                        st.markdown("*2. Verified Data Facts:*")
                        for fact in finding["verified_data_facts"]:
                            st.markdown(f"- {fact}")
                        st.markdown(f"*3. AI Interpretation:* {finding['ai_interpretation']}")
                        st.markdown(
                            f"*4. Affected Entities:* {' · '.join(finding['affected_entities'])}"
                        )
                        st.markdown("*5. Recommended Next Actions:*")
                        for act in finding["recommended_actions"]:
                            st.markdown(f"- {act}")

        st.markdown("---")
        st.subheader("Ask Your Business AI (Multi-Turn Assistant)")
        st.caption(
            "Analyzes aggregated, non-PII dataset metrics via Gemini API when GEMINI_API_KEY is configured, "
            "or produces a deterministic narrative grounded in the active dataset."
        )
        if "ai_bi_chat_history" not in st.session_state:
            st.session_state.ai_bi_chat_history = []

        preset_q = st.selectbox(
            "Quick Executive Prompts",
            [
                "Summarize overall revenue health, top segments, and urgent retention priorities.",
                "Why did revenue shift across recent months and which regions/products lead?",
                "Which customer segments offer the best retention ROI opportunity?",
            ],
            key="ai_bi_preset",
        )
        custom_q = st.text_input(
            "Ask a follow-up or custom question about the active dataset",
            value=preset_q,
            key="ai_bi_question_input",
        ).strip()

        btn_c1, btn_c2 = st.columns([3, 1])
        if btn_c1.button("Send Question to Business AI", type="primary", key="ai_bi_ask_btn"):
            q_text = custom_q or preset_q
            history = list(st.session_state.ai_bi_chat_history)
            resp = AIBusinessIntelligence.ask(
                question=q_text,
                context=ai_ctx,
                currency_code=st.session_state.get("active_currency_code"),
                currency_symbol=cur,
                history=history,
            )
            history.append({"role": "user", "content": q_text})
            history.append({"role": "assistant", "content": resp["answer"], "notice": resp["notice"]})
            st.session_state.ai_bi_chat_history = history[-10:]
            st.session_state.ai_bi_last_response = resp
        if btn_c2.button("Clear Chat", key="ai_bi_clear_btn"):
            st.session_state.ai_bi_chat_history = []
            st.session_state.ai_bi_last_response = None
            st.rerun()

        chat_history = st.session_state.get("ai_bi_chat_history") or []
        for turn in chat_history:
            if turn.get("role") == "user":
                st.markdown(f"**You:** {turn.get('content', '')}")
            else:
                if turn.get("notice"):
                    st.caption(turn["notice"])
                st.markdown(turn.get("content", ""))
