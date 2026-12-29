"""Tests for K-Means clustering, scaling, evaluation, and Joblib persistence."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from core.ml_clustering import CustomerClusterer


def test_kmeans_fit_save_load_and_predict(tmp_path: Path) -> None:
    rfm_df = pd.DataFrame(
        {
            "customer_id": [f"C{i}" for i in range(12)],
            "recency": [2, 3, 5, 10, 12, 15, 60, 75, 90, 180, 200, 240],
            "frequency": [15, 12, 10, 5, 4, 6, 2, 2, 3, 1, 1, 1],
            "monetary": [2500, 2100, 1800, 500, 420, 610, 140, 120, 190, 40, 35, 25],
            "segment_label": ["Champions"] * 3 + ["Loyal Customers"] * 3 + ["At Risk"] * 3 + ["Lost Customers"] * 3,
        }
    )

    clusterer = CustomerClusterer(random_state=42)
    result = clusterer.fit(rfm_df, n_clusters=3, evaluate_range=True)
    assert result["n_clusters"] == 3
    assert -1.0 <= result["silhouette_score"] <= 1.0
    assert result["calinski_harabasz_score"] > 0
    assert not result["elbow_df"].empty

    model_file = tmp_path / "kmeans_bundle.joblib"
    clusterer.save(model_file)
    loaded = CustomerClusterer.load(model_file)

    preds_orig = clusterer.predict(rfm_df)
    preds_loaded = loaded.predict(rfm_df)
    assert list(preds_orig) == list(preds_loaded)
