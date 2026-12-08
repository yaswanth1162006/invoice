import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from openpyxl import load_workbook

import services.database as database
from main import app


class Phase5ReportsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test_phase5.db"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.database_path_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def _seed(self) -> dict[str, str]:
        res = self.client.post(
            "/api/auth/signup",
            json={"display_name": "Reports User", "email": "reports@example.com", "password": "password-123"},
        )
        self.assertEqual(res.status_code, 201)
        headers = {"Authorization": f"Bearer {res.json()['token']}"}

        up = self.client.post(
            "/api/invoices/upload",
            headers=headers,
            files={"file": ("airtel.pdf", b"%PDF-1.4\n", "application/pdf")},
            data={
                "invoice": json.dumps(
                    {
                        "id": "rep-1",
                        "vendorName": "Bharti Airtel",
                        "invoiceNumber": "AIR-555",
                        "invoiceDate": "2026-12-02",
                        "category": "Utilities",
                        "paymentMethod": "UPI",
                        "subtotal": 2000,
                        "gstRate": 18,
                        "gstAmount": 360,
                        "totalAmount": 2360,
                        "lineItems": [
                            {"description": "Broadband Fiber", "qty": 1, "unitPrice": 2000, "amount": 2000}
                        ],
                    }
                )
            },
        )
        self.assertEqual(up.status_code, 201)
        return headers

    def test_individual_combined_monthly_pdfs_and_excel_report(self) -> None:
        headers = self._seed()

        ind_pdf = self.client.get("/api/reports/invoice/rep-1/pdf", headers=headers)
        self.assertEqual(ind_pdf.status_code, 200)
        self.assertEqual(ind_pdf.headers["content-type"], "application/pdf")
        self.assertTrue(ind_pdf.content.startswith(b"%PDF-"))

        comb_pdf = self.client.get("/api/reports/summary/pdf", headers=headers)
        self.assertEqual(comb_pdf.status_code, 200)
        self.assertTrue(comb_pdf.content.startswith(b"%PDF-"))

        monthly_pdf = self.client.get("/api/reports/monthly/pdf", headers=headers)
        self.assertEqual(monthly_pdf.status_code, 200)
        self.assertTrue(monthly_pdf.content.startswith(b"%PDF-"))

        monthly_json = self.client.get("/api/reports/monthly", headers=headers)
        self.assertEqual(monthly_json.status_code, 200)
        self.assertEqual(monthly_json.json()["totalExpenses"], 2360.0)

        excel_res = self.client.get("/api/reports/excel", headers=headers)
        self.assertEqual(excel_res.status_code, 200)
        wb = load_workbook(io.BytesIO(excel_res.content))
        self.assertEqual(wb.sheetnames, ["Invoices", "Line Items", "Category Summary", "Monthly Summary"])
        self.assertEqual(wb["Invoices"]["A2"].value, "AIR-555")
        self.assertEqual(wb["Invoices"]["L2"].value, 2360.0)
        self.assertEqual(wb["Line Items"]["C2"].value, "Broadband Fiber")


if __name__ == "__main__":
    unittest.main()
