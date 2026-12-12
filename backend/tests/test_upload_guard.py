import hashlib
import tempfile
import unittest
from datetime import timedelta

from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException, UploadFile
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import upload_private_file
from app.core.config import settings
from app.core.security import hash_session_secret
from app.core.time import utc_now
from app.core.upload_guard import MULTIPART_OVERHEAD_BYTES, UploadRequestGuard
from app.db.base import Base
from app.db.models import FileAsset, User, UserSession


class UploadRequestGuardTests(unittest.IsolatedAsyncioTestCase):

    async def run_guard(self, body, headers):
        messages = [
            {"type": "http.request", "body": body, "more_body": False}
        ]
        received = 0
        response = []
        app_called = False

        async def receive():
            nonlocal received
            received += 1
            return messages.pop(0)

        async def send(message):
            response.append(message)

        async def app(scope, app_receive, app_send):
            nonlocal app_called
            app_called = True
            request = await app_receive()
            await app_send({
                "type": "http.response.start",
                "status": 204,
                "headers": [],
            })
            await app_send({
                "type": "http.response.body",
                "body": request.get("body", b""),
            })

        scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/uploads",
            "headers": headers,
        }

        with patch("app.core.upload_guard.decode_access_token", return_value="user"):
            await UploadRequestGuard(app, max_upload_mb=1)(
                scope, receive, send
            )

        return response, app_called, received

    async def test_multipart_overhead_does_not_reject_maximum_file(self):
        max_file_bytes = 1024 * 1024
        body = b"x" * (max_file_bytes + 1)

        response, app_called, _ = await self.run_guard(
            body,
            [
                (b"authorization", b"Bearer valid"),
                (b"content-length", str(len(body)).encode()),
            ],
        )

        self.assertTrue(app_called)
        self.assertEqual(response[0]["status"], 204)

    async def test_rejects_body_larger_than_file_limit_plus_overhead(self):
        body = b"x" * (1024 * 1024 + MULTIPART_OVERHEAD_BYTES + 1)

        response, app_called, _ = await self.run_guard(
            body, [(b"authorization", b"Bearer valid")]
        )

        self.assertTrue(app_called)
        self.assertEqual(response[0]["status"], 413)

    async def test_rejects_unauthenticated_request_before_reading_body(self):
        response, app_called, receive_calls = await self.run_guard(
            b"payload", []
        )

        self.assertFalse(app_called)
        self.assertEqual(receive_calls, 0)
        self.assertEqual(response[0]["status"], 401)

    async def test_cookie_session_requires_csrf_before_reading_upload_body(self):
        engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(engine)
        session_factory = sessionmaker(bind=engine)
        session_secret = "a-valid-session-secret"
        with session_factory() as db:
            user = User(email="csrf@example.com", hashed_password="test-hash")
            db.add(user)
            db.flush()
            db.add(
                UserSession(
                    token_hash=hash_session_secret(session_secret),
                    user_id=user.id,
                    created_at=utc_now(),
                    expires_at=utc_now() + timedelta(minutes=10),
                )
            )
            db.commit()

        try:
            with patch("app.core.upload_guard.SessionLocal", session_factory):
                response, app_called, receive_calls = await self.run_guard(
                    b"payload",
                    [
                        (
                            b"cookie",
                            f"{settings.session_cookie_name}={session_secret}".encode(),
                        )
                    ],
                )

            self.assertFalse(app_called)
            self.assertEqual(receive_calls, 0)
            self.assertEqual(response[0]["status"], 403)
        finally:
            Base.metadata.drop_all(engine)
            engine.dispose()


class UploadPersistenceTests(unittest.IsolatedAsyncioTestCase):

    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine)
        self.db = self.Session()

        self.user = User(
            email="test@example.com",
            hashed_password="test-hash",
        )
        self.db.add(self.user)
        self.db.commit()
        self.db.refresh(self.user)

        self.temp_dir = tempfile.TemporaryDirectory()
        self.upload_dir = self.temp_dir.name

        self.settings_patches = [
            patch.object(settings, "enable_uploads", True),
            patch.object(settings, "max_upload_mb", 1),
            patch.object(settings, "private_upload_dir", self.upload_dir),
        ]

        for item in self.settings_patches:
            item.start()

    def tearDown(self):
        for item in self.settings_patches:
            item.stop()

        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()
        self.temp_dir.cleanup()

    async def test_upload_saves_file_and_database_metadata(self):
        content = b"valid upload"

        upload = UploadFile(
            file=BytesIO(content),
            filename="scan.nii",
            headers={"content-type": "application/octet-stream"},
        )

        result = await upload_private_file(
            upload, db=self.db, user=self.user
        )

        assets = self.db.scalars(select(FileAsset)).all()
        saved_files = list(Path(self.upload_dir).glob("*.nii"))

        self.assertEqual(len(assets), 1)
        self.assertEqual(len(saved_files), 1)
        self.assertEqual(saved_files[0].read_bytes(), content)

        asset = assets[0]

        self.assertEqual(asset.user_id, self.user.id)
        self.assertEqual(asset.original_name, "scan.nii")
        self.assertEqual(asset.size_bytes, len(content))
        self.assertEqual(asset.sha256, hashlib.sha256(content).hexdigest())
        self.assertEqual(result["asset_id"], asset.id)

    async def test_oversized_upload_is_rejected_without_database_record(self):
        upload = UploadFile(
            file=BytesIO(b"x" * (1024 * 1024 + 1)),
            filename="large.nii",
        )

        with self.assertRaises(HTTPException) as error:
            await upload_private_file(
                upload, db=self.db, user=self.user
            )

        self.assertEqual(error.exception.status_code, 413)
        self.assertEqual(self.db.scalars(select(FileAsset)).all(), [])
        self.assertEqual(list(Path(self.upload_dir).iterdir()), [])

    async def test_empty_upload_is_rejected(self):
        upload = UploadFile(
            file=BytesIO(b""),
            filename="empty.nii",
        )

        with self.assertRaises(HTTPException) as error:
            await upload_private_file(
                upload, db=self.db, user=self.user
            )

        self.assertEqual(error.exception.status_code, 400)
        self.assertEqual(self.db.scalars(select(FileAsset)).all(), [])

    async def test_database_failure_removes_stored_file(self):
        upload = UploadFile(
            file=BytesIO(b"valid upload"),
            filename="scan.nii",
        )

        with patch.object(self.db, "commit", side_effect=RuntimeError("DB failure")):
            with self.assertRaises(RuntimeError):
                await upload_private_file(
                    upload, db=self.db, user=self.user
                )

        self.assertEqual(list(Path(self.upload_dir).iterdir()), [])
        self.assertEqual(self.db.scalars(select(FileAsset)).all(), [])


if __name__ == "__main__":
    unittest.main()
