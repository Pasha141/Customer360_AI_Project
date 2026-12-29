"""Tests for CustomerAnalytics, SalesAnalytics, InsightsEngine, and ReportGenerator."""

from __future__ import annotations

import io

import pandas as pd

from core.customer_analytics import CustomerAnalytics
from core.insights import InsightsEngine
from core.report_generator import ReportGenerator
from core.rfm_engine import RFMEngine
from core.sales_analytics import SalesAnalytics
from core.segmentation import CustomerSegmentation


def _sample_transactions() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "CustomerID": ["17850", "17850", "13047", "13047", "12583"],
            "InvoiceNo": ["536365", "536366", "536367", "C536368", "536369"],
            "InvoiceDate": pd.to_datetime(
                [
                    "2025-01-10",
                    "2025-02-14",
                    "2025-01-15",
                    "2025-01-20",
                    "2025-03-01",
                ]
            ),
            "Quantity": [2, 3, 4, -1, 5],
            "UnitPrice": [10.0, 20.0, 15.0, 15.0, 12.0],
            "StockCode": ["SKU1", "SKU2", "SKU1", "SKU1", "SKU3"],
            "Description": ["Item 1", "Item 2", "Item 1", "Item 1", "Item 3"],
            "Country": ["United Kingdom", "United Kingdom", "France", "France", "Germany"],
        }
    )


def test_customer_lookup_sales_pareto_and_reports() -> None:
    df = _sample_transactions()
    kpis = CustomerAnalytics.get_overview_kpis(df)
    assert kpis["total_customers"] == 3
    assert kpis["total_completed_orders"] == 4
    assert kpis["refund_amount"] == 15.0

    rfm_df, _ = RFMEngine(analysis_date="2025-03-10").calculate_rfm(df)
    segmented = CustomerSegmentation.segment_customers(rfm_df)

    # Padded string lookup must match cleanly
    profile = CustomerAnalytics.lookup_customer(df, " 17850 ", rfm_df=segmented)
    assert profile["found"] is True
    assert profile["completed_orders"] == 2
    assert profile["net_spend"] == 80.0

    cohorts, matrix = CustomerAnalytics.calculate_cohort_retention(df)
    assert not cohorts.empty
    assert not matrix.empty

    products = SalesAnalytics.product_performance(df)
    assert not products.empty
    pareto_df, pareto_summary = SalesAnalytics.pareto_revenue_analysis(df)
    assert not pareto_df.empty
    assert pareto_summary["top_20_pct_revenue_share"] > 0

    insights = InsightsEngine.generate_executive_insights(
        kpis=kpis,
        segment_summary=CustomerSegmentation.summarize_segments(segmented),
        monthly_trend=SalesAnalytics.monthly_revenue_trend(df),
        pareto_summary=pareto_summary,
        country_summary=SalesAnalytics.country_performance(df),
    )
    assert len(insights) >= 2

    # Formula injection sanitization & Excel round-trip
    malicious = pd.DataFrame({"Customer ID": ["=SUM(A1:A2)"], "Monetary (£)": [100.0]})
    csv_text = ReportGenerator.to_csv_bytes(malicious).decode("utf-8")
    assert "'=SUM(A1:A2)" in csv_text

    primary, sheets = ReportGenerator.build_report_bundle("Sales Analytics Report", df)
    assert not primary.empty
    xlsx_bytes = ReportGenerator.to_excel_bytes(sheets)
    parsed = pd.read_excel(io.BytesIO(xlsx_bytes), sheet_name="Sales Summary")
    assert not parsed.empty

    pdf_bytes = ReportGenerator.export_executive_summary_pdf(
        filtered_df=df,
        segmented_df=segmented,
        source_name="UnitTest Retail",
        currency_code="GBP",
        currency_symbol="£",
    )
    assert pdf_bytes.startswith(b"%PDF-1.4")
    assert b"%%EOF" in pdf_bytes[-64:]
    assert b"Executive Overview" in pdf_bytes
