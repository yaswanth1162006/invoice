import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import services.database as database
from main import app


class Phase4AIFeaturesTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test_phase4.db"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.database_path_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def _seed_invoices(self) -> dict[str, str]:
        res = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Assistant User", "email": "assist@example.com", "password": "password-123"},
        )
        self.assertEqual(res.status_code, 201)
        headers = {"Authorization": f"Bearer {res.json()['token']}"}

        now = datetime.now(timezone.utc)
        cur_month = now.strftime("%Y-%m")
        prev_y = now.year - 1 if now.month == 1 else now.year
        prev_m = 12 if now.month == 1 else now.month - 1
        prev_month = f"{prev_y:04d}-{prev_m:02d}"

        for inv in [
            {
                "id": "q-1",
                "vendorName": "IndiGo Airlines",
                "invoiceNumber": "IND-9001",
                "invoiceDate": f"{cur_month}-04",
                "dueDate": f"{cur_month}-18",
                "category": "Travel",
                "subtotal": 4000,
                "gstRate": 5,
                "gstAmount": 200,
                "totalAmount": 4200,
                "lineItems": [{"description": "Flight BLR-DEL", "qty": 1, "unitPrice": 4000, "amount": 4000}],
            },
            {
                "id": "q-2",
                "vendorName": "Blue Tokai Coffee",
                "invoiceNumber": "BTC-202",
                "invoiceDate": f"{prev_month}-20",
                "category": "Food",
                "subtotal": 500,
                "gstRate": 5,
                "gstAmount": 25,
                "totalAmount": 525,
                "lineItems": [{"description": "Cold Brew", "qty": 2, "unitPrice": 250, "amount": 500}],
            },
        ]:
            up = self.client.post(
                "/api/invoices/upload",
                headers=headers,
                files={"file": (f"{inv['id']}.pdf", b"%PDF-1.4\n", "application/pdf")},
                data={"invoice": json.dumps(inv)},
            )
            self.assertEqual(up.status_code, 201)
        return headers

    def test_assistant_answers_with_exact_python_decimal_metrics(self) -> None:
        headers = self._seed_invoices()

        q1 = self.client.post(
            "/api/assistant/query",
            headers=headers,
            json={"query": "How much did I spend this month?"},
        )
        self.assertEqual(q1.status_code, 200)
        self.assertIn("4,200.00", q1.json()["answer"])

        q2 = self.client.post(
            "/api/assistant/query",
            headers=headers,
            json={"query": "Show receipts above ₹1,000."},
        )
        self.assertEqual(q2.status_code, 200)
        self.assertIn("IndiGo Airlines", q2.json()["answer"])
        self.assertNotIn("Blue Tokai Coffee", q2.json()["answer"])

        q3 = self.client.post(
            "/api/assistant/query",
            headers=headers,
            json={"query": "Which category has the highest expenses?"},
        )
        self.assertEqual(q3.status_code, 200)
        self.assertIn("Travel", q3.json()["answer"])

    def test_generate_12_point_invoice_summary(self) -> None:
        headers = self._seed_invoices()
        res = self.client.post("/api/invoices/q-1/summary", headers=headers, json={})
        self.assertEqual(res.status_code, 200)
        summary = res.json()["summary"]
        for key in (
            "vendorOverview",
            "invoiceNumber",
            "datesOverview",
            "productOverview",
            "subtotal",
            "gst",
            "totalPayable",
            "expenseCategory",
            "validationObservations",
            "missingInformation",
            "potentialDiscrepancies",
            "recommendedAction",
        ):
            self.assertIn(key, summary)
            self.assertTrue(summary[key])
        self.assertEqual(summary["invoiceNumber"], "IND-9001")
        self.assertEqual(summary["expenseCategory"], "Travel")
        self.assertIn("4,200.00", summary["totalPayable"])


if __name__ == "__main__":
    unittest.main()
