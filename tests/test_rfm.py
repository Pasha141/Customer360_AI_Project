"""Tests for RFMEngine accuracy, scoring direction, calendar-day recency, and edge cases."""

from __future__ import annotations

import pandas as pd

from core.rfm_engine import RFMEngine


def test_rfm_scoring_direction_and_calendar_day_precision() -> None:
    df = pd.DataFrame(
        {
            "CustomerID": ["C1", "C1", "C2", "C3", "C4_ret"],
            "InvoiceNo": ["INV1", "INV2", "INV3", "INV4", "CINV5"],
            "InvoiceDate": [
                "2025-03-01 09:00:00",
                "2025-03-10 22:30:00",  # Same day as analysis_date -> recency must be 0, not negative
                "2025-02-20 12:00:00",
                "2025-01-01 12:00:00",
                "2025-03-05 12:00:00",
            ],
            "Quantity": [2, 3, 1, 1, -2],
            "UnitPrice": [10.0, 20.0, 15.0, 5.0, 25.0],
        }
    )

    for method in ("percentile", "quantile"):
        engine = RFMEngine(analysis_date="2025-03-10", scoring_method=method)
        rfm, meta = engine.calculate_rfm(df)

        assert len(rfm) == 3
        assert meta["excluded_customers_count"] == 1
        assert meta["excluded_net_monetary"] == -50.0

        c1 = rfm.loc[rfm["customer_id"] == "C1"].iloc[0]
        c3 = rfm.loc[rfm["customer_id"] == "C3"].iloc[0]
        assert c1["recency"] == 0
        assert c1["frequency"] == 2
        assert c1["monetary"] == 80.0
        # More recent purchase must score higher on R_score
        assert c1["R_score"] > c3["R_score"]
        assert 1 <= c1["R_score"] <= 5
        assert 3 <= c1["RFM_Score"] <= 15


def test_rfm_handles_single_unique_value_without_crashing() -> None:
    df = pd.DataFrame(
        {
            "CustomerID": ["A", "B"],
            "InvoiceNo": ["I1", "I2"],
            "InvoiceDate": ["2025-05-01", "2025-05-01"],
            "Quantity": [1, 1],
            "UnitPrice": [10.0, 10.0],
        }
    )
    rfm, _ = RFMEngine(analysis_date="2025-05-01", scoring_method="quantile").calculate_rfm(df)
    assert set(rfm["R_score"]) == {3}
    assert set(rfm["F_score"]) == {3}
    assert set(rfm["M_score"]) == {3}
