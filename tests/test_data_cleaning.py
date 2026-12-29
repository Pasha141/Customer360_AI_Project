"""Tests for DataLoader, column mapping, and DataCleaning (requires pandas/openpyxl)."""

from __future__ import annotations

import pandas as pd
import pytest

from core.data_cleaning import DataCleaning
from core.data_loader import DataLoader


def test_csv_load_and_collision_safe_mapping() -> None:
    csv_bytes = (
        "cust_id,InvoiceNo,order_date,qty,price,CustomerID\n"
        "17850.0,INV001,2025-01-10,2,10.50,ignored_col\n"
        "17850,INV001,2025-01-10,2,10.50,ignored_col\n"
        ",INV002,2025-01-11,1,5.00,ignored_col\n"
        "12345,CINV003,2025-01-12,-1,5.00,ignored_col\n"
    ).encode("utf-8")

    raw_df, meta = DataLoader.load_uploaded_bytes(csv_bytes, "orders.csv")
    assert meta["rows"] == 4

    detected = DataCleaning.detect_all_columns(raw_df)
    assert detected["InvoiceNo"] == "InvoiceNo"

    mapping = {
        "CustomerID": "cust_id",
        "InvoiceNo": "InvoiceNo",
        "InvoiceDate": "order_date",
        "Quantity": "qty",
        "UnitPrice": "price",
    }
    mapped = DataCleaning.apply_column_mapping(raw_df, mapping)
    assert list(mapped.columns).count("CustomerID") == 1
    assert "CustomerID_orig" in mapped.columns

    cleaned, report = DataCleaning.clean_transaction_data(mapped)
    assert report["missing_customer_rows"] == 1
    assert report["duplicates_removed"] == 1
    assert report["return_rows"] == 1
    assert report["cancelled_invoice_rows"] == 1
    assert len(cleaned) == 2
    assert cleaned.loc[0, "CustomerID"] == "17850"


def test_unsupported_extension_raises() -> None:
    with pytest.raises(ValueError, match="Unsupported file type"):
        DataLoader.load_uploaded_bytes(b"hello", "data.json")
