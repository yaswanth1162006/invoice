import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
from reportlab.pdfgen import canvas

import services.database as database
from main import app
from services.extraction_service import _heuristic_parse_ocr_text


def _make_sample_pdf_bytes(lines: list[str]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 780
    for line in lines:
        c.drawString(50, y, line)
        y -= 20
    c.save()
    return buf.getvalue()


def _make_sample_png_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (200, 80), color=(255, 255, 255))
    img.save(buf, format="PNG")
    return buf.getvalue()


class Phase2ExtractionTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.database_path = Path(self.temp_dir.name) / "test_phase2.db"
        self.database_path_patch = patch.object(database, "DATABASE_PATH", self.database_path)
        self.database_path_patch.start()
        self.client_context = TestClient(app)
        self.client = self.client_context.__enter__()

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.database_path_patch.stop()
        self.temp_dir.cleanup()

    def test_heuristic_parser_extracts_month_name_invoice_and_due_dates(self) -> None:
        extracted = _heuristic_parse_ocr_text(
            "Invoice Date January 25, 2016\nDue Date January 31, 2016\nTotal $93.50"
        )

        self.assertEqual(extracted["invoiceDate"], "2016-01-25")
        self.assertEqual(extracted["dueDate"], "2016-01-31")

    def test_heuristic_parser_uses_final_subtotal_not_table_quantity(self) -> None:
        extracted = _heuristic_parse_ocr_text(
            "Invoice Number\nINV-3337\n"
            "Hrs/Qty\nService\nRate/Price\nAdjust\nSub Total\n"
            "1.00\nWeb Design\n$85.00\n0.00%\n$85.00\n"
            "Sub Total\n$85.00\n"
            "Tax\n$8.50\n"
            "Total\n$93.50"
        )

        self.assertEqual(extracted["subtotal"], 85.0)
        self.assertEqual(extracted["gstAmount"], 8.5)
        self.assertEqual(extracted["totalAmount"], 93.5)

    def test_text_pdf_uses_document_values_instead_of_ai_generated_values(self) -> None:
        pdf_bytes = _make_sample_pdf_bytes(
            [
                "DEMO - Sliced Invoices",
                "Invoice Number: INV-3337",
                "Invoice Date: January 25, 2016",
                "Sub Total: $85.00",
                "Tax: $8.50",
                "Total: $93.50",
            ]
        )
        ai_response = {
            "provider": "gemini",
            "model": "gemini-2.5-flash",
            "response": '{"vendorName":"Invented Vendor","subtotal":1,"gstAmount":0,"totalAmount":1}',
        }
        with (
            patch(
                "services.extraction_service.get_providers_status",
                return_value={"providers": [{"name": "gemini", "configured": True}]},
            ),
            patch("services.extraction_service.generate_ai_from_document", return_value=ai_response) as ai_call,
        ):
            from services.extraction_service import extract_and_build_invoice

            invoice = extract_and_build_invoice(
                file_bytes=pdf_bytes,
                file_name="invoice.pdf",
                mime_type="application/pdf",
                existing_invoices=[],
                user_settings={"preferredAiProvider": "gemini"},
            )

        ai_call.assert_not_called()
        self.assertEqual(invoice["vendorName"], "DEMO - Sliced Invoices")
        self.assertEqual(invoice["subtotal"], 85.0)
        self.assertEqual(invoice["gstAmount"], 8.5)
        self.assertEqual(invoice["totalAmount"], 93.5)
        self.assertEqual(invoice["extractionSource"], "pdf-text")

    def _headers(self) -> dict[str, str]:
        res = self.client.post(
            "/api/auth/signup",
            json={"display_name": "OCR User", "email": "ocr@example.com", "password": "password-123"},
        )
        self.assertEqual(res.status_code, 201)
        return {"Authorization": f"Bearer {res.json()['token']}"}

    def test_multi_file_process_extracts_pdf_and_stores_image(self) -> None:
        headers = self._headers()
        pdf_bytes = _make_sample_pdf_bytes(
            [
                "Swiggy Food Court",
                "Invoice No: SWG-2026-901",
                "Date: 2026-12-05",
                "GSTIN: 29AABCS1234F1Z5",
                "Subtotal: 1000.00",
                "GST 5%: 50.00",
                "Grand Total: 1050.00",
                "Paid via UPI",
            ]
        )
        png_bytes = _make_sample_png_bytes()

        res = self.client.post(
            "/api/invoices/process",
            headers=headers,
            files=[
                ("files", ("swiggy_lunch.pdf", pdf_bytes, "application/pdf")),
                ("files", ("receipt_photo.png", png_bytes, "image/png")),
            ],
        )
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(len(data["invoices"]), 2)

        pdf_inv = next(i for i in data["invoices"] if i["fileName"] == "swiggy_lunch.pdf")
        self.assertEqual(pdf_inv["vendorName"], "Swiggy Food Court")
        self.assertEqual(pdf_inv["invoiceNumber"], "SWG-2026-901")
        self.assertEqual(pdf_inv["invoiceDate"], "2026-12-05")
        self.assertEqual(pdf_inv["gstin"], "29AABCS1234F1Z5")
        self.assertEqual(pdf_inv["paymentMethod"], "UPI")
        self.assertEqual(pdf_inv["subtotal"], 1000.0)
        self.assertEqual(pdf_inv["gstAmount"], 50.0)
        self.assertEqual(pdf_inv["totalAmount"], 1050.0)
        self.assertEqual(pdf_inv["category"], "Food")
        self.assertFalse(pdf_inv["confirmedByUser"])

        # Blank PNG should NOT invent fake vendor or totals
        png_inv = next(i for i in data["invoices"] if i["fileName"] == "receipt_photo.png")
        self.assertEqual(png_inv["totalAmount"], 0.0)
        self.assertIn("vendorName", png_inv["uncertainFields"])

    def test_process_rejects_unsupported_file_types(self) -> None:
        headers = self._headers()
        res = self.client.post(
            "/api/invoices/process",
            headers=headers,
            files=[("files", ("notes.txt", b"hello world", "text/plain"))],
        )
        self.assertEqual(res.status_code, 422)

    def test_gemini_vision_extracts_image_directly_and_env_helper_hides_secret(self) -> None:
        from services.ai_service import save_ai_keys_to_env
        from services.extraction_service import extract_and_build_invoice

        temp_env = Path(self.temp_dir.name) / ".env"
        temp_env.write_text("AI_PROVIDER=gemini\nGEMINI_API_KEY=\n", encoding="utf-8")

        fake_secret = "test-gemini-secret-xyz"
        with patch.dict("os.environ", {}, clear=False):
            status = save_ai_keys_to_env(
                gemini_api_key=fake_secret,
                active_provider="gemini",
                env_path=temp_env,
            )
            self.assertNotIn(fake_secret, str(status))
            self.assertTrue(any(p["name"] == "gemini" and p["configured"] for p in status["providers"]))
            self.assertIn(f"GEMINI_API_KEY={fake_secret}", temp_env.read_text(encoding="utf-8"))

            mocked_ai = {
                "provider": "gemini",
                "model": "gemini-2.5-flash",
                "response": '{"vendorName":"Third Wave Coffee","invoiceNumber":"TWC-88","invoiceDate":"2026-12-07","dueDate":null,"paymentMethod":"UPI","category":"Food","subtotal":400,"gstRate":5,"gstAmount":20,"discount":0,"totalAmount":420,"lineItems":[{"description":"Latte","qty":2,"unitPrice":200,"amount":400}],"confidenceScore":0.95,"uncertainFields":[]}',
            }
            with patch("services.extraction_service.generate_ai_from_document", return_value=mocked_ai):
                inv = extract_and_build_invoice(
                    file_bytes=_make_sample_png_bytes(),
                    file_name="coffee.png",
                    mime_type="image/png",
                    existing_invoices=[],
                    user_settings={"roundingTolerance": 1.0, "requireGstin": False, "duplicateCheck": True},
                    provider="gemini",
                )
            self.assertEqual(inv["vendorName"], "Third Wave Coffee")
            self.assertEqual(inv["totalAmount"], 420.0)
            self.assertEqual(inv["category"], "Food")
            self.assertTrue(inv["extractionSource"].startswith("gemini"))
            self.assertIn("gemini", inv["ocrSnippet"].lower())
            self.assertIsNone(inv["ocrMetadata"]["warning"])


if __name__ == "__main__":
    unittest.main()
