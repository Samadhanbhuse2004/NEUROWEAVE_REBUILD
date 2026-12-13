import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.core.config import settings
from app.db.base import Base
from app.db.models import FileAsset, User
from app.main import app


class PrivateVaultApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False)
        with self.session_factory() as db:
            self.owner = User(email="vault-owner@example.com", hashed_password="test-hash")
            self.other = User(email="vault-other@example.com", hashed_password="test-hash")
            db.add_all([self.owner, self.other])
            db.commit()
            db.refresh(self.owner)
            db.refresh(self.other)
            self.owner_id = self.owner.id
            self.other_id = self.other.id

        self.temp_dir = tempfile.TemporaryDirectory()
        self.private_root = Path(self.temp_dir.name)
        self.file_content = b"private research report"
        self.file_path = self.private_root / "owner-file.pdf"
        self.file_path.write_bytes(self.file_content)

        with self.session_factory() as db:
            asset = FileAsset(
                user_id=self.owner_id,
                original_name="lab report.pdf",
                stored_path=str(self.file_path),
                mime_type="application/pdf",
                size_bytes=len(self.file_content),
                sha256=hashlib.sha256(self.file_content).hexdigest(),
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
        self.root_patch.start()
        self.guard_patch = patch("app.core.upload_guard.decode_access_token", return_value=str(self.owner_id))
        self.deps_patch = patch("app.api.deps.decode_access_token", return_value=str(self.owner_id))
        self.guard_patch.start()
        self.deps_patch.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.deps_patch.stop()
        self.guard_patch.stop()
        self.root_patch.stop()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()
        self.temp_dir.cleanup()

    def set_identity(self, user_id):
        self.guard_patch.return_value = str(user_id)
        self.deps_patch.return_value = str(user_id)

    def test_list_returns_only_the_current_users_files(self):
        self.set_identity(self.owner_id)
        owner_response = self.client.get(
            "/api/v1/uploads",
            headers={"Authorization": "Bearer valid"},
        )
        self.assertEqual(owner_response.status_code, 200)
        self.assertEqual([item["id"] for item in owner_response.json()["files"]], [self.asset_id])

        self.set_identity(self.other_id)
        other_response = self.client.get(
            "/api/v1/uploads",
            headers={"Authorization": "Bearer valid"},
        )
        self.assertEqual(other_response.status_code, 200)
        self.assertEqual(other_response.json()["files"], [])

    def test_download_requires_asset_ownership(self):
        self.set_identity(self.owner_id)
        downloaded = self.client.get(
            f"/api/v1/uploads/{self.asset_id}/download",
            headers={"Authorization": "Bearer valid"},
        )
        self.assertEqual(downloaded.status_code, 200)
        self.assertEqual(downloaded.content, self.file_content)
        self.assertIn("attachment", downloaded.headers.get("content-disposition", ""))
        self.assertEqual(downloaded.headers.get("cache-control"), "no-store, private")
        self.assertEqual(downloaded.headers.get("x-content-type-options"), "nosniff")

        self.set_identity(self.other_id)
        forbidden_by_404 = self.client.get(
            f"/api/v1/uploads/{self.asset_id}/download",
            headers={"Authorization": "Bearer valid"},
        )
        self.assertEqual(forbidden_by_404.status_code, 404)

    def test_delete_requires_ownership_and_removes_file_and_metadata(self):
        self.set_identity(self.other_id)
        other_delete = self.client.delete(
            f"/api/v1/uploads/{self.asset_id}",
            headers={"Authorization": "Bearer valid"},
        )
        self.assertEqual(other_delete.status_code, 404)
        self.assertTrue(self.file_path.exists())

        self.set_identity(self.owner_id)
        owner_delete = self.client.delete(
            f"/api/v1/uploads/{self.asset_id}",
            headers={"Authorization": "Bearer valid"},
        )
        self.assertEqual(owner_delete.status_code, 200)
        self.assertTrue(owner_delete.json()["deleted"])
        self.assertFalse(self.file_path.exists())
        with self.session_factory() as db:
            self.assertIsNone(db.get(FileAsset, self.asset_id))

    def test_delete_requires_csrf_for_cookie_sessions(self):
        self.set_identity(self.owner_id)
        response = self.client.delete(
            f"/api/v1/uploads/{self.asset_id}",
            headers={"Cookie": f"{settings.session_cookie_name}=not-a-valid-session"},
        )
        self.assertEqual(response.status_code, 401)

    def test_download_rejects_path_outside_private_root(self):
        outside = Path(tempfile.gettempdir()) / "neuroweave-outside-test.txt"
        outside.write_text("do not serve", encoding="utf-8")
        try:
            with self.session_factory() as db:
                asset = db.get(FileAsset, self.asset_id)
                asset.stored_path = str(outside)
                db.commit()

            response = self.client.get(
                f"/api/v1/uploads/{self.asset_id}/download",
                headers={"Authorization": "Bearer valid"},
            )
            self.assertEqual(response.status_code, 500)
            self.assertNotEqual(response.content, b"do not serve")
        finally:
            outside.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
