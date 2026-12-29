"""Application settings, Indian number formatting, canonical schema mappings, currencies, and 11-segment definitions."""

from __future__ import annotations

import os
from pathlib import Path

APP_TITLE = "Customer360 AI"
APP_SUBTITLE = "RFM Customer Intelligence & Predictive Marketing Platform"
APP_VERSION = "3.0.0"

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATABASE_DIR = BASE_DIR / "database"
_ENV_SQLITE_PATH = os.getenv("CUSTOMER360_SQLITE_PATH", "").strip()
DATABASE_PATH = str(Path(_ENV_SQLITE_PATH).resolve()) if _ENV_SQLITE_PATH else str(DATABASE_DIR / "customer360.db")
BACKUPS_DIR = Path(DATABASE_PATH).parent / "backups"
MODELS_DIR = BASE_DIR / "models"
REPORTS_DIR = BASE_DIR / "reports"
ASSETS_DIR = BASE_DIR / "assets"

MAX_UPLOAD_MB = 200
DEFAULT_CURRENCY_SYMBOL = ""

SUPPORTED_CURRENCIES: dict[str, dict[str, str]] = {
    "INR": {"code": "INR", "symbol": "₹", "label": "INR (₹) — Indian Rupee"},
    "USD": {"code": "USD", "symbol": "$", "label": "USD ($) — US Dollar"},
    "GBP": {"code": "GBP", "symbol": "£", "label": "GBP (£) — British Pound"},
    "EUR": {"code": "EUR", "symbol": "€", "label": "EUR (€) — Euro"},
    "AED": {"code": "AED", "symbol": "AED ", "label": "AED — UAE Dirham"},
    "AUD": {"code": "AUD", "symbol": "A$", "label": "AUD (A$) — Australian Dollar"},
    "CAD": {"code": "CAD", "symbol": "C$", "label": "CAD (C$) — Canadian Dollar"},
    "SGD": {"code": "SGD", "symbol": "S$", "label": "SGD (S$) — Singapore Dollar"},
    "JPY": {"code": "JPY", "symbol": "¥", "label": "JPY (¥) — Japanese Yen"},
}

CURRENCY_ALIASES: dict[str, str] = {
    "INR": "INR",
    "RS": "INR",
    "RS.": "INR",
    "RUPEE": "INR",
    "RUPEES": "INR",
    "₹": "INR",
    "USD": "USD",
    "US$": "USD",
    "$": "USD",
    "DOLLAR": "USD",
    "DOLLARS": "USD",
    "GBP": "GBP",
    "£": "GBP",
    "POUND": "GBP",
    "POUNDS": "GBP",
    "EUR": "EUR",
    "€": "EUR",
    "EURO": "EUR",
    "AED": "AED",
    "AUD": "AUD",
    "A$": "AUD",
    "CAD": "CAD",
    "C$": "CAD",
    "SGD": "SGD",
    "S$": "SGD",
    "JPY": "JPY",
    "¥": "JPY",
}


def format_indian_number(value: float, decimals: int = 0) -> str:
    """Format a number using the Indian numbering system (e.g. 1,25,000 or 12,34,567.50)."""
    sign = "-" if value < 0 else ""
    abs_val = abs(float(value))
    fixed = f"{abs_val:.{decimals}f}"
    if "." in fixed:
        int_part, frac_part = fixed.split(".", 1)
        frac_suffix = f".{frac_part}"
    else:
        int_part = fixed
        frac_suffix = ""

    if len(int_part) <= 3:
        return f"{sign}{int_part}{frac_suffix}"

    last_three = int_part[-3:]
    rest = int_part[:-3]
    groups: list[str] = []
    while len(rest) > 2:
        groups.append(rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.append(rest)
    formatted_int = ",".join(reversed(groups)) + "," + last_three
    return f"{sign}{formatted_int}{frac_suffix}"


def format_currency_value(
    amount: float,
    currency_code: str | None = None,
    currency_symbol: str = "",
    decimals: int = 0,
    compact: bool = False,
) -> str:
    """Format currency respecting Indian numbering (lakh/crore/2-2-3 commas) when INR is active."""
    code = (currency_code or "").strip().upper()
    sym = currency_symbol or (SUPPORTED_CURRENCIES[code]["symbol"] if code in SUPPORTED_CURRENCIES else "")
    sign = "-" if amount < 0 else ""
    abs_val = abs(float(amount))

    if code == "INR" or sym.strip() == "₹":
        if compact:
            if abs_val >= 10_000_000:
                return f"{sign}{sym}{abs_val / 10_000_000:.2f} crore"
            if abs_val >= 100_000:
                return f"{sign}{sym}{abs_val / 100_000:.2f} lakh"
        return f"{sign}{sym}{format_indian_number(abs_val, decimals=decimals)}"

    if compact:
        if abs_val >= 1_000_000:
            return f"{sign}{sym}{abs_val / 1_000_000:.2f}M"
        if abs_val >= 100_000:
            return f"{sign}{sym}{abs_val / 1_000:.1f}K"
    return f"{sign}{sym}{abs_val:,.{decimals}f}"


PAGE_NAMES: list[str] = [
    "Executive Dashboard",
    "Data Management",
    "RFM Analytics",
    "Customer Segmentation",
    "Customer 360°",
    "Predictive Analytics",
    "Retention & Marketing",
    "Reports & Settings",
]

REQUIRED_COLUMNS: tuple[str, ...] = (
    "CustomerID",
    "InvoiceNo",
    "InvoiceDate",
    "Quantity",
    "UnitPrice",
)

OPTIONAL_COLUMNS: tuple[str, ...] = (
    "StockCode",
    "Description",
    "Category",
    "City",
    "State",
    "Country",
    "PaymentMethod",
    "Discount",
    "TotalAmount",
    "Currency",
)

COLUMN_ALIASES: dict[str, tuple[str, ...]] = {
    "CustomerID": (
        "CustomerID",
        "Customer_ID",
        "Customer Id",
        "customer_id",
        "customer id",
        "customer",
        "cust_id",
        "cust id",
        "client_id",
        "buyer_id",
        "user_id",
        "member_id",
        "account_id",
    ),
    "InvoiceNo": (
        "InvoiceNo",
        "Invoice_No",
        "Invoice No",
        "OrderID",
        "Order_ID",
        "Order Id",
        "order_no",
        "order_number",
        "invoice_no",
        "invoice no",
        "invoice",
        "invoice_number",
        "invoice number",
        "transaction_id",
        "txn_id",
        "bill_no",
        "receipt_no",
    ),
    "InvoiceDate": (
        "InvoiceDate",
        "Invoice_Date",
        "Invoice Date",
        "OrderDate",
        "Order_Date",
        "Order Date",
        "TransactionDate",
        "Transaction_Date",
        "Transaction Date",
        "invoice_date",
        "order_date",
        "transaction_date",
        "purchase_date",
        "bill_date",
        "date",
        "timestamp",
    ),
    "Quantity": (
        "Quantity",
        "quantity",
        "Qty",
        "qty",
        "item_qty",
        "units",
        "units_sold",
        "order_qty",
    ),
    "UnitPrice": (
        "UnitPrice",
        "Unit_Price",
        "Unit Price",
        "SellingPrice",
        "Selling_Price",
        "Selling Price",
        "Price",
        "price",
        "unit_price",
        "item_price",
        "rate",
        "mrp",
        "unit_cost",
    ),
    "StockCode": (
        "StockCode",
        "Stock_Code",
        "Stock Code",
        "ProductID",
        "Product_ID",
        "Product Id",
        "SKU",
        "sku",
        "sku_id",
        "item_code",
        "item_id",
        "asin",
        "barcode",
    ),
    "Description": (
        "Description",
        "description",
        "ProductName",
        "Product_Name",
        "Product Name",
        "Item",
        "item",
        "ItemName",
        "Item_Name",
        "Item Name",
        "product",
        "title",
        "sku_name",
    ),
    "Category": (
        "Category",
        "category",
        "ProductCategory",
        "Product_Category",
        "Department",
        "department",
        "SubCategory",
        "sub_category",
    ),
    "City": (
        "City",
        "city",
        "StoreCity",
        "Store_City",
        "town",
        "metro",
    ),
    "State": (
        "State",
        "state",
        "Province",
        "province",
        "StateName",
        "state_name",
    ),
    "Country": (
        "Country",
        "country",
        "Location",
        "location",
        "StoreLocation",
        "Store_Location",
        "market",
        "region",
        "zone",
        "territory",
    ),
    "PaymentMethod": (
        "PaymentMethod",
        "Payment_Method",
        "Payment Method",
        "payment_mode",
        "PaymentMode",
        "payment_type",
        "tender_type",
        "channel",
    ),
    "Discount": (
        "Discount",
        "discount",
        "DiscountPct",
        "Discount_Pct",
        "DiscountAmount",
        "discount_amount",
        "promo_discount",
    ),
    "TotalAmount": (
        "TotalAmount",
        "Total_Amount",
        "Total Amount",
        "NetAmount",
        "Net_Amount",
        "LineTotal",
        "line_total",
        "total_price",
        "amount",
    ),
    "Currency": (
        "Currency",
        "currency",
        "CurrencyCode",
        "Currency_Code",
        "Currency Code",
        "curr",
        "iso_currency",
    ),
}

RFM_SCORING_METHODS: dict[str, str] = {
    "Tie-safe percentile ranks": "percentile",
    "Equal-frequency quintiles": "quantile",
}

REPORT_TYPES: list[str] = [
    "AI Executive Report",
    "Customer RFM Report",
    "Customer Segmentation Report",
    "Sales Analytics Report",
    "Customer Retention Report",
    "High-Value Customer Report",
    "Predictive Churn Report",
]

# Priority-ordered, mutually exclusive, exhaustive 11-segment rules over
# 1-5 R, F, M integer scores. Every (R, F, M) combination in {1..5}^3 matches
# exactly one rule when evaluated in this exact priority order.
SEGMENT_DEFINITIONS: list[dict[str, str | int]] = [
    {
        "key": "champions",
        "name": "Champions",
        "priority": 1,
        "rule_summary": "R >= 4, F >= 4, M >= 4",
        "description": "Bought recently, purchase often, and spend the most.",
        "recommended_actions": (
            "Reward with VIP early access, referral incentives, and loyalty tiers."
        ),
    },
    {
        "key": "loyal_customers",
        "name": "Loyal Customers",
        "priority": 2,
        "rule_summary": "R >= 3, F >= 4 (not Champions)",
        "description": "Consistent repeat buyers who respond well to ongoing engagement.",
        "recommended_actions": (
            "Upsell higher-margin categories and enroll in personalized bundles."
        ),
    },
    {
        "key": "cannot_lose_them",
        "name": "Cannot Lose Them",
        "priority": 3,
        "rule_summary": "R <= 2, F >= 4, M >= 4",
        "description": "Historically high-spending frequent buyers who have gone quiet.",
        "recommended_actions": (
            "Launch urgent executive outreach, tailored win-back offers, and feedback surveys."
        ),
    },
    {
        "key": "at_risk",
        "name": "At Risk",
        "priority": 4,
        "rule_summary": "R <= 2, F >= 3 (not Cannot Lose Them)",
        "description": "Frequent past buyers whose recent engagement has dropped sharply.",
        "recommended_actions": (
            "Send personalized reactivation reminders and time-limited incentives."
        ),
    },
    {
        "key": "potential_loyalists",
        "name": "Potential Loyalists",
        "priority": 5,
        "rule_summary": "R >= 4, 2 <= F <= 3",
        "description": "Recent customers with repeat purchases who can become loyalists.",
        "recommended_actions": (
            "Offer membership perks and cross-sell complementary products."
        ),
    },
    {
        "key": "new_customers",
        "name": "New Customers",
        "priority": 6,
        "rule_summary": "R == 5, F == 1",
        "description": "Very recent first-time buyers.",
        "recommended_actions": (
            "Deliver structured onboarding, thank-you follow-ups, and second-order offers."
        ),
    },
    {
        "key": "promising_customers",
        "name": "Promising Customers",
        "priority": 7,
        "rule_summary": "R == 4, F == 1",
        "description": "Recent first-time buyers who need a reason to come back soon.",
        "recommended_actions": (
            "Share curated product recommendations and free-shipping thresholds."
        ),
    },
    {
        "key": "about_to_sleep",
        "name": "About to Sleep",
        "priority": 8,
        "rule_summary": "R == 3, F == 1",
        "description": "Below-average recency single-order buyers drifting toward inactivity.",
        "recommended_actions": (
            "Trigger automated second-purchase nudge with limited-time replenishment discount."
        ),
    },
    {
        "key": "customers_needing_attention",
        "name": "Customers Needing Attention",
        "priority": 9,
        "rule_summary": "R == 3, 2 <= F <= 3",
        "description": "Average recency repeat buyers whose reorder pace is cooling down.",
        "recommended_actions": (
            "Re-engage with seasonal promotions before they slide into At Risk."
        ),
    },
    {
        "key": "hibernating",
        "name": "Hibernating",
        "priority": 10,
        "rule_summary": "R == 2, F <= 2",
        "description": "Low-frequency buyers who have not purchased for a long time.",
        "recommended_actions": (
            "Test low-cost automated re-engagement campaigns and value bundles."
        ),
    },
    {
        "key": "lost_customers",
        "name": "Lost Customers",
        "priority": 11,
        "rule_summary": "R == 1, F <= 2",
        "description": "Lowest recency and low historical purchase frequency.",
        "recommended_actions": (
            "Keep acquisition cost minimal; run occasional broad clearance outreach."
        ),
    },
]

SEGMENT_BY_KEY: dict[str, dict[str, str | int]] = {
    str(item["key"]): item for item in SEGMENT_DEFINITIONS
}
