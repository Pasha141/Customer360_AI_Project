"""Page 6: Sales & Revenue Analytics."""

from __future__ import annotations

import pandas as pd
import streamlit as st

from components.cards import render_chart_story, render_empty_state, render_kpi_row
from components.charts import (
    plot_country_revenue,
    plot_daily_revenue,
    plot_monthly_revenue,
    plot_pareto_curve,
    plot_top_products,
)
from components.layout import format_money, render_page_header, require_currency_selection
from core.customer_analytics import CustomerAnalytics
from core.sales_analytics import SalesAnalytics
from database.operations import DatabaseOperations


def render(db_ops: DatabaseOperations) -> None:
    """Render the Sales Analytics page."""
    render_page_header(
        "Sales & Revenue Analytics",
        "Analyze revenue trends, returns, Pareto concentration, product performance, and geographic locations.",
    )

    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        render_empty_state(
            "Dataset Required",
            "Upload and clean a transaction dataset on Data Management before viewing sales analytics.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    data: pd.DataFrame = st.session_state.cleaned_data
    tx_dates = pd.to_datetime(data["InvoiceDate"], errors="coerce")
    valid_dates = tx_dates.dropna()
    if valid_dates.empty:
        st.error("No valid InvoiceDate records exist in the cleaned dataset.")
        return

    min_d = valid_dates.min().date()
    max_d = valid_dates.max().date()

    f1, f2 = st.columns(2)
    date_range = f1.date_input(
        "Transaction Date Range",
        value=(min_d, max_d),
        min_value=min_d,
        max_value=max_d,
        key="sales_date_range",
    )

    filtered = data
    if isinstance(date_range, tuple) and len(date_range) == 2:
        start_d, end_d = date_range
        if start_d > end_d:
            st.error("Start date must be on or before end date.")
            return
        mask = (tx_dates.dt.date >= start_d) & (tx_dates.dt.date <= end_d)
        filtered = data.loc[mask]

    if "Country" in filtered.columns:
        locations = sorted(filtered["Country"].dropna().astype(str).unique())
        selected_location = f2.selectbox(
            "Location / Market",
            ["All Locations"] + locations,
            key="sales_country_filter",
        )
        if selected_location != "All Locations":
            filtered = filtered.loc[filtered["Country"].astype(str) == selected_location]

    if filtered.empty:
        st.info("No transactions match the active date and location filters.")
        return

    kpis = CustomerAnalytics.get_overview_kpis(filtered)
    render_kpi_row(
        [
            {
                "label": "Net Revenue",
                "value": f"{cur}{kpis['total_net_revenue']:,.2f}",
                "subtext": f"Gross sales: {cur}{kpis['gross_sales_revenue']:,.2f}",
            },
            {
                "label": "Completed Orders",
                "value": f"{kpis['total_completed_orders']:,}",
                "subtext": f"{kpis['completed_order_customers']:,} buying customers",
            },
            {
                "label": "Average Order Value",
                "value": f"{cur}{kpis['aov']:,.2f}",
                "subtext": f"Repeat rate: {kpis['repeat_customer_rate']:.1%}",
            },
            {
                "label": "Returns & Refunds",
                "value": f"{cur}{kpis['refund_amount']:,.2f}",
                "subtext": "Negative-quantity line items",
            },
        ]
    )

    daily_df = SalesAnalytics.daily_revenue_trend(filtered)
    monthly_df = SalesAnalytics.monthly_revenue_trend(filtered)
    yearly_df = SalesAnalytics.yearly_revenue_summary(filtered)

    st.markdown("---")
    st.subheader("Daily & Monthly Revenue Trends")
    c1, c2 = st.columns(2)
    with c1:
        st.plotly_chart(plot_daily_revenue(daily_df, currency_symbol=cur), width="stretch")
    with c2:
        st.plotly_chart(plot_monthly_revenue(monthly_df, currency_symbol=cur), width="stretch")

    if not monthly_df.empty:
        peak_m = monthly_df.sort_values("net_revenue", ascending=False).iloc[0]
        render_chart_story(
            what_shows="Shows daily and monthly net sales inside your selected date and location filter.",
            observation=f"Peak month is {peak_m['month']} at {format_money(float(peak_m['net_revenue']), decimals=0)}.",
            why_matters="Separates steady repeat demand from temporary promotional spikes.",
            action="Prepare inventory ahead of peak months and stimulate slow periods with bundles.",
        )

    col_mom, col_yr = st.columns([2, 1])
    with col_mom:
        st.subheader("Monthly Revenue & MoM Growth (%)")
        st.dataframe(monthly_df, width="stretch", height=260, hide_index=True)
    with col_yr:
        st.subheader("Yearly Summary")
        st.dataframe(yearly_df, width="stretch", height=260, hide_index=True)

    # Pareto 80/20 Concentration
    st.markdown("---")
    pareto_df, pareto_summary = SalesAnalytics.pareto_revenue_analysis(filtered)
    if not pareto_df.empty:
        st.subheader("Revenue Concentration (80/20 Pareto Analysis)")
        st.caption(
            f"Top 20% of customers account for **{pareto_summary['top_20_pct_revenue_share']:.1f}%** "
            f"of net revenue; **{pareto_summary['customers_for_80_pct']:,}** customers "
            f"({pareto_summary['customers_for_80_pct_share']:.1f}%) generate 80% of net revenue."
        )
        st.plotly_chart(plot_pareto_curve(pareto_df), width="stretch")
        render_chart_story(
            what_shows="Measures cumulative revenue contributed when ranking customers from top spenders downward.",
            observation=f"Top 20% of buyers generate {pareto_summary['top_20_pct_revenue_share']:.1f}% of net sales.",
            why_matters="High concentration signals heavy dependence on top-decile VIPs.",
            action="Protect VIP buyers with priority service while growing mid-tier repeat baskets.",
        )

    # Product Performance
    st.markdown("---")
    st.subheader("Product Performance & Return Rates")
    top_n_products = st.slider("Top Products to Analyze", 5, 30, 15, key="sales_top_products")
    products_df = SalesAnalytics.product_performance(filtered, top_n=top_n_products)
    if not products_df.empty:
        st.plotly_chart(
            plot_top_products(products_df.head(12), currency_symbol=cur),
            width="stretch",
        )
        top_p = products_df.iloc[0]
        render_chart_story(
            what_shows="Ranks your top products by net revenue after accounting for returns.",
            observation=f"'{top_p.get('description') or top_p.get('product_code')}' leads with {format_money(float(top_p['net_revenue']), decimals=0)}.",
            why_matters="High-return products erode margin even when gross sales look strong.",
            action="Feature top net earners in campaigns and review quality on high-return SKUs.",
        )
        st.dataframe(products_df, width="stretch", height=320, hide_index=True)
    else:
        st.info("Map Product ID / SKU in Data Management to enable SKU-level product analytics.")

    # Geographic / Location Performance
    country_df = SalesAnalytics.country_performance(filtered)
    if not country_df.empty:
        st.markdown("---")
        st.subheader("Geographic Market / Location Breakdown")
        st.plotly_chart(
            plot_country_revenue(country_df, currency_symbol=cur),
            width="stretch",
        )
        st.dataframe(country_df, width="stretch", height=300, hide_index=True)
