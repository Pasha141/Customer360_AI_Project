"""Standard-library architecture, syntax, config, and safety contract tests."""

from __future__ import annotations

import ast
import importlib.util
import unittest
from pathlib import Path

from config.settings import (
    COLUMN_ALIASES,
    PAGE_NAMES,
    REPORT_TYPES,
    REQUIRED_COLUMNS,
    SEGMENT_DEFINITIONS,
    SUPPORTED_CURRENCIES,
    format_currency_value,
    format_indian_number,
)
from config.theme import COLORS
from database.mysql_compat import load_mysql_ddl_statements

ROOT = Path(__file__).resolve().parent.parent
PYTHON_DIRS = ("config", "core", "database", "components", "pages", "tests")


def _load_sample_generator():
    spec = importlib.util.spec_from_file_location(
        "sample_generator", ROOT / "core" / "sample_generator.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _load_currency_module():
    spec = importlib.util.spec_from_file_location(
        "currency", ROOT / "core" / "currency.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_sample_gen = _load_sample_generator()
SYNTHETIC_DEMO_NOTICE = _sample_gen.SYNTHETIC_DEMO_NOTICE
generate_indian_retail_demo_rows = _sample_gen.generate_indian_retail_demo_rows

_currency_mod = _load_currency_module()
FX_REFERENCE_DATE = _currency_mod.FX_REFERENCE_DATE
FX_UNITS_PER_USD = _currency_mod.FX_UNITS_PER_USD
convert_amount = _currency_mod.convert_amount
get_fx_rate = _currency_mod.get_fx_rate


def _iter_python_files() -> list[Path]:
    files = [ROOT / "app.py"]
    for folder in PYTHON_DIRS:
        target = ROOT / folder
        if target.is_dir():
            files.extend(sorted(target.glob("*.py")))
    return files


class TestArchitectureContracts(unittest.TestCase):
    """Verify syntax, layer isolation, Olive Vintage tokens, and UI safety."""

    def test_all_python_files_parse_cleanly(self) -> None:
        for path in _iter_python_files():
            source = path.read_text(encoding="utf-8")
            ast.parse(source, filename=str(path))

    def test_core_and_database_do_not_import_streamlit(self) -> None:
        for folder in ("core", "database", "config"):
            for path in sorted((ROOT / folder).glob("*.py")):
                tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
                for node in ast.walk(tree):
                    if isinstance(node, ast.Import):
                        names = [alias.name.split(".")[0] for alias in node.names]
                        self.assertNotIn("streamlit", names, f"{path} imports streamlit")
                    elif isinstance(node, ast.ImportFrom) and node.module:
                        self.assertNotEqual(
                            node.module.split(".")[0],
                            "streamlit",
                            f"{path} imports from streamlit",
                        )

    def test_no_nested_streamlit_expanders(self) -> None:
        ui_files = [ROOT / "app.py"] + sorted((ROOT / "pages").glob("*.py")) + sorted(
            (ROOT / "components").glob("*.py")
        )
        for path in ui_files:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))

            def _check_with(node: ast.AST, inside_expander: bool) -> None:
                is_expander = False
                if isinstance(node, ast.With):
                    for item in node.items:
                        ctx = item.context_expr
                        if (
                            isinstance(ctx, ast.Call)
                            and isinstance(ctx.func, ast.Attribute)
                            and ctx.func.attr == "expander"
                        ):
                            is_expander = True
                    if is_expander and inside_expander:
                        self.fail(f"Nested st.expander found in {path}")
                next_flag = inside_expander or is_expander
                for child in ast.iter_child_nodes(node):
                    _check_with(child, next_flag)

            _check_with(tree, False)

    def test_olive_vintage_palette_complete(self) -> None:
        expected = {
            "sidebar": "#343B27",
            "background": "#E9DFC9",
            "primary": "#A58A5A",
            "walnut": "#76543B",
            "cards": "#F8F4E9",
            "accent": "#78836A",
            "text": "#343126",
            "muted_text": "#827968",
            "borders": "#D5C8AF",
        }
        for key, hex_code in expected.items():
            self.assertEqual(COLORS[key], hex_code)

    def test_eleven_segment_definitions_and_pages(self) -> None:
        self.assertEqual(len(SEGMENT_DEFINITIONS), 11)
        priorities = [item["priority"] for item in SEGMENT_DEFINITIONS]
        self.assertEqual(priorities, list(range(1, 12)))
        keys = {item["key"] for item in SEGMENT_DEFINITIONS}
        self.assertEqual(len(keys), 11)
        self.assertIn("about_to_sleep", keys)
        self.assertEqual(len(PAGE_NAMES), 8)
        self.assertIn("Predictive Analytics", PAGE_NAMES)
        self.assertIn("Retention & Marketing", PAGE_NAMES)
        self.assertIn("Predictive Churn Report", REPORT_TYPES)
        self.assertIn("AI Executive Report", REPORT_TYPES)
        self.assertEqual(
            REQUIRED_COLUMNS,
            ("CustomerID", "InvoiceNo", "InvoiceDate", "Quantity", "UnitPrice"),
        )

    def test_currency_indian_formatting_and_column_aliases(self) -> None:
        for code in ("INR", "USD", "GBP", "EUR"):
            self.assertIn(code, SUPPORTED_CURRENCIES)
        self.assertEqual(format_indian_number(125000), "1,25,000")
        self.assertEqual(format_indian_number(12345678.5, 2), "1,23,45,678.50")
        self.assertEqual(format_currency_value(125000, "INR", "₹"), "₹1,25,000")
        self.assertEqual(format_currency_value(1250000, "INR", "₹", compact=True), "₹12.50 lakh")
        self.assertEqual(format_currency_value(12500000, "INR", "₹", compact=True), "₹1.25 crore")
        self.assertIn("OrderID", COLUMN_ALIASES["InvoiceNo"])
        self.assertIn("ProductID", COLUMN_ALIASES["StockCode"])
        self.assertIn("ProductName", COLUMN_ALIASES["Description"])
        self.assertIn("SellingPrice", COLUMN_ALIASES["UnitPrice"])
        self.assertIn("Category", COLUMN_ALIASES)
        self.assertIn("City", COLUMN_ALIASES)
        self.assertIn("State", COLUMN_ALIASES)
        self.assertIn("PaymentMethod", COLUMN_ALIASES)
        self.assertIn("Discount", COLUMN_ALIASES)
        self.assertIn("TotalAmount", COLUMN_ALIASES)
        self.assertIn("Currency", COLUMN_ALIASES)

    def test_fx_engine_conversions_and_provenance(self) -> None:
        self.assertEqual(FX_REFERENCE_DATE, "2026-12-01")
        self.assertEqual(FX_UNITS_PER_USD["USD"], 1.0)
        self.assertGreater(FX_UNITS_PER_USD["INR"], 1.0)

        native = get_fx_rate("INR", "INR")
        self.assertEqual(native["rate"], 1.0)
        self.assertTrue(native["documented"])

        usd_to_inr = get_fx_rate("USD", "INR")
        self.assertTrue(usd_to_inr["documented"])
        self.assertAlmostEqual(usd_to_inr["rate"], FX_UNITS_PER_USD["INR"], places=4)
        self.assertAlmostEqual(convert_amount(10.0, "USD", "INR"), 10.0 * FX_UNITS_PER_USD["INR"], places=2)

        inr_to_usd = convert_amount(845.0, "INR", "USD")
        self.assertAlmostEqual(inr_to_usd, 10.0, places=2)

        custom = get_fx_rate("USD", "INR", custom_rates={"USD->INR": 90.0})
        self.assertEqual(custom["rate"], 90.0)
        self.assertIn("Custom FX rate", custom["note"])
        self.assertAlmostEqual(convert_amount(2.0, "USD", "INR", custom_rates={"USD->INR": 90.0}), 180.0, places=4)

        unknown = get_fx_rate("ZZZ", "USD")
        self.assertFalse(unknown["documented"])
        self.assertEqual(unknown["rate"], 1.0)

    def test_ai_bi_demand_strategist_and_report_contracts(self) -> None:
        ai_bi_src = (ROOT / "core" / "ai_bi.py").read_text(encoding="utf-8")
        ai_bi_tree = ast.parse(ai_bi_src)
        ai_bi_names = {
            node.name
            for node in ast.walk(ai_bi_tree)
            if isinstance(node, (ast.FunctionDef, ast.ClassDef))
        }
        for sym in ("scrub_pii_text", "sanitize_analytics_payload", "AIBusinessIntelligence", "generate_nine_area_findings"):
            self.assertIn(sym, ai_bi_names)
        self.assertIn("_PII_KEYS", ai_bi_src)

        pred_tree = ast.parse((ROOT / "core" / "predictive_analytics.py").read_text(encoding="utf-8"))
        pred_funcs = {node.name for node in ast.walk(pred_tree) if isinstance(node, ast.FunctionDef)}
        self.assertIn("forecast_product_demand", pred_funcs)

        ret_tree = ast.parse((ROOT / "core" / "retention_marketing.py").read_text(encoding="utf-8"))
        ret_funcs = {node.name for node in ast.walk(ret_tree) if isinstance(node, ast.FunctionDef)}
        self.assertIn("evaluate_audience_eligibility", ret_funcs)
        self.assertIn("build_ai_strategy_recommendation", ret_funcs)

        rep_src = (ROOT / "core" / "report_generator.py").read_text(encoding="utf-8")
        rep_tree = ast.parse(rep_src)
        rep_funcs = {node.name for node in ast.walk(rep_tree) if isinstance(node, ast.FunctionDef)}
        for sym in ("_pdf_safe_text", "to_pdf_bytes", "build_ai_executive_report", "export_executive_summary_pdf"):
            self.assertIn(sym, rep_funcs)
        self.assertIn("%PDF-1.4", rep_src)
        self.assertIn("%%EOF", rep_src)

        for ts_rel in (
            "src/data/currencyEngine.ts",
            "src/data/aiAnalystEngine.ts",
            "src/data/reportExportEngine.ts",
        ):
            self.assertTrue((ROOT / ts_rel).is_file(), f"Missing {ts_rel}")

    def test_synthetic_indian_demo_generator_and_mysql_ddl(self) -> None:
        rows = generate_indian_retail_demo_rows(num_customers=40, seed=42)
        self.assertGreater(len(rows), 200)
        self.assertIn("Synthetic Demo Data", SYNTHETIC_DEMO_NOTICE)
        self.assertTrue(all(r["Currency"] == "INR" for r in rows))
        self.assertFalse(any("United Kingdom" in str(r.values()) for r in rows))

        ddl_statements = load_mysql_ddl_statements()
        self.assertGreaterEqual(len(ddl_statements), 7)
        joined = "\n".join(ddl_statements)
        self.assertIn("predictive_scores", joined)
        self.assertIn("InnoDB", joined)


if __name__ == "__main__":
    unittest.main()
