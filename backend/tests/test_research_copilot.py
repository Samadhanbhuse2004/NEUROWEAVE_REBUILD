import asyncio
import unittest
from unittest.mock import patch

from app.services.proof_threads import redact_evidence_for_model
from app.services.research_copilot import ask_ai_api, ask_ollama, validate_citations


class ResearchCopilotTests(unittest.TestCase):
    def setUp(self):
        self.evidence = [
            {
                "file_id": 7,
                "source_type": "laboratory_report_pdf",
                "markers": [
                    {"marker": "hemoglobin", "source_page": 2},
                    {"marker": "sodium", "source_page": 3},
                ],
            },
            {
                "file_id": 8,
                "source_type": "EEG CSV",
                "channels": [],
            },
        ]

    def test_validates_only_source_ids_and_pdf_pages_in_evidence(self):
        valid = validate_citations(
            "Hemoglobin source [file:7,page:2]; signal source [file:8].",
            self.evidence,
        )
        self.assertEqual(valid["status"], "valid")

        invalid = validate_citations("Wrong source [file:999,page:1].", self.evidence)
        self.assertEqual(invalid["status"], "invalid")
        self.assertEqual(invalid["invalid_references"], [{"file_id": 999, "page": 1}])

        missing = validate_citations("No source reference supplied.", self.evidence)
        self.assertEqual(missing["status"], "missing")

    def test_no_ollama_configuration_returns_no_fabricated_answer(self):
        with patch("app.services.research_copilot.settings.ollama_base_url", None):
            result = asyncio.run(ask_ollama("Summarize the evidence", self.evidence))
        self.assertEqual(result["model_status"], "not_configured")
        self.assertIsNone(result["answer"])

    def test_configured_ai_api_uses_server_side_key_and_openai_compatible_path(self):
        class FakeResponse:
            def raise_for_status(self):
                return None

            def json(self):
                return {
                    "model": "test-model",
                    "choices": [{"message": {"content": '{"claims": [], "limitations": []}'}}],
                }

        class FakeClient:
            def __init__(self, *args, **kwargs):
                self.request = None

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return None

            async def post(self, url, **kwargs):
                self.request = {"url": url, **kwargs}
                return FakeResponse()

        fake_client = FakeClient()
        model_evidence, _ = redact_evidence_for_model(self.evidence)
        with (
            patch("app.services.research_copilot.settings.ai_api_base_url", "https://example.test/v1"),
            patch("app.services.research_copilot.settings.ai_api_key", "server-secret"),
            patch("app.services.research_copilot.settings.ai_model", "test-model"),
            patch("app.services.research_copilot.httpx.AsyncClient", return_value=fake_client),
        ):
            result = asyncio.run(ask_ai_api("Summarize source values", model_evidence))

        self.assertEqual(result["model_status"], "available")
        self.assertEqual(result["model_provider"], "openai_compatible")
        self.assertEqual(fake_client.request["url"], "https://example.test/v1/chat/completions")
        self.assertEqual(fake_client.request["headers"]["Authorization"], "Bearer server-secret")
        self.assertIn("source_ref", fake_client.request["json"]["messages"][1]["content"])

    def test_empty_evidence_never_calls_model(self):
        with patch("app.services.research_copilot.settings.ollama_base_url", "http://127.0.0.1:11434"):
            result = asyncio.run(ask_ollama("What does this show?", []))
        self.assertEqual(result["model_status"], "no_evidence")
        self.assertIsNone(result["answer"])

    def test_rejects_invalid_model_url(self):
        with patch("app.services.research_copilot.settings.ollama_base_url", "file:///etc/passwd"):
            result = asyncio.run(ask_ollama("Question", self.evidence))
        self.assertEqual(result["model_status"], "configuration_error")
        self.assertIsNone(result["answer"])


if __name__ == "__main__":
    unittest.main()
