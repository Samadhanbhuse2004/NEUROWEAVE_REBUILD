import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.base import Base
from app.db.session import get_db
from app.main import app


class RoleAssistantApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autoflush=False)

        def override_get_db():
            db = self.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.client = TestClient(app)
        self.secure_cookie_patch = patch.object(settings, "session_cookie_secure", False)
        self.ollama_patch = patch.object(settings, "ollama_base_url", None)
        self.ai_url_patch = patch.object(settings, "ai_api_base_url", None)
        self.ai_key_patch = patch.object(settings, "ai_api_key", None)
        self.secure_cookie_patch.start()
        self.ollama_patch.start()
        self.ai_url_patch.start()
        self.ai_key_patch.start()

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.ai_key_patch.stop()
        self.ai_url_patch.stop()
        self.ollama_patch.stop()
        self.secure_cookie_patch.stop()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def register_and_login(self, email: str, account_type: str):
        registration = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": "a-long-test-password",
                "account_type": account_type,
            },
        )
        self.assertEqual(registration.status_code, 201, registration.text)
        selected = self.client.put(
            "/api/v1/auth/account-type",
            headers={"X-CSRF-Token": registration.json()["csrf_token"]},
            json={"account_type": account_type},
        )
        self.assertEqual(selected.status_code, 200, selected.text)
        login = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "a-long-test-password"},
        )
        self.assertEqual(login.status_code, 200, login.text)
        return login.json()["csrf_token"]

    def test_assistant_is_unavailable_until_workspace_onboarding_is_complete(self):
        registration = self.client.post(
            "/api/v1/auth/register",
            json={"email": "pending-onboarding@example.com", "password": "a-long-test-password"},
        )
        self.assertEqual(registration.status_code, 201)
        history = self.client.get("/api/v1/assistant/history")
        self.assertEqual(history.status_code, 403)
        self.assertIn("workspace selection", history.json()["detail"].lower())

    def test_patient_chat_is_role_aware_and_persisted_per_user(self):
        csrf = self.register_and_login("patient-chat@example.com", "patient")
        response = self.client.post(
            "/api/v1/assistant/chat",
            headers={"X-CSRF-Token": csrf},
            json={"message": "What should I write down before a neurology appointment?"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["account_type"], "patient")
        self.assertEqual(payload["model_status"], "consent_required")
        self.assertEqual(payload["user_message"]["speaker"], "user")
        self.assertEqual(payload["assistant_message"]["speaker"], "system")
        self.assertIn("no ai request was made", payload["assistant_message"]["content"].lower())

        history = self.client.get("/api/v1/assistant/history")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.json()["account_type"], "patient")
        self.assertEqual(len(history.json()["messages"]), 2)
        self.assertEqual(history.json()["messages"][0]["content"], response.json()["user_message"]["content"])

        cleared = self.client.delete(
            "/api/v1/assistant/history",
            headers={"X-CSRF-Token": csrf},
        )
        self.assertEqual(cleared.status_code, 204)
        self.assertEqual(self.client.get("/api/v1/assistant/history").json()["messages"], [])

    def test_researcher_chat_uses_the_registered_researcher_role(self):
        csrf = self.register_and_login("research-chat@example.com", "researcher")
        response = self.client.post(
            "/api/v1/assistant/chat",
            headers={"X-CSRF-Token": csrf},
            json={"message": "How should I prevent subject leakage in an EEG model evaluation?"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["account_type"], "researcher")
        self.assertIn("research support", response.json()["clinical_boundary"].lower())

    def test_assistant_status_reports_missing_provider_without_exposing_secrets(self):
        self.register_and_login("assistant-status@example.com", "researcher")
        response = self.client.get("/api/v1/assistant/status")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "not_configured")
        self.assertTrue(payload["ai_processing_requires_consent"])
        self.assertNotIn("server-only-test-key", response.text)
        self.assertNotIn("client_secret", response.text.lower())

    def test_assistant_status_reports_incomplete_ai_api_configuration(self):
        self.register_and_login("assistant-incomplete@example.com", "researcher")
        with patch.object(settings, "ai_api_base_url", "https://example.test/v1"):
            response = self.client.get("/api/v1/assistant/status")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "configuration_incomplete")
        self.assertIn("AI_API_KEY", response.json()["message"])

    def test_chat_with_consent_invokes_model_and_saves_ai_reply(self):
        csrf = self.register_and_login("assistant-consent@example.com", "patient")
        with patch("app.api.assistant._generate_reply", new_callable=AsyncMock) as generate:
            generate.return_value = ("A general educational response.", "available", "test-model")
            response = self.client.post(
                "/api/v1/assistant/chat",
                headers={"X-CSRF-Token": csrf},
                json={
                    "message": "Explain what an EEG records.",
                    "allow_ai_processing": True,
                },
            )
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["model_status"], "available")
        self.assertTrue(payload["ai_processing_consent"])
        self.assertEqual(payload["assistant_message"]["speaker"], "assistant")
        self.assertIn("educational response", payload["assistant_message"]["content"])
        generate.assert_awaited_once()

    def test_chat_without_consent_never_calls_model(self):
        csrf = self.register_and_login("assistant-no-consent@example.com", "patient")
        with patch("app.api.assistant._generate_reply", new_callable=AsyncMock) as generate:
            response = self.client.post(
                "/api/v1/assistant/chat",
                headers={"X-CSRF-Token": csrf},
                json={"message": "Explain EEG in simple terms."},
            )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["model_status"], "consent_required")
        generate.assert_not_awaited()

    def test_assistant_chat_requires_authentication_and_csrf(self):
        anonymous = self.client.get("/api/v1/assistant/history")
        self.assertEqual(anonymous.status_code, 401)

        csrf = self.register_and_login("csrf-chat@example.com", "patient")
        rejected = self.client.post(
            "/api/v1/assistant/chat",
            headers={"X-CSRF-Token": "wrong-token"},
            json={"message": "A general educational question"},
        )
        self.assertEqual(rejected.status_code, 403)


if __name__ == "__main__":
    unittest.main()
