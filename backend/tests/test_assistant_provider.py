import asyncio
import unittest
from unittest.mock import patch

from app.api.assistant import _generate_reply
from app.core.config import settings


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self.payload


class FakeAsyncClient:
    last_request = None
    last_timeout = None

    def __init__(self, *args, **kwargs):
        self.last_timeout = kwargs.get("timeout")
        FakeAsyncClient.last_timeout = self.last_timeout

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    async def post(self, url, **kwargs):
        FakeAsyncClient.last_request = {"url": url, **kwargs}
        return FakeResponse({
            "model": "test-model",
            "choices": [{"message": {"content": "A concise educational reply."}}],
        })


class AssistantProviderTests(unittest.TestCase):
    def test_openai_compatible_provider_uses_server_key_and_chat_completion_route(self):
        FakeAsyncClient.last_request = None
        with (
            patch.object(settings, "ai_api_base_url", "https://provider.example/v1"),
            patch.object(settings, "ai_api_key", "server-only-test-key"),
            patch.object(settings, "ai_model", "test-model"),
            patch.object(settings, "ollama_base_url", None),
            patch.object(settings, "ollama_timeout_seconds", 90),
            patch("app.api.assistant.httpx.AsyncClient", FakeAsyncClient),
        ):
            answer, status, model = asyncio.run(
                _generate_reply("researcher", [], "Explain Welch PSD.")
            )

        self.assertEqual(status, "available")
        self.assertEqual(answer, "A concise educational reply.")
        self.assertEqual(model, "api/test-model")
        self.assertEqual(
            FakeAsyncClient.last_request["url"],
            "https://provider.example/v1/chat/completions",
        )
        self.assertEqual(
            FakeAsyncClient.last_request["headers"]["Authorization"],
            "Bearer server-only-test-key",
        )
        self.assertLessEqual(FakeAsyncClient.last_timeout, 45)

    def test_partial_ai_api_configuration_does_not_silently_fall_back_to_ollama(self):
        with (
            patch.object(settings, "ai_api_base_url", "https://provider.example/v1"),
            patch.object(settings, "ai_api_key", None),
            patch.object(settings, "ollama_base_url", "http://ollama.internal:11434"),
        ):
            answer, status, model = asyncio.run(
                _generate_reply("researcher", [], "Explain Welch PSD.")
            )

        self.assertIsNone(answer)
        self.assertEqual(status, "configuration_incomplete")
        self.assertEqual(model, "api/" + settings.ai_model[:110])

    def test_invalid_ollama_url_fails_without_attempting_a_request(self):
        with (
            patch.object(settings, "ai_api_base_url", None),
            patch.object(settings, "ai_api_key", None),
            patch.object(settings, "ollama_base_url", "file:///etc/passwd"),
        ):
            answer, status, model = asyncio.run(
                _generate_reply("patient", [], "Explain an EEG.")
            )

        self.assertIsNone(answer)
        self.assertEqual(status, "configuration_error")
        self.assertEqual(model, settings.ollama_model[:120])


if __name__ == "__main__":
    unittest.main()
