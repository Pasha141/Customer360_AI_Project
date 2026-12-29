"""Module 8: Reports, Power BI Integration & Settings."""

from __future__ import annotations

import logging

import pandas as pd
import streamlit as st

from components.cards import render_empty_state
from components.layout import (
    get_display_dataframe,
    get_workspace_store,
    render_page_header,
    require_currency_selection,
)
from config.settings import REPORT_TYPES, RFM_SCORING_METHODS
from core.powerbi_exporter import POWERBI_DATA_DICTIONARY, POWERBI_DAX_MEASURES, PowerBIExporter
from core.report_generator import ReportGenerator
from core.rfm_engine import RFMEngine
from core.segmentation import CustomerSegmentation
from database.operations import DatabaseOperations
from pages import settings as settings_page

logger = logging.getLogger(__name__)


@st.cache_data(show_spinner=False)
def _cached_report_bytes(
    report_type: str,
    primary_df: pd.DataFrame,
    sheet_names: tuple[str, ...],
    sheet_frames: tuple[pd.DataFrame, ...],
    subtitle: str = "",
) -> tuple[bytes, bytes, bytes]:
    sheets = dict(zip(sheet_names, sheet_frames))
    csv_bytes = ReportGenerator.to_csv_bytes(primary_df)
    xlsx_bytes = ReportGenerator.to_excel_bytes(sheets)
    pdf_bytes = ReportGenerator.to_pdf_bytes(
        title=f"Customer360 AI - {report_type}",
        df=primary_df,
        subtitle=subtitle,
    )
    return csv_bytes, xlsx_bytes, pdf_bytes


def render(db_ops: DatabaseOperations) -> None:
    """Render the unified Reports, Power BI Integration, and Settings page."""
    render_page_header(
        "Reports, Power BI & Settings",
        "Export formula-safe CSV/Excel reports, download Power BI star-schema tables, and manage MySQL 8 / SQLite settings.",
    )

    tab_reports, tab_powerbi, tab_settings = st.tabs(
        ["CSV & Excel Reports", "Power BI Integration Pack", "Settings, MySQL 8 & SQLite Backups"]
    )

    with tab_reports:
        if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
            render_empty_state(
                "Dataset Required",
                "Upload or load a dataset on Data Management before generating reports.",
            )
        else:
            cur = require_currency_selection(db_ops)
            if cur is not None:
                display_data, fx_prov = get_display_dataframe(st.session_state.cleaned_data)
                data: pd.DataFrame = display_data if display_data is not None else st.session_state.cleaned_data
                st.caption(f"Display Currency: **{st.session_state.get('active_currency_code') or 'Unset'}** · {fx_prov.get('note', '')}")
                tx_dates = pd.to_datetime(data["InvoiceDate"], errors="coerce")
                valid_dates = tx_dates.dropna()
                if valid_dates.empty:
                    st.error("No valid dates available for reporting.")
                else:
                    min_d = valid_dates.min().date()
                    max_d = valid_dates.max().date()
                    c1, c2, c3 = st.columns(3)
                    date_range = c1.date_input(
                        "Report Date Range",
                        value=(min_d, max_d),
                        min_value=min_d,
                        max_value=max_d,
                        key="report_date_range",
                    )
                    if not isinstance(date_range, tuple) or len(date_range) != 2:
                        st.info("Select both a start and end date.")
                    else:
                        start_d, end_d = date_range
                        if start_d > end_d:
                            st.error("Report start date must be on or before end date.")
                        else:
                            mask = (tx_dates.dt.date >= start_d) & (tx_dates.dt.date <= end_d)
                            filtered = data.loc[mask].copy()

                            if "Country" in filtered.columns:
                                locations = sorted(filtered["Country"].dropna().astype(str).unique())
                                location = c2.selectbox(
                                    "Location / Market Filter",
                                    ["All Locations"] + locations,
                                    key="report_country",
                                )
                                if location != "All Locations":
                                    filtered = filtered.loc[filtered["Country"].astype(str) == location].copy()
                            else:
                                c2.selectbox("Location / Market Filter", ["Unavailable"], disabled=True)

                            report_type = c3.selectbox(
                                "Report Type",
                                REPORT_TYPES,
                                key="report_type_select",
                            )

                            if filtered.empty:
                                st.info("No transactions match the selected report filters.")
                            else:
                                rfm_needed = report_type in {
                                    "AI Executive Report",
                                    "Customer RFM Report",
                                    "Customer Segmentation Report",
                                    "High-Value Customer Report",
                                }
                                segmented_for_report: pd.DataFrame | None = None
                                rfm_ok = True
                                if rfm_needed:
                                    method_labels = list(RFM_SCORING_METHODS.keys())
                                    method_values = list(RFM_SCORING_METHODS.values())
                                    cur_method = st.session_state.rfm_scoring_method
                                    idx = method_values.index(cur_method) if cur_method in method_values else 0
                                    chosen_label = st.selectbox(
                                        "RFM Scoring Method for Report",
                                        method_labels,
                                        index=idx,
                                        key="report_rfm_method",
                                    )
                                    chosen_method = RFM_SCORING_METHODS[chosen_label]
                                    try:
                                        engine = RFMEngine(
                                            analysis_date=pd.Timestamp(end_d),
                                            scoring_method=chosen_method,
                                        )
                                        rfm_df, _ = engine.calculate_rfm(filtered)
                                        segmented_for_report = CustomerSegmentation.segment_customers(rfm_df)
                                    except ValueError as exc:
                                        if report_type != "AI Executive Report":
                                            st.error(f"Could not generate RFM report for the active filter: {exc}")
                                            rfm_ok = False

                                if rfm_ok:
                                    try:
                                        if report_type == "AI Executive Report":
                                            primary_df, sheets = ReportGenerator.build_ai_executive_report(
                                                filtered_df=filtered,
                                                segmented_df=segmented_for_report,
                                                currency_code=st.session_state.get("active_currency_code"),
                                                currency_symbol=cur,
                                                fx_note=str(fx_prov.get("note") or ""),
                                            )
                                        else:
                                            primary_df, sheets = ReportGenerator.build_report_bundle(
                                                report_type=report_type,
                                                filtered_df=filtered,
                                                segmented_df=segmented_for_report,
                                                currency_symbol=cur,
                                            )
                                        st.subheader(f"{report_type} Preview")
                                        st.dataframe(primary_df, width="stretch", height=360, hide_index=True)
                                        rep_sub = f"{st.session_state.source_name or 'Active Dataset'} | Currency: {st.session_state.get('active_currency_code') or 'Unset'} | {start_d} to {end_d}"
                                        csv_bytes, xlsx_bytes, pdf_bytes = _cached_report_bytes(
                                            report_type,
                                            primary_df,
                                            tuple(sheets.keys()),
                                            tuple(sheets.values()),
                                            rep_sub,
                                        )
                                        if report_type == "AI Executive Report":
                                            pdf_bytes = ReportGenerator.export_executive_summary_pdf(
                                                filtered_df=filtered,
                                                segmented_df=segmented_for_report,
                                                source_name=str(st.session_state.source_name or "Active Dataset"),
                                                currency_code=st.session_state.get("active_currency_code"),
                                                currency_symbol=cur,
                                                fx_note=str(fx_prov.get("note") or ""),
                                                predictive_result=st.session_state.get("predictive_result"),
                                                date_range_label=f"{start_d} to {end_d}",
                                            )
                                        slug = report_type.lower().replace(" ", "_")
                                        dataset_id = st.session_state.upload_fingerprint
                                        workspace = get_workspace_store()
                                        dl1, dl2, dl3 = st.columns(3)
                                        if dl1.download_button(
                                            "Download CSV Report",
                                            data=csv_bytes,
                                            file_name=f"{slug}.csv",
                                            mime="text/csv",
                                        ):
                                            workspace.create_report_history(
                                                report_type, "csv", len(primary_df), str(dataset_id) if dataset_id else None
                                            )
                                        if dl2.download_button(
                                            "Download Excel Workbook (.xlsx)",
                                            data=xlsx_bytes,
                                            file_name=f"{slug}.xlsx",
                                            mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                        ):
                                            workspace.create_report_history(
                                                report_type, "xlsx", len(primary_df), str(dataset_id) if dataset_id else None
                                            )
                                        if dl3.download_button(
                                            "Download PDF Report (.pdf)",
                                            data=pdf_bytes,
                                            file_name=f"{slug}.pdf",
                                            mime="application/pdf",
                                        ):
                                            workspace.create_report_history(
                                                report_type, "pdf", len(primary_df), str(dataset_id) if dataset_id else None
                                            )
                                    except ValueError as exc:
                                        st.error(f"Could not build report: {exc}")

    with tab_powerbi:
        st.subheader("Power BI Desktop Integration Pack")
        if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
            st.info("Load a dataset in Data Management to generate Power BI CSV star-schema tables.")
        else:
            st.info(
                "Generates clean flat star-schema CSV tables (`fact_kpi_summary`, `dim_customer_rfm`, "
                "`dim_segments`, `fact_cohort_retention`, `dim_product_performance`, `dim_regional_performance`, "
                "`fact_predictive_scores`), plus `DATA_DICTIONARY.md` and `POWERBI_MEASURES.dax`. "
                "Note: A binary `.pbix` file is not generated; import these CSV files via Power BI Get Data."
            )
            zip_bytes = PowerBIExporter.to_zip_bytes(
                cleaned_df=st.session_state.cleaned_data,
                segmented_df=st.session_state.segmented_data,
                predictive_result=st.session_state.get("predictive_result"),
                source_name=str(st.session_state.source_name or "Active Dataset"),
                currency_code=st.session_state.get("active_currency_code"),
            )
            st.download_button(
                "Download Power BI Integration Pack (.zip)",
                data=zip_bytes,
                file_name="customer360_powerbi_pack.zip",
                mime="application/zip",
                type="primary",
            )
            st.markdown(POWERBI_DATA_DICTIONARY)
            st.code(POWERBI_DAX_MEASURES, language="text")

    with tab_settings:
        settings_page.render(db_ops)
