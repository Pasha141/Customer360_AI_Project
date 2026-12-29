"""Documented FX conversion and multi-currency provenance helpers (Streamlit-independent)."""

from __future__ import annotations

from typing import Any

from config.settings import SUPPORTED_CURRENCIES

FX_REFERENCE_DATE = "2026-12-01"
FX_SOURCE_NOTE = (
    "Documented reference FX rates (ECB / RBI indicative mid-market rates as of "
    f"{FX_REFERENCE_DATE}). Original transaction amounts and currencies remain untouched."
)

# Units of currency per 1.00 USD
FX_UNITS_PER_USD: dict[str, float] = {
    "USD": 1.0,
    "INR": 84.5,
    "GBP": 0.79,
    "EUR": 0.95,
    "AED": 3.6725,
    "AUD": 1.54,
    "CAD": 1.41,
    "SGD": 1.34,
    "JPY": 151.0,
    "CHF": 0.88,
}


def get_fx_rate(
    from_code: str | None,
    to_code: str | None,
    custom_rates: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Return documented conversion factor between two ISO currency codes."""
    src = (from_code or "").strip().upper()
    dst = (to_code or "").strip().upper()
    if not src or not dst or src == dst:
        return {
            "rate": 1.0,
            "documented": True,
            "note": f"1 {src} = 1.0000 {dst} (Native)" if src and dst else "Native currency",
        }

    pair = f"{src}->{dst}"
    if custom_rates and pair in custom_rates and float(custom_rates[pair]) > 0:
        rate = float(custom_rates[pair])
        return {
            "rate": rate,
            "documented": True,
            "note": f"1 {src} = {rate:.4f} {dst} (Custom FX rate)",
        }

    src_u = FX_UNITS_PER_USD.get(src)
    dst_u = FX_UNITS_PER_USD.get(dst)
    if src_u is None or dst_u is None:
        return {
            "rate": 1.0,
            "documented": False,
            "note": f"No documented FX rate for {src} -> {dst}; preserving native amounts (1:1).",
        }

    rate = dst_u / src_u
    return {
        "rate": rate,
        "documented": True,
        "note": f"1 {src} = {rate:.4f} {dst} (Ref {FX_REFERENCE_DATE})",
    }


def convert_amount(
    amount: float,
    from_code: str | None,
    to_code: str | None,
    custom_rates: dict[str, float] | None = None,
) -> float:
    """Convert an amount from `from_code` to `to_code` using documented FX rates."""
    info = get_fx_rate(from_code, to_code, custom_rates=custom_rates)
    return round(float(amount) * float(info["rate"]), 4)


def convert_transactions_display_currency(
    df: Any,
    *,
    source_currency_code: str | None,
    display_currency_code: str,
    custom_rates: dict[str, float] | None = None,
) -> tuple[Any, dict[str, Any]]:
    """Return a copy of `df` with `LineTotal` / `UnitPrice` converted into `display_currency_code`.

    Preserves `OriginalLineTotal`, `OriginalUnitPrice`, and `OriginalCurrency` untouched.
    """
    import pandas as pd

    if df is None or df.empty:
        return df, {
            "original_currency": source_currency_code or "Unspecified",
            "display_currency": display_currency_code,
            "converted": False,
            "fx_reference_date": FX_REFERENCE_DATE,
            "note": "Empty dataset.",
        }

    working = df.copy()
    dst = (display_currency_code or "").strip().upper()

    if "OriginalLineTotal" not in working.columns:
        if "LineTotal" in working.columns:
            working["OriginalLineTotal"] = pd.to_numeric(working["LineTotal"], errors="coerce")
        else:
            working["OriginalLineTotal"] = (
                pd.to_numeric(working["Quantity"], errors="coerce")
                * pd.to_numeric(working["UnitPrice"], errors="coerce")
            )
    if "OriginalUnitPrice" not in working.columns:
        working["OriginalUnitPrice"] = pd.to_numeric(working["UnitPrice"], errors="coerce")

    if "OriginalCurrency" not in working.columns:
        if "Currency" in working.columns:
            working["OriginalCurrency"] = (
                working["Currency"].astype("string").fillna(source_currency_code or dst).str.strip().str.upper()
            )
        else:
            working["OriginalCurrency"] = source_currency_code or dst

    src_series = working["OriginalCurrency"].astype("string").fillna(dst).str.strip().str.upper()
    unique_sources = sorted({str(v) for v in src_series.unique() if str(v)})

    rates_map: dict[str, float] = {}
    notes: list[str] = []
    any_converted = False
    for src_code in unique_sources:
        fx = get_fx_rate(src_code, dst, custom_rates=custom_rates)
        rates_map[src_code] = float(fx["rate"])
        if src_code != dst and fx["documented"]:
            any_converted = True
            notes.append(fx["note"])

    row_rates = src_series.map(lambda c: rates_map.get(str(c), 1.0)).astype(float)
    working["LineTotal"] = (pd.to_numeric(working["OriginalLineTotal"], errors="coerce").fillna(0.0) * row_rates).round(4)
    working["UnitPrice"] = (pd.to_numeric(working["OriginalUnitPrice"], errors="coerce").fillna(0.0) * row_rates).round(4)
    working["DisplayCurrency"] = dst
    working["FxRateUsed"] = row_rates.round(6)
    working["FxReferenceDate"] = FX_REFERENCE_DATE

    return working, {
        "original_currencies": unique_sources,
        "display_currency": dst,
        "display_symbol": SUPPORTED_CURRENCIES.get(dst, {}).get("symbol", f"{dst} "),
        "converted": any_converted,
        "fx_reference_date": FX_REFERENCE_DATE,
        "note": (
            f"Converted from {', '.join(unique_sources)} to {dst} ({'; '.join(notes)}). {FX_SOURCE_NOTE}"
            if any_converted
            else f"Native {dst} amounts (no FX conversion applied)."
        ),
    }
