import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException, UploadFile

from app.api.routes import upload_private_file
from app.core.config import settings
from app.core.upload_guard import MULTIPART_OVERHEAD_BYTES, UploadRequestGuard


class UploadRequestGuardTests(unittest.IsolatedAsyncioTestCase):
    async def run_guard(self, body: bytes, headers: list[tuple[bytes, bytes]]):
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
            await app_send(
                {
                    "type": "http.response.start",
                    "status": 204,
                    "headers": [],
                }
            )
            await app_send(
                {
                    "type": "http.response.body",
                    "body": request.get("body", b""),
                }
            )

        scope = {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/uploads",
            "headers": headers,
        }
        with patch("app.core.upload_guard.decode_access_token", return_value="user"):
            await UploadRequestGuard(app, max_upload_mb=1)(scope, receive, send)

        return response, app_called, received

    async def test_multipart_overhead_does_not_reject_maximum_file(self):
        max_file_bytes = 1024 * 1024
        request_body = b"x" * (max_file_bytes + 1)
        response, app_called, _ = await self.run_guard(
            request_body,
            [
                (b"authorization", b"Bearer valid"),
                (b"content-length", str(len(request_body)).encode()),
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


class UploadPersistenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_upload_writes_in_chunks_and_rejects_oversized_file(self):
        with tempfile.TemporaryDirectory() as upload_dir:
            with (
                patch.object(settings, "enable_uploads", True),
                patch.object(settings, "max_upload_mb", 1),
                patch.object(settings, "private_upload_dir", upload_dir),
            ):
                accepted = UploadFile(
                    file=BytesIO(b"valid upload"), filename="scan.nii"
                )
                result = await upload_private_file(accepted, _user="user")
                saved_files = list(Path(upload_dir).glob("*.nii"))
                self.assertEqual(result["size_bytes"], len(b"valid upload"))
                self.assertEqual(len(saved_files), 1)
                self.assertEqual(saved_files[0].read_bytes(), b"valid upload")

                oversized = UploadFile(
                    file=BytesIO(b"x" * (1024 * 1024 + 1)),
                    filename="large.nii",
                )
                with self.assertRaises(HTTPException) as error:
                    await upload_private_file(oversized, _user="user")

                self.assertEqual(error.exception.status_code, 413)
                self.assertEqual(len(list(Path(upload_dir).iterdir())), 1)


if __name__ == "__main__":
    unittest.main()
