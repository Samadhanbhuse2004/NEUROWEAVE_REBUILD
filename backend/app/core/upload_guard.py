from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.security import decode_access_token


class UploadRequestGuard:
    def __init__(self, app: ASGIApp, max_upload_mb: int) -> None:
        self.app = app
        self.max_bytes = max_upload_mb * 1024 * 1024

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
        if content_length:
            try:
                if int(content_length) > self.max_bytes:
                    await self._send_error(
                        send, 413, "Upload exceeds the configured size limit"
                    )
                    return
            except ValueError:
                await self._send_error(send, 411, "Invalid Content-Length")
                return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            if message["type"] != "http.request":
                continue
            body.extend(message.get("body", b""))
            if len(body) > self.max_bytes:
                await self._send_error(
                    send, 413, "Upload exceeds the configured size limit"
                )
                return
            if not message.get("more_body", False):
                break

        sent = False

        async def buffered_receive() -> dict:
            nonlocal sent
            if sent:
                return {"type": "http.disconnect"}
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, buffered_receive, send)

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
