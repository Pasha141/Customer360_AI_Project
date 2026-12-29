"""Formula-safe CSV and styled Olive Vintage Excel report generators with dynamic currency labels."""

from __future__ import annotations

import io
from typing import Any

import pandas as pd
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from core.customer_analytics import CustomerAnalytics
from core.sales_analytics import SalesAnalytics
from core.segmentation import CustomerSegmentation


class ReportGenerator:
    """Build sanitized, executive-ready CSV and multi-sheet Excel reports."""

    FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")

    @staticmethod
    def _currency_suffix(currency_symbol: str) -> str:
        cleaned = str(currency_symbol or "").strip()
        return f" ({cleaned})" if cleaned else ""

    @classmethod
    def sanitize_cell(cls, value: Any) -> Any:
        """Neutralize CSV/Excel formula injection on string cells without altering numbers."""
        if isinstance(value, str) and value.startswith(cls.FORMULA_PREFIXES):
            return "'" + value
        return value

    @classmethod
    def sanitize_dataframe(cls, df: pd.DataFrame) -> pd.DataFrame:
        """Return a copy with string columns sanitized against spreadsheet formula injection."""
        cleaned = df.copy()
        for col in cleaned.columns:
            if pd.api.types.is_string_dtype(cleaned[col]) or cleaned[col].dtype == object:
                cleaned[col] = cleaned[col].map(cls.sanitize_cell)
        return cleaned

    @classmethod
    def to_csv_bytes(cls, df: pd.DataFrame) -> bytes:
        """Serialize a DataFrame safely to UTF-8 CSV bytes."""
        safe_df = cls.sanitize_dataframe(df)
        return safe_df.to_csv(index=False).encode("utf-8")

    @classmethod
    def to_excel_bytes(
        cls,
        sheets: dict[str, pd.DataFrame] | pd.DataFrame,
        sheet_name: str = "Report",
    ) -> bytes:
        """Serialize one or more DataFrames into a styled Olive Vintage Excel workbook."""
        sheet_map = (
            {sheet_name: sheets} if isinstance(sheets, pd.DataFrame) else sheets
        )
        output = io.BytesIO()
        header_fill = PatternFill(
            start_color="343B27", end_color="343B27", fill_type="solid"
        )
        header_font = Font(color="F8F4E9", bold=True, name="Calibri", size=11)
        body_font = Font(color="343126", name="Calibri", size=10)

        with pd.ExcelWriter(output, engine="openpyxl") as writer:
            for raw_name, frame in sheet_map.items():
                safe_name = str(raw_name)[:31] or "Report"
                safe_df = cls.sanitize_dataframe(frame)
                safe_df.to_excel(writer, sheet_name=safe_name, index=False)
                ws = writer.sheets[safe_name]
                ws.freeze_panes = "A2"

                for col_idx, col_name in enumerate(safe_df.columns, start=1):
                    header_cell = ws.cell(row=1, column=col_idx)
                    header_cell.fill = header_fill
                    header_cell.font = header_font
                    header_cell.alignment = Alignment(
                        horizontal="left", vertical="center"
                    )

                    col_values = [str(col_name)] + [
                        str(v) for v in safe_df[col_name].head(200).tolist()
                    ]
                    max_len = max((len(v) for v in col_values), default=10)
                    ws.column_dimensions[get_column_letter(col_idx)].width = min(
                        max(max_len + 4, 12), 45
                    )

                for row_cells in ws.iter_rows(min_row=2):
                    for cell in row_cells:
                        cell.font = body_font

        return output.getvalue()

    @classmethod
    def build_rfm_report_table(
        cls,
        segmented_df: pd.DataFrame,
        currency_symbol: str = "",
    ) -> pd.DataFrame:
        """Format customer-level RFM results for presentation and export."""
        suffix = cls._currency_suffix(currency_symbol)
        monetary_col = f"Monetary{suffix}"
        cols = [
            col
            for col in (
                "customer_id",
                "segment_label",
                "recency",
                "frequency",
                "monetary",
                "R_score",
                "F_score",
                "M_score",
                "RFM_Score",
                "RFM_Code",
                "last_purchase_date",
            )
            if col in segmented_df.columns
        ]
        renamed = segmented_df[cols].rename(
            columns={
                "customer_id": "Customer ID",
                "segment_label": "Segment",
                "recency": "Recency (Days)",
                "frequency": "Frequency (Orders)",
                "monetary": monetary_col,
                "R_score": "R Score",
                "F_score": "F Score",
                "M_score": "M Score",
                "RFM_Score": "RFM Score",
                "RFM_Code": "RFM Code",
                "last_purchase_date": "Last Purchase Date",
            }
        )
        return renamed.sort_values(monetary_col, ascending=False).reset_index(
            drop=True
        )

    @classmethod
    def build_report_bundle(
        cls,
        report_type: str,
        filtered_df: pd.DataFrame,
        segmented_df: pd.DataFrame | None = None,
        currency_symbol: str = "",
    ) -> tuple[pd.DataFrame, dict[str, pd.DataFrame]]:
        """Generate primary display table and multi-sheet Excel bundle for a report type."""
        suffix = cls._currency_suffix(currency_symbol)

        if report_type == "Customer RFM Report":
            if segmented_df is None or segmented_df.empty:
                raise ValueError("RFM data is required for Customer RFM Report.")
            primary = cls.build_rfm_report_table(
                segmented_df, currency_symbol=currency_symbol
            )
            return primary, {"Customer RFM": primary}

        if report_type == "Customer Segmentation Report":
            if segmented_df is None or segmented_df.empty:
                raise ValueError("RFM data is required for Customer Segmentation Report.")
            seg_summary = CustomerSegmentation.summarize_segments(segmented_df)
            customers = cls.build_rfm_report_table(
                segmented_df, currency_symbol=currency_symbol
            )
            return seg_summary, {
                "Segment Summary": seg_summary,
                "Customer Assignments": customers,
            }

        if report_type == "High-Value Customer Report":
            if segmented_df is None or segmented_df.empty:
                raise ValueError("RFM data is required for High-Value Customer Report.")
            threshold = float(segmented_df["monetary"].quantile(0.80))
            hv = segmented_df.loc[segmented_df["monetary"] >= threshold].copy()
            primary = cls.build_rfm_report_table(hv, currency_symbol=currency_symbol)
            summary = pd.DataFrame(
                [
                    {
                        "Metric": f"High-Value Cutoff (Top 20% Monetary{suffix})",
                        "Value": round(threshold, 2),
                    },
                    {"Metric": "High-Value Customer Count", "Value": int(len(primary))},
                    {
                        "Metric": f"Combined Net Monetary{suffix}",
                        "Value": round(float(hv["monetary"].sum()), 2),
                    },
                ]
            )
            return primary, {"Executive Summary": summary, "High-Value Customers": primary}

        if report_type == "Customer Retention Report":
            cohorts, matrix = CustomerAnalytics.calculate_cohort_retention(filtered_df)
            if cohorts.empty:
                raise ValueError("No eligible completed purchases for retention analysis.")
            matrix_export = matrix.reset_index()
            return cohorts, {
                "Cohort Retention": cohorts,
                "Retention Matrix": matrix_export,
            }

        if report_type == "Sales Analytics Report":
            kpis = CustomerAnalytics.get_overview_kpis(filtered_df)
            kpi_df = pd.DataFrame(
                [
                    {"Metric": f"Net Revenue{suffix}", "Value": kpis["total_net_revenue"]},
                    {
                        "Metric": f"Gross Completed Sales{suffix}",
                        "Value": kpis["gross_sales_revenue"],
                    },
                    {"Metric": f"Returns / Refunds{suffix}", "Value": kpis["refund_amount"]},
                    {"Metric": "Completed Orders", "Value": kpis["total_completed_orders"]},
                    {"Metric": f"Average Order Value{suffix}", "Value": kpis["aov"]},
                    {
                        "Metric": "Purchasing Customers",
                        "Value": kpis["completed_order_customers"],
                    },
                    {
                        "Metric": "Repeat Customer Rate (%)",
                        "Value": round(kpis["repeat_customer_rate"] * 100, 2),
                    },
                ]
            )
            monthly = SalesAnalytics.monthly_revenue_trend(filtered_df)
            products = SalesAnalytics.product_performance(filtered_df, top_n=50)
            countries = SalesAnalytics.country_performance(filtered_df)
            sheets: dict[str, pd.DataFrame] = {
                "Sales Summary": kpi_df,
                "Monthly Revenue": monthly,
            }
            if not products.empty:
                sheets["Top Products"] = products
            if not countries.empty:
                sheets["Location Revenue"] = countries
            return monthly, sheets

        if report_type == "Predictive Churn Report":
            from core.predictive_analytics import PredictiveAnalytics

            pred = PredictiveAnalytics.train_and_evaluate_churn_models(
                filtered_df, save_model=False
            )
            if not pred.get("available"):
                raise ValueError(
                    str(pred.get("reason") or "Insufficient history for Predictive Churn Report.")
                )
            preds_df = pred["predictions_df"]
            comp_df = pred["comparison_df"]
            timing_df = PredictiveAnalytics.estimate_next_purchase_timing(filtered_df)
            return preds_df, {
                "Churn Predictions": preds_df,
                "Model Comparison": comp_df,
                "Reorder Timing": timing_df,
            }

        if report_type == "AI Executive Report":
            return cls.build_ai_executive_report(
                filtered_df=filtered_df,
                segmented_df=segmented_df,
                currency_symbol=currency_symbol,
            )

        raise ValueError(f"Unsupported report type: {report_type}")

    @staticmethod
    def _pdf_safe_text(value: Any) -> str:
        text = str(value)
        for src, dst in (
            ("₹", "INR "),
            ("£", "GBP "),
            ("€", "EUR "),
            ("¥", "JPY "),
            ("—", "-"),
            ("–", "-"),
            ("°", " deg"),
        ):
            text = text.replace(src, dst)
        return "".join(ch if 32 <= ord(ch) <= 126 else " " for ch in text)

    @staticmethod
    def _wrap_pdf_lines(text: str, width: int = 92) -> list[str]:
        """Word-wrap ASCII text cleanly for PDF line rendering."""
        import textwrap

        cleaned = " ".join(str(text).split())
        if not cleaned:
            return []
        return textwrap.wrap(cleaned, width=width, break_long_words=True, break_on_hyphens=False)

    @classmethod
    def to_pdf_bytes(
        cls,
        title: str,
        df: pd.DataFrame,
        subtitle: str = "",
        sections: list[dict[str, Any]] | None = None,
    ) -> bytes:
        """Build a valid Olive Vintage PDF 1.4 report (pure Python Helvetica fallback)."""
        lines: list[tuple[str, int, str]] = []

        for sec in sections or []:
            sec_title = cls._pdf_safe_text(sec.get("title", ""))
            if sec_title:
                lines.append((sec_title, 11, "bold"))
            body = cls._pdf_safe_text(sec.get("body", ""))
            for wrapped in cls._wrap_pdf_lines(body, width=90):
                lines.append((wrapped, 9, "body"))
            for bullet in sec.get("bullets") or []:
                b_lines = cls._wrap_pdf_lines(cls._pdf_safe_text(f"- {bullet}"), width=88)
                for bl in b_lines:
                    lines.append((bl, 9, "muted"))
            lines.append(("", 6, "body"))

        if df is not None and not df.empty:
            lines.append(("Data Summary Table", 11, "bold"))
            cols = list(df.columns)[:6]
            col_cap = 26 if len(cols) <= 3 else 17
            header_line = " | ".join(cls._pdf_safe_text(c)[:col_cap].ljust(col_cap) for c in cols)
            lines.append((header_line, 8, "bold"))
            lines.append(("-" * min(len(header_line), 96), 8, "muted"))
            for _, row in df.head(35).iterrows():
                row_txt = " | ".join(
                    cls._pdf_safe_text(row[c])[:col_cap].ljust(col_cap) for c in cols
                )
                lines.append((row_txt, 8, "body"))

        pages: list[list[tuple[str, int, str]]] = []
        cur_page: list[tuple[str, int, str]] = []
        y_cursor = 730  # reserve top banner on page 1
        for txt, sz, style in lines:
            step = sz + 5
            if y_cursor - step < 52:
                pages.append(cur_page)
                cur_page = []
                y_cursor = 785
            cur_page.append((txt, sz, style))
            y_cursor -= step
        if cur_page or not pages:
            pages.append(cur_page)

        # Pure-Python PDF 1.4 writer with Olive Vintage header banner & page footers
        objects: list[bytes] = []

        def _add_obj(data: bytes) -> int:
            objects.append(data)
            return len(objects)

        font_regular_id = _add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
        font_bold_id = _add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
        page_ids: list[int] = []
        pages_placeholder_id = _add_obj(b"<<>>")  # replaced below

        safe_title = cls._pdf_safe_text(title).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        safe_sub_lines = cls._wrap_pdf_lines(cls._pdf_safe_text(subtitle), width=92)[:2]
        total_pages = len(pages)

        for page_idx, page_lines in enumerate(pages, start=1):
            stream_cmds: list[str] = []
            if page_idx == 1:
                # Dark olive banner (#343B27) + antique gold accent line (#A58A5A)
                stream_cmds.append("q 0.204 0.231 0.153 rg 0 762 595 80 re f Q")
                stream_cmds.append("q 0.647 0.541 0.353 rg 0 759 595 3 re f Q")
                stream_cmds.append("BT 0.973 0.957 0.914 rg")
                stream_cmds.append(f"/F2 15 Tf 40 806 Td ({safe_title}) Tj -40 -806 Td")
                sub_y = 786
                for sl in safe_sub_lines:
                    esc_sl = sl.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                    stream_cmds.append(f"/F1 9 Tf 40 {sub_y} Td ({esc_sl}) Tj -40 -{sub_y} Td")
                    sub_y -= 12
                stream_cmds.append("ET")
                y_pos = 730
            else:
                y_pos = 785

            stream_cmds.append("BT")
            for txt, sz, style in page_lines:
                if txt:
                    escaped = txt.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                    font_ref = "/F2" if style == "bold" else "/F1"
                    color = (
                        "0.204 0.231 0.153 rg"
                        if style == "bold"
                        else ("0.510 0.475 0.408 rg" if style == "muted" else "0.204 0.192 0.149 rg")
                    )
                    stream_cmds.append(f"{color} {font_ref} {sz} Tf 40 {y_pos} Td ({escaped}) Tj -40 -{y_pos} Td")
                y_pos -= sz + 5

            footer = f"Customer360 AI Executive Report  |  Page {page_idx} of {total_pages}"
            stream_cmds.append(f"0.510 0.475 0.408 rg /F1 8 Tf 40 26 Td ({footer}) Tj -40 -26 Td")
            stream_cmds.append("ET")

            stream_bytes = "\n".join(stream_cmds).encode("latin-1", errors="replace")
            content_id = _add_obj(
                f"<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
                + stream_bytes
                + b"\nendstream"
            )
            page_id = _add_obj(
                f"<< /Type /Page /Parent {pages_placeholder_id} 0 R /MediaBox [0 0 595 842] "
                f"/Resources << /Font << /F1 {font_regular_id} 0 R /F2 {font_bold_id} 0 R >> >> /Contents {content_id} 0 R >>".encode("ascii")
            )
            page_ids.append(page_id)

        kids = " ".join(f"{pid} 0 R" for pid in page_ids)
        objects[pages_placeholder_id - 1] = (
            f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")
        )
        catalog_id = _add_obj(f"<< /Type /Catalog /Pages {pages_placeholder_id} 0 R >>".encode("ascii"))

        out = bytearray(b"%PDF-1.4\n")
        offsets: list[int] = [0]
        for idx, obj in enumerate(objects, start=1):
            offsets.append(len(out))
            out.extend(f"{idx} 0 obj\n".encode("ascii"))
            out.extend(obj)
            out.extend(b"\nendobj\n")

        xref_pos = len(out)
        out.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
        out.extend(b"0000000000 65535 f \n")
        for off in offsets[1:]:
            out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
        out.extend(
            f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_id} 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
        )
        return bytes(out)

    @classmethod
    def build_ai_executive_report(
        cls,
        filtered_df: pd.DataFrame,
        segmented_df: pd.DataFrame | None = None,
        currency_code: str | None = None,
        currency_symbol: str = "",
        fx_note: str = "",
    ) -> tuple[pd.DataFrame, dict[str, pd.DataFrame]]:
        """Build the 7-section AI Executive Report dataframe & multi-sheet Excel dictionary."""
        from core.ai_bi import AIBusinessIntelligence, build_sanitized_analytics_context
        from core.insights import InsightsEngine

        suffix = cls._currency_suffix(currency_symbol)
        kpis = CustomerAnalytics.get_overview_kpis(filtered_df)
        monthly = SalesAnalytics.monthly_revenue_trend(filtered_df)
        _, pareto_summary = SalesAnalytics.pareto_revenue_analysis(filtered_df)
        products = SalesAnalytics.product_performance(filtered_df, top_n=25)
        countries = SalesAnalytics.country_performance(filtered_df)
        categories = SalesAnalytics.category_performance(filtered_df)
        period_cmp = InsightsEngine.build_period_comparison(monthly)
        seg_summary = (
            CustomerSegmentation.summarize_segments(segmented_df)
            if segmented_df is not None and not segmented_df.empty
            else pd.DataFrame()
        )

        ctx = build_sanitized_analytics_context(
            source_name="Active Dataset",
            currency_code=currency_code,
            currency_symbol=currency_symbol,
            kpis=kpis,
            segment_summary=seg_summary if not seg_summary.empty else None,
            monthly_trend=monthly,
            top_products=products,
            location_summary=countries,
            category_summary=categories,
            pareto_summary=pareto_summary,
            period_comparison=period_cmp,
        )
        findings = AIBusinessIntelligence.generate_nine_area_findings(
            ctx, currency_code=currency_code, currency_symbol=currency_symbol
        )

        exec_rows = [
            {
                "Section #": 1,
                "Section": "Executive Summary & Currency Provenance",
                "Summary": f"Net revenue {kpis['total_net_revenue']:,.2f}{suffix} across {kpis['total_completed_orders']:,} completed orders ({kpis['completed_order_customers']:,} active buyers). {fx_note}".strip(),
            },
            {
                "Section #": 2,
                "Section": "Revenue & Customer Performance",
                "Summary": f"Gross {kpis['gross_sales_revenue']:,.2f}{suffix}, Refunds {kpis['refund_amount']:,.2f}{suffix}, AOV {kpis['aov']:,.2f}{suffix}, Repeat rate {kpis['repeat_customer_rate']:.1%}.",
            },
            {
                "Section #": 3,
                "Section": "Key AI Business Analyst Findings (9 Areas)",
                "Summary": "; ".join(f"{f['area_title']}: {f['what_happened']}" for f in findings[:4]),
            },
            {
                "Section #": 4,
                "Section": "11-Segment RFM Analysis",
                "Summary": (
                    f"{len(seg_summary)} lifecycle segments scored; top revenue group: {seg_summary.sort_values('Revenue Contribution', ascending=False).iloc[0]['Segment']}."
                    if not seg_summary.empty
                    else "Run RFM Analytics to populate segment breakdown."
                ),
            },
            {
                "Section #": 5,
                "Section": "Churn & Retention Risks",
                "Summary": f"Pareto top 20% share: {pareto_summary.get('top_20_pct_revenue_share', 0.0):.1f}% ({pareto_summary.get('customers_for_80_pct', 0):,} customers reach 80%).",
            },
            {
                "Section #": 6,
                "Section": "Product & Regional Opportunities",
                "Summary": (
                    f"Top SKU: {products.iloc[0].get('description') or products.iloc[0].get('product_code')}; Top market: {countries.iloc[0]['country']}."
                    if not products.empty and not countries.empty
                    else "Product/location columns summarized on dedicated worksheets."
                ),
            },
            {
                "Section #": 7,
                "Section": "Recommended Actions",
                "Summary": "Prioritize win-back offers for At Risk & Cannot Lose Them; protect Champions with VIP perks; automate 2nd-order nudges.",
            },
        ]
        summary_df = pd.DataFrame(exec_rows)
        findings_df = pd.DataFrame(
            [
                {
                    "Area #": f["area_number"],
                    "Strategic Area": f["area_title"],
                    "What Happened": f["what_happened"],
                    "Verified Data Facts": " | ".join(f["verified_data_facts"]),
                    "AI Interpretation": f["ai_interpretation"],
                    "Recommended Actions": " | ".join(f["recommended_actions"]),
                }
                for f in findings
            ]
        )

        sheets: dict[str, pd.DataFrame] = {
            "Executive Summary": summary_df,
            "AI Analyst 9 Areas": findings_df,
            "Monthly Revenue": monthly,
        }
        if not seg_summary.empty:
            sheets["11 Segment Analysis"] = seg_summary
        if not products.empty:
            sheets["Top Products"] = products
        if not countries.empty:
            sheets["Regional Performance"] = countries
        return summary_df, sheets

    @classmethod
    def export_executive_summary_pdf(
        cls,
        filtered_df: pd.DataFrame,
        segmented_df: pd.DataFrame | None = None,
        source_name: str = "Active Dataset",
        currency_code: str | None = None,
        currency_symbol: str = "",
        fx_note: str = "",
        predictive_result: dict[str, Any] | None = None,
        date_range_label: str | None = None,
    ) -> bytes:
        """Generate a complete Executive Summary PDF report strictly from active dataset calculations."""
        from core.ai_bi import AIBusinessIntelligence, build_sanitized_analytics_context
        from core.insights import InsightsEngine

        if filtered_df is None or filtered_df.empty:
            raise ValueError("Cleaned transaction data is required to export the Executive Summary PDF.")

        suffix = cls._currency_suffix(currency_symbol)
        kpis = CustomerAnalytics.get_overview_kpis(filtered_df)
        monthly = SalesAnalytics.monthly_revenue_trend(filtered_df)
        _, pareto_summary = SalesAnalytics.pareto_revenue_analysis(filtered_df)
        products = SalesAnalytics.product_performance(filtered_df, top_n=10)
        countries = SalesAnalytics.country_performance(filtered_df)
        categories = SalesAnalytics.category_performance(filtered_df)
        period_cmp = InsightsEngine.build_period_comparison(monthly)
        seg_summary = (
            CustomerSegmentation.summarize_segments(segmented_df)
            if segmented_df is not None and not segmented_df.empty
            else pd.DataFrame()
        )
        story = InsightsEngine.build_executive_story(
            kpis=kpis,
            period_comparison=period_cmp,
            segment_summary=seg_summary if not seg_summary.empty else None,
            products_df=products,
            country_summary=countries,
            currency=currency_symbol,
        )
        ctx = build_sanitized_analytics_context(
            source_name=source_name,
            currency_code=currency_code,
            currency_symbol=currency_symbol,
            kpis=kpis,
            segment_summary=seg_summary if not seg_summary.empty else None,
            monthly_trend=monthly,
            top_products=products,
            location_summary=countries,
            category_summary=categories,
            predictive_summary=predictive_result,
            pareto_summary=pareto_summary,
            period_comparison=period_cmp,
        )
        findings = AIBusinessIntelligence.generate_nine_area_findings(
            ctx, currency_code=currency_code, currency_symbol=currency_symbol
        )

        if not date_range_label and not monthly.empty:
            date_range_label = f"{monthly['month'].iloc[0]} to {monthly['month'].iloc[-1]}"

        kpi_table = pd.DataFrame(
            [
                {"KPI Metric": f"Total Net Revenue{suffix}", "Value": f"{kpis['total_net_revenue']:,.2f}"},
                {"KPI Metric": f"Gross Completed Sales{suffix}", "Value": f"{kpis['gross_sales_revenue']:,.2f}"},
                {"KPI Metric": f"Returns / Refunds{suffix}", "Value": f"{kpis['refund_amount']:,.2f}"},
                {"KPI Metric": "Completed Orders", "Value": f"{kpis['total_completed_orders']:,}"},
                {"KPI Metric": "Purchasing Customers", "Value": f"{kpis['completed_order_customers']:,}"},
                {"KPI Metric": f"Average Order Value{suffix}", "Value": f"{kpis['aov']:,.2f}"},
                {"KPI Metric": "Repeat Purchase Rate", "Value": f"{kpis['repeat_customer_rate']:.1%}"},
                {
                    "KPI Metric": "Top 20% Revenue Share",
                    "Value": f"{pareto_summary.get('top_20_pct_revenue_share', 0.0):.1f}%",
                },
            ]
        )

        sections: list[dict[str, Any]] = [
            {
                "title": "1. Executive Overview & Business Story",
                "body": story["what"],
                "bullets": [
                    f"Drivers: {story['why']}",
                    f"Risk Focus: {story['who']}",
                    f"Growth Opportunity: {story['where']}",
                    f"Immediate Action: {story['next_step']}",
                ],
            },
            {
                "title": "2. Currency & Period Provenance",
                "body": (
                    f"Dataset: {source_name} | Display Currency: {currency_code or 'Unset'} | "
                    f"Timeline: {date_range_label or 'Active dataset'}."
                ),
                "bullets": [fx_note] if fx_note else [],
            },
            {
                "title": "3. Key AI Business Analyst Findings (9 Strategic Areas)",
                "body": "Verified data facts and recommended actions across core retail performance areas:",
                "bullets": [
                    f"{f['area_title']}: {f['what_happened']} -> Action: {f['recommended_actions'][0]}"
                    if f.get("recommended_actions")
                    else f"{f['area_title']}: {f['what_happened']}"
                    for f in findings
                ],
            },
        ]

        if not seg_summary.empty:
            active_segs = seg_summary.loc[seg_summary["Customers"] > 0].sort_values(
                "Revenue Contribution", ascending=False
            )
            sections.append(
                {
                    "title": "4. 11-Segment RFM Customer Breakdown",
                    "body": f"{len(active_segs)} active segments scored across {int(active_segs['Customers'].sum()):,} purchasing customers.",
                    "bullets": [
                        f"{r['Segment']}: {int(r['Customers']):,} buyers ({r['Customer Share (%)']:.1f}%), "
                        f"{r['Revenue Contribution']:,.0f}{suffix} ({r['Revenue Share (%)']:.1f}% share)"
                        for _, r in active_segs.head(6).iterrows()
                    ],
                }
            )

        if predictive_result and predictive_result.get("available"):
            preds_df = predictive_result.get("predictions_df")
            high_risk = (
                int((preds_df["churn_risk_tier"] == "High Risk").sum())
                if preds_df is not None and not preds_df.empty
                else 0
            )
            sections.append(
                {
                    "title": "5. Predictive Churn & Risk Outlook",
                    "body": (
                        f"Best Model: {predictive_result.get('best_model_name')} "
                        f"(Cutoff {predictive_result.get('cutoff_date')}, "
                        f"{predictive_result.get('prediction_window_days')}d horizon)."
                    ),
                    "bullets": [
                        f"Predicted High-Risk Accounts: {high_risk:,} | Observed Window Churn: {float(predictive_result.get('observed_churn_rate', 0.0)):.1%}",
                    ],
                }
            )

        subtitle = (
            f"{source_name} | Currency: {currency_code or 'Unset'} | "
            f"Period: {date_range_label or 'Active Timeline'}"
        )
        return cls.to_pdf_bytes(
            title="Customer360 AI - Executive Summary Report",
            df=kpi_table,
            subtitle=subtitle,
            sections=sections,
        )

    @classmethod
    def export_data_quality_pdf(
        cls,
        cleaned_df: pd.DataFrame,
        quality_report: dict[str, Any],
        source_name: str = "Active Dataset",
    ) -> bytes:
        """Export a dedicated pure-Python Olive Vintage Data Quality Audit PDF."""
        from core.diagnostics import build_dataset_diagnostic_report

        kpis = CustomerAnalytics.get_overview_kpis(cleaned_df)
        diag = build_dataset_diagnostic_report(cleaned_df, quality_report, kpis)
        health = diag["section_a_health"]
        sections = [
            {
                "title": "1. Dataset Health Score & Row Retention",
                "body": f"Dataset {source_name} scored {diag['health_score']}/100 ({diag['health_grade']}).",
                "bullets": [
                    f"Source Rows: {health['source_rows']:,} | Cleaned Rows: {health['cleaned_rows']:,} ({health['retention_pct']}% retained)",
                    f"Exact Duplicates Removed: {health['duplicates_removed']:,}",
                ],
            },
            {
                "title": "2. Tukey IQR Statistical Outlier Audit",
                "body": "Non-parametric 1.5x interquartile fences across transactional volume:",
                "bullets": [
                    f"{o['metric']}: Upper fence {o['upper_fence']}, Outliers {o['outlier_count']:,}, Max {o['max_observed']}"
                    for o in health.get("outliers", [])
                ],
            },
        ]
        summary_df = pd.DataFrame(health.get("outliers", []))
        return cls.to_pdf_bytes(
            title="Customer360 AI - Data Quality Audit Report",
            df=summary_df,
            subtitle=f"{source_name} | Health Score: {diag['health_score']}/100",
            sections=sections,
        )

    @classmethod
    def export_ai_intelligence_pdf(
        cls,
        filtered_df: pd.DataFrame,
        quality_report: dict[str, Any],
        segmented_df: pd.DataFrame | None = None,
        source_name: str = "Active Dataset",
        currency_code: str | None = None,
        currency_symbol: str = "",
    ) -> bytes:
        """Export a 12-section pure-Python AI Intelligence Report PDF."""
        from core.advanced_analytics import compute_market_basket_rules, detect_mad_anomalies
        from core.diagnostics import build_dataset_diagnostic_report

        kpis = CustomerAnalytics.get_overview_kpis(filtered_df)
        seg_summary = (
            CustomerSegmentation.summarize_segments(segmented_df)
            if segmented_df is not None and not segmented_df.empty
            else pd.DataFrame()
        )
        monthly = SalesAnalytics.monthly_revenue_trend(filtered_df)
        diag = build_dataset_diagnostic_report(
            filtered_df,
            quality_report,
            kpis,
            segment_summary=seg_summary if not seg_summary.empty else None,
            currency_symbol=currency_symbol,
        )
        basket_rules = compute_market_basket_rules(filtered_df, max_rules=6)
        anomalies = detect_mad_anomalies(monthly)

        sections = [
            {"title": "1. Cover & Executive Snapshot", "body": f"Dataset {source_name} | Health {diag['health_score']}/100 ({diag['health_grade']}).", "bullets": []},
            {"title": "2. Dataset Information", "body": f"Currency: {currency_code or 'Unset'} | Cleaned Rows: {len(filtered_df):,}.", "bullets": []},
            {"title": "3. Executive Summary", "body": diag["section_d_root_cause"]["verified_facts"][1], "bullets": []},
            {"title": "4. Data Quality Assessment", "body": f"Retained {diag['section_a_health']['retention_pct']}% of source records.", "bullets": []},
            {"title": "5. Business Performance Analysis", "body": f"Orders: {kpis['total_completed_orders']:,}, Buyers: {kpis['completed_order_customers']:,}, AOV: {kpis['aov']:,.2f}.", "bullets": []},
            {"title": "6. Identified Problems", "body": "Quantified commercial & hygiene signals:", "bullets": [f"[{p['severity']}] {p['title']}: {p['evidence']}" for p in diag["section_c_problems"]]},
            {"title": "7. Root Cause Analysis (Facts vs. Hypotheses)", "body": "Verified Facts:", "bullets": diag["section_d_root_cause"]["verified_facts"] + diag["section_d_root_cause"]["ai_hypotheses"]},
            {"title": "8. AI Solutions", "body": "Targeted commercial levers to expand repeat retention and protect top-decile accounts.", "bullets": []},
            {"title": "9. Predictive Analytics & Anomaly Feed", "body": f"Detected {len(anomalies)} MAD statistical anomalies across monthly series.", "bullets": [f"{a['period']}: {a['direction']} (z={a['modified_z_score']})" for a in anomalies[:4]]},
            {"title": "10. Charts & Market Basket Table", "body": f"Top {len(basket_rules)} cross-sell product association rules:", "bullets": [f"{r['antecedent']} -> {r['consequent']} (Lift {r['lift']}x, Conf {r['confidence_pct']}%)" for r in basket_rules[:4]]},
            {"title": "11. 0/30/60/90-Day Action Plan", "body": "Immediate through 90-day roadmap:", "bullets": diag["section_g_action_plan"]["immediate_0_7_days"] + diag["section_g_action_plan"]["30_days"]},
            {"title": "12. Model Methodology & Limitations", "body": "Deterministic RFM, Tukey IQR, MAD anomalies, and chronological churn holdout rules.", "bullets": []},
        ]
        summary_df = seg_summary if not seg_summary.empty else monthly
        return cls.to_pdf_bytes(
            title="Customer360 AI - 12-Section Intelligence Report",
            df=summary_df,
            subtitle=f"{source_name} | Currency: {currency_code or 'Unset'}",
            sections=sections,
        )



