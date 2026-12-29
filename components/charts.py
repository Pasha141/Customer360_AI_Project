"""Unified Olive Vintage Plotly visualization helpers with dynamic currency labels."""

from __future__ import annotations

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go

from config.theme import CHART_PALETTE, COLORS, SEGMENT_COLOR_MAP, TYPOGRAPHY


def _cur_suffix(currency_symbol: str) -> str:
    cleaned = str(currency_symbol or "").strip()
    return f" ({cleaned})" if cleaned else ""


def apply_olive_vintage_theme(
    fig: go.Figure,
    title: str = "",
    height: int = 380,
) -> go.Figure:
    """Apply consistent Olive Vintage colors, fonts, and clean gridlines to a Plotly figure."""
    fig.update_layout(
        title={
            "text": title,
            "font": {
                "family": TYPOGRAPHY["heading_font"],
                "size": 17,
                "color": COLORS["text"],
            },
            "x": 0.01,
        }
        if title
        else None,
        paper_bgcolor=COLORS["cards"],
        plot_bgcolor=COLORS["cards"],
        font={
            "family": TYPOGRAPHY["body_font"],
            "color": COLORS["text"],
            "size": 12,
        },
        height=height,
        margin={"l": 45, "r": 20, "t": 50 if title else 25, "b": 45},
        colorway=CHART_PALETTE,
        legend={
            "bgcolor": "rgba(248, 244, 233, 0.8)",
            "bordercolor": COLORS["borders"],
            "borderwidth": 1,
        },
    )
    fig.update_xaxes(
        gridcolor=COLORS["borders"],
        zerolinecolor=COLORS["borders"],
        linecolor=COLORS["borders"],
    )
    fig.update_yaxes(
        gridcolor=COLORS["borders"],
        zerolinecolor=COLORS["borders"],
        linecolor=COLORS["borders"],
    )
    return fig


def plot_daily_revenue(daily_df: pd.DataFrame, currency_symbol: str = "") -> go.Figure:
    fig = px.line(
        daily_df,
        x="date",
        y="net_revenue",
        labels={"date": "Date", "net_revenue": f"Net Revenue{_cur_suffix(currency_symbol)}"},
    )
    fig.update_traces(line={"color": COLORS["walnut"], "width": 2.2})
    return apply_olive_vintage_theme(fig, title="Daily Net Revenue Trend")


def plot_monthly_revenue(monthly_df: pd.DataFrame, currency_symbol: str = "") -> go.Figure:
    fig = px.bar(
        monthly_df,
        x="month",
        y="net_revenue",
        labels={"month": "Month", "net_revenue": f"Net Revenue{_cur_suffix(currency_symbol)}"},
    )
    fig.update_traces(marker_color=COLORS["accent"])
    return apply_olive_vintage_theme(fig, title="Monthly Net Revenue")


def plot_rfm_score_histogram(rfm_df: pd.DataFrame) -> go.Figure:
    counts = (
        rfm_df["RFM_Score"]
        .value_counts()
        .sort_index()
        .rename_axis("RFM_Score")
        .reset_index(name="customers")
    )
    fig = px.bar(
        counts,
        x="RFM_Score",
        y="customers",
        labels={"RFM_Score": "Combined RFM Score (3–15)", "customers": "Customers"},
    )
    fig.update_traces(marker_color=COLORS["primary"])
    fig.update_xaxes(dtick=1)
    return apply_olive_vintage_theme(fig, title="Combined RFM Score Distribution")


def plot_recency_distribution(rfm_df: pd.DataFrame) -> go.Figure:
    fig = px.histogram(
        rfm_df,
        x="recency",
        nbins=30,
        labels={"recency": "Recency (Days Since Last Purchase)"},
    )
    fig.update_traces(marker_color=COLORS["accent"])
    return apply_olive_vintage_theme(fig, title="Customer Recency Distribution")


def plot_frequency_distribution(rfm_df: pd.DataFrame) -> go.Figure:
    capped = rfm_df.copy()
    capped["frequency_capped"] = capped["frequency"].clip(upper=20)
    fig = px.histogram(
        capped,
        x="frequency_capped",
        nbins=20,
        labels={"frequency_capped": "Completed Orders (Capped at 20+)"},
    )
    fig.update_traces(marker_color=COLORS["primary"])
    return apply_olive_vintage_theme(fig, title="Purchase Frequency Distribution")


def plot_segment_distribution_pie(summary_df: pd.DataFrame) -> go.Figure:
    active = summary_df.loc[summary_df["Customers"] > 0].copy()
    color_map = {
        row["Segment"]: SEGMENT_COLOR_MAP.get(row["segment_key"], COLORS["primary"])
        for _, row in active.iterrows()
    }
    fig = px.pie(
        active,
        values="Customers",
        names="Segment",
        hole=0.45,
        color="Segment",
        color_discrete_map=color_map,
    )
    fig.update_traces(textposition="inside", textinfo="percent+label")
    return apply_olive_vintage_theme(fig, title="Customer Share by Segment", height=410)


def plot_segment_revenue_bar(
    summary_df: pd.DataFrame,
    currency_symbol: str = "",
) -> go.Figure:
    active = (
        summary_df.loc[summary_df["Customers"] > 0]
        .sort_values("Revenue Contribution", ascending=True)
        .copy()
    )
    fig = px.bar(
        active,
        x="Revenue Contribution",
        y="Segment",
        orientation="h",
        labels={
            "Revenue Contribution": f"Net Revenue{_cur_suffix(currency_symbol)}",
            "Segment": "",
        },
    )
    fig.update_traces(marker_color=COLORS["primary"])
    return apply_olive_vintage_theme(fig, title="Net Revenue Contribution by Segment", height=410)


def plot_segment_rfm_profile(summary_df: pd.DataFrame) -> go.Figure:
    """Compare normalized 1-5 R, F, and M scores cleanly on a unified 0-5 scale."""
    active = summary_df.loc[summary_df["Customers"] > 0].copy()
    fig = px.bar(
        active,
        x="Segment",
        y=["Avg R Score", "Avg F Score", "Avg M Score"],
        barmode="group",
        labels={"value": "Mean Score (1–5 Scale)", "variable": "RFM Dimension"},
        color_discrete_map={
            "Avg R Score": COLORS["accent"],
            "Avg F Score": COLORS["primary"],
            "Avg M Score": COLORS["walnut"],
        },
    )
    fig.update_yaxes(range=[0, 5.4])
    return apply_olive_vintage_theme(
        fig, title="Average 1–5 RFM Score Profile by Segment", height=390
    )


def plot_segment_matrix(segmented_df: pd.DataFrame) -> go.Figure:
    """Plot a 5x5 R-score vs F-score customer concentration matrix."""
    pivot = (
        segmented_df.pivot_table(
            index="R_score",
            columns="F_score",
            values="customer_id",
            aggfunc="count",
            fill_value=0,
        )
        .reindex(index=[5, 4, 3, 2, 1], columns=[1, 2, 3, 4, 5], fill_value=0)
    )
    fig = px.imshow(
        pivot,
        text_auto=True,
        color_continuous_scale=[COLORS["cards"], COLORS["accent"], COLORS["sidebar"]],
        labels={"x": "Frequency Score (1–5)", "y": "Recency Score (1–5)", "color": "Customers"},
    )
    return apply_olive_vintage_theme(fig, title="RFM Matrix (Recency vs. Frequency Scores)", height=380)


def plot_elbow_curve(elbow_df: pd.DataFrame) -> go.Figure:
    fig = px.line(
        elbow_df,
        x="k",
        y="inertia",
        markers=True,
        labels={"k": "Number of Clusters (k)", "inertia": "Inertia (WCSS)"},
    )
    fig.update_traces(line={"color": COLORS["walnut"], "width": 2.4})
    return apply_olive_vintage_theme(fig, title="Elbow Method (Inertia vs. k)", height=340)


def plot_silhouette_curve(elbow_df: pd.DataFrame) -> go.Figure:
    fig = px.line(
        elbow_df,
        x="k",
        y="silhouette",
        markers=True,
        labels={"k": "Number of Clusters (k)", "silhouette": "Silhouette Score"},
    )
    fig.update_traces(line={"color": COLORS["accent"], "width": 2.4})
    return apply_olive_vintage_theme(fig, title="Silhouette Score by k", height=340)


def plot_cluster_scatter(
    clustered_df: pd.DataFrame,
    currency_symbol: str = "",
) -> go.Figure:
    plot_df = clustered_df.copy()
    plot_df["Cluster"] = (
        "C" + plot_df["cluster"].astype(str) + " · " + plot_df["cluster_profile"].astype(str)
    )
    fig = px.scatter(
        plot_df,
        x="recency",
        y="monetary",
        color="Cluster",
        size="frequency",
        hover_data=["customer_id", "recency", "frequency", "monetary"],
        labels={
            "recency": "Recency (Days)",
            "monetary": f"Net Monetary{_cur_suffix(currency_symbol)}",
        },
    )
    return apply_olive_vintage_theme(fig, title="K-Means Customer Clusters (Recency vs. Monetary)", height=420)


def plot_cluster_segment_heatmap(crosstab_df: pd.DataFrame) -> go.Figure:
    fig = px.imshow(
        crosstab_df,
        text_auto=True,
        aspect="auto",
        color_continuous_scale=[COLORS["cards"], COLORS["primary"], COLORS["sidebar"]],
        labels={"x": "K-Means Cluster ID", "y": "RFM Segment", "color": "Customers"},
    )
    return apply_olive_vintage_theme(
        fig, title="K-Means Clusters vs. Rule-Based RFM Segments", height=400
    )


def plot_top_customers(top_df: pd.DataFrame, currency_symbol: str = "") -> go.Figure:
    ordered = top_df.sort_values("net_monetary_value", ascending=True).copy()
    ordered["customer_id"] = ordered["customer_id"].astype(str)
    fig = px.bar(
        ordered,
        x="net_monetary_value",
        y="customer_id",
        orientation="h",
        labels={
            "net_monetary_value": f"Net Spend{_cur_suffix(currency_symbol)}",
            "customer_id": "Customer ID",
        },
    )
    fig.update_traces(marker_color=COLORS["primary"])
    return apply_olive_vintage_theme(fig, title="Top Customers by Net Spend", height=400)


def plot_cohort_heatmap(matrix_df: pd.DataFrame) -> go.Figure:
    pct_matrix = (matrix_df * 100.0).round(1)
    fig = px.imshow(
        pct_matrix,
        text_auto=".1f",
        aspect="auto",
        color_continuous_scale=[COLORS["cards"], COLORS["accent"], COLORS["sidebar"]],
        labels={
            "x": "Months Since First Purchase",
            "y": "Acquisition Cohort",
            "color": "Retention (%)",
        },
    )
    return apply_olive_vintage_theme(fig, title="Monthly Cohort Retention Heatmap (%)", height=440)


def plot_order_count_distribution(dist_df: pd.DataFrame) -> go.Figure:
    fig = px.bar(
        dist_df,
        x="completed_orders_bucket",
        y="customers",
        labels={"completed_orders_bucket": "Completed Orders", "customers": "Customers"},
    )
    fig.update_traces(marker_color=COLORS["accent"])
    return apply_olive_vintage_theme(fig, title="Customer Order Frequency Distribution", height=350)


def plot_pareto_curve(pareto_df: pd.DataFrame) -> go.Figure:
    sampled = (
        pareto_df.iloc[:: max(1, len(pareto_df) // 300)].copy()
        if len(pareto_df) > 300
        else pareto_df.copy()
    )
    fig = px.line(
        sampled,
        x="customer_pct",
        y="cumulative_revenue_pct",
        labels={
            "customer_pct": "Cumulative % of Customers (Ranked by Spend)",
            "cumulative_revenue_pct": "Cumulative % of Net Revenue",
        },
    )
    fig.update_traces(line={"color": COLORS["walnut"], "width": 2.5})
    fig.add_hline(y=80, line_dash="dash", line_color=COLORS["primary"])
    fig.add_vline(x=20, line_dash="dash", line_color=COLORS["primary"])
    return apply_olive_vintage_theme(fig, title="80/20 Customer Revenue Concentration (Pareto Curve)", height=380)


def plot_top_products(product_df: pd.DataFrame, currency_symbol: str = "") -> go.Figure:
    ordered = product_df.sort_values("net_revenue", ascending=True).copy()
    ordered["label"] = ordered["product_code"].astype(str)
    fig = px.bar(
        ordered,
        x="net_revenue",
        y="label",
        orientation="h",
        hover_data=[c for c in ("description", "return_rate_pct", "net_units") if c in ordered.columns],
        labels={
            "net_revenue": f"Net Revenue{_cur_suffix(currency_symbol)}",
            "label": "Product Code",
        },
    )
    fig.update_traces(marker_color=COLORS["primary"])
    return apply_olive_vintage_theme(fig, title="Top Products by Net Revenue", height=400)


def plot_country_revenue(country_df: pd.DataFrame, currency_symbol: str = "") -> go.Figure:
    top = country_df.head(15).sort_values("net_revenue", ascending=True)
    fig = px.bar(
        top,
        x="net_revenue",
        y="country",
        orientation="h",
        labels={
            "net_revenue": f"Net Revenue{_cur_suffix(currency_symbol)}",
            "country": "Location / Market",
        },
    )
    fig.update_traces(marker_color=COLORS["accent"])
    return apply_olive_vintage_theme(fig, title="Top Locations / Markets by Net Revenue", height=400)


def plot_quality_breakdown(quality_report: dict) -> go.Figure:
    stages = pd.DataFrame(
        [
            {"Category": "Clean Retained Rows", "Rows": quality_report.get("rows_after_cleaning", 0)},
            {"Category": "Missing Customer ID", "Rows": quality_report.get("missing_customer_rows", 0)},
            {"Category": "Missing Invoice / Order ID", "Rows": quality_report.get("missing_invoice_rows", 0)},
            {"Category": "Invalid Dates", "Rows": quality_report.get("invalid_date_rows", 0)},
            {"Category": "Invalid Qty / Price", "Rows": quality_report.get("invalid_numeric_rows", 0)},
            {"Category": "Zero Qty / Price <= 0", "Rows": quality_report.get("zero_quantity_rows", 0) + quality_report.get("non_positive_price_rows", 0)},
            {"Category": "Exact Duplicates Removed", "Rows": quality_report.get("duplicates_removed", 0)},
        ]
    )
    stages = stages.loc[stages["Rows"] > 0]
    fig = px.bar(
        stages,
        x="Rows",
        y="Category",
        orientation="h",
        labels={"Rows": "Row Count", "Category": ""},
    )
    fig.update_traces(marker_color=COLORS["primary"])
    return apply_olive_vintage_theme(fig, title="Data Validation & Cleaning Breakdown", height=320)
