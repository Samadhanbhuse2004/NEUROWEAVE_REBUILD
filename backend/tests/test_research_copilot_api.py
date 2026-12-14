import hashlib
import math
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.core.config import settings
from app.db.base import Base
from app.db.models import FileAsset, User
from app.main import app


def make_eeg_csv(samples=512, sample_rate=256):
    lines = ["sample,time_s,Fp1"]
    for index in range(samples):
        seconds = index / sample_rate
        value = math.sin(2 * math.pi * 10 * seconds)
        lines.append(f"{index},{seconds:.8f},{value:.8f}")
    return ("\n".join(lines) + "\n").encode()


class ResearchCopilotApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False)
        with self.session_factory() as db:
            owner = User(email="copilot-owner@example.com", hashed_password="test-hash", account_type="researcher")
            other = User(email="copilot-other@example.com", hashed_password="test-hash", account_type="researcher")
            db.add_all([owner, other])
            db.commit()
            db.refresh(owner)
            db.refresh(other)
            self.owner_id = owner.id
            self.other_id = other.id

        self.temp_dir = tempfile.TemporaryDirectory()
        self.private_root = Path(self.temp_dir.name)
        self.csv_path = self.private_root / "owner-eeg.csv"
        self.csv_bytes = make_eeg_csv()
        self.csv_path.write_bytes(self.csv_bytes)

        with self.session_factory() as db:
            asset = FileAsset(
                user_id=self.owner_id,
                original_name="owner-eeg.csv",
                stored_path=str(self.csv_path),
                mime_type="text/csv",
                size_bytes=len(self.csv_bytes),
                sha256=hashlib.sha256(self.csv_bytes).hexdigest(),
            )
            db.add(asset)
            db.commit()
            db.refresh(asset)
            self.asset_id = asset.id

        def override_get_db():
            db = self.session_factory()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.root_patch = patch.object(settings, "private_upload_dir", self.temp_dir.name)
        self.ollama_patch = patch.object(settings, "ollama_base_url", None)
        self.guard_patch = patch("app.core.upload_guard.decode_access_token", return_value=str(self.owner_id))
        self.deps_patch = patch("app.api.deps.decode_access_token", return_value=str(self.owner_id))
        self.root_patch.start()
        self.ollama_patch.start()
        self.guard_mock = self.guard_patch.start()
        self.deps_mock = self.deps_patch.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.deps_patch.stop()
        self.guard_patch.stop()
        self.ollama_patch.stop()
        self.root_patch.stop()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()
        self.temp_dir.cleanup()

    def set_identity(self, user_id):
        self.guard_mock.return_value = str(user_id)
        self.deps_mock.return_value = str(user_id)

    def ask(self, file_ids=None, allow_ai_processing=True):
        return self.client.post(
            "/api/v1/research/ask",
            headers={"Authorization": "Bearer valid"},
            json={
                "question": "Summarize the alpha band estimate.",
                "file_ids": file_ids if file_ids is not None else [self.asset_id],
                "sample_rate_hz": 256,
                "allow_ai_processing": allow_ai_processing,
            },
        )

    def test_returns_private_evidence_without_fabricating_an_llm_answer(self):
        response = self.ask()
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["model_status"], "not_configured")
        self.assertIsNone(payload["answer"])
        self.assertEqual(payload["evidence"][0]["file_id"], self.asset_id)
        self.assertEqual(payload["evidence"][0]["source_type"], "EEG CSV")
        self.assertGreater(
            payload["evidence"][0]["channels"][0]["bands"]["alpha"]["relative_percent"],
            90,
        )
        self.assertNotIn("owner-eeg.csv", response.text)
        self.assertNotIn(str(self.csv_bytes[:30]), response.text)

    def test_does_not_call_ai_without_explicit_consent(self):
        response = self.ask(allow_ai_processing=False)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["model_status"], "consent_required")
        self.assertEqual(payload["proof_threads"]["validation_status"], "not_run")
        self.assertIsNone(payload["answer"])
        self.assertIn("No AI request was made", payload["processing_disclosure"])

    def test_rejects_file_ids_owned_by_another_user(self):
        self.set_identity(self.other_id)
        response = self.ask()
        self.assertEqual(response.status_code, 422)
        self.assertIn("not found in your private vault", response.json()["detail"])

    def test_rejects_unauthenticated_request(self):
        response = self.client.post(
            "/api/v1/research/ask",
            json={"question": "Summarize the evidence", "file_ids": [self.asset_id]},
        )
        self.assertEqual(response.status_code, 401)

    def test_rejects_duplicate_ids_and_more_than_ten_ids(self):
        duplicate = self.ask([self.asset_id, self.asset_id])
        self.assertEqual(duplicate.status_code, 422)

        too_many = self.client.post(
            "/api/v1/research/ask",
            headers={"Authorization": "Bearer valid"},
            json={"question": "Summarize", "file_ids": list(range(1, 12))},
        )
        self.assertEqual(too_many.status_code, 422)

    def test_requires_csrf_for_cookie_authenticated_requests(self):
        response = self.client.post(
            "/api/v1/research/ask",
            headers={"Cookie": f"{settings.session_cookie_name}=invalid"},
            json={"question": "Summarize the evidence", "file_ids": [self.asset_id]},
        )
        self.assertIn(response.status_code, (401, 403))


if __name__ == "__main__":
    unittest.main()
