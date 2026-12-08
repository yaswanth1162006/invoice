import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import services.database as database
from main import app
from services.analytics_service import compute_user_analytics


class Phase3AnalyticsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test_phase3.db"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.database_path_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def _headers(self) -> dict[str, str]:
        res = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Analytics User", "email": "analytics@example.com", "password": "password-123"},
        )
        self.assertEqual(res.status_code, 201)
        return {"Authorization": f"Bearer {res.json()['token']}"}

    def test_analytics_uses_decimal_and_real_db_records(self) -> None:
        headers = self._headers()
        now = datetime.now(timezone.utc)
        cur_month = now.strftime("%Y-%m")
        prev_y = now.year - 1 if now.month == 1 else now.year
        prev_m = 12 if now.month == 1 else now.month - 1
        prev_month = f"{prev_y:04d}-{prev_m:02d}"

        for payload in [
            {
                "id": "a-1",
                "vendorName": "Uber India",
                "invoiceNumber": "UBR-1",
                "invoiceDate": f"{cur_month}-05",
                "category": "Travel",
                "subtotal": 1000.00,
                "gstRate": 5,
                "gstAmount": 50.00,
                "totalAmount": 1050.00,
                "status": "approved",
                "humanReviewed": True,
            },
            {
                "id": "a-2",
                "vendorName": "Swiggy",
                "invoiceNumber": "SWG-2",
                "invoiceDate": f"{cur_month}-06",
                "category": "Food",
                "subtotal": 500.00,
                "gstRate": 5,
                "gstAmount": 25.00,
                "totalAmount": 525.00,
                "status": "pending_review",
                "humanReviewed": False,
            },
            {
                "id": "a-3",
                "vendorName": "Apollo Pharmacy",
                "invoiceNumber": "APL-3",
                "invoiceDate": f"{prev_month}-15",
                "category": "Medical",
                "subtotal": 1000.00,
                "gstRate": 0,
                "gstAmount": 0,
                "totalAmount": 1000.00,
                "status": "approved",
                "humanReviewed": True,
            },
        ]:
            res = self.client.post(
                "/api/invoices/upload",
                headers=headers,
                files={"file": (f"{payload['id']}.pdf", b"%PDF-1.4\n", "application/pdf")},
                data={"invoice": json.dumps(payload)},
            )
            self.assertEqual(res.status_code, 201)

        summary_res = self.client.get("/api/analytics/summary", headers=headers)
        self.assertEqual(summary_res.status_code, 200)
        summary = summary_res.json()

        self.assertEqual(summary["totalReceipts"], 3)
        self.assertEqual(summary["totalExpenses"], 2575.0)
        self.assertEqual(summary["monthlyExpenses"], 1575.0)
        self.assertEqual(summary["previousMonthExpenses"], 1000.0)
        self.assertEqual(summary["monthOverMonthChange"], 575.0)
        self.assertEqual(summary["monthOverMonthPercent"], 57.5)
        self.assertEqual(summary["paidAmount"], 2050.0)
        self.assertEqual(summary["pendingAmount"], 525.0)
        self.assertEqual(summary["highestCategory"]["category"], "Travel")

    def test_compute_user_analytics_handles_empty_ledger(self) -> None:
        empty = compute_user_analytics([])
        self.assertEqual(empty["totalReceipts"], 0)
        self.assertEqual(empty["totalExpenses"], 0.0)
        self.assertIsNone(empty["highestCategory"])


if __name__ == "__main__":
    unittest.main()
