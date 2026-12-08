import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import services.database as database
from main import app


class AccountAndInvoiceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test.db"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.database_path_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def create_account(self, email: str) -> dict:
        response = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Test User", "email": email, "password": "secure-pass-123"},
        )
        self.assertEqual(response.status_code, 201)
        return response.json()

    def test_invoice_history_is_private_and_survives_login(self) -> None:
        first_session = self.create_account("first@example.com")
        first_headers = {"Authorization": f"Bearer {first_session['token']}"}

        upload_response = self.client.post(
            "/api/invoices/upload",
            headers=first_headers,
            files={"file": ("receipt.custom", b"\x00arbitrary file bytes", "application/octet-stream")},
            data={"invoice": json.dumps({"id": "invoice-1", "vendorName": "Test vendor"})},
        )
        self.assertEqual(upload_response.status_code, 201)
        self.assertEqual(upload_response.json()["fileName"], "receipt.custom")
        self.assertEqual(upload_response.json()["fileType"], "application/octet-stream")
        with database._connection() as connection:
            stored_file = connection.execute(
                "SELECT file_content FROM invoices WHERE id = ? AND user_id = ?",
                ("invoice-1", first_session["user"]["id"]),
            ).fetchone()
        self.assertEqual(stored_file["file_content"], b"\x00arbitrary file bytes")

        updated_response = self.client.put(
            "/api/invoices/invoice-1",
            headers=first_headers,
            json={"id": "invoice-1", "vendorName": "Updated vendor", "status": "approved"},
        )
        self.assertEqual(updated_response.status_code, 200)

        self.client.post("/api/auth/logout", headers=first_headers)
        login_response = self.client.post(
            "/api/auth/login",
            json={"email": "FIRST@example.com", "password": "secure-pass-123"},
        )
        self.assertEqual(login_response.status_code, 200)
        restored_headers = {"Authorization": f"Bearer {login_response.json()['token']}"}
        history = self.client.get("/api/invoices", headers=restored_headers).json()["invoices"]
        self.assertEqual(len(history), 1)
        self.assertEqual(history[0]["vendorName"], "Updated vendor")
        self.assertEqual(history[0]["fileName"], "receipt.custom")

        other_session = self.create_account("second@example.com")
        other_headers = {"Authorization": f"Bearer {other_session['token']}"}
        self.assertEqual(self.client.get("/api/invoices", headers=other_headers).json()["invoices"], [])

    def test_invoice_routes_require_a_valid_session(self) -> None:
        response = self.client.get("/api/invoices")
        self.assertEqual(response.status_code, 401)

    def test_upload_rejects_files_over_fifteen_megabytes(self) -> None:
        session = self.create_account("large-file@example.com")
        response = self.client.post(
            "/api/invoices/upload",
            headers={"Authorization": f"Bearer {session['token']}"},
            files={"file": ("large.bin", b"x" * (15 * 1024 * 1024 + 1), "application/octet-stream")},
            data={"invoice": json.dumps({"id": "large-invoice"})},
        )
        self.assertEqual(response.status_code, 413)


if __name__ == "__main__":
    unittest.main()
