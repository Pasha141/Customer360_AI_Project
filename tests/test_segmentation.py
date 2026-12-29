"""Exhaustive tests for all 11 priority-ordered RFM segments."""

from __future__ import annotations

import itertools

import pandas as pd

from config.settings import SEGMENT_BY_KEY
from core.segmentation import CustomerSegmentation


def test_all_125_rfm_score_combinations_assign_valid_segment() -> None:
    rows = [
        {
            "customer_id": f"C_{r}_{f}_{m}",
            "recency": 10,
            "frequency": f,
            "monetary": float(m * 100),
            "R_score": r,
            "F_score": f,
            "M_score": m,
            "RFM_Score": r + f + m,
            "RFM_Code": f"{r}{f}{m}",
        }
        for r, f, m in itertools.product(range(1, 6), repeat=3)
    ]
    rfm_df = pd.DataFrame(rows)
    segmented = CustomerSegmentation.segment_customers(rfm_df)

    assert len(segmented) == 125
    assert segmented["segment"].notna().all()
    assert set(segmented["segment"]).issubset(set(SEGMENT_BY_KEY.keys()))
    assert len(SEGMENT_BY_KEY) == 11
    # Every one of the 11 defined segments must be reachable
    assert set(segmented["segment"]) == set(SEGMENT_BY_KEY.keys())

    summary = CustomerSegmentation.summarize_segments(segmented)
    assert len(summary) == 11
    assert int(summary["Customers"].sum()) == 125
    assert abs(float(summary["Customer Share (%)"].sum()) - 100.0) < 0.2
