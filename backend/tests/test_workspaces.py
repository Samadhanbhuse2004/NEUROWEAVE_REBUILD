import math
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


class WorkspaceRoleTests(unittest.TestCase):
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

    def register(self, email: str, account_type: str = "researcher", complete_onboarding: bool = True):
        # Registration always begins as Patient. Complete the protected,
        # one-time role-selection step for researcher fixtures before restoring
        # any previously active actor in multi-user scenarios.
        active_cookie = next(
            (
                cookie for cookie in reversed(list(self.client.cookies.jar))
                if cookie.name == settings.session_cookie_name
            ),
            None,
        )
        response = self.client.post(
            "/api/v1/auth/register",
            json={
                "email": email,
                "password": "a-long-test-password",
                "account_type": account_type,
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        registered_user = response.json()["user"]
        if complete_onboarding:
            selected = self.client.put(
                "/api/v1/auth/account-type",
                json={"account_type": account_type},
                headers=self.csrf_headers(response.json()["csrf_token"]),
            )
            self.assertEqual(selected.status_code, 200, selected.text)
            registered_user = selected.json()
        if active_cookie:
            self.client.cookies.clear()
            self.client.cookies.set(
                active_cookie.name,
                active_cookie.value,
                domain=active_cookie.domain,
                path=active_cookie.path,
            )
        return registered_user

    def login(self, email: str):
        # Each simulated actor needs exactly one active session cookie.
        self.client.cookies.clear()
        response = self.client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": "a-long-test-password"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["csrf_token"])
        return response.json()["csrf_token"]

    def csrf_headers(self, token: str):
        return {"X-CSRF-Token": token}

    def logout(self, token: str):
        response = self.client.post(
            "/api/v1/auth/logout", headers=self.csrf_headers(token)
        )
        self.assertEqual(response.status_code, 204, response.text)

    def create_lab(self, token: str, name: str = "Neuro Lab"):
        response = self.client.post(
            "/api/v1/organizations",
            json={"name": name},
            headers=self.csrf_headers(token),
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()


    def test_existing_patient_can_switch_to_researcher_until_joining_a_lab(self):
        self.register("legacy@example.com", "patient", complete_onboarding=False)
        token = self.login("legacy@example.com")

        upgraded = self.client.put(
            "/api/v1/auth/account-type",
            json={"account_type": "researcher"},
            headers=self.csrf_headers(token),
        )
        self.assertEqual(upgraded.status_code, 200, upgraded.text)
        self.assertEqual(upgraded.json()["account_type"], "researcher")

        organization = self.create_lab(token, "Legacy Research Group")
        downgrade = self.client.put(
            "/api/v1/auth/account-type",
            json={"account_type": "patient"},
            headers=self.csrf_headers(token),
        )
        self.assertEqual(downgrade.status_code, 409)
        self.assertEqual(
            self.client.get("/api/v1/auth/me").json()["account_type"],
            "researcher",
        )


    def test_account_type_update_is_allowed_by_browser_cors_preflight(self):
        response = self.client.options(
            "/api/v1/auth/account-type",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "PUT",
                "Access-Control-Request-Headers": "content-type,x-csrf-token",
            },
        )
        self.assertEqual(response.status_code, 200)
        allowed_methods = response.headers.get("access-control-allow-methods", "")
        self.assertIn("PUT", allowed_methods)

    def test_patient_can_temporarily_analyze_deidentified_eeg_without_vault_storage(self):
        self.register("patient-eeg@example.com", "patient")
        token = self.login("patient-eeg@example.com")

        sample_rate = 128
        rows = ["Fp1,Fp2"]
        for index in range(256):
            time_seconds = index / sample_rate
            rows.append(
                f"{math.sin(2 * math.pi * 10 * time_seconds):.8f},"
                f"{math.sin(2 * math.pi * 6 * time_seconds):.8f}"
            )
        csv_content = ("\\n".join(rows) + "\\n").encode("utf-8")

        with patch.object(settings, "enable_eeg_analysis", True):
            response = self.client.post(
                "/api/v1/eeg/analyze",
                data={"sample_rate_hz": str(sample_rate), "data_consent": "true"},
                files={"file": ("patient-eeg.csv", csv_content, "text/csv")},
                headers=self.csrf_headers(token),
            )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["filename"], "patient-eeg.csv")
        self.assertEqual(response.json()["storage"], "not_persisted")
        self.assertEqual(response.json()["analysis"]["channel_count"], 2)
        self.assertEqual(response.json()["analysis"]["sample_rate_hz"], sample_rate)

    def test_patient_account_cannot_create_lab(self):
        self.register("patient@example.com", "patient")
        token = self.login("patient@example.com")

        response = self.client.post(
            "/api/v1/organizations",
            json={"name": "Patient's Research Lab"},
            headers=self.csrf_headers(token),
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            self.client.get("/api/v1/workspaces/me").json()["account_type"],
            "patient",
        )

    def test_researcher_can_create_lab_and_owner_membership_is_audited(self):
        self.register("owner@example.com")
        token = self.login("owner@example.com")

        organization = self.create_lab(token, "  Neuro   Research Group  ")
        self.assertEqual(organization["name"], "Neuro Research Group")
        self.assertEqual(organization["role"], "owner")

        workspaces = self.client.get("/api/v1/workspaces/me")
        self.assertEqual(workspaces.status_code, 200)
        self.assertEqual(workspaces.json()["organizations"][0]["id"], organization["id"])

        audit = self.client.get(
            f"/api/v1/organizations/{organization['id']}/audit"
        )
        self.assertEqual(audit.status_code, 200)
        self.assertEqual(audit.json()["events"][0]["action"], "organization.created")

    def test_membership_permissions_and_cross_tenant_isolation(self):
        self.register("owner@example.com")
        owner_csrf = self.login("owner@example.com")
        organization = self.create_lab(owner_csrf)
        organization_id = organization["id"]

        self.register("researcher@example.com")
        self.register("technician@example.com")
        self.register("patient@example.com", "patient")

        add_patient = self.client.post(
            f"/api/v1/organizations/{organization_id}/members",
            json={"email": "patient@example.com", "role": "researcher"},
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(add_patient.status_code, 400)

        add_researcher = self.client.post(
            f"/api/v1/organizations/{organization_id}/members",
            json={"email": "researcher@example.com", "role": "researcher"},
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(add_researcher.status_code, 201, add_researcher.text)

        self.logout(owner_csrf)
        researcher_csrf = self.login("researcher@example.com")
        members = self.client.get(
            f"/api/v1/organizations/{organization_id}/members"
        )
        self.assertEqual(members.status_code, 200)
        self.assertEqual(len(members.json()["members"]), 2)

        forbidden_add = self.client.post(
            f"/api/v1/organizations/{organization_id}/members",
            json={"email": "technician@example.com", "role": "researcher"},
            headers=self.csrf_headers(researcher_csrf),
        )
        self.assertEqual(forbidden_add.status_code, 403)
        forbidden_audit = self.client.get(
            f"/api/v1/organizations/{organization_id}/audit"
        )
        self.assertEqual(forbidden_audit.status_code, 403)

        self.logout(researcher_csrf)
        technician_csrf = self.login("technician@example.com")
        non_member = self.client.get(
            f"/api/v1/organizations/{organization_id}/members"
        )
        self.assertEqual(non_member.status_code, 404)
        self.logout(technician_csrf)


    def test_member_can_leave_but_owner_cannot(self):
        owner = self.register("owner@example.com")
        owner_csrf = self.login("owner@example.com")
        organization = self.create_lab(owner_csrf)
        self.register("member@example.com")

        added = self.client.post(
            f"/api/v1/organizations/{organization['id']}/members",
            json={"email": "member@example.com", "role": "researcher"},
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(added.status_code, 201, added.text)

        self.logout(owner_csrf)
        member_csrf = self.login("member@example.com")
        leave = self.client.post(
            f"/api/v1/organizations/{organization['id']}/leave",
            headers=self.csrf_headers(member_csrf),
        )
        self.assertEqual(leave.status_code, 204)
        self.assertEqual(
            self.client.get("/api/v1/workspaces/me").json()["organizations"],
            [],
        )

        owner_csrf = self.login("owner@example.com")
        owner_leave = self.client.post(
            f"/api/v1/organizations/{organization['id']}/leave",
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(owner_leave.status_code, 409)

        audit = self.client.get(
            f"/api/v1/organizations/{organization['id']}/audit"
        )
        self.assertIn(
            "organization.member_left",
            [event["action"] for event in audit.json()["events"]],
        )

    def test_admin_cannot_promote_another_member_to_admin(self):
        self.register("owner@example.com")
        owner_csrf = self.login("owner@example.com")
        organization = self.create_lab(owner_csrf)

        self.register("admin@example.com")
        self.register("newadmin@example.com")
        add_admin = self.client.post(
            f"/api/v1/organizations/{organization['id']}/members",
            json={"email": "admin@example.com", "role": "admin"},
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(add_admin.status_code, 201, add_admin.text)

        self.logout(owner_csrf)
        admin_csrf = self.login("admin@example.com")
        response = self.client.post(
            f"/api/v1/organizations/{organization['id']}/members",
            json={"email": "newadmin@example.com", "role": "admin"},
            headers=self.csrf_headers(admin_csrf),
        )
        self.assertEqual(response.status_code, 403)

    def test_owner_can_remove_member_and_audit_event_is_retained(self):
        owner = self.register("owner@example.com")
        owner_csrf = self.login("owner@example.com")
        organization = self.create_lab(owner_csrf)
        member = self.register("member@example.com")

        added = self.client.post(
            f"/api/v1/organizations/{organization['id']}/members",
            json={"email": "member@example.com", "role": "reviewer"},
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(added.status_code, 201, added.text)

        cannot_remove_owner = self.client.delete(
            f"/api/v1/organizations/{organization['id']}/members/{owner['id']}",
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(cannot_remove_owner.status_code, 409)

        removed = self.client.delete(
            f"/api/v1/organizations/{organization['id']}/members/{member['id']}",
            headers=self.csrf_headers(owner_csrf),
        )
        self.assertEqual(removed.status_code, 204)

        members = self.client.get(
            f"/api/v1/organizations/{organization['id']}/members"
        )
        self.assertEqual(len(members.json()["members"]), 1)
        audit = self.client.get(
            f"/api/v1/organizations/{organization['id']}/audit"
        )
        actions = [event["action"] for event in audit.json()["events"]]
        self.assertIn("organization.member_removed", actions)


if __name__ == "__main__":
    unittest.main()
