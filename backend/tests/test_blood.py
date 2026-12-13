import unittest
from unittest.mock import patch

from pypdf import PdfWriter

from app.services.blood import _group_tesseract_data, extract_blood_report_pdf


def _escape_pdf_text(value: str) -> str:
    return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def make_text_pdf(pages: list[list[str]]) -> bytes:
    objects: list[bytes] = []
    kids = " ".join(f"{4 + index * 2} 0 R" for index in range(len(pages)))
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(
        f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode()
    )
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    for index, lines in enumerate(pages):
        page_id = 4 + index * 2
        content_id = page_id + 1
        objects.append(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>"
            ).encode()
        )
        commands = ["BT", "/F1 11 Tf", "50 740 Td"]
        for line_number, line in enumerate(lines):
            if line_number:
                commands.append("0 -20 Td")
            commands.append(f"({_escape_pdf_text(line)}) Tj")
        commands.append("ET")
        stream = "\n".join(commands).encode("latin-1")
        objects.append(
            f"<< /Length {len(stream)} >>\nstream\n".encode()
            + stream
            + b"\nendstream"
        )

    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, body in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{index} 0 obj\n".encode())
        output.extend(body)
        output.extend(b"\nendobj\n")

    xref_offset = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode())
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode()
    )
    return bytes(output)


class BloodPdfExtractionTests(unittest.TestCase):
    def test_extracts_known_markers_units_ranges_and_page_evidence(self):
        content = make_text_pdf([
            [
                "Patient report - LAB RESULTS",
                "Hemoglobin 13.8 g/dL 12.0 - 16.0",
                "Fasting Glucose 92 mg/dL 70 - 99",
            ],
            [
                "HbA1c 6.2 % 4.0 - 5.6",
                "Platelet Count 250 10^3/uL 150 - 400",
            ],
        ])
        result = extract_blood_report_pdf(content)
        self.assertEqual(result["document_pages"], 2)
        self.assertEqual(result["extracted_result_count"], 4)
        self.assertEqual(result["markers"][0]["marker"], "hemoglobin")
        self.assertEqual(result["markers"][0]["value"], 13.8)
        self.assertEqual(result["markers"][0]["unit"], "g/dL")
        self.assertEqual(
            result["markers"][0]["reference_interval"],
            {"lower": 12.0, "upper": 16.0},
        )
        self.assertEqual(result["markers"][2]["source_page"], 2)
        self.assertEqual(result["markers"][2]["marker"], "hba1c")

    def test_does_not_invent_units_or_reference_intervals(self):
        content = make_text_pdf([["Sodium 140", "Creatinine 0.9 mg/dL"]])
        results = extract_blood_report_pdf(content)["markers"]
        self.assertEqual(results[0]["unit"], None)
        self.assertIsNone(results[0]["reference_interval"])
        self.assertEqual(results[1]["unit"], "mg/dL")
        self.assertIsNone(results[1]["reference_interval"])

    def test_preserves_explicit_source_flag_without_inference(self):
        content = make_text_pdf([["Hemoglobin 10.2 LOW g/dL 12.0 - 16.0"]])
        marker = extract_blood_report_pdf(content)["markers"][0]
        self.assertEqual(marker["reported_flag"], "LOW")
        self.assertEqual(marker["value"], 10.2)

    def test_detects_image_only_pdf_without_ocr(self):
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        output = __import__("io").BytesIO()
        writer.write(output)
        result = extract_blood_report_pdf(output.getvalue())
        self.assertEqual(result["extracted_result_count"], 0)
        self.assertTrue(any("no OCR" in note for note in result["notes"]))


    def test_ocr_page_limit_is_enforced(self):
        writer = PdfWriter()
        for _ in range(21):
            writer.add_blank_page(width=612, height=792)
        output = __import__("io").BytesIO()
        writer.write(output)
        with self.assertRaisesRegex(ValueError, "limited to 20"):
            extract_blood_report_pdf(output.getvalue(), use_ocr=True)


    def test_ocr_is_opt_in_and_returns_review_metadata(self):
        content = make_text_pdf([[]])
        with patch("app.services.blood._ocr_missing_pdf_pages", return_value={0: [("Hemoglobin 10.1 g/dL", 88.5)]}) as ocr:
            result = extract_blood_report_pdf(content, use_ocr=True)
        ocr.assert_called_once()
        self.assertTrue(result["ocr_requested"])
        self.assertEqual(result["ocr_pages_processed"], 1)
        marker = result["markers"][0]
        self.assertEqual(marker["extraction_method"], "ocr")
        self.assertEqual(marker["ocr_confidence"], 88.5)
        self.assertTrue(marker["human_review_required"])

    def test_tesseract_line_grouping_rejects_low_numeric_confidence(self):
        data = {
            "text": ["Hemoglobin", "10.1", "g/dL", "Sodium", "140"],
            "conf": ["95", "70", "94", "95", "92"],
            "block_num": [1, 1, 1, 1, 1],
            "par_num": [1, 1, 1, 1, 1],
            "line_num": [1, 1, 1, 2, 2],
        }
        self.assertEqual(_group_tesseract_data(data), [("Sodium 140", 92.0)])


    def test_rejects_invalid_pdf_and_page_limit(self):
        with self.assertRaisesRegex(ValueError, "valid PDF"):
            extract_blood_report_pdf(b"not a PDF")

        content = make_text_pdf([["Hemoglobin 13.8 g/dL 12.0 - 16.0"]])
        with self.assertRaisesRegex(ValueError, "page limit"):
            with patch("app.services.blood.MAX_PDF_PAGES", 0):
                extract_blood_report_pdf(content)

    def test_rejects_empty_pdf(self):
        with self.assertRaisesRegex(ValueError, "empty"):
            extract_blood_report_pdf(b"")


if __name__ == "__main__":
    unittest.main()
