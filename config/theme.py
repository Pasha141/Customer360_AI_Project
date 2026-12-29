"""Olive Vintage visual identity tokens for Customer360."""

from __future__ import annotations

COLORS: dict[str, str] = {
    "sidebar": "#343B27",
    "sidebar_hover": "#4E563C",
    "background": "#E9DFC9",
    "primary": "#A58A5A",
    "walnut": "#76543B",
    "secondary": "#76543B",
    "cards": "#F8F4E9",
    "accent": "#78836A",
    "text": "#343126",
    "main_text": "#343126",
    "muted_text": "#827968",
    "borders": "#D5C8AF",
}

TYPOGRAPHY: dict[str, str] = {
    "heading_font": "Playfair Display",
    "body_font": "Inter",
}

CHART_PALETTE: list[str] = [
    "#78836A",  # Sage accent
    "#A58A5A",  # Antique gold
    "#76543B",  # Walnut
    "#343B27",  # Dark olive
    "#9C8060",  # Warm taupe
    "#5C684D",  # Moss green
    "#B89F72",  # Soft brass
    "#8C6D53",  # Umber
    "#646F54",  # Olive slate
    "#C2B295",  # Sand gold
]

SEGMENT_COLOR_MAP: dict[str, str] = {
    "champions": "#343B27",
    "loyal_customers": "#5C684D",
    "potential_loyalists": "#78836A",
    "new_customers": "#A58A5A",
    "promising_customers": "#B89F72",
    "about_to_sleep": "#B49B74",
    "customers_needing_attention": "#9C8060",
    "at_risk": "#8C6D53",
    "cannot_lose_them": "#76543B",
    "hibernating": "#827968",
    "lost_customers": "#5A4636",
}
