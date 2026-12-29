"""Synthetic Indian Retail Demonstration Dataset generator (explicitly labeled non-real data)."""

from __future__ import annotations

import hashlib
import random
from datetime import datetime, timedelta
from typing import Any

SYNTHETIC_DEMO_NOTICE = "Synthetic Demo Data – Not Actual DMart Company Data"
SYNTHETIC_DEMO_FILENAME = "Synthetic_Indian_Retail_Demo_INR.csv"

INDIAN_CITIES: list[tuple[str, str]] = [
    ("Mumbai", "Maharashtra"),
    ("Bengaluru", "Karnataka"),
    ("Delhi NCR", "Delhi"),
    ("Hyderabad", "Telangana"),
    ("Pune", "Maharashtra"),
    ("Chennai", "Tamil Nadu"),
    ("Ahmedabad", "Gujarat"),
    ("Kolkata", "West Bengal"),
    ("Jaipur", "Rajasthan"),
    ("Kochi", "Kerala"),
]

INDIAN_SKUS: list[tuple[str, str, str, float]] = [
    ("SKU-101", "Sona Masoori Rice 10kg", "Staples & Grains", 620.0),
    ("SKU-102", "Chakki Fresh Whole Wheat Atta 10kg", "Staples & Grains", 445.0),
    ("SKU-103", "Toor Dal Unpolished 2kg", "Staples & Grains", 340.0),
    ("SKU-104", "Cold-Pressed Groundnut Oil 5L", "Staples & Grains", 980.0),
    ("SKU-201", "A2 Cow Ghee Jar 1L", "Dairy & Fresh", 790.0),
    ("SKU-202", "Fresh Paneer Pack 400g", "Dairy & Fresh", 175.0),
    ("SKU-203", "Artisan Filter Coffee 500g", "Beverages", 420.0),
    ("SKU-204", "Assam Gold Loose Tea 1kg", "Beverages", 460.0),
    ("SKU-301", "Herbal Neem Bath Soap 6-Pack", "Personal Care", 240.0),
    ("SKU-302", "Aloe & Bhringraj Shampoo 650ml", "Personal Care", 365.0),
    ("SKU-401", "Stainless Steel Pressure Cooker 5L", "Home & Kitchen", 2150.0),
    ("SKU-402", "Non-Stick Induction Tawa 28cm", "Home & Kitchen", 890.0),
    ("SKU-403", "Microfiber Spin Mop Bucket Set", "Home & Kitchen", 1180.0),
    ("SKU-501", "Roasted Makhana Combo Pack", "Packaged Foods", 295.0),
    ("SKU-502", "Dry Fruit & Cashew Gift Box 500g", "Packaged Foods", 680.0),
]

PAYMENT_METHODS: list[str] = ["UPI", "Credit Card", "Debit Card", "Cash", "NetBanking"]
PAYMENT_WEIGHTS: list[float] = [0.44, 0.21, 0.16, 0.12, 0.07]


def generate_indian_retail_demo_rows(
    num_customers: int = 240,
    seed: int = 202603,
) -> list[dict[str, Any]]:
    """Generate deterministic, realistic Indian Retail synthetic transactions in INR.

    Covers ~14 months so predictive ML observation/prediction splits and retention cohorts
    work accurately out of the box. Clearly labeled synthetic demo data.
    """
    rng = random.Random(seed)
    start_date = datetime(2025, 1, 5)
    end_date = datetime(2026, 2, 25)
    total_days = (end_date - start_date).days

    # Assign behavioral archetypes so all 11 RFM segments & churn signals exist naturally
    archetypes = [
        ("champion", 0.18, (8, 16), (0, 320), (1, 3)),
        ("loyal", 0.14, (5, 9), (0, 290), (1, 3)),
        ("cannot_lose", 0.08, (6, 11), (0, 220), (2, 4)),
        ("at_risk", 0.12, (3, 6), (0, 240), (1, 3)),
        ("potential", 0.12, (2, 4), (160, total_days), (1, 2)),
        ("new_recent", 0.08, (1, 1), (total_days - 28, total_days), (1, 2)),
        ("promising", 0.06, (1, 1), (total_days - 65, total_days - 30), (1, 2)),
        ("about_to_sleep", 0.07, (1, 1), (total_days - 135, total_days - 70), (1, 2)),
        ("hibernating", 0.08, (1, 2), (60, 210), (1, 2)),
        ("lost", 0.07, (1, 2), (10, 140), (1, 2)),
    ]

    rows: list[dict[str, Any]] = []
    order_seq = 100401

    for idx in range(num_customers):
        cust_id = f"IND{10001 + idx}"
        city, state = INDIAN_CITIES[idx % len(INDIAN_CITIES)]

        # Pick archetype deterministically by quantile position
        roll = (idx + 0.5) / num_customers
        acc = 0.0
        chosen = archetypes[-1]
        for arch in archetypes:
            acc += arch[1]
            if roll <= acc:
                chosen = arch
                break
        arch_name, _, order_range, day_window, qty_range = chosen

        n_orders = rng.randint(order_range[0], order_range[1])
        win_start, win_end = day_window
        # For champions/loyal ensure recent activity too; for cannot_lose/at_risk cap last day earlier
        if arch_name == "champion":
            win_end = total_days
        elif arch_name == "loyal":
            win_end = total_days - rng.randint(5, 45)

        order_days = sorted(
            rng.randint(max(0, win_start), max(win_start, min(total_days, win_end)))
            for _ in range(n_orders)
        )

        for day_offset in order_days:
            order_date = (start_date + timedelta(days=day_offset)).strftime("%Y-%m-%d")
            order_id = f"DM-ORD-{order_seq}"
            order_seq += 1
            payment = rng.choices(PAYMENT_METHODS, weights=PAYMENT_WEIGHTS, k=1)[0]
            n_items = rng.randint(1, 3)
            picked_skus = rng.sample(INDIAN_SKUS, k=n_items)

            for sku_code, sku_name, category, base_price in picked_skus:
                qty = rng.randint(qty_range[0], qty_range[1])
                discount_pct = rng.choice([0, 0, 5, 10, 12, 15])
                total_amount = round(qty * base_price * (1.0 - discount_pct / 100.0), 2)
                rows.append(
                    {
                        "Order ID": order_id,
                        "Customer ID": cust_id,
                        "Order Date": order_date,
                        "Product ID": sku_code,
                        "Product Name": sku_name,
                        "Category": category,
                        "Quantity": qty,
                        "Unit Price": base_price,
                        "Discount": discount_pct,
                        "Total Amount": total_amount,
                        "City": city,
                        "State": state,
                        "Payment Method": payment,
                        "Currency": "INR",
                    }
                )

                # Small deterministic return rate (~3.5%) on non-first orders
                if rng.random() < 0.035:
                    ret_date = (
                        start_date + timedelta(days=min(total_days, day_offset + rng.randint(2, 7)))
                    ).strftime("%Y-%m-%d")
                    rows.append(
                        {
                            "Order ID": f"C-{order_id}",
                            "Customer ID": cust_id,
                            "Order Date": ret_date,
                            "Product ID": sku_code,
                            "Product Name": sku_name,
                            "Category": category,
                            "Quantity": -1,
                            "Unit Price": base_price,
                            "Discount": discount_pct,
                            "Total Amount": round(-base_price * (1.0 - discount_pct / 100.0), 2),
                            "City": city,
                            "State": state,
                            "Payment Method": payment,
                            "Currency": "INR",
                        }
                    )

    return rows


def generate_indian_retail_demo_dataframe():
    """Return the synthetic Indian retail demo dataset as a pandas DataFrame + fingerprint."""
    import pandas as pd

    rows = generate_indian_retail_demo_rows()
    df = pd.DataFrame(rows)
    fingerprint = hashlib.sha256(
        f"{SYNTHETIC_DEMO_FILENAME}:{len(rows)}".encode("utf-8")
    ).hexdigest()
    return df, fingerprint
