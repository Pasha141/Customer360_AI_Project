"""Reusable Olive Vintage KPI cards, insight cards, and empty-state banners."""

from __future__ import annotations

import html
from typing import Any

import streamlit as st


def render_kpi_card(
    label: str,
    value: str,
    subtext: str = "",
    badge: str = "",
) -> None:
    """Render a single XSS-safe Olive Vintage card with sage header strip."""
    safe_label = html.escape(str(label))
    safe_value = html.escape(str(value))
    safe_subtext = html.escape(str(subtext))
    safe_badge = html.escape(str(badge))

    badge_html = f"<span>{safe_badge}</span>" if safe_badge else ""
    sub_html = (
        f"<div class='c360-kpi-sub'>{safe_subtext}</div>" if safe_subtext else ""
    )
    st.markdown(
        "<div class='c360-kpi-card'>"
        f"<div class='c360-kpi-strip'><span>{safe_label}</span>{badge_html}</div>"
        "<div class='c360-kpi-body'>"
        f"<div class='c360-kpi-value'>{safe_value}</div>"
        f"{sub_html}"
        "</div>"
        "</div>",
        unsafe_allow_html=True,
    )


def render_kpi_row(items: list[dict[str, Any]]) -> None:
    """Render a responsive horizontal row of Olive Vintage KPI cards."""
    if not items:
        return
    cols = st.columns(len(items))
    for col, item in zip(cols, items):
        with col:
            render_kpi_card(
                label=str(item.get("label", "")),
                value=str(item.get("value", "")),
                subtext=str(item.get("subtext", "")),
                badge=str(item.get("badge", "")),
            )


def render_insight_cards(insights: list[dict[str, str]]) -> None:
    """Render factual automated business insight cards."""
    if not insights:
        return
    cols = st.columns(min(2, len(insights)))
    for idx, item in enumerate(insights):
        category = item.get("category", "info")
        css_cls = (
            "c360-risk"
            if category == "risk"
            else ("c360-positive" if category == "positive" else "")
        )
        title = html.escape(item.get("title", ""))
        body = html.escape(item.get("body", ""))
        with cols[idx % len(cols)]:
            st.markdown(
                f"<div class='c360-insight-card {css_cls}'>"
                f"<div class='c360-insight-title'>{title}</div>"
                f"<div class='c360-insight-body'>{body}</div>"
                "</div>",
                unsafe_allow_html=True,
            )


def render_empty_state(title: str, message: str) -> None:
    """Render a clean Olive Vintage onboarding / empty-state notice card."""
    st.markdown(
        "<div class='c360-card'>"
        f"<h3 style='margin-top:0;'>{html.escape(title)}</h3>"
        f"<p style='margin-bottom:0;color:#827968;'>{html.escape(message)}</p>"
        "</div>",
        unsafe_allow_html=True,
    )


def render_chart_story(
    what_shows: str,
    observation: str,
    why_matters: str,
    action: str,
) -> None:
    """Render a 4-part plain-English business explanation underneath a major chart."""
    st.markdown(
        "<div style='background:#F8F4E9;border:1px solid #D5C8AF;border-radius:10px;"
        "padding:12px 14px;margin:6px 0 14px 0;font-size:0.84rem;color:#343126;'>"
        "<div style='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;'>"
        f"<div><strong style='color:#343B27;'>What this chart shows:</strong> {html.escape(what_shows)}</div>"
        f"<div><strong style='color:#343B27;'>Important observation:</strong> {html.escape(observation)}</div>"
        f"<div><strong style='color:#76543B;'>Why it matters:</strong> {html.escape(why_matters)}</div>"
        f"<div><strong style='color:#76543B;'>Recommended action:</strong> {html.escape(action)}</div>"
        "</div></div>",
        unsafe_allow_html=True,
    )


def render_executive_story_banner(narrative: dict[str, str]) -> None:
    """Render the 5-question plain-English executive summary banner."""
    if not narrative:
        return
    cards = [
        ("1. What is happening?", narrative.get("what", ""), "#343B27"),
        ("2. Why is it happening?", narrative.get("why", ""), "#343B27"),
        ("3. Who needs attention?", narrative.get("who", ""), "#76543B"),
        ("4. Where are opportunities?", narrative.get("where", ""), "#343B27"),
        ("5. What to do next", narrative.get("next_step", ""), "#76543B"),
    ]
    cols = st.columns(len(cards))
    for col, (title, body, accent) in zip(cols, cards):
        with col:
            st.markdown(
                "<div style='background:#F8F4E9;border:1px solid #D5C8AF;border-radius:10px;"
                "padding:12px;height:100%;font-size:0.83rem;'>"
                f"<div style='font-weight:700;color:{accent};margin-bottom:4px;'>{html.escape(title)}</div>"
                f"<div style='color:#343126;line-height:1.45;'>{html.escape(body)}</div>"
                "</div>",
                unsafe_allow_html=True,
            )


def render_action_center(signals: list[dict[str, str]]) -> None:
    """Render the Business Action Center signal grid."""
    if not signals:
        return
    cols = st.columns(2)
    for idx, sig in enumerate(signals):
        tone = sig.get("tone", "opportunity")
        accent = "#76543B" if tone == "warning" else ("#343B27" if tone == "positive" else "#A58A5A")
        with cols[idx % 2]:
            st.markdown(
                "<div style='background:#F8F4E9;border:1px solid #D5C8AF;border-radius:10px;"
                "padding:14px;margin-bottom:10px;'>"
                "<div style='display:flex;justify-content:space-between;align-items:baseline;gap:8px;'>"
                f"<span style='font-size:0.74rem;font-weight:700;text-transform:uppercase;color:{accent};'>{html.escape(sig.get('topic', ''))}</span>"
                f"<span style='font-size:0.86rem;font-weight:700;color:#343126;'>{html.escape(sig.get('metric_label', ''))}: {html.escape(sig.get('metric_value', ''))}</span>"
                "</div>"
                f"<div style='font-weight:700;font-size:0.95rem;color:#343126;margin:4px 0;'>{html.escape(sig.get('headline', ''))}</div>"
                f"<div style='font-size:0.82rem;color:#827968;margin-bottom:6px;'>{html.escape(sig.get('detail', ''))}</div>"
                f"<div style='font-size:0.82rem;color:#343126;background:#E9DFC9;padding:6px 8px;border-radius:6px;'><strong>Action:</strong> {html.escape(sig.get('recommended_action', ''))}</div>"
                "</div>",
                unsafe_allow_html=True,
            )


def render_glossary_section() -> None:
    """Render plain-English Business Glossary definitions and guided dashboard steps."""
    terms = [
        ("RFM (Recency, Frequency, Monetary)", "Scores buyers from 1–5 on how recently they bought, how often they order, and how much they spend."),
        ("CLV (Customer Lifetime Value)", "Historical CLV shows spend earned to date; Estimated Future CLV (12M) projects likely next-year spend."),
        ("AOV (Average Order Value)", "Total net revenue divided by total completed orders — typical basket size per purchase."),
        ("Churn & Retention Rate", "Retention measures customers who return for repeat purchases; churn estimates the risk a buyer stops ordering."),
        ("Cohort Retention", "Tracks customers grouped by first-purchase month to see what share keep returning in later months."),
        ("Pareto 80/20 Rule", "Checks whether roughly 20% of top buyers generate around 80% of total net revenue."),
    ]
    cols = st.columns(2)
    for idx, (term, desc) in enumerate(terms):
        with cols[idx % 2]:
            st.markdown(
                "<div style='background:#F8F4E9;border:1px solid #D5C8AF;border-radius:8px;"
                "padding:10px 12px;margin-bottom:8px;font-size:0.83rem;'>"
                f"<div style='font-weight:700;color:#343B27;'>{html.escape(term)}</div>"
                f"<div style='color:#343126;margin-top:3px;'>{html.escape(desc)}</div>"
                "</div>",
                unsafe_allow_html=True,
            )

