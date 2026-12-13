import unittest
from unittest.mock import patch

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
        self.secure_cookie_patch.start()
        self.ollama_patch.start()

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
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
        login = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "a-long-test-password"},
        )
        self.assertEqual(login.status_code, 200, login.text)
        return login.json()["csrf_token"]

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
        self.assertEqual(payload["model_status"], "not_configured")
        self.assertEqual(payload["user_message"]["speaker"], "user")
        self.assertEqual(payload["assistant_message"]["speaker"], "system")
        self.assertIn("saved", payload["assistant_message"]["content"].lower())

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
