"""Page 2: Data Management — upload, auto-detection, mapping, currency selection & temporary session workspace."""

from __future__ import annotations

import logging

import pandas as pd
import streamlit as st

from components.cards import render_kpi_row
from components.charts import plot_quality_breakdown
from components.layout import (
    activate_saved_dataset,
    clear_downstream_analysis,
    clear_session_workspace,
    get_workspace_store,
    render_page_header,
)
from config.settings import OPTIONAL_COLUMNS, REQUIRED_COLUMNS, SUPPORTED_CURRENCIES
from core.data_cleaning import DataCleaning
from core.data_loader import DataLoader
from core.sample_generator import (
    SYNTHETIC_DEMO_FILENAME,
    SYNTHETIC_DEMO_NOTICE,
    generate_indian_retail_demo_dataframe,
)
from database.operations import DatabaseOperations

logger = logging.getLogger(__name__)

OPTIONAL_DISPLAY_LABELS: dict[str, str] = {
    "StockCode": "Product ID / SKU",
    "Description": "Product Name / Description",
    "Category": "Category / Department",
    "City": "City",
    "State": "State / Province",
    "Country": "Country / Market",
    "PaymentMethod": "Payment Method",
    "Discount": "Discount (% or Amt)",
    "TotalAmount": "Total Amount",
    "Currency": "Currency Column",
}


def render(db_ops: DatabaseOperations) -> None:
    """Render the Data Management page."""
    render_page_header(
        "Data Management",
        "Load the Synthetic Indian Retail Demo (INR) or upload a retail CSV/Excel dataset. Uploaded files stay temporary in your active session only.",
    )

    workspace = get_workspace_store()

    # 0. One-Click Synthetic Indian Retail Demo Loader
    demo_col1, demo_col2 = st.columns([3, 1])
    demo_col1.info(
        f"**{SYNTHETIC_DEMO_NOTICE}:** Load ~3,500+ multi-month INR transactions "
        "with Categories, Cities, States, Discounts, and Payment Methods to test RFM, "
        "ML Churn Prediction, Cohort Retention, and Campaign ROI."
    )
    if demo_col2.button("Load Indian Retail Demo (INR)", type="primary", width="stretch"):
        try:
            raw_df, fingerprint = generate_indian_retail_demo_dataframe()
            detected = DataCleaning.detect_all_columns(raw_df)
            mapped_df = DataCleaning.apply_column_mapping(raw_df, detected)
            cleaned_df, quality_report = DataCleaning.clean_transaction_data(mapped_df)

            st.session_state.source_data = raw_df
            st.session_state.source_name = f"{SYNTHETIC_DEMO_FILENAME} ({SYNTHETIC_DEMO_NOTICE})"
            st.session_state.upload_fingerprint = fingerprint
            st.session_state.cleaned_data = cleaned_df
            st.session_state.cleaning_report = quality_report
            st.session_state.column_mapping = detected
            st.session_state.active_currency_code = "INR"
            st.session_state.active_currency_symbol = "₹"
            st.session_state.currency_status = "detected_single"
            st.session_state.source_currency_code = "INR"
            st.session_state.custom_fx_rates = {}
            st.session_state.data_loaded = True
            clear_downstream_analysis()
            workspace.save_dataset_import(
                cleaned_df=cleaned_df,
                dataset_id=fingerprint,
                source_name=st.session_state.source_name,
                quality_report=quality_report,
                column_mapping=detected,
                currency_code="INR",
                currency_symbol="₹",
                currency_status="detected_single",
                processing_status="cleaned",
            )
            st.success("Activated Synthetic Indian Retail Demo Dataset (INR) in current session.")
            st.rerun()
        except Exception as exc:
            logger.exception("Synthetic demo generation failed")
            st.error(f"Could not generate synthetic demo: {exc}")

    # 1. Temporary Session Datasets Registry (Session-Isolated, Never Persisted)
    saved_imports = workspace.get_dataset_imports()
    if saved_imports:
        st.subheader("Active Session Datasets (Temporary · Auto-Cleared on Expiry)")
        registry_rows = [
            {
                "Dataset ID": str(item["dataset_id"])[:12],
                "Filename": item["source_name"],
                "Loaded": item["imported_at"],
                "Clean Rows": int(item["cleaned_rows"]),
                "Currency": item.get("currency_code") or "Unset",
                "Status": item.get("processing_status") or "cleaned",
            }
            for item in saved_imports
        ]
        st.dataframe(pd.DataFrame(registry_rows), width="stretch", hide_index=True)

        import_labels = {
            f"{item['source_name']} · {item['cleaned_rows']:,} rows · {item.get('currency_code') or 'Currency unset'} · {item['imported_at']}": item
            for item in saved_imports
        }
        col_sel, col_load, col_del, col_clear = st.columns([3, 1, 1, 1])
        selected_label = col_sel.selectbox(
            "Session datasets",
            ["Choose a session dataset"] + list(import_labels),
            label_visibility="collapsed",
            key="saved_dataset_select",
        )
        disabled = selected_label == "Choose a session dataset"
        if col_load.button("Load Dataset", disabled=disabled, width="stretch"):
            try:
                entry = import_labels[selected_label]
                activate_saved_dataset(db_ops, entry["dataset_id"])
                st.success(
                    f"Activated '{entry['source_name']}' ({entry['cleaned_rows']:,} rows) from temporary session memory."
                )
                st.rerun()
            except Exception as exc:
                logger.exception("Session dataset switch failed")
                st.error(f"Could not switch session dataset: {exc}")

        if col_del.button("Remove", disabled=disabled, width="stretch"):
            entry = import_labels[selected_label]
            workspace.delete_dataset(entry["dataset_id"])
            if st.session_state.upload_fingerprint == entry["dataset_id"]:
                st.session_state.data_loaded = False
                st.session_state.cleaned_data = None
                st.session_state.source_data = None
                st.session_state.source_name = None
                st.session_state.upload_fingerprint = None
                st.session_state.cleaning_report = None
                st.session_state.active_currency_code = None
                st.session_state.active_currency_symbol = ""
                st.session_state.currency_status = "unset"
                st.session_state.source_currency_code = None
                st.session_state.custom_fx_rates = {}
                clear_downstream_analysis()
            st.success(f"Removed '{entry['source_name']}' from temporary session workspace.")
            st.rerun()

        if col_clear.button("Clear All", width="stretch"):
            clear_session_workspace()
            st.success("Cleared all temporary datasets and scratch files from this session.")
            st.rerun()

    # 2. Upload any retail dataset (CSV / XLSX / XLS)
    st.subheader("Upload Retail Transaction File")
    uploaded_file = st.file_uploader(
        "Upload CSV, XLSX, or XLS file",
        type=["csv", "xlsx", "xls"],
        help="Required concepts: customer ID, invoice/order ID, transaction date, quantity, and unit/selling price.",
    )

    if uploaded_file is not None:
        raw_bytes = uploaded_file.getvalue()
        file_hash = DataLoader.compute_sha256(raw_bytes)
        if file_hash != st.session_state.last_uploaded_hash:
            try:
                raw_df, metadata = DataLoader.load_uploaded_bytes(
                    raw_bytes, uploaded_file.name
                )
                st.session_state.last_uploaded_hash = file_hash
                st.session_state.source_data = raw_df
                st.session_state.source_name = uploaded_file.name
                st.session_state.upload_fingerprint = metadata["sha256"]
                st.session_state.cleaned_data = None
                st.session_state.cleaning_report = None
                st.session_state.column_mapping = {}
                st.session_state.active_currency_code = None
                st.session_state.active_currency_symbol = ""
                st.session_state.currency_status = "unset"
                st.session_state.source_currency_code = None
                st.session_state.custom_fx_rates = {}
                st.session_state.data_loaded = False
                clear_downstream_analysis()
                st.success(
                    f"Loaded {metadata['rows']:,} rows and {metadata['columns']} columns "
                    f"from {uploaded_file.name}."
                )
            except Exception as exc:
                logger.exception("File upload failed")
                st.error(f"Could not read uploaded file: {exc}")

    raw_data: pd.DataFrame | None = st.session_state.source_data
    if raw_data is None:
        st.info("Load the Synthetic Indian Retail Demo above or upload a retail CSV/Excel dataset.")
        return

    st.caption(
        f"Active Source: **{st.session_state.source_name}** · "
        f"{len(raw_data):,} rows · {len(raw_data.columns)} columns"
    )

    with st.expander("Preview Source Rows (Top 10)", expanded=not st.session_state.data_loaded):
        preview = raw_data.head(10).copy()
        for col in preview.columns:
            if preview[col].dtype == object:
                preview[col] = preview[col].astype("string")
        st.dataframe(preview, width="stretch")

    # 3. Automatic Column Detection, Manual Mapping & Currency Selection
    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        st.subheader("Automatic Column Detection & Mapping")
        detected = DataCleaning.detect_all_columns(raw_data)
        cols = list(raw_data.columns)
        mapping: dict[str, str | None] = {}

        st.markdown("**Required Fields (All 5 required for RFM & Revenue Analytics)**")
        req_cols_ui = st.columns(len(REQUIRED_COLUMNS))
        for field, ui_col in zip(REQUIRED_COLUMNS, req_cols_ui):
            default_col = detected.get(field)
            idx = cols.index(default_col) + 1 if default_col in cols else 0
            mapping[field] = ui_col.selectbox(
                field,
                options=[None] + cols,
                index=idx,
                format_func=lambda v: "Select column..." if v is None else str(v),
                key=f"map_req_{st.session_state.upload_fingerprint}_{field}",
            )

        st.markdown("**Optional Fields (Recommended for SKU, Category, Location, Payment, Discount & Currency)**")
        for chunk_start in range(0, len(OPTIONAL_COLUMNS), 5):
            chunk = OPTIONAL_COLUMNS[chunk_start : chunk_start + 5]
            opt_cols_ui = st.columns(5)
            for field, ui_col in zip(chunk, opt_cols_ui):
                default_col = detected.get(field)
                idx = cols.index(default_col) + 1 if default_col in cols else 0
                mapping[field] = ui_col.selectbox(
                    OPTIONAL_DISPLAY_LABELS.get(field, field),
                    options=[None] + cols,
                    index=idx,
                    format_func=lambda v: "Not mapped" if v is None else str(v),
                    key=f"map_opt_{st.session_state.upload_fingerprint}_{field}",
                )

        missing_req = [f for f in REQUIRED_COLUMNS if mapping.get(f) is None]
        chosen = [v for v in mapping.values() if v is not None]
        has_duplicates = len(chosen) != len(set(chosen))

        if missing_req:
            st.warning(
                "Required columns not yet mapped: "
                + ", ".join(missing_req)
                + ". Map each required field above before cleaning."
            )
        elif has_duplicates:
            st.warning("Each mapped field must point to a distinct source column.")

        # Currency inspection or explicit user selection
        st.markdown("**Currency Configuration**")
        mapped_currency_col = mapping.get("Currency")
        currency_probe = DataCleaning.inspect_currency_column(raw_data, mapped_currency_col)

        selected_currency_code: str | None = None
        selected_currency_symbol = ""
        selected_currency_status = currency_probe["status"]

        if currency_probe["status"] == "detected_single":
            selected_currency_code = currency_probe["currency_code"]
            selected_currency_symbol = currency_probe["currency_symbol"]
            st.success(
                f"Detected single currency from '{mapped_currency_col}': "
                f"**{selected_currency_code} ({selected_currency_symbol.strip()})**"
            )
        else:
            if currency_probe["status"] == "mixed_currency":
                counts_str = ", ".join(
                    f"{k}: {v:,}" for k, v in currency_probe["counts"].items()
                )
                st.warning(
                    f"Multiple currencies found in '{mapped_currency_col}' ({counts_str}). "
                    "Select the reporting currency label for this dataset."
                )
            else:
                st.info(
                    "No single currency column detected. Choose the dataset currency below "
                    "(never assumed automatically)."
                )

            currency_options = ["Select currency later..."] + [
                item["label"] for item in SUPPORTED_CURRENCIES.values()
            ] + ["Other (Custom)"]
            currency_codes = [None] + list(SUPPORTED_CURRENCIES.keys()) + ["OTHER"]
            c_col1, c_col2 = st.columns([2, 1])
            choice_idx = c_col1.selectbox(
                "Dataset Currency",
                range(len(currency_options)),
                format_func=lambda idx: currency_options[idx],
                key=f"dm_currency_select_{st.session_state.upload_fingerprint}",
            )
            chosen_code = currency_codes[choice_idx]
            if chosen_code == "OTHER":
                custom_code = c_col2.text_input(
                    "Custom Code (e.g. CHF)",
                    max_chars=8,
                    key=f"dm_custom_code_{st.session_state.upload_fingerprint}",
                ).strip().upper()
                custom_sym = c_col2.text_input(
                    "Symbol (optional)",
                    max_chars=6,
                    key=f"dm_custom_sym_{st.session_state.upload_fingerprint}",
                ).strip()
                if custom_code:
                    selected_currency_code = custom_code
                    selected_currency_symbol = custom_sym or f"{custom_code} "
                    selected_currency_status = "user_selected"
            elif chosen_code is not None:
                selected_currency_code = chosen_code
                selected_currency_symbol = SUPPORTED_CURRENCIES[chosen_code]["symbol"]
                selected_currency_status = "user_selected"

        if st.button(
            "Validate, Clean & Activate for Session",
            type="primary",
            disabled=bool(missing_req or has_duplicates),
        ):
            try:
                with st.spinner("Validating and cleaning dataset in temporary session memory..."):
                    mapped_df = DataCleaning.apply_column_mapping(raw_data, mapping)
                    cleaned_df, quality_report = DataCleaning.clean_transaction_data(
                        mapped_df
                    )
                st.session_state.cleaned_data = cleaned_df
                st.session_state.cleaning_report = quality_report
                st.session_state.column_mapping = mapping
                st.session_state.active_currency_code = selected_currency_code
                st.session_state.active_currency_symbol = selected_currency_symbol
                st.session_state.currency_status = selected_currency_status
                st.session_state.source_currency_code = (
                    selected_currency_code if selected_currency_status == "detected_single" else None
                )
                st.session_state.custom_fx_rates = {}
                st.session_state.data_loaded = True
                clear_downstream_analysis()

                saved_count = workspace.save_dataset_import(
                    cleaned_df=cleaned_df,
                    dataset_id=str(st.session_state.upload_fingerprint),
                    source_name=str(st.session_state.source_name or "uploaded"),
                    quality_report=quality_report,
                    column_mapping=mapping,
                    currency_code=selected_currency_code,
                    currency_symbol=selected_currency_symbol,
                    currency_status=selected_currency_status,
                    processing_status="cleaned",
                )
                st.success(
                    f"Activated {saved_count:,} cleaned transactions in temporary session memory (not stored in database)."
                )
                st.rerun()
            except (ValueError, KeyError) as val_exc:
                st.error(f"Data validation failed: {val_exc}")
            except Exception as exc:
                logger.exception("Unexpected cleaning error")
                st.error(f"Unexpected error during cleaning: {exc}")

    # 4. Data Quality Dashboard
    report = st.session_state.cleaning_report
    if report is not None:
        st.markdown("---")
        st.subheader("Data Quality Dashboard")
        render_kpi_row(
            [
                {
                    "label": "Source Rows",
                    "value": f"{report['original_rows']:,}",
                    "subtext": "Original file records",
                },
                {
                    "label": "Clean Rows",
                    "value": f"{report['rows_after_cleaning']:,}",
                    "subtext": f"{report.get('retention_pct', 0):.1f}% retained",
                },
                {
                    "label": "Duplicates Removed",
                    "value": f"{report.get('duplicates_removed', 0):,}",
                    "subtext": "Exact row duplicates",
                },
                {
                    "label": "Returns & Cancellations",
                    "value": f"{report.get('return_rows', 0) + report.get('cancelled_invoice_rows', 0):,}",
                    "subtext": f"{report.get('return_rows', 0):,} returns · {report.get('cancelled_invoice_rows', 0):,} C-invoices",
                },
            ]
        )

        st.plotly_chart(plot_quality_breakdown(report), width="stretch")

        for warning_msg in report.get("warnings", []):
            st.warning(warning_msg)

        if st.session_state.cleaned_data is not None:
            st.subheader("Cleaned Data Preview (Top 10)")
            st.dataframe(st.session_state.cleaned_data.head(10), width="stretch")
