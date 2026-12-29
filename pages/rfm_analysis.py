"""Page 3: RFM Analysis Engine & Optional K-Means Clustering."""

from __future__ import annotations

import logging

import pandas as pd
import streamlit as st

from components.cards import render_chart_story, render_empty_state, render_kpi_row
from components.charts import (
    plot_cluster_scatter,
    plot_cluster_segment_heatmap,
    plot_elbow_curve,
    plot_rfm_score_histogram,
    plot_segment_distribution_pie,
    plot_silhouette_curve,
)
from components.layout import format_money, get_workspace_store, render_page_header, require_currency_selection
from config.settings import RFM_SCORING_METHODS
from core.ml_clustering import CustomerClusterer
from core.report_generator import ReportGenerator
from core.rfm_engine import RFMEngine
from core.segmentation import CustomerSegmentation
from database.operations import DatabaseOperations

logger = logging.getLogger(__name__)


def _render_kmeans_explorer(
    db_ops: DatabaseOperations,
    segmented_df: pd.DataFrame,
    currency_symbol: str,
) -> None:
    """Render independent K-Means clustering analysis alongside rule-based RFM."""
    st.markdown("---")
    st.subheader("Machine Learning: Exploratory K-Means Clustering")
    st.caption(
        "K-Means uses signed log1p + StandardScaler on continuous Recency, Frequency, "
        "and Monetary values. Models are isolated per dataset ID."
    )

    if len(segmented_df) < 3:
        st.info("At least 3 eligible customers are required to run K-Means clustering.")
        return

    max_k = min(10, len(segmented_df) - 1)
    n_clusters = st.slider(
        "Number of clusters (k)",
        min_value=2,
        max_value=max_k,
        value=min(5, max_k),
        key="kmeans_k_slider",
    )

    if st.session_state.cluster_fitted_k != n_clusters:
        st.session_state.cluster_data = None
        st.session_state.cluster_profile = None
        st.session_state.cluster_metrics = None
        st.session_state.cluster_elbow_df = pd.DataFrame()

    dataset_id = str(st.session_state.upload_fingerprint or "session")
    workspace = get_workspace_store()

    if st.button("Run K-Means Clustering", key="run_kmeans_btn"):
        try:
            with st.spinner("Scaling RFM features and evaluating K-Means clusters..."):
                clusterer = CustomerClusterer(random_state=42)
                result = clusterer.fit(segmented_df, n_clusters=n_clusters)
                if workspace.dataset_exists(dataset_id):
                    workspace.update_dataset_metadata(
                        dataset_id, processing_status="clustered"
                    )

            st.session_state.cluster_data = result["rfm_with_clusters"]
            st.session_state.cluster_profile = result["cluster_profile"]
            st.session_state.cluster_metrics = {
                "silhouette_score": result["silhouette_score"],
                "calinski_harabasz_score": result["calinski_harabasz_score"],
                "recommended_k": result["recommended_k_by_silhouette"],
            }
            st.session_state.cluster_elbow_df = result["elbow_df"]
            st.session_state.cluster_fitted_k = result["n_clusters"]
            st.success(
                f"Fitted {result['n_clusters']} clusters in temporary session memory."
            )
        except Exception as exc:
            logger.exception("K-Means clustering failed")
            st.error(f"K-Means clustering failed: {exc}")

    clustered_df = st.session_state.cluster_data
    if clustered_df is None or clustered_df.empty:
        return

    metrics = st.session_state.cluster_metrics or {}
    render_kpi_row(
        [
            {
                "label": "Silhouette Score",
                "value": f"{metrics.get('silhouette_score', 0.0):.4f}",
                "subtext": "Higher indicates tighter, cleaner separation (-1 to +1)",
            },
            {
                "label": "Calinski-Harabasz Index",
                "value": f"{metrics.get('calinski_harabasz_score', 0.0):,.1f}",
                "subtext": "Higher ratio indicates denser clusters",
            },
            {
                "label": "Recommended k (Peak Silhouette)",
                "value": str(metrics.get("recommended_k", n_clusters)),
                "subtext": "In-session model (cleared on session end)",
            },
        ]
    )

    elbow_df = st.session_state.cluster_elbow_df
    if elbow_df is not None and not elbow_df.empty:
        c1, c2 = st.columns(2)
        with c1:
            st.plotly_chart(plot_elbow_curve(elbow_df), width="stretch")
        with c2:
            st.plotly_chart(plot_silhouette_curve(elbow_df), width="stretch")
        render_chart_story(
            what_shows="Evaluates different cluster counts (k) to find natural customer groupings.",
            observation=f"Selected k={n_clusters} achieves silhouette {metrics.get('silhouette_score', 0.0):.3f}; recommended peak silhouette is k={metrics.get('recommended_k', n_clusters)}.",
            why_matters="Validates whether behavioral spend and order frequency naturally form distinct tiers.",
            action="Compare cluster profiles below against the 11 rule-based segments for campaign planning.",
        )

    st.subheader("Cluster Profiles")
    st.dataframe(st.session_state.cluster_profile, width="stretch", hide_index=True)

    st.plotly_chart(
        plot_cluster_scatter(clustered_df, currency_symbol=currency_symbol),
        width="stretch",
    )

    crosstab = CustomerClusterer.cross_tabulate_with_segments(clustered_df)
    if not crosstab.empty:
        st.subheader("Cluster vs. 11-Segment RFM Comparison")
        st.plotly_chart(plot_cluster_segment_heatmap(crosstab), width="stretch")


def render(db_ops: DatabaseOperations) -> None:
    """Render the RFM Analysis page."""
    render_page_header(
        "RFM Analysis Engine",
        "Score customer Recency, Frequency, and Monetary behavior and run isolated K-Means clustering.",
    )

    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        render_empty_state(
            "Dataset Required",
            "Upload and clean a dataset on the Data Management page before calculating RFM scores.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    data: pd.DataFrame = st.session_state.cleaned_data
    valid_dates = pd.to_datetime(data["InvoiceDate"], errors="coerce").dropna()
    if valid_dates.empty:
        st.error("No valid InvoiceDate values exist for RFM calculation.")
        return

    latest_date = valid_dates.max().date()
    earliest_date = valid_dates.min().date()
    default_date = (
        st.session_state.analysis_date
        if st.session_state.analysis_date is not None
        and earliest_date <= st.session_state.analysis_date <= latest_date
        else latest_date
    )

    st.subheader("RFM Parameters")
    col_date, col_method = st.columns(2)
    analysis_date = col_date.date_input(
        "Reference Analysis Date",
        value=default_date,
        help="Calendar date relative to which Recency (days) is calculated.",
        key="rfm_page_analysis_date",
    )

    method_labels = list(RFM_SCORING_METHODS.keys())
    method_values = list(RFM_SCORING_METHODS.values())
    current_method = st.session_state.rfm_scoring_method
    default_idx = method_values.index(current_method) if current_method in method_values else 0
    selected_label = col_method.selectbox(
        "RFM Scoring Method",
        method_labels,
        index=default_idx,
        help=(
            "Both produce 1–5 scores (5 = best). Percentile keeps tied values in the same "
            "score; Quintiles split ties to create equal-sized groups."
        ),
        key="rfm_page_scoring_method",
    )
    scoring_method = RFM_SCORING_METHODS[selected_label]

    if st.button("Calculate RFM & Segments", type="primary"):
        try:
            with st.spinner("Computing RFM metrics and assigning 11 customer segments..."):
                engine = RFMEngine(
                    analysis_date=pd.Timestamp(analysis_date),
                    scoring_method=scoring_method,
                )
                rfm_df, meta = engine.calculate_rfm(data)
                segmented_df = CustomerSegmentation.segment_customers(rfm_df)

            st.session_state.rfm_results = rfm_df
            st.session_state.rfm_metadata = meta
            st.session_state.segmented_data = segmented_df
            st.session_state.analysis_date = analysis_date
            st.session_state.rfm_scoring_method = scoring_method
            st.session_state.cluster_data = None
            st.session_state.cluster_profile = None
            st.session_state.cluster_metrics = None
            st.session_state.cluster_elbow_df = pd.DataFrame()
            st.session_state.cluster_fitted_k = None

            dataset_id = st.session_state.upload_fingerprint
            workspace = get_workspace_store()
            if dataset_id and workspace.dataset_exists(str(dataset_id)):
                saved_rows = workspace.save_rfm_results(str(dataset_id), segmented_df)
            else:
                saved_rows = len(segmented_df)
            workspace.create_analysis_history(
                analysis_type="RFM",
                source_name=str(st.session_state.source_name or "session_data"),
                record_count=saved_rows,
                analysis_date=str(analysis_date),
                scoring_method=scoring_method,
                dataset_id=str(dataset_id) if dataset_id else None,
            )

            st.success(f"Calculated RFM scores for {len(segmented_df):,} customers.")
        except Exception as exc:
            logger.exception("RFM calculation failed")
            st.error(f"RFM calculation failed: {exc}")

    segmented_df = st.session_state.segmented_data
    if segmented_df is None or segmented_df.empty:
        return

    meta = st.session_state.rfm_metadata or {}
    render_kpi_row(
        [
            {
                "label": "Eligible RFM Customers",
                "value": f"{len(segmented_df):,}",
                "subtext": f"Reference date: {meta.get('analysis_date', analysis_date)}",
            },
            {
                "label": "Avg Recency (Days)",
                "value": f"{segmented_df['recency'].mean():.1f}",
                "subtext": f"Mean R score: {segmented_df['R_score'].mean():.2f}/5",
            },
            {
                "label": "Avg Completed Orders",
                "value": f"{segmented_df['frequency'].mean():.2f}",
                "subtext": f"Mean F score: {segmented_df['F_score'].mean():.2f}/5",
            },
            {
                "label": "Total RFM Net Value",
                "value": format_money(float(segmented_df["monetary"].sum()), decimals=0),
                "subtext": f"Mean M score: {segmented_df['M_score'].mean():.2f}/5",
            },
        ]
    )

    excl_count = int(meta.get("excluded_customers_count", 0))
    if excl_count > 0:
        st.info(
            f"{excl_count:,} customer ID(s) had only returns or cancelled invoices "
            f"(combined net value {cur}{meta.get('excluded_net_monetary', 0.0):,.2f}) and "
            "were transparently excluded from RFM scoring."
        )

    c1, c2 = st.columns(2)
    with c1:
        st.plotly_chart(plot_rfm_score_histogram(segmented_df), width="stretch")
    with c2:
        summary_df = CustomerSegmentation.summarize_segments(segmented_df)
        st.plotly_chart(plot_segment_distribution_pie(summary_df), width="stretch")

    high_rfm_cnt = int((segmented_df["RFM_score"] >= 12).sum()) if "RFM_score" in segmented_df.columns else 0
    render_chart_story(
        what_shows="Shows the distribution of combined RFM health scores (3–15) and resulting 11-segment share.",
        observation=f"{high_rfm_cnt:,} customers score 12–15 out of 15, while mean recency sits at {segmented_df['recency'].mean():.1f} days.",
        why_matters="Combined RFM score quickly highlights how much of your base is healthy vs drifting.",
        action="Promote customers scoring 8–11 with cross-sell bundles and open Customer Segmentation to inspect lists.",
    )

    report_table = ReportGenerator.build_rfm_report_table(
        segmented_df, currency_symbol=cur
    )
    st.subheader("Customer-Level RFM Results")
    st.dataframe(report_table, width="stretch", height=360, hide_index=True)

    dl1, dl2 = st.columns(2)
    dl1.download_button(
        "Download RFM Results (CSV)",
        data=ReportGenerator.to_csv_bytes(report_table),
        file_name="customer360_rfm_results.csv",
        mime="text/csv",
    )
    dl2.download_button(
        "Download RFM Results (Excel)",
        data=ReportGenerator.to_excel_bytes(report_table, sheet_name="Customer RFM"),
        file_name="customer360_rfm_results.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )

    _render_kmeans_explorer(db_ops, segmented_df, currency_symbol=cur)
