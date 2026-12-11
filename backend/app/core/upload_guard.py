from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.security import decode_access_token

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
            or scope["path"].rstrip("/") != "/api/v1/uploads"
        ):
            await self.app(scope, receive, send)
            return

        authorization = next(
            (
                value.decode("latin-1")
                for name, value in scope["headers"]
                if name.lower() == b"authorization"
            ),
            "",
        )
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            await self._send_error(
                send,
                401,
                "Missing authorization header",
                {"WWW-Authenticate": "Bearer"},
            )
            return
        if decode_access_token(token.strip()) is None:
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
