import asyncio
import unittest
from unittest.mock import patch

from app.services.research_copilot import ask_ollama, validate_citations


class ResearchCopilotTests(unittest.TestCase):
    def setUp(self):
        self.evidence = [
        {
                'file_id': 8,
                'source_type': "EEG CSV",
                'channels': []
        },
        {
                'file_id': 9,
                'source_type': "EEG EDF/EDF+",
                'channels': []
        }
]

    def test_validates_only_eeg_source_ids(self):
        valid = validate_citations(
            "Alpha-band estimate [file:8]; EDF summary [file:9].",
            self.evidence,
        )
        self.assertEqual(valid["status"], "valid")

        invalid = validate_citations("Wrong source [file:999].", self.evidence)
        self.assertEqual(invalid["status"], "invalid")
        self.assertEqual(invalid["invalid_references"], [{"file_id": 999, "page": None}])

        missing = validate_citations("No source reference supplied.", self.evidence)
        self.assertEqual(missing["status"], "missing")

    def test_no_ollama_configuration_returns_no_fabricated_answer(self):
        with patch("app.services.research_copilot.settings.ollama_base_url", None):
            result = asyncio.run(ask_ollama("Summarize the evidence", self.evidence))
        self.assertEqual(result["model_status"], "not_configured")
        self.assertIsNone(result["answer"])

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
