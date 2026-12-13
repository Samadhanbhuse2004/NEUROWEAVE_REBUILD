import secrets

from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings
from app.core.security import (
    csrf_token_for_session,
    decode_access_token,
    hash_session_secret,
)
from app.db.models import UserSession
from app.db.session import SessionLocal
from app.core.time import utc_now

MULTIPART_OVERHEAD_BYTES = 64 * 1024


class UploadRequestGuard:
    def __init__(self, app: ASGIApp, max_upload_mb: int) -> None:
        self.app = app
        self.max_bytes = max_upload_mb * 1024 * 1024
        self.max_request_bytes = self.max_bytes + MULTIPART_OVERHEAD_BYTES

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] != "POST"
            or scope["path"].rstrip("/") not in {
                "/api/v1/uploads",
                "/api/v1/eeg/analyze",
                "/api/v1/mri/inspect",
                "/api/v1/blood/extract",
            }
        ):
            await self.app(scope, receive, send)
            return

        cookies = next(
            (
                value.decode("latin-1")
                for name, value in scope["headers"]
                if name.lower() == b"cookie"
            ),
            "",
        )
        raw_session = next(
            (
                item.partition("=")[2].strip()
                for item in cookies.split(";")
                if item.strip().partition("=")[0] == settings.session_cookie_name
            ),
            "",
        )
        authorization = next(
            (
                value.decode("latin-1")
                for name, value in scope["headers"]
                if name.lower() == b"authorization"
            ),
            "",
        )
        scheme, _, token = authorization.partition(" ")
        if raw_session:
            with SessionLocal() as db:
                session = db.get(UserSession, hash_session_secret(raw_session))
                csrf_token = next(
                    (
                        value.decode("latin-1")
                        for name, value in scope["headers"]
                        if name.lower() == b"x-csrf-token"
                    ),
                    "",
                )
                if session is None or session.expires_at <= utc_now():
                    await self._send_error(send, 401, "Invalid or expired session")
                    return
                if not secrets.compare_digest(
                    csrf_token,
                    csrf_token_for_session(raw_session),
                ):
                    await self._send_error(send, 403, "Missing or invalid CSRF token")
                    return
        elif scheme.lower() != "bearer" or not token.strip():
            await self._send_error(
                send,
                401,
                "Missing authorization header",
                {"WWW-Authenticate": "Bearer"},
            )
            return
        elif decode_access_token(token.strip()) is None:
            await self._send_error(
                send,
                401,
                "Invalid or expired token",
                {"WWW-Authenticate": "Bearer"},
            )
            return

        content_length = next(
            (
                value.decode("latin-1")
                for name, value in scope["headers"]
                if name.lower() == b"content-length"
            ),
            None,
        )
        if content_length is not None:
            try:
                content_length_bytes = int(content_length)
                if content_length_bytes < 0:
                    raise ValueError
                if content_length_bytes > self.max_request_bytes:
                    await self._send_error(
                        send, 413, "Upload exceeds the configured size limit"
                    )
                    return
            except ValueError:
                await self._send_error(send, 411, "Invalid Content-Length")
                return

        bytes_received = 0

        async def limited_receive() -> dict:
            nonlocal bytes_received
            message = await receive()
            if message["type"] == "http.request":
                bytes_received += len(message.get("body", b""))
                if bytes_received > self.max_request_bytes:
                    raise _UploadTooLarge
            return message

        try:
            await self.app(scope, limited_receive, send)
        except _UploadTooLarge:
            await self._send_error(
                send, 413, "Upload exceeds the configured size limit"
            )

    @staticmethod
    async def _send_error(
        send: Send,
        status_code: int,
        detail: str,
        headers: dict[str, str] | None = None,
    ) -> None:
        from json import dumps

        response_headers = {
            "content-type": "application/json",
            "content-length": str(
                len(dumps({"detail": detail}, separators=(",", ":")).encode())
            ),
        }
        if headers:
            response_headers.update(
                {name.lower(): value for name, value in headers.items()}
            )
        await send(
            {
                "type": "http.response.start",
                "status": status_code,
                "headers": [
                    (name.encode("latin-1"), value.encode("latin-1"))
                    for name, value in response_headers.items()
                ],
            }
        )
        await send(
            {
                "type": "http.response.body",
                "body": dumps({"detail": detail}, separators=(",", ":")).encode(),
            }
        )


class _UploadTooLarge(Exception):
    pass
