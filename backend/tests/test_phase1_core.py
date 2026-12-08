import json
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import services.database as database
from main import app
from services.categorization_service import categorize_receipt
from services.file_service import validate_receipt_upload
from services.validation_service import validate_invoice_financials


class Phase1CoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test_phase1.db"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.database_path_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def _signup(self, email: str = "phase1@example.com") -> dict:
        res = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Phase One", "email": email, "password": "password-123"},
        )
        self.assertEqual(res.status_code, 201)
        return res.json()

    def test_decimal_validation_and_categorization(self) -> None:
        category = categorize_receipt(vendor_name="Swiggy Instamart", line_items=[{"description": "Lunch meal box"}])
        self.assertEqual(category, "Food")

        valid_inv = {
            "id": "inv-valid",
            "vendorName": "Zoho Corp",
            "invoiceNumber": "Z-101",
            "invoiceDate": "2026-12-01",
            "subtotal": 1000,
            "gstRate": 18,
            "gstAmount": 180,
            "discount": 0,
            "totalAmount": 1180,
            "lineItems": [{"description": "Subscription", "qty": 1, "unitPrice": 1000, "amount": 1000}],
        }
        res = validate_invoice_financials(valid_inv, [], rounding_tolerance=Decimal("1.00"))
        self.assertFalse(res["hasDiscrepancy"])
        self.assertEqual(res["expectedTotal"], 1180.0)

        bad_inv = dict(valid_inv, id="inv-bad", totalAmount=1500)
        bad_res = validate_invoice_financials(bad_inv, [])
        self.assertTrue(bad_res["hasDiscrepancy"])
        self.assertEqual(bad_res["totalDifference"], 320.0)

    def test_file_validation_checks_magic_bytes_and_extensions(self) -> None:
        safe_name, mime = validate_receipt_upload("../dir/test.pdf", "application/pdf", b"%PDF-1.4\n...")
        self.assertEqual(safe_name, "test.pdf")
        self.assertEqual(mime, "application/pdf")

        with self.assertRaises(Exception) as ctx:
            validate_receipt_upload("malware.exe", "application/octet-stream", b"MZ...")
        self.assertEqual(ctx.exception.status_code, 415)

        with self.assertRaises(Exception) as ctx2:
            validate_receipt_upload("fake.png", "image/png", b"not-a-png")
        self.assertEqual(ctx2.exception.status_code, 422)

    def test_settings_audit_logs_and_file_download(self) -> None:
        session = self._signup()
        headers = {"Authorization": f"Bearer {session['token']}"}

        # Settings persistence
        put_res = self.client.put(
            "/api/settings",
            headers=headers,
            json={
                "defaultCurrency": "INR",
                "defaultGstRate": 12,
                "roundingTolerance": 2.0,
                "requireGstin": False,
                "duplicateCheck": True,
                "emailAlerts": True,
                "preferredAiProvider": "groq",
            },
        )
        self.assertEqual(put_res.status_code, 200)
        self.assertEqual(put_res.json()["settings"]["preferredAiProvider"], "groq")

        get_res = self.client.get("/api/settings", headers=headers)
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.json()["settings"]["defaultGstRate"], 12.0)

        # Upload & download file
        up_res = self.client.post(
            "/api/invoices/upload",
            headers=headers,
            files={"file": ("bill.pdf", b"%PDF-1.4 sample", "application/pdf")},
            data={
                "invoice": json.dumps(
                    {
                        "id": "inv-dl-1",
                        "vendorName": "Apollo Pharmacy",
                        "invoiceNumber": "AP-99",
                        "invoiceDate": "2026-12-01",
                        "subtotal": 500,
                        "gstRate": 0,
                        "gstAmount": 0,
                        "totalAmount": 500,
                    }
                )
            },
        )
        self.assertEqual(up_res.status_code, 201)
        self.assertEqual(up_res.json()["category"], "Medical")

        dl_res = self.client.get("/api/invoices/inv-dl-1/file", headers=headers)
        self.assertEqual(dl_res.status_code, 200)
        self.assertEqual(dl_res.content, b"%PDF-1.4 sample")

        # Audit logs recorded
        logs_res = self.client.get("/api/audit-logs", headers=headers)
        self.assertEqual(logs_res.status_code, 200)
        self.assertGreaterEqual(len(logs_res.json()["logs"]), 2)


if __name__ == "__main__":
    unittest.main()
