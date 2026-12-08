import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import services.database as database
import services.file_service as file_service
from main import app
from services.categorization_service import categorize_receipt
from services.validation_service import validate_invoice_financials
from utils.security import decode_jwt_token


class SQLAlchemyJWTAndValidationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test_orm_jwt.db"
        self.uploads_dir = Path(self.temp_dir.name) / "uploads"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.uploads_dir_patch = patch.object(file_service, "UPLOADS_DIR", self.uploads_dir)
        self.database_path_patch.start()
        self.uploads_dir_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.uploads_dir_patch.stop()
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def test_jwt_session_lifecycle_and_revocation(self) -> None:
        signup = self.client.post(
            "/api/auth/signup",
            json={"display_name": "JWT User", "email": "jwt@example.com", "password": "password-123"},
        )
        self.assertEqual(signup.status_code, 201)
        token = signup.json()["token"]
        self.assertEqual(len(token.split(".")), 3)
        decoded = decode_jwt_token(token)
        self.assertIsNotNone(decoded)
        self.assertEqual(decoded["email"], "jwt@example.com")

        headers = {"Authorization": f"Bearer {token}"}
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 200)

        self.assertEqual(self.client.post("/api/auth/logout", headers=headers).status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)

    def test_education_category_line_item_validation_and_disk_cleanup(self) -> None:
        self.assertEqual(
            categorize_receipt(vendor_name="Coursera Inc", line_items=[{"description": "Annual Certification Course"}]),
            "Education",
        )

        # Valid invoice
        valid = validate_invoice_financials(
            {
                "id": "v1",
                "vendorName": "Coursera Inc",
                "invoiceNumber": "CRS-10",
                "invoiceDate": "2026-12-01",
                "subtotal": 2000,
                "gstRate": 18,
                "gstAmount": 360,
                "totalAmount": 2360,
                "lineItems": [{"description": "Course", "qty": 2, "unitPrice": 1000, "amount": 2000}],
            }
        )
        self.assertEqual(valid["validationLevel"], "valid")

        # Line item qty * unitPrice mismatch -> error
        bad_line = validate_invoice_financials(
            {
                "id": "v2",
                "vendorName": "Coursera Inc",
                "invoiceNumber": "CRS-11",
                "invoiceDate": "2026-12-01",
                "subtotal": 2000,
                "gstRate": 18,
                "gstAmount": 360,
                "totalAmount": 2360,
                "lineItems": [{"description": "Course", "qty": 2, "unitPrice": 500, "amount": 2000}],
            }
        )
        self.assertEqual(bad_line["validationLevel"], "error")

        # Upload & delete cleans up disk upload
        signup = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Disk User", "email": "disk@example.com", "password": "password-123"},
        )
        headers = {"Authorization": f"Bearer {signup.json()['token']}"}
        with patch("services.extraction_service.get_providers_status", return_value={"providers": [{"name": "gemini", "configured": False}, {"name": "groq", "configured": False}]}):
            proc_res = self.client.post(
                "/api/invoices/process",
                headers=headers,
                files=[("files", ("course.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF", "application/pdf"))],
            )
        self.assertEqual(proc_res.status_code, 201)
        inv_id = proc_res.json()["invoices"][0]["id"]
        saved_files = list(self.uploads_dir.rglob(f"{inv_id}_*"))
        self.assertEqual(len(saved_files), 1)

        del_res = self.client.delete(f"/api/invoices/{inv_id}", headers=headers)
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(list(self.uploads_dir.rglob(f"{inv_id}_*")), [])

    def test_assistant_pending_invoices_and_monthly_pdf_filter(self) -> None:
        signup = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Pending User", "email": "pending@example.com", "password": "password-123"},
        )
        headers = {"Authorization": f"Bearer {signup.json()['token']}"}
        up = self.client.post(
            "/api/invoices/upload",
            headers=headers,
            files={"file": ("edu.pdf", b"%PDF-1.4\n", "application/pdf")},
            data={
                "invoice": json.dumps(
                    {
                        "id": "edu-1",
                        "vendorName": "Udemy Business",
                        "vendorAddress": "San Francisco, CA",
                        "invoiceNumber": "UDM-123",
                        "invoiceDate": "2026-12-03",
                        "category": "Education",
                        "subtotal": 1500,
                        "gstRate": 18,
                        "gstAmount": 270,
                        "totalAmount": 1770,
                    }
                )
            },
        )
        self.assertEqual(up.status_code, 201)

        with patch("services.assistant_service.get_providers_status", return_value={"providers": [{"name": "gemini", "configured": False}, {"name": "groq", "configured": False}]}):
            q_res = self.client.post(
                "/api/assistant/query",
                headers=headers,
                json={"query": "Show pending invoices."},
            )
        self.assertEqual(q_res.status_code, 200)
        self.assertIn("Udemy Business", q_res.json()["answer"])

        pdf_res = self.client.get("/api/reports/monthly/pdf?month=2026-12", headers=headers)
        self.assertEqual(pdf_res.status_code, 200)
        self.assertTrue(pdf_res.content.startswith(b"%PDF-"))


if __name__ == "__main__":
    unittest.main()
