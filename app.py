"""Customer360 AI — RFM Customer Intelligence & Predictive Marketing Analytics Platform.

Thin Streamlit entry point and 8-module page router. Business logic resides in `core/`,
persistence in `database/`, reusable UI blocks in `components/`, and views in `pages/`.
"""

from __future__ import annotations

import logging
from typing import Callable

import pandas as pd
import streamlit as st

from components.layout import get_workspace_store, inject_olive_vintage_css, render_sidebar
from config.settings import APP_TITLE, DATABASE_PATH, RFM_SCORING_METHODS
from database.operations import DatabaseOperations
from pages import (
    customer_analytics,
    customer_segmentation,
    data_management,
    executive_dashboard,
    predictive_analytics,
    reports_exports,
    retention_marketing,
    rfm_analysis,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

st.set_page_config(
    page_title=f"{APP_TITLE} — RFM Customer Intelligence & Predictive Analytics",
    page_icon="🌿",
    layout="wide",
    initial_sidebar_state="expanded",
)

PAGE_ROUTES: dict[str, Callable[[DatabaseOperations], None]] = {
    "Executive Dashboard": executive_dashboard.render,
    "Data Management": data_management.render,
    "RFM Analytics": rfm_analysis.render,
    "Customer Segmentation": customer_segmentation.render,
    "Customer 360°": customer_analytics.render,
    "Predictive Analytics": predictive_analytics.render,
    "Retention & Marketing": retention_marketing.render,
    "Reports & Settings": reports_exports.render,
}


def initialize_session_state() -> None:
    """Initialize Streamlit session state with an isolated temporary session workspace."""
    workspace = get_workspace_store()
    expired_cleared = workspace.purge_expired()
    defaults = {
        "data_loaded": False,
        "source_data": None,
        "source_name": None,
        "upload_fingerprint": None,
        "last_uploaded_hash": None,
        "cleaned_data": None,
        "cleaning_report": None,
        "column_mapping": {},
        "active_currency_code": None,
        "active_currency_symbol": "",
        "currency_status": "unset",
        "source_currency_code": None,
        "custom_fx_rates": {},
        "analysis_date": None,
        "rfm_scoring_method": "percentile",
        "rfm_results": None,
        "rfm_metadata": None,
        "segmented_data": None,
        "cluster_data": None,
        "cluster_profile": None,
        "cluster_metrics": None,
        "cluster_elbow_df": pd.DataFrame(),
        "cluster_fitted_k": None,
        "predictive_result": None,
        "settings_hydrated": False,
    }
    for key, default_val in defaults.items():
        if key not in st.session_state:
            st.session_state[key] = default_val

    if expired_cleared > 0:
        st.session_state.data_loaded = False
        st.session_state.source_data = None
        st.session_state.cleaned_data = None

    if not st.session_state.settings_hydrated:
        saved_date = workspace.get_setting("analysis_date")
        if saved_date:
            try:
                st.session_state.analysis_date = pd.Timestamp(saved_date).date()
            except (TypeError, ValueError):
                logger.warning("Ignoring invalid session analysis_date")
        saved_method = workspace.get_setting("rfm_scoring_method")
        if saved_method in RFM_SCORING_METHODS.values():
            st.session_state.rfm_scoring_method = saved_method
        st.session_state.settings_hydrated = True


def main() -> None:
    """Application entrypoint."""
    inject_olive_vintage_css()
    db_ops = DatabaseOperations(DATABASE_PATH)
    initialize_session_state()

    cleaned_rows = (
        len(st.session_state.cleaned_data)
        if st.session_state.cleaned_data is not None
        else 0
    )
    selected_page = render_sidebar(
        db_ops=db_ops,
        source_name=st.session_state.source_name,
        cleaned_rows=cleaned_rows,
        rfm_ready=st.session_state.segmented_data is not None,
    )

    page_renderer = PAGE_ROUTES.get(selected_page, executive_dashboard.render)
    page_renderer(db_ops)


if __name__ == "__main__":
    main()
