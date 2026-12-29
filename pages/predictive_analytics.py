"""Module 6: Predictive Analytics — supervised churn modeling, next-purchase timing, and revenue forecasting."""

from __future__ import annotations

import pandas as pd
import plotly.express as px
import streamlit as st

from components.cards import render_chart_story, render_empty_state, render_kpi_row
from components.layout import (
    format_money,
    get_display_dataframe,
    get_workspace_store,
    render_page_header,
    require_currency_selection,
)
from config.theme import COLORS
from core.predictive_analytics import PredictiveAnalytics
from core.report_generator import ReportGenerator
from core.sales_analytics import SalesAnalytics
from database.operations import DatabaseOperations


def render(db_ops: DatabaseOperations) -> None:
    """Render the Predictive Analytics ML page."""
    render_page_header(
        "Predictive Analytics",
        "Clearly separates Historical Calculations from Model Predictions: leakage-free churn ML, reorder timing, revenue trend, and product demand forecasting.",
    )

    if not st.session_state.data_loaded or st.session_state.cleaned_data is None:
        render_empty_state(
            "Dataset Required",
            "Load a multi-month dataset in Data Management before training predictive models.",
        )
        return

    cur = require_currency_selection(db_ops)
    if cur is None:
        return

    display_data, fx_prov = get_display_dataframe(st.session_state.cleaned_data)
    data: pd.DataFrame = display_data if display_data is not None else st.session_state.cleaned_data
    dataset_id = str(st.session_state.upload_fingerprint or "active")
    st.caption(f"Display Currency: **{st.session_state.get('active_currency_code') or 'Unset'}** · {fx_prov.get('note', '')}")

    st.subheader("Model Predictions — Supervised Churn & Inactivity Classification")
    st.caption(
        "Splits history chronologically into an Observation Window (Historical features only) "
        "and a Prediction Window (target = no completed purchase in window) to prevent data leakage."
    )

    win_days = st.slider(
        "Prediction Horizon Window (days)",
        min_value=30,
        max_value=120,
        value=60,
        step=15,
        key="pred_window_days",
    )

    if st.button("Train & Evaluate Churn Models", type="primary", key="train_churn_btn"):
        with st.spinner("Training Logistic Regression and Random Forest on chronological split..."):
            result = PredictiveAnalytics.train_and_evaluate_churn_models(
                data,
                dataset_id=dataset_id,
                prediction_window_days=win_days,
                save_model=False,
            )
            st.session_state.predictive_result = result
            if result.get("available"):
                workspace = get_workspace_store()
                workspace.create_analysis_history(
                    analysis_type="PredictiveChurn",
                    source_name=str(st.session_state.source_name or "session"),
                    record_count=len(result["predictions_df"]),
                    analysis_date=result.get("cutoff_date"),
                    scoring_method=result.get("best_model_name"),
                    dataset_id=dataset_id if workspace.dataset_exists(dataset_id) else None,
                )

    pred_result = st.session_state.get("predictive_result")
    if pred_result is None:
        st.info("Click **Train & Evaluate Churn Models** above to run leakage-free model comparison.")
    elif not pred_result.get("available"):
        st.warning(f"Predictive Modeling Unavailable: {pred_result.get('reason')}")
    else:
        comp_df = pred_result["comparison_df"]
        best_row = comp_df.iloc[0]
        preds_df = pred_result["predictions_df"]
        high_risk_cnt = int((preds_df["churn_risk_tier"] == "High Risk").sum())

        render_kpi_row(
            [
                {
                    "label": "Best Model (Prediction)",
                    "value": str(pred_result["best_model_name"]),
                    "subtext": f"Cutoff: {pred_result['cutoff_date']} ({pred_result['prediction_window_days']}d horizon)",
                },
                {
                    "label": "Validation ROC-AUC",
                    "value": f"{best_row['ROC-AUC']:.4f}",
                    "subtext": f"F1: {best_row['F1 Score']:.4f} · Precision: {best_row['Precision']:.4f}",
                },
                {
                    "label": "Observed Window Churn (Historical)",
                    "value": f"{pred_result['observed_churn_rate']:.1%}",
                    "subtext": f"Train n={pred_result['training_customers']} · Test n={pred_result['validation_customers']}",
                },
                {
                    "label": "Predicted High Risk",
                    "value": f"{high_risk_cnt:,}",
                    "subtext": "Customers with churn probability > 0.65",
                },
            ]
        )

        st.markdown("**Model Comparison (Holdout Validation)**")
        st.dataframe(comp_df, width="stretch", hide_index=True)

        c1, c2 = st.columns(2)
        with c1:
            imp_df = pred_result["feature_importance_df"]
            fig_imp = px.bar(
                imp_df,
                x="RF Importance",
                y="Feature",
                orientation="h",
                title="Random Forest Feature Importances",
                color_discrete_sequence=[COLORS["accent"]],
            )
            fig_imp.update_layout(
                paper_bgcolor=COLORS["cards"],
                plot_bgcolor=COLORS["cards"],
                font_color=COLORS["text"],
                yaxis={"categoryorder": "total ascending"},
            )
            st.plotly_chart(fig_imp, width="stretch")

        with c2:
            cm = pred_result["confusion_matrices"][pred_result["best_model_name"]]
            cm_df = pd.DataFrame(
                cm,
                index=["Actual Active (0)", "Actual Churned (1)"],
                columns=["Predicted Active (0)", "Predicted Churned (1)"],
            )
            st.markdown(f"**Confusion Matrix — {pred_result['best_model_name']}**")
            st.dataframe(cm_df, width="stretch")
            if pred_result.get("model_path"):
                st.caption(f"Joblib model persisted: `{pred_result['model_path']}`")

        top_feat = imp_df.iloc[0] if not imp_df.empty else None
        if top_feat is not None:
            render_chart_story(
                what_shows="Evaluates predictive churn accuracy on unseen orders and ranks top behavioral drivers.",
                observation=f"{pred_result['best_model_name']} achieves ROC-AUC {best_row['ROC-AUC']:.3f}, with '{top_feat['Feature']}' as the strongest churn signal.",
                why_matters="Validated holdout scoring spots customers likely to lapse before revenue disappears.",
                action=f"Prioritize the {high_risk_cnt:,} High Risk accounts in Retention & Marketing.",
            )

        st.subheader("Model Predictions — Scored Customer Churn Probabilities")
        st.dataframe(preds_df.head(100), width="stretch", height=300, hide_index=True)
        st.download_button(
            "Download Churn Predictions (CSV)",
            data=ReportGenerator.to_csv_bytes(preds_df),
            file_name="customer360_churn_predictions.csv",
            mime="text/csv",
        )

    # Next-Purchase Timing Estimator (Historical Cadence + Expected Window)
    st.markdown("---")
    st.subheader("Historical Cadence vs Expected Next-Purchase Timing")
    timing_df = PredictiveAnalytics.estimate_next_purchase_timing(data)
    if timing_df.empty:
        st.info("Not enough repeat completed purchases to estimate reorder windows.")
    else:
        st.dataframe(timing_df.head(100), width="stretch", height=280, hide_index=True)

    # Monthly Revenue Trend Forecast (Model Prediction)
    st.markdown("---")
    st.subheader("Model Predictions — Statistical Revenue Trend Forecast (Next 3 Months)")
    monthly_df = SalesAnalytics.monthly_revenue_trend(data)
    fc_res = PredictiveAnalytics.forecast_monthly_revenue(monthly_df, horizon_months=3)
    if not fc_res.get("available"):
        st.info(str(fc_res.get("reason")))
    else:
        fc_df = fc_res["forecast_df"].copy()
        fc_df["formatted_forecast"] = [
            format_money(float(v), decimals=0) for v in fc_df["forecast_revenue"]
        ]
        st.caption(
            f"OLS linear trend over {len(monthly_df)} observed months "
            f"(R² = {fc_res['r_squared']:.3f}, RMSE = {format_money(fc_res['rmse'], decimals=0)}). "
            "Statistical trend projection — not guaranteed future sales."
        )
        st.dataframe(fc_df, width="stretch", hide_index=True)
        if not fc_df.empty:
            last_fc = fc_df.iloc[-1]
            render_chart_story(
                what_shows="Projects the next 3 months of revenue from observed monthly trends with an error band.",
                observation=f"Trend projects {last_fc['formatted_forecast']} for {last_fc.get('month', 'the final forecast month')} (R² = {fc_res['r_squared']:.3f}).",
                why_matters="Gives a statistical baseline for inventory and campaign budget planning.",
                action="Pair this baseline with targeted reactivation offers if growth is flat or negative.",
            )

    # Product Demand Forecasting (Top SKUs — Next 3 Months)
    st.markdown("---")
    st.subheader("Model Predictions — Product Demand Forecasting (Top SKUs, Next 3 Months)")
    demand_res = PredictiveAnalytics.forecast_product_demand(data, top_n=10, horizon_months=3)
    if not demand_res.get("available"):
        st.info(str(demand_res.get("reason")))
    else:
        demand_df = demand_res["forecast_df"].copy()
        st.caption(
            "Fits an OLS trend across historical monthly SKU demand to estimate next-month units, "
            "3-month unit volume, and 90% revenue confidence bounds."
        )
        st.dataframe(demand_df, width="stretch", hide_index=True)
        top_sku = demand_df.iloc[0]
        growing_cnt = int((demand_df["trend_direction"] == "Growing").sum())
        render_chart_story(
            what_shows="Projects next-3-month unit demand and 90% revenue ranges for top revenue SKUs.",
            observation=f"'{top_sku['description']}' projects {int(top_sku['projected_3m_units']):,} units ({format_money(float(top_sku['projected_3m_revenue']), decimals=0)}) over 3 months; {growing_cnt} of {len(demand_df)} top SKUs are growing.",
            why_matters="Anticipating SKU-level volume shifts helps prevent stockouts on accelerating items and over-ordering on softening lines.",
            action="Increase safety stock on Growing SKUs and bundle Softening items with top sellers.",
        )
