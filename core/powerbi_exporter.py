"""Power BI Desktop export bundle: star-schema CSV tables, Data Dictionary, and DAX measures."""

from __future__ import annotations

import io
import zipfile
from typing import Any

import pandas as pd

from core.customer_analytics import CustomerAnalytics
from core.report_generator import ReportGenerator
from core.sales_analytics import SalesAnalytics
from core.segmentation import CustomerSegmentation

POWERBI_DATA_DICTIONARY = """# Customer360 AI — Power BI Integration Pack

> **Note:** This package exports clean, flat CSV star-schema tables, a data dictionary, and starter DAX measures. A binary `.pbix` template file is not included; import these CSV files directly in Power BI Desktop via **Home → Get Data → Text/CSV** and link tables on `customer_id` and `segment_key`.

## Included Tables
| File | Grain | Primary / Foreign Keys | Description |
|---|---|---|---|
| `fact_kpi_summary.csv` | Dataset | `dataset_name` | Executive revenue, order, AOV, refund, and repeat rate summary |
| `dim_customer_rfm.csv` | 1 row / customer | PK `customer_id`, FK `segment_key` | R, F, M metrics, 1–5 scores, RFM Code, Historical & Estimated Future CLV |
| `dim_segments.csv` | 1 row / segment | PK `segment_key` | 11 mutually exclusive priority-ordered segments + playbooks |
| `fact_cohort_retention.csv` | Cohort × Month | `cohort_month`, `cohort_index` | Acquisition cohort sizes and active retention rates |
| `dim_product_performance.csv` | 1 row / SKU | PK `product_code` | Product net revenue, gross sales, refund value, return rate % |
| `dim_regional_performance.csv` | 1 row / location | PK `country` | Location net revenue, customer count, completed orders, share % |
| `fact_predictive_scores.csv` | 1 row / customer | FK `customer_id` | Supervised churn probabilities and risk tiers (when history allows) |
"""

POWERBI_DAX_MEASURES = """// Customer360 AI — Starter Power BI DAX Measures
Total Net Revenue = SUM(fact_kpi_summary[total_net_revenue])
RFM Customer Count = COUNTROWS(dim_customer_rfm)
Avg Customer Monetary = AVERAGE(dim_customer_rfm[monetary])
Avg Recency Days = AVERAGE(dim_customer_rfm[recency])
High Risk Customer Count = CALCULATE(COUNTROWS(fact_predictive_scores), fact_predictive_scores[churn_risk_tier] = "High Risk")
Estimated Future CLV = SUM(dim_customer_rfm[estimated_future_clv_12m])
Weighted Cohort Retention = AVERAGE(fact_cohort_retention[retention_rate])
"""


class PowerBIExporter:
    """Build Power BI-ready flat CSV tables and documentation bundle."""

    @staticmethod
    def build_tables(
        cleaned_df: pd.DataFrame,
        segmented_df: pd.DataFrame | None = None,
        predictive_result: dict[str, Any] | None = None,
        source_name: str = "Active Dataset",
        currency_code: str | None = None,
    ) -> dict[str, pd.DataFrame]:
        """Generate normalized Power BI-ready DataFrames strictly from active dataset metrics."""
        kpis = CustomerAnalytics.get_overview_kpis(cleaned_df)
        kpi_df = pd.DataFrame(
            [
                {
                    "dataset_name": source_name,
                    "currency_code": currency_code or "Unset",
                    **kpis,
                }
            ]
        )

        clv_df = CustomerAnalytics.calculate_clv_estimates(cleaned_df, rfm_df=segmented_df)
        if segmented_df is not None and not segmented_df.empty:
            cust_rfm = segmented_df.merge(
                clv_df[
                    [
                        c
                        for c in (
                            "customer_id",
                            "observed_net_spend",
                            "estimated_historical_clv",
                            "estimated_future_clv_12m",
                        )
                        if c in clv_df.columns
                    ]
                ],
                on="customer_id",
                how="left",
            )
            dim_segments = CustomerSegmentation.summarize_segments(segmented_df)
        else:
            cust_rfm = clv_df
            dim_segments = pd.DataFrame(CustomerSegmentation.get_all_segments())

        cohorts_df, _ = CustomerAnalytics.calculate_cohort_retention(cleaned_df)
        products_df = SalesAnalytics.product_performance(cleaned_df, top_n=100)
        regional_df = SalesAnalytics.country_performance(cleaned_df)

        pred_df = (
            predictive_result["predictions_df"]
            if predictive_result and predictive_result.get("available")
            else pd.DataFrame(columns=["customer_id", "churn_probability", "churn_risk_tier"])
        )

        return {
            "fact_kpi_summary": kpi_df,
            "dim_customer_rfm": cust_rfm,
            "dim_segments": dim_segments,
            "fact_cohort_retention": cohorts_df,
            "dim_product_performance": products_df,
            "dim_regional_performance": regional_df,
            "fact_predictive_scores": pred_df,
        }

    @classmethod
    def to_zip_bytes(
        cls,
        cleaned_df: pd.DataFrame,
        segmented_df: pd.DataFrame | None = None,
        predictive_result: dict[str, Any] | None = None,
        source_name: str = "Active Dataset",
        currency_code: str | None = None,
    ) -> bytes:
        """Package all Power BI CSV tables, Data Dictionary, and DAX guide into a ZIP archive."""
        tables = cls.build_tables(
            cleaned_df=cleaned_df,
            segmented_df=segmented_df,
            predictive_result=predictive_result,
            source_name=source_name,
            currency_code=currency_code,
        )
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for name, frame in tables.items():
                zf.writestr(f"{name}.csv", ReportGenerator.to_csv_bytes(frame))
            zf.writestr("DATA_DICTIONARY.md", POWERBI_DATA_DICTIONARY.encode("utf-8"))
            zf.writestr("POWERBI_MEASURES.dax", POWERBI_DAX_MEASURES.encode("utf-8"))
        return buf.getvalue()
