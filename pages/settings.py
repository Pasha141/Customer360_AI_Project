"""Page 8: Settings — session preferences, dataset currency override, 11-segment rules & auth-only SQLite diagnostics."""

from __future__ import annotations

import logging

import pandas as pd
import streamlit as st

from components.cards import render_kpi_row
from components.layout import clear_session_workspace, get_workspace_store, render_page_header
from config.settings import (
    DATABASE_PATH,
    RFM_SCORING_METHODS,
    SEGMENT_DEFINITIONS,
    SUPPORTED_CURRENCIES,
)
from core.currency import FX_REFERENCE_DATE, FX_SOURCE_NOTE, FX_UNITS_PER_USD
from database.operations import DatabaseOperations

logger = logging.getLogger(__name__)


def render(db_ops: DatabaseOperations) -> None:
    """Render the Settings page."""
    render_page_header(
        "Settings & Session Privacy",
        "Manage temporary RFM defaults, active dataset currency, 11-segment rules, session workspace cleanup, and auth-only SQLite status.",
    )

    workspace = get_workspace_store()

    # 1. Analysis Date & RFM Defaults (Session-Only)
    st.subheader("Session RFM Preferences (Temporary)")
    c1, c2 = st.columns(2)

    default_date = st.session_state.analysis_date or pd.Timestamp.now().date()
    new_date = c1.date_input(
        "Default Analysis Date",
        value=default_date,
        key="settings_default_date",
    )

    method_labels = list(RFM_SCORING_METHODS.keys())
    method_values = list(RFM_SCORING_METHODS.values())
    cur_method = st.session_state.rfm_scoring_method
    idx = method_values.index(cur_method) if cur_method in method_values else 0
    chosen_label = c2.selectbox(
        "Default RFM Scoring Method",
        method_labels,
        index=idx,
        key="settings_default_method",
    )
    chosen_method = RFM_SCORING_METHODS[chosen_label]

    if st.button("Save Session RFM Preferences", type="primary"):
        workspace.set_setting("analysis_date", str(new_date))
        workspace.set_setting("rfm_scoring_method", chosen_method)
        st.session_state.analysis_date = new_date
        st.session_state.rfm_scoring_method = chosen_method
        st.success("RFM preferences updated for the active session.")

    # 2. Active Dataset Currency & FX Settings
    if st.session_state.data_loaded and st.session_state.upload_fingerprint:
        st.markdown("---")
        st.subheader(f"Active Dataset Currency & FX ({st.session_state.source_name})")
        cur_code = st.session_state.get("active_currency_code") or "Unset"
        cur_sym = st.session_state.get("active_currency_symbol") or ""
        orig_cur = st.session_state.get("source_currency_code") or "Mixed / Unspecified in source"
        st.caption(
            f"Original Currency: **{orig_cur}** · Display Currency: **{cur_code}** ({cur_sym or 'none'}). "
            f"{FX_SOURCE_NOTE}"
        )

        currency_keys = list(SUPPORTED_CURRENCIES.keys()) + ["OTHER"]
        default_c_idx = currency_keys.index(cur_code) if cur_code in currency_keys else 0
        chosen_key = st.selectbox(
            "Display Currency for Active Dataset",
            currency_keys,
            index=default_c_idx,
            format_func=lambda k: SUPPORTED_CURRENCIES[k]["label"] if k in SUPPORTED_CURRENCIES else "Other (Custom)",
            key="settings_active_currency_select",
        )
        custom_code = ""
        custom_sym = ""
        if chosen_key == "OTHER":
            sc1, sc2 = st.columns(2)
            custom_code = sc1.text_input("Custom Currency Code", value=cur_code if cur_code != "Unset" else "", max_chars=8).strip().upper()
            custom_sym = sc2.text_input("Custom Currency Symbol", value=cur_sym, max_chars=6).strip()

        fx1, fx2, fx3 = st.columns(3)
        fx_from = fx1.text_input("Custom FX From (optional)", value="USD", max_chars=6, key="settings_fx_from").strip().upper()
        fx_to = fx2.text_input("Custom FX To (optional)", value=cur_code if cur_code != "Unset" else "INR", max_chars=6, key="settings_fx_to").strip().upper()
        fx_rate = fx3.number_input("Custom FX Rate (1 From = ? To)", min_value=0.0, value=0.0, step=0.1, key="settings_fx_rate")

        if st.button("Update Active Dataset Currency & FX"):
            final_code = custom_code if chosen_key == "OTHER" else chosen_key
            if final_code:
                final_sym = (
                    (custom_sym or f"{final_code} ")
                    if chosen_key == "OTHER"
                    else SUPPORTED_CURRENCIES[final_code]["symbol"]
                )
                if (
                    not st.session_state.get("source_currency_code")
                    and st.session_state.get("currency_status") == "detected_single"
                ):
                    st.session_state.source_currency_code = st.session_state.get("active_currency_code")
                if fx_from and fx_to and fx_rate > 0:
                    rates = dict(st.session_state.get("custom_fx_rates") or {})
                    rates[f"{fx_from}->{fx_to}"] = float(fx_rate)
                    st.session_state.custom_fx_rates = rates
                st.session_state.active_currency_code = final_code
                st.session_state.active_currency_symbol = final_sym
                st.session_state.currency_status = "user_selected"
                workspace.update_dataset_metadata(
                    str(st.session_state.upload_fingerprint),
                    currency_code=final_code,
                    currency_symbol=final_sym,
                    currency_status="user_selected",
                )
                st.success(f"Updated display currency for active session dataset to {final_code} ({final_sym.strip()}).")
                st.rerun()

        with st.expander(f"Documented Reference FX Table (As of {FX_REFERENCE_DATE})", expanded=False):
            fx_rows = [
                {"Currency": code, "Units per 1.00 USD": val, "Reference Date": FX_REFERENCE_DATE}
                for code, val in FX_UNITS_PER_USD.items()
            ]
            st.dataframe(pd.DataFrame(fx_rows), width="stretch", hide_index=True)

    # 3. Segment Rules Reference
    st.markdown("---")
    st.subheader("11-Segment RFM Rules Reference")
    with st.expander("View Priority-Ordered Segment Definitions", expanded=False):
        rules_df = pd.DataFrame(SEGMENT_DEFINITIONS).rename(
            columns={
                "priority": "Priority",
                "name": "Segment",
                "rule_summary": "RFM Rule",
                "description": "Characteristics",
                "recommended_actions": "Recommended Marketing Action",
            }
        )[["Priority", "Segment", "RFM Rule", "Characteristics", "Recommended Marketing Action"]]
        st.dataframe(rules_df, width="stretch", hide_index=True)

    # 4. Temporary Session Workspace & Auth-Only SQLite Status
    st.markdown("---")
    st.subheader("Data Retention & Temporary Workspace Status")
    st.info(
        "**Auth-Only Database Policy:** SQLite (`users`, `auth_sessions`, `verification_tokens`, `otp_verifications`) "
        "stores authentication data only. Uploaded datasets, RFM scores, predictive results, and reports remain strictly "
        "temporary inside this session and are wiped automatically on clear or expiry."
    )
    st.code(DATABASE_PATH, language=None)
    session_stats = workspace.get_stats()
    auth_stats = db_ops.get_database_stats()
    render_kpi_row(
        [
            {"label": "Session Datasets (Temp)", "value": f"{session_stats['session_datasets']:,}"},
            {"label": "Session Transactions (Temp)", "value": f"{session_stats['session_transactions']:,}"},
            {"label": "Registered Auth Users", "value": f"{auth_stats['users']:,}"},
            {"label": "Active Auth Sessions", "value": f"{auth_stats['active_sessions']:,}"},
        ]
    )

    if st.button("Clear All Temporary Session Data", key="settings_clear_workspace_btn"):
        clear_session_workspace()
        st.success("All temporary datasets, RFM scores, predictive results, and scratch files have been cleared.")
        st.rerun()

    # 5. Session-Only Activity Log
    st.markdown("---")
    active_ds = st.session_state.get("upload_fingerprint")
    scope_only = st.checkbox(
        "Show session log only for active dataset",
        value=bool(active_ds),
        disabled=not bool(active_ds),
        key="history_scope_toggle",
    )
    scoped_id = str(active_ds) if (scope_only and active_ds) else None

    h1, h2 = st.columns(2)
    with h1:
        st.subheader("Session RFM & ML Runs")
        analyses = workspace.get_recent_analyses(limit=15, dataset_id=scoped_id)
        if analyses:
            st.dataframe(pd.DataFrame(analyses), width="stretch", hide_index=True)
        else:
            st.caption("No RFM or ML runs in this session yet.")
    with h2:
        st.subheader("Session Report Downloads")
        reports = workspace.get_recent_reports(limit=15, dataset_id=scoped_id)
        if reports:
            st.dataframe(pd.DataFrame(reports), width="stretch", hide_index=True)
        else:
            st.caption("No report downloads in this session yet.")
