import hashlib
import unittest
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.rate_limit import login_attempt_limiter
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.db.base import Base
from app.db.models import User, UserSession
from app.db.session import get_db
from app.main import app


class AuthenticationTests(unittest.TestCase):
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
        self.secure_cookie_patch.start()

    def tearDown(self):
        self.secure_cookie_patch.stop()
        app.dependency_overrides.clear()
        self.client.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_jwt_tokens_round_trip_and_reject_tampering(self):
        token = create_access_token("123")
        self.assertEqual(decode_access_token(token), "123")
        self.assertIsNone(decode_access_token(token + "tampered"))

    def test_passwords_use_argon2id(self):
        encoded = hash_password("a-long-test-password")

        self.assertTrue(encoded.startswith("$argon2id$"))
        self.assertTrue(verify_password("a-long-test-password", encoded))
        self.assertFalse(verify_password("wrong-password", encoded))

    def test_register_login_revoke_and_reject_revoked_session(self):
        registration = self.client.post(
            "/api/v1/auth/register",
            json={"email": "Researcher@example.com", "password": "a-long-test-password"},
        )
        self.assertEqual(registration.status_code, 201)
        self.assertEqual(registration.json()["user"]["email"], "researcher@example.com")
        self.assertTrue(registration.json()["csrf_token"])
        self.assertIn("httponly", registration.headers["set-cookie"].lower())
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 200)
        self.assertFalse(self.client.get("/api/v1/auth/me").json()["onboarding_completed"])

        duplicate = self.client.post(
            "/api/v1/auth/register",
            json={"email": "RESEARCHER@example.com", "password": "another-long-password"},
        )
        self.assertEqual(duplicate.status_code, 409)

        login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "RESEARCHER@example.com", "password": "a-long-test-password"},
        )
        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.json()["csrf_token"])
        self.assertNotIn("access_token", login.json())
        self.assertIn("httponly", login.headers["set-cookie"].lower())

        raw_cookie = self.client.cookies.get(settings.session_cookie_name)
        with self.Session() as db:
            stored_session = db.scalar(select(UserSession))
            self.assertIsNotNone(stored_session)
            self.assertNotEqual(stored_session.token_hash, raw_cookie)

        current = self.client.get("/api/v1/auth/me")
        self.assertEqual(current.status_code, 200)
        self.assertEqual(current.json()["email"], "researcher@example.com")

        csrf = self.client.get("/api/v1/auth/csrf")
        self.assertEqual(csrf.status_code, 200)
        self.assertEqual(csrf.json()["csrf_token"], login.json()["csrf_token"])
        rejected_logout = self.client.post(
            "/api/v1/auth/logout",
            headers={"X-CSRF-Token": "invalid"},
        )
        self.assertEqual(rejected_logout.status_code, 403)

        logout = self.client.post(
            "/api/v1/auth/logout",
            headers={"X-CSRF-Token": csrf.json()["csrf_token"]},
        )
        self.assertEqual(logout.status_code, 204)
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 401)

    def test_login_rejects_bad_credentials(self):
        response = self.client.post(
            "/api/v1/auth/login",
            json={"email": "missing@example.com", "password": "wrong-password"},
        )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"], "Invalid email or password")

    def test_repeated_failed_logins_are_rate_limited(self):
        email = "throttled@example.com"
        rate_key = hashlib.sha256(email.encode("utf-8")).hexdigest()
        login_attempt_limiter.clear(rate_key)
        with self.Session() as db:
            db.add(User(email=email, hashed_password=hash_password("correct-password")))
            db.commit()

        try:
            for _ in range(5):
                response = self.client.post(
                    "/api/v1/auth/login",
                    json={"email": email, "password": "wrong-password"},
                )
                self.assertEqual(response.status_code, 401)

            limited = self.client.post(
                "/api/v1/auth/login",
                json={"email": email, "password": "wrong-password"},
            )
            self.assertEqual(limited.status_code, 429)
            self.assertGreater(int(limited.headers["Retry-After"]), 0)
        finally:
            login_attempt_limiter.clear(rate_key)

    def test_registration_accepts_configured_public_app_origin(self):
        response = self.client.post(
            "/api/v1/auth/register",
            headers={"Origin": settings.public_app_origin},
            json={
                "email": "public-app@example.com",
                "password": "a-long-test-password",
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertFalse(response.json()["user"]["onboarding_completed"])
        self.assertTrue(response.json()["csrf_token"])

    def test_workspace_selection_is_saved_once_and_completes_onboarding(self):
        registration = self.client.post(
            "/api/v1/auth/register",
            json={"email": "workspace@example.com", "password": "a-long-test-password"},
        )
        self.assertEqual(registration.status_code, 201)
        csrf = registration.json()["csrf_token"]
        selected = self.client.put(
            "/api/v1/auth/account-type",
            headers={"X-CSRF-Token": csrf},
            json={"account_type": "researcher"},
        )
        self.assertEqual(selected.status_code, 200)
        self.assertEqual(selected.json()["account_type"], "researcher")
        self.assertTrue(selected.json()["onboarding_completed"])

        second_selection = self.client.put(
            "/api/v1/auth/account-type",
            headers={"X-CSRF-Token": csrf},
            json={"account_type": "patient"},
        )
        self.assertEqual(second_selection.status_code, 409)

    def test_registration_cannot_assign_researcher_role_before_onboarding(self):
        response = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": "role-bypass@example.com",
                "password": "a-long-test-password",
                "account_type": "researcher",
            },
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["user"]["account_type"], "patient")
        self.assertFalse(response.json()["user"]["onboarding_completed"])

    def test_registration_rejects_short_password_and_untrusted_origin(self):
        short_password = self.client.post(
            "/api/v1/auth/register",
            json={"email": "researcher@example.com", "password": "1234567"},
        )
        self.assertEqual(short_password.status_code, 422)

        eight_character_password = self.client.post(
            "/api/v1/auth/register",
            json={"email": "eight-character@example.com", "password": "12345678"},
        )
        self.assertEqual(eight_character_password.status_code, 201)

        untrusted_origin = self.client.post(
            "/api/v1/auth/register",
            headers={"Origin": "https://attacker.example"},
            json={
                "email": "researcher@example.com",
                "password": "a-long-test-password",
            },
        )
        self.assertEqual(untrusted_origin.status_code, 403)

    def test_provider_catalog_is_explicit_and_does_not_expose_credentials(self):
        with patch.object(settings, "google_client_id", None), \
             patch.object(settings, "google_client_secret", None), \
             patch.object(settings, "github_client_id", None), \
             patch.object(settings, "github_client_secret", None), \
             patch.object(settings, "linkedin_client_id", None), \
             patch.object(settings, "linkedin_client_secret", None):
            response = self.client.get("/api/v1/auth/providers")

        self.assertEqual(response.status_code, 200)
        providers = response.json()["providers"]
        self.assertEqual({item["id"] for item in providers}, {"google", "github", "linkedin"})
        self.assertTrue(all(item["configured"] is False for item in providers))
        self.assertNotIn("client_secret", response.text)

    def test_oauth_connections_are_private_to_the_signed_in_user(self):
        anonymous = self.client.get("/api/v1/auth/connections")
        self.assertEqual(anonymous.status_code, 401)

        self.client.post(
            "/api/v1/auth/register",
            json={"email": "oauth-owner@example.com", "password": "a-long-test-password"},
        )
        self.client.post(
            "/api/v1/auth/login",
            json={"email": "oauth-owner@example.com", "password": "a-long-test-password"},
        )
        response = self.client.get("/api/v1/auth/connections")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"connections": []})

    def test_provider_status_exposes_missing_variable_names_and_exact_callbacks(self):
        with (
            patch.object(settings, "google_client_id", None),
            patch.object(settings, "google_client_secret", None),
            patch.object(settings, "github_client_id", None),
            patch.object(settings, "github_client_secret", None),
            patch.object(settings, "linkedin_client_id", None),
            patch.object(settings, "linkedin_client_secret", None),
            patch.object(settings, "public_app_origin", "https://neuroweave-rebuild.vercel.app"),
        ):
            response = self.client.get("/api/v1/auth/providers")

        self.assertEqual(response.status_code, 200)
        providers = {item["id"]: item for item in response.json()["providers"]}
        self.assertFalse(providers["google"]["configured"])
        self.assertEqual(
            providers["google"]["missing_environment_variables"],
            ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
        )
        self.assertEqual(
            providers["github"]["callback_url"],
            "https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/github/callback",
        )
        self.assertEqual(
            providers["linkedin"]["missing_environment_variables"],
            ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
        )

    def test_provider_status_never_exposes_client_credentials(self):
        with (
            patch.object(settings, "google_client_id", "google-test-client-id"),
            patch.object(settings, "google_client_secret", "google-test-secret"),
        ):
            response = self.client.get("/api/v1/auth/providers")

        self.assertEqual(response.status_code, 200)
        google = next(item for item in response.json()["providers"] if item["id"] == "google")
        self.assertTrue(google["configured"])
        self.assertNotIn("google-test-client-id", response.text)
        self.assertNotIn("google-test-secret", response.text)

    def test_google_oauth_uses_the_public_vercel_callback_and_state_cookie(self):
        with (
            patch.object(settings, "google_client_id", "google-test-client"),
            patch.object(settings, "google_client_secret", "google-test-secret"),
            patch.object(settings, "public_app_origin", "https://neuroweave-rebuild.vercel.app"),
        ):
            response = self.client.get(
                "/api/v1/auth/oauth/google",
                follow_redirects=False,
            )

        self.assertEqual(response.status_code, 302)
        destination = urlparse(response.headers["location"])
        self.assertEqual(destination.netloc, "accounts.google.com")
        query = parse_qs(destination.query)
        self.assertEqual(query["client_id"], ["google-test-client"])
        self.assertEqual(
            query["redirect_uri"],
            ["https://neuroweave-rebuild.vercel.app/api/v1/auth/oauth/google/callback"],
        )
        self.assertEqual(query["response_type"], ["code"])
        self.assertIn("openid", query["scope"][0])
        self.assertTrue(query["state"][0])
        cookie = response.headers.get("set-cookie", "")
        self.assertIn("nw_oauth_state_google=", cookie)
        self.assertIn("httponly", cookie.lower())
        self.assertIn("path=/api/v1/auth/oauth/google", cookie.lower())

    def test_unconfigured_oauth_provider_does_not_start_external_redirect(self):
        with patch.object(settings, "google_client_id", None), \
             patch.object(settings, "google_client_secret", None):
            response = self.client.get("/api/v1/auth/oauth/google")

        self.assertEqual(response.status_code, 503)
        self.assertIn("not configured", response.json()["detail"].lower())

    def test_oauth_callback_rejects_missing_or_mismatched_state(self):
        with patch.object(settings, "google_client_id", "test-client"), \
             patch.object(settings, "google_client_secret", "test-secret"):
            response = self.client.get(
                "/api/v1/auth/oauth/google/callback?code=example-code&state=attacker-state",
                follow_redirects=False,
            )

        self.assertEqual(response.status_code, 302)
        self.assertEqual(
            response.headers["location"],
            settings.public_app_origin.rstrip("/") + "/account?oauth=failed",
        )


if __name__ == "__main__":
    unittest.main()
