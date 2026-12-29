"""Explainable, priority-ordered 11-segment RFM classification engine."""

from __future__ import annotations

import pandas as pd

from config.settings import SEGMENT_BY_KEY, SEGMENT_DEFINITIONS


class CustomerSegmentation:
    """Assign each RFM-scored customer to one mutually exclusive segment."""

    @staticmethod
    def assign_segment_key(r_score: int, f_score: int, m_score: int) -> str:
        """Evaluate priority-ordered 11 RFM rules over 1-5 integer scores.

        Covers 100% of the 125 (R, F, M) combinations in {1..5}^3 with zero overlaps.
        """
        r = int(r_score)
        f = int(f_score)
        m = int(m_score)

        if r >= 4 and f >= 4 and m >= 4:
            return "champions"
        if r >= 3 and f >= 4:
            return "loyal_customers"
        if r <= 2 and f >= 4 and m >= 4:
            return "cannot_lose_them"
        if r <= 2 and f >= 3:
            return "at_risk"
        if r >= 4 and 2 <= f <= 3:
            return "potential_loyalists"
        if r == 5 and f == 1:
            return "new_customers"
        if r == 4 and f == 1:
            return "promising_customers"
        if r == 3 and f == 1:
            return "about_to_sleep"
        if r == 3 and 2 <= f <= 3:
            return "customers_needing_attention"
        if r == 2 and f <= 2:
            return "hibernating"
        return "lost_customers"

    @classmethod
    def segment_customers(cls, rfm_df: pd.DataFrame) -> pd.DataFrame:
        """Assign segment keys and display names to every row of an RFM DataFrame."""
        required = {"R_score", "F_score", "M_score"}
        missing = required - set(rfm_df.columns)
        if missing:
            raise ValueError(f"RFM scoring columns missing: {sorted(missing)}")

        result = rfm_df.copy()
        result["segment"] = [
            cls.assign_segment_key(r, f, m)
            for r, f, m in zip(
                result["R_score"], result["F_score"], result["M_score"]
            )
        ]
        result["segment_label"] = result["segment"].map(
            lambda key: str(SEGMENT_BY_KEY[key]["name"])
        )
        return result

    @staticmethod
    def get_all_segments() -> list[dict[str, str | int]]:
        """Return ordered metadata for all 11 defined customer segments."""
        return list(SEGMENT_DEFINITIONS)

    @classmethod
    def summarize_segments(cls, segmented_df: pd.DataFrame) -> pd.DataFrame:
        """Build a full 11-segment reconciliation & performance summary table."""
        total_customers = int(len(segmented_df))
        total_revenue = (
            float(segmented_df["monetary"].sum()) if total_customers > 0 else 0.0
        )

        grouped = (
            segmented_df.groupby("segment", as_index=False)
            .agg(
                customer_count=("customer_id", "count"),
                avg_recency=("recency", "mean"),
                avg_frequency=("frequency", "mean"),
                avg_monetary=("monetary", "mean"),
                total_revenue=("monetary", "sum"),
                avg_r_score=("R_score", "mean"),
                avg_f_score=("F_score", "mean"),
                avg_m_score=("M_score", "mean"),
            )
            if total_customers > 0
            else pd.DataFrame()
        )
        stats_map = (
            grouped.set_index("segment").to_dict(orient="index")
            if not grouped.empty
            else {}
        )

        rows: list[dict[str, object]] = []
        for definition in SEGMENT_DEFINITIONS:
            key = str(definition["key"])
            stats = stats_map.get(key)
            count = int(stats["customer_count"]) if stats else 0
            rev = float(stats["total_revenue"]) if stats else 0.0
            rows.append(
                {
                    "priority": int(definition["priority"]),
                    "segment_key": key,
                    "Segment": str(definition["name"]),
                    "Customers": count,
                    "Customer Share (%)": round(
                        (count / total_customers * 100.0) if total_customers else 0.0,
                        2,
                    ),
                    "Revenue Contribution": round(rev, 2),
                    "Revenue Share (%)": round(
                        (rev / total_revenue * 100.0) if total_revenue != 0 else 0.0,
                        2,
                    ),
                    "Avg Recency (days)": round(
                        float(stats["avg_recency"]) if stats else 0.0, 1
                    ),
                    "Avg Frequency": round(
                        float(stats["avg_frequency"]) if stats else 0.0, 2
                    ),
                    "Avg Monetary": round(
                        float(stats["avg_monetary"]) if stats else 0.0, 2
                    ),
                    "Avg R Score": round(
                        float(stats["avg_r_score"]) if stats else 0.0, 2
                    ),
                    "Avg F Score": round(
                        float(stats["avg_f_score"]) if stats else 0.0, 2
                    ),
                    "Avg M Score": round(
                        float(stats["avg_m_score"]) if stats else 0.0, 2
                    ),
                    "Rule": str(definition["rule_summary"]),
                    "Characteristics": str(definition["description"]),
                    "Recommended Action": str(definition["recommended_actions"]),
                }
            )
        return pd.DataFrame(rows)
