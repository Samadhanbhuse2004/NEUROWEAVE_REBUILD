import unittest
from fastapi.testclient import TestClient

from app.main import app


class RemovedModalityRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()

    def test_mri_api_is_not_exposed(self):
        response = self.client.post(
            "/api/v1/mri/inspect",
            files={"file": ("scan.nii", b"not-an-image", "application/octet-stream")},
        )
        self.assertEqual(response.status_code, 404)

    def test_blood_api_is_not_exposed(self):
        response = self.client.post(
            "/api/v1/blood/extract",
            files={"file": ("report.pdf", b"not-a-pdf", "application/pdf")},
        )
        self.assertEqual(response.status_code, 404)


if __name__ == "__main__":
    unittest.main()
