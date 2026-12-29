"""Optional K-Means customer clustering with log-scaling, evaluation, and Joblib persistence."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import calinski_harabasz_score, silhouette_score
from sklearn.preprocessing import StandardScaler


class CustomerClusterer:
    """Unsupervised K-Means clustering over continuous RFM metrics.

    Intended as an independent exploratory layer alongside transparent
    10-segment RFM rules.
    """

    FEATURE_COLUMNS: tuple[str, ...] = ("recency", "frequency", "monetary")

    def __init__(self, random_state: int = 42) -> None:
        self.random_state = random_state
        self.scaler = StandardScaler()
        self.model: KMeans | None = None
        self.n_clusters: int | None = None
        self.cluster_labels_: dict[int, str] = {}

    @classmethod
    def _signed_log_transform(cls, df: pd.DataFrame) -> np.ndarray:
        """Apply signed log1p so skewed positive & occasional negative values scale safely."""
        values = df[list(cls.FEATURE_COLUMNS)].astype(float).to_numpy()
        return np.sign(values) * np.log1p(np.abs(values))

    @staticmethod
    def _describe_cluster(
        row: pd.Series,
        medians: pd.Series,
    ) -> str:
        rec_tag = "Recent" if row["recency"] <= medians["recency"] else "Lapsed"
        freq_tag = (
            "Frequent" if row["frequency"] >= medians["frequency"] else "Infrequent"
        )
        mon_tag = "High-Spend" if row["monetary"] >= medians["monetary"] else "Low-Spend"
        return f"{rec_tag} · {freq_tag} · {mon_tag}"

    def evaluate_k_range(
        self,
        rfm_df: pd.DataFrame,
        k_min: int = 2,
        k_max: int = 10,
    ) -> pd.DataFrame:
        """Evaluate inertia, silhouette, and Calinski-Harabasz across candidate k values."""
        transformed = self._signed_log_transform(rfm_df)
        scaled = StandardScaler().fit_transform(transformed)
        unique_points = int(len(np.unique(scaled, axis=0)))
        upper_k = min(k_max, unique_points - 1, len(rfm_df) - 1)
        if upper_k < k_min:
            return pd.DataFrame(
                columns=["k", "inertia", "silhouette", "calinski_harabasz"]
            )

        records: list[dict[str, float | int]] = []
        for k in range(k_min, upper_k + 1):
            km = KMeans(
                n_clusters=k,
                random_state=self.random_state,
                n_init=10,
            )
            labels = km.fit_predict(scaled)
            if len(np.unique(labels)) < 2:
                continue
            sil = float(silhouette_score(scaled, labels))
            ch = float(calinski_harabasz_score(scaled, labels))
            records.append(
                {
                    "k": int(k),
                    "inertia": round(float(km.inertia_), 2),
                    "silhouette": round(sil, 4),
                    "calinski_harabasz": round(ch, 2),
                }
            )
        return pd.DataFrame(records)

    def fit(
        self,
        rfm_df: pd.DataFrame,
        n_clusters: int = 5,
        evaluate_range: bool = True,
    ) -> dict[str, Any]:
        """Fit scaler + KMeans on RFM features and return profiles & evaluation metrics."""
        missing = [col for col in self.FEATURE_COLUMNS if col not in rfm_df.columns]
        if missing:
            raise ValueError(f"Clustering missing RFM feature columns: {missing}")
        if len(rfm_df) < 3:
            raise ValueError("At least 3 customers are required for K-Means clustering.")

        transformed = self._signed_log_transform(rfm_df)
        scaled = self.scaler.fit_transform(transformed)
        unique_points = int(len(np.unique(scaled, axis=0)))
        effective_k = min(int(n_clusters), max(2, unique_points - 1))
        if effective_k < 2 or unique_points < 3:
            raise ValueError(
                "Not enough distinct customer RFM profiles to form at least 2 clusters."
            )

        self.model = KMeans(
            n_clusters=effective_k,
            random_state=self.random_state,
            n_init=10,
        )
        clusters = self.model.fit_predict(scaled)
        self.n_clusters = effective_k

        sil = float(silhouette_score(scaled, clusters))
        ch = float(calinski_harabasz_score(scaled, clusters))

        clustered = rfm_df.copy()
        clustered["cluster"] = clusters.astype(int)

        medians = clustered[list(self.FEATURE_COLUMNS)].median()
        profile = (
            clustered.groupby("cluster", as_index=False)
            .agg(
                customer_count=("customer_id", "count"),
                avg_recency=("recency", "mean"),
                avg_frequency=("frequency", "mean"),
                avg_monetary=("monetary", "mean"),
                total_revenue=("monetary", "sum"),
            )
            .sort_values("avg_monetary", ascending=False)
            .reset_index(drop=True)
        )
        profile["share_pct"] = (
            profile["customer_count"] / len(clustered) * 100.0
        ).round(2)
        for col in ("avg_recency", "avg_frequency", "avg_monetary", "total_revenue"):
            profile[col] = profile[col].round(2)

        self.cluster_labels_ = {
            int(row["cluster"]): self._describe_cluster(
                pd.Series(
                    {
                        "recency": row["avg_recency"],
                        "frequency": row["avg_frequency"],
                        "monetary": row["avg_monetary"],
                    }
                ),
                medians,
            )
            for _, row in profile.iterrows()
        }
        profile["cluster_profile"] = profile["cluster"].map(self.cluster_labels_)
        clustered["cluster_profile"] = clustered["cluster"].map(self.cluster_labels_)

        elbow_df = (
            self.evaluate_k_range(rfm_df, k_min=2, k_max=min(10, len(rfm_df) - 1))
            if evaluate_range
            else pd.DataFrame()
        )
        recommended_k = (
            int(elbow_df.loc[elbow_df["silhouette"].idxmax(), "k"])
            if not elbow_df.empty
            else effective_k
        )

        return {
            "n_clusters": effective_k,
            "recommended_k_by_silhouette": recommended_k,
            "silhouette_score": round(sil, 4),
            "calinski_harabasz_score": round(ch, 2),
            "inertia": round(float(self.model.inertia_), 2),
            "rfm_with_clusters": clustered,
            "cluster_profile": profile,
            "elbow_df": elbow_df,
        }

    def predict(self, rfm_df: pd.DataFrame) -> np.ndarray:
        """Assign cluster IDs to new RFM rows using the fitted scaler and model."""
        if self.model is None:
            raise RuntimeError("CustomerClusterer must be fitted before calling predict().")
        transformed = self._signed_log_transform(rfm_df)
        scaled = self.scaler.transform(transformed)
        return self.model.predict(scaled)

    @staticmethod
    def cross_tabulate_with_segments(clustered_df: pd.DataFrame) -> pd.DataFrame:
        """Compare K-Means clusters against rule-based RFM segments."""
        if "cluster" not in clustered_df.columns or "segment_label" not in clustered_df.columns:
            return pd.DataFrame()
        return pd.crosstab(
            clustered_df["segment_label"],
            clustered_df["cluster"].astype(str),
            margins=False,
        )

    def save(self, filepath: str | Path) -> Path:
        """Persist fitted model, scaler, and cluster labels using Joblib."""
        if self.model is None:
            raise RuntimeError("Cannot save an unfitted CustomerClusterer.")
        path = Path(filepath)
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "model": self.model,
            "scaler": self.scaler,
            "n_clusters": self.n_clusters,
            "feature_columns": self.FEATURE_COLUMNS,
            "cluster_labels": self.cluster_labels_,
            "random_state": self.random_state,
        }
        joblib.dump(payload, path)
        return path

    @classmethod
    def load(cls, filepath: str | Path) -> "CustomerClusterer":
        """Reload a persisted CustomerClusterer bundle from disk."""
        payload = joblib.load(Path(filepath))
        instance = cls(random_state=int(payload.get("random_state", 42)))
        instance.model = payload["model"]
        instance.scaler = payload["scaler"]
        instance.n_clusters = payload.get("n_clusters")
        instance.cluster_labels_ = payload.get("cluster_labels", {})
        return instance
