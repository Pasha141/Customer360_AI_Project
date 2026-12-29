"""Reusable Olive Vintage layout, CSS loader, dataset switcher, currency prompt, and header helpers."""

from __future__ import annotations

import html
from pathlib import Path
from typing import TYPE_CHECKING

import pandas as pd
import streamlit as st

from config.settings import (
    APP_SUBTITLE,
    APP_TITLE,
    APP_VERSION,
    ASSETS_DIR,
    PAGE_NAMES,
    SUPPORTED_CURRENCIES,
    format_currency_value,
)
from core.currency import convert_transactions_display_currency
from core.workspace_session import SessionWorkspaceStore

if TYPE_CHECKING:
    from database.operations import DatabaseOperations


_DATASET_SCOPED_WIDGET_KEYS: tuple[str, ...] = (
    "sales_date_range",
    "sales_country_filter",
    "report_date_range",
    "report_country",
    "customer_lookup_input",
    "seg_filter_name",
    "seg_filter_r",
    "seg_filter_f",
    "seg_filter_m",
    "seg_filter_search",
    "churn_risk_filter",
    "rfm_page_analysis_date",
    "kmeans_k_slider",
    "ai_bi_question_input",
    "ai_bi_last_response",
    "ai_bi_chat_history",
)


def inject_olive_vintage_css() -> None:
    """Load the Olive Vintage CSS stylesheet from assets/styles.css."""
    css_path: Path = ASSETS_DIR / "styles.css"
    if css_path.is_file():
        css = css_path.read_text(encoding="utf-8")
        st.markdown(f"<style>{css}</style>", unsafe_allow_html=True)


def clear_downstream_analysis() -> None:
    """Reset all RFM, segment, cluster, predictive, and dataset-scoped filter widget states."""
    st.session_state.rfm_results = None
    st.session_state.rfm_metadata = None
    st.session_state.segmented_data = None
    st.session_state.cluster_data = None
    st.session_state.cluster_profile = None
    st.session_state.cluster_metrics = None
    st.session_state.cluster_elbow_df = pd.DataFrame()
    st.session_state.cluster_fitted_k = None
    st.session_state.predictive_result = None
    for widget_key in _DATASET_SCOPED_WIDGET_KEYS:
        if widget_key in st.session_state:
            del st.session_state[widget_key]


def get_workspace_store() -> SessionWorkspaceStore:
    """Return the isolated temporary dataset workspace for the active Streamlit session."""
    store = st.session_state.get("workspace_store")
    if not isinstance(store, SessionWorkspaceStore):
        store = SessionWorkspaceStore()
        st.session_state["workspace_store"] = store
    return store


def clear_session_workspace() -> None:
    """Wipe all temporary datasets, analytics, and scratch files from this session."""
    get_workspace_store().clear()
    st.session_state.data_loaded = False
    st.session_state.source_data = None
    st.session_state.source_name = None
    st.session_state.upload_fingerprint = None
    st.session_state.last_uploaded_hash = None
    st.session_state.cleaned_data = None
    st.session_state.cleaning_report = None
    st.session_state.column_mapping = {}
    st.session_state.active_currency_code = None
    st.session_state.active_currency_symbol = ""
    st.session_state.currency_status = "unset"
    st.session_state.source_currency_code = None
    st.session_state.custom_fx_rates = {}
    clear_downstream_analysis()


def activate_saved_dataset(_db_ops: "DatabaseOperations | None", dataset_id: str) -> None:
    """Switch active dataset cleanly from the session's temporary workspace store."""
    workspace = get_workspace_store()
    entry = workspace.get_dataset_entry(dataset_id)
    if entry is None:
        raise ValueError(f"Session dataset '{dataset_id}' was not found or has expired.")

    restored_df = entry["cleaned_df"].copy(deep=True)
    clear_downstream_analysis()

    st.session_state.source_data = restored_df
    st.session_state.source_name = entry["source_name"]
    st.session_state.upload_fingerprint = entry["dataset_id"]
    st.session_state.cleaned_data = restored_df
    st.session_state.cleaning_report = dict(entry["quality_report"])
    st.session_state.column_mapping = dict(entry.get("column_mapping") or {})
    st.session_state.active_currency_code = entry.get("currency_code") or None
    st.session_state.active_currency_symbol = entry.get("currency_symbol") or ""
    st.session_state.currency_status = entry.get("currency_status") or "unset"
    st.session_state.source_currency_code = (
        entry.get("currency_code") if entry.get("currency_status") == "detected_single" else None
    )
    st.session_state.custom_fx_rates = {}
    st.session_state.data_loaded = True

    saved_rfm = workspace.load_rfm_results(dataset_id)
    if saved_rfm is not None and not saved_rfm.empty:
        st.session_state.rfm_results = saved_rfm
        st.session_state.segmented_data = saved_rfm


def get_active_currency_symbol() -> str:
    """Return the active dataset's configured currency symbol (never guessed)."""
    return str(st.session_state.get("active_currency_symbol") or "")


def get_display_dataframe(df: pd.DataFrame | None) -> tuple[pd.DataFrame | None, dict]:
    """Return a display-currency-converted copy of `df` without mutating original cleaned data."""
    if df is None:
        return None, {
            "original_currencies": [],
            "display_currency": None,
            "converted": False,
            "note": "No dataset loaded.",
        }
    display_code = str(st.session_state.get("active_currency_code") or "INR")
    source_code = st.session_state.get("source_currency_code")
    custom_rates = st.session_state.get("custom_fx_rates") or {}
    return convert_transactions_display_currency(
        df,
        source_currency_code=source_code,
        display_currency_code=display_code,
        custom_rates=custom_rates,
    )


def format_money(amount: float, decimals: int = 0, compact: bool = False) -> str:
    """Format monetary values using the active dataset's currency and Indian formatting for INR."""
    code = st.session_state.get("active_currency_code")
    symbol = get_active_currency_symbol()
    return format_currency_value(
        amount=amount,
        currency_code=code,
        currency_symbol=symbol,
        decimals=decimals,
        compact=compact,
    )


def require_currency_selection(db_ops: "DatabaseOperations") -> str | None:
    """Ensure active dataset has a confirmed currency before showing financial analytics.

    Returns the confirmed currency symbol, or None when user input is still required.
    """
    code = st.session_state.get("active_currency_code")
    symbol = st.session_state.get("active_currency_symbol") or ""
    status = st.session_state.get("currency_status") or "unset"
    dataset_id = st.session_state.get("upload_fingerprint")

    if code and status in {"detected_single", "user_selected"}:
        return str(symbol)

    st.warning(
        "Currency Selection Required: This dataset does not specify a single currency "
        "(or contains multiple currencies). Select the reporting currency before "
        "Customer360 displays financial KPIs, charts, or exports."
    )

    if status == "mixed_currency":
        report = st.session_state.get("cleaning_report") or {}
        c_info = report.get("currency_info") or {}
        counts = c_info.get("counts") or {}
        if counts:
            summary = ", ".join(f"{k}: {v:,} rows" for k, v in counts.items())
            st.info(f"Detected multiple currencies in dataset: {summary}.")

    options = [
        f"{item['code']} ({item['symbol'].strip()}) — {item['label'].split('—')[-1].strip()}"
        for item in SUPPORTED_CURRENCIES.values()
    ] + ["Other (Custom Currency Code / Symbol)"]
    code_list = list(SUPPORTED_CURRENCIES.keys()) + ["OTHER"]

    col_sel, col_custom = st.columns([2, 1])
    chosen_idx = col_sel.selectbox(
        "Select Dataset Currency",
        range(len(options)),
        format_func=lambda idx: options[idx],
        key="currency_prompt_select",
    )
    chosen_code = code_list[chosen_idx]
    custom_code = ""
    custom_symbol = ""
    if chosen_code == "OTHER":
        custom_code = col_custom.text_input("Currency Code (e.g. CHF)", max_chars=8, key="currency_custom_code").strip().upper()
        custom_symbol = col_custom.text_input("Symbol (e.g. CHF )", max_chars=6, key="currency_custom_sym").strip()

    if st.button("Confirm Currency for Active Dataset", type="primary", key="confirm_currency_btn"):
        final_code = custom_code if chosen_code == "OTHER" else chosen_code
        if not final_code:
            st.error("Please enter a valid currency code.")
            return None
        final_symbol = (
            (custom_symbol or f"{final_code} ")
            if chosen_code == "OTHER"
            else SUPPORTED_CURRENCIES[final_code]["symbol"]
        )
        if not st.session_state.get("source_currency_code") and st.session_state.get("currency_status") == "detected_single":
            st.session_state.source_currency_code = st.session_state.get("active_currency_code")
        st.session_state.active_currency_code = final_code
        st.session_state.active_currency_symbol = final_symbol
        st.session_state.currency_status = "user_selected"
        workspace = get_workspace_store()
        if dataset_id and workspace.dataset_exists(str(dataset_id)):
            workspace.update_dataset_metadata(
                str(dataset_id),
                currency_code=final_code,
                currency_symbol=final_symbol,
                currency_status="user_selected",
            )
        st.rerun()

    return None


def render_sidebar(
    db_ops: "DatabaseOperations",
    source_name: str | None,
    cleaned_rows: int,
    rfm_ready: bool,
) -> str:
    """Render the dark olive sidebar with dataset status, dataset switcher, and page navigation."""
    st.sidebar.markdown(
        f"<h2 style='margin-bottom:0.1rem;'>{html.escape(APP_TITLE)}</h2>"
        f"<p style='font-size:0.8rem;opacity:0.85;margin-top:0;'>"
        f"{html.escape(APP_SUBTITLE)}</p>",
        unsafe_allow_html=True,
    )

    cur_code = st.session_state.get("active_currency_code") or "Unset"
    if source_name and cleaned_rows > 0:
        rfm_status = "RFM Ready" if rfm_ready else "RFM Pending"
        status_html = (
            "<div class='c360-sidebar-status'>"
            f"<div style='font-weight:600;'>{html.escape(source_name)}</div>"
            f"<div style='opacity:0.85;'>{cleaned_rows:,} clean rows · {html.escape(cur_code)} · {rfm_status}</div>"
            "</div>"
        )
    else:
        status_html = (
            "<div class='c360-sidebar-status'>"
            "<div style='font-weight:600;'>No Active Dataset</div>"
            "<div style='opacity:0.85;'>Open Data Management to upload or select</div>"
            "</div>"
        )
    st.sidebar.markdown(status_html, unsafe_allow_html=True)

    # Quick Dataset Switcher across temporary session datasets (isolated per browser session)
    workspace = get_workspace_store()
    session_imports = workspace.get_dataset_imports()
    if session_imports:
        active_id = st.session_state.get("upload_fingerprint")
        options = [item["dataset_id"] for item in session_imports]
        labels = {
            item["dataset_id"]: f"{item['source_name']} ({item['cleaned_rows']:,} rows)"
            for item in session_imports
        }
        default_idx = options.index(active_id) if active_id in options else 0
        chosen_id = st.sidebar.selectbox(
            "Session Datasets (Temporary)",
            options,
            index=default_idx,
            format_func=lambda did: labels.get(did, did),
            key="sidebar_dataset_switcher",
        )
        if chosen_id and chosen_id != active_id:
            if st.sidebar.button("Switch to Selected Dataset", key="sidebar_switch_btn"):
                activate_saved_dataset(db_ops, chosen_id)
                st.rerun()

    selected_page = st.sidebar.radio(
        "Navigation",
        PAGE_NAMES,
        label_visibility="collapsed",
        key="c360_nav_page",
    )

    if session_imports or st.session_state.get("data_loaded"):
        if st.sidebar.button("Clear Temporary Session Data", key="sidebar_clear_session_btn"):
            clear_session_workspace()
            st.rerun()

    st.sidebar.markdown("---")
    st.sidebar.caption(f"Customer360 · Version {APP_VERSION} · Auth-Only SQLite")
    return str(selected_page)


def render_page_header(title: str, subtitle: str) -> None:
    """Render a consistent Playfair Display page header with muted subtitle."""
    st.markdown(
        f"<h1>{html.escape(title)}</h1>"
        f"<p class='c360-subtitle'>{html.escape(subtitle)}</p>",
        unsafe_allow_html=True,
    )
