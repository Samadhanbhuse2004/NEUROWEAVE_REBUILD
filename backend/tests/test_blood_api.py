import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.core.config import settings
from app.db.base import Base
from app.db.models import User
from app.main import app


def make_pdf(lines):
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    output = __import__("io").BytesIO()
    writer.write(output)
    return output.getvalue()


class BloodReportApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False)
        with self.session_factory() as db:
            db.add(User(email="blood-api@example.com", hashed_password="test-hash", account_type="researcher", onboarding_completed=True))
            db.commit()

        def override_get_db():
            db = self.session_factory()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.enabled = patch.object(settings, "enable_research_inspection", True)
        self.guard = patch("app.core.upload_guard.decode_access_token", return_value="1")
        self.deps = patch("app.api.deps.decode_access_token", return_value="1")
        self.enabled.start()
        self.guard.start()
        self.deps.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.deps.stop()
        self.guard.stop()
        self.enabled.stop()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def request_extract(self, name="lab.pdf", payload=None, use_ocr=False):
        return self.client.post(
            "/api/v1/blood/extract",
            headers={"Authorization": "Bearer test-token"},
            files={"file": (name, payload if payload is not None else make_pdf([]), "application/pdf")},
            data={"use_ocr": str(use_ocr).lower()},
        )

    def test_extract_endpoint_returns_no_storage(self):
        response = self.request_extract()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["storage"], "not_persisted")
        self.assertEqual(response.json()["extraction"]["extracted_result_count"], 0)

    def test_extract_endpoint_rejects_unauthenticated_request(self):
        response = self.client.post(
            "/api/v1/blood/extract",
            files={"file": ("lab.pdf", make_pdf([]), "application/pdf")},
        )
        self.assertEqual(response.status_code, 401)

    def test_extract_endpoint_rejects_non_pdf(self):
        response = self.request_extract("lab.png", b"not a pdf")
        self.assertEqual(response.status_code, 415)

    def test_extract_endpoint_respects_disabled_research_inspection(self):
        with patch.object(settings, "enable_research_inspection", False):
            response = self.request_extract()
        self.assertEqual(response.status_code, 503)

    def test_blood_extraction_does_not_require_private_vault_uploads(self):
        with patch.object(settings, "enable_uploads", False):
            response = self.request_extract()
        self.assertEqual(response.status_code, 200)


    def test_ocr_is_rejected_unless_operator_enables_it(self):
        with patch.object(settings, "enable_ocr", False):
            response = self.request_extract(use_ocr=True)
        self.assertEqual(response.status_code, 403)

    def test_ocr_opt_in_passes_through_only_when_enabled(self):
        with patch.object(settings, "enable_ocr", True), patch(
            "app.api.routes.extract_blood_report_pdf",
            return_value={"ocr_requested": True, "markers": [], "extracted_result_count": 0},
        ) as extractor:
            response = self.request_extract(use_ocr=True)
        self.assertEqual(response.status_code, 200)
        extractor.assert_called_once()
        self.assertTrue(extractor.call_args.args[1])


    def test_patient_account_is_forbidden_from_blood_extraction(self):
        with self.session_factory() as db:
            user = db.get(User, 1)
            user.account_type = "patient"
            db.commit()
        response = self.request_extract()
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()
