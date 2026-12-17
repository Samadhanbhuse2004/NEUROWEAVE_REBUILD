import io
import math
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from scipy.io import savemat
from edfio import Edf, EdfSignal
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.core.config import settings
from app.db.base import Base
from app.db.models import User
from app.main import app


def make_csv(sample_rate=256, samples=512):
    rows = ["sample,time_s,Fp1,Fp2"]
    for index in range(samples):
        time_s = index / sample_rate
        fp1 = math.sin(2 * math.pi * 10 * time_s)
        fp2 = math.sin(2 * math.pi * 3 * time_s)
        rows.append(f"{index},{time_s:.8f},{fp1:.8f},{fp2:.8f}")
    return ("\n".join(rows) + "\n").encode()


def make_edf(samples=1024, sample_rate=256):
    times = np.arange(samples, dtype=float) / sample_rate
    edf = Edf([
        EdfSignal(
            np.sin(2 * np.pi * 10 * times),
            sampling_frequency=sample_rate,
            label="EEG Fp1",
            physical_dimension="uV",
        ),
        EdfSignal(
            0.8 * np.sin(2 * np.pi * 3 * times),
            sampling_frequency=sample_rate,
            label="EEG Fp2",
            physical_dimension="uV",
        ),
    ])
    stream = io.BytesIO()
    edf.write(stream)
    return stream.getvalue()



def make_ica_csv(sample_rate=256, samples=1024):
    rng = np.random.default_rng(23)
    times = np.arange(samples, dtype=float) / sample_rate
    sources = np.vstack([
        np.sin(2 * np.pi * 7.0 * times),
        np.sin(2 * np.pi * 13.0 * times + 0.31),
        np.sign(np.sin(2 * np.pi * 2.0 * times)),
        rng.normal(0.0, 0.2, samples),
    ])
    mixing = np.array([
        [1.0, 0.4, 0.2, 0.5],
        [0.2, 1.0, 0.5, 0.1],
        [0.3, 0.1, 1.0, 0.2],
        [0.7, 0.2, 0.1, 1.0],
    ])
    mixed = mixing @ sources
    headers = ["Fp1", "Fp2", "C3", "C4"]
    rows = [",".join(headers)]
    for sample in range(samples):
        rows.append(",".join(f"{mixed[channel, sample]:.9f}" for channel in range(len(headers))))
    return ("\\n".join(rows) + "\\n").encode()


class EegAnalysisApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False)

        with self.session_factory() as db:
            db.add(User(email="eeg-api@example.com", hashed_password="test-hash", account_type="researcher", onboarding_completed=True))
            db.commit()

        def override_get_db():
            db = self.session_factory()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.enable_eeg_analysis_patch = patch.object(settings, "enable_eeg_analysis", True)
        self.guard_token_patch = patch(
            "app.core.upload_guard.decode_access_token", return_value="1"
        )
        self.deps_token_patch = patch(
            "app.api.deps.decode_access_token", return_value="1"
        )
        self.enable_eeg_analysis_patch.start()
        self.guard_token_patch.start()
        self.deps_token_patch.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.deps_token_patch.stop()
        self.guard_token_patch.stop()
        self.enable_eeg_analysis_patch.stop()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def request_analysis(
        self,
        filename="recording.csv",
        content=None,
        sample_rate="256",
        consent=True,
        separate_sources=False,
    ):
        data = {"data_consent": "true"} if consent else {}
        if sample_rate is not None:
            data["sample_rate_hz"] = sample_rate
        if separate_sources:
            data["separate_sources"] = "true"
        return self.client.post(
            "/api/v1/eeg/analyze",
            headers={"Authorization": "Bearer test-token"},
            files={
                "file": (
                    filename,
                    content if content is not None else make_csv(),
                    "application/octet-stream",
                )
            },
            data=data,
        )

    def test_authenticated_csv_analysis_returns_band_powers_without_storage(self):
        response = self.request_analysis()
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["storage"], "not_persisted")
        self.assertEqual(payload["analysis"]["channel_count"], 2)
        self.assertLessEqual(len(payload["analysis"]["channels"][0]["preview_values"]), 600)
        self.assertIn("quality_metrics", payload["analysis"]["channels"][0])
        self.assertIn("filter_settings", payload["analysis"])
        self.assertGreater(
            payload["analysis"]["channels"][0]["bands"]["alpha"]["relative_percent"],
            90,
        )

    def test_authenticated_csv_upload_returns_ica_components_when_requested(self):
        response = self.request_analysis(
            filename="mixed-multichannel-eeg.csv",
            content=make_ica_csv(),
            sample_rate="256",
            separate_sources=True,
        )
        self.assertEqual(response.status_code, 200, response.text)
        analysis = response.json()["analysis"]
        self.assertEqual(analysis["channel_count"], 4)
        self.assertIn("source_separation", analysis)

        separation = analysis["source_separation"]
        self.assertEqual(separation["algorithm"], "MNE-Python FastICA")
        self.assertGreaterEqual(separation["component_count"], 2)
        self.assertLessEqual(separation["component_count"], 4)
        self.assertEqual(len(separation["components"]), separation["component_count"])
        for component in separation["components"]:
            self.assertLessEqual(len(component["preview_values"]), 480)
            self.assertEqual(
                {item["channel"] for item in component["channel_weights"]},
                {"Fp1", "Fp2", "C3", "C4"},
            )

    def test_ica_upload_rejects_recordings_with_fewer_than_three_channels(self):
        response = self.request_analysis(
            content=make_csv(),
            sample_rate="256",
            separate_sources=True,
        )
        self.assertEqual(response.status_code, 422)
        self.assertIn("at least 3 EEG channels", response.json()["detail"])

    def test_authenticated_mat_analysis_reads_embedded_sampling_rate(self):
        times = np.arange(1024, dtype=float) / 256
        stream = io.BytesIO()
        savemat(stream, {
            "data": np.column_stack([
                np.sin(2 * np.pi * 10 * times),
                np.sin(2 * np.pi * 3 * times),
            ]),
            "srate": 256,
        })
        response = self.request_analysis(
            filename="recording.mat",
            content=stream.getvalue(),
            sample_rate=None,
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["analysis"]["source_format"], "MATLAB MAT")
        self.assertEqual(payload["analysis"]["sample_rate_hz"], 256)
        self.assertEqual(payload["analysis"]["channel_count"], 2)
        self.assertEqual(payload["storage"], "not_persisted")

    def test_authenticated_16_channel_csv_sample_returns_complete_eeg_results(self):
        sample_rate = 256
        samples = 1024
        frequencies = [3.0, 6.0, 10.0, 20.0]
        headers = ["sample", "time_s"] + [f"X{index}" for index in range(1, 17)] + ["y"]
        rows = [",".join(headers)]

        for sample in range(samples):
            time_s = sample / sample_rate
            values = [
                f"{math.sin(2.0 * math.pi * frequencies[index % 4] * time_s):.8f}"
                for index in range(16)
            ]
            rows.append(",".join([
                str(sample), f"{time_s:.8f}", *values, str((sample // 256) % 2)
            ]))

        response = self.request_analysis(
            filename="beed-style-16-channel.csv",
            content=("\n".join(rows) + "\n").encode(),
            sample_rate="256",
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        analysis = payload["analysis"]
        self.assertEqual(payload["storage"], "not_persisted")
        self.assertEqual(analysis["source_format"], "CSV")
        self.assertEqual(analysis["sample_rate_hz"], 256)
        self.assertEqual(analysis["sample_count"], samples)
        self.assertEqual(analysis["duration_seconds"], 4.0)
        self.assertEqual(analysis["channel_count"], 16)
        self.assertEqual(analysis["ignored_columns"], ["y"])
        self.assertEqual([channel["name"] for channel in analysis["channels"]], [f"X{i}" for i in range(1, 17)])
        self.assertGreater(analysis["channels"][2]["bands"]["alpha"]["relative_percent"], 90.0)
        self.assertTrue(all(channel["quality_metrics"] for channel in analysis["channels"]))
        self.assertTrue(all(len(channel["preview_values"]) <= 600 for channel in analysis["channels"]))

    def test_api_analyzes_published_synthetic_waveform_sample(self):
        sample_path = (
            Path(__file__).resolve().parents[2]
            / "frontend" / "public" / "neuroweave_synthetic_eeg.csv"
        )
        response = self.request_analysis(
            filename="neuroweave_synthetic_eeg.csv",
            content=sample_path.read_bytes(),
            sample_rate="256",
        )
        self.assertEqual(response.status_code, 200)
        analysis = response.json()["analysis"]
        self.assertEqual(analysis["sample_rate_hz"], 256)
        self.assertEqual(analysis["sample_count"], 1024)
        self.assertEqual(analysis["duration_seconds"], 4.0)
        self.assertEqual(analysis["channel_count"], 3)
        self.assertEqual(
            [channel["name"] for channel in analysis["channels"]],
            ["Fp1_uV", "Fp2_uV", "C3_uV"],
        )

    def test_api_rejects_published_precomputed_feature_sample(self):
        sample_path = (
            Path(__file__).resolve().parents[2]
            / "frontend" / "public" / "research-lab" / "sample_eeg_features.csv"
        )
        response = self.request_analysis(
            filename="sample_eeg_features.csv",
            content=sample_path.read_bytes(),
            sample_rate="256",
        )
        self.assertEqual(response.status_code, 422)
        self.assertIn("precomputed EEG features", response.text)

    def test_api_returns_applied_filter_settings(self):
        response = self.client.post(
            "/api/v1/eeg/analyze",
            headers={"Authorization": "Bearer test-token"},
            files={"file": ("recording.csv", make_csv(), "text/csv")},
            data={
                "data_consent": "true",
                "sample_rate_hz": "256",
                "highpass_hz": "0.5",
                "lowpass_hz": "40",
            },
        )
        self.assertEqual(response.status_code, 200)
        settings = response.json()["analysis"]["filter_settings"]
        self.assertEqual(settings["highpass_hz"], 0.5)
        self.assertEqual(settings["lowpass_hz"], 40.0)
        self.assertIsNone(settings["notch_hz"])

    def test_endpoint_rejects_brainvision_zip_if_bundle_is_invalid(self):
        response = self.request_analysis(
            filename="recording.zip", content=b"not a ZIP", sample_rate=None
        )
        self.assertEqual(response.status_code, 422)

    def test_endpoint_accepts_edf_without_user_supplied_sampling_rate(self):
        response = self.request_analysis(
            filename="recording.edf", content=make_edf(), sample_rate=None
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["analysis"]["source_format"], "EDF/EDF+")
        self.assertEqual(payload["analysis"]["channel_count"], 2)
        self.assertEqual(payload["storage"], "not_persisted")

    def test_endpoint_rejects_malformed_edf(self):
        response = self.request_analysis(
            filename="recording.edf", content=b"invalid EDF", sample_rate=None
        )
        self.assertEqual(response.status_code, 422)

    def test_endpoint_requires_data_use_acknowledgement(self):
        response = self.request_analysis(consent=False)
        self.assertEqual(response.status_code, 400)
        self.assertIn("authorised to process", response.json()["detail"])

    def test_endpoint_rejects_unauthenticated_request(self):
        response = self.client.post(
            "/api/v1/eeg/analyze",
            files={"file": ("recording.csv", make_csv(), "text/csv")},
            data={"sample_rate_hz": "256"},
        )
        self.assertEqual(response.status_code, 401)

    def test_endpoint_rejects_unsupported_extension(self):
        response = self.request_analysis(filename="recording.xyz")
        self.assertEqual(response.status_code, 415)

    def test_endpoint_rejects_invalid_csv_and_sampling_rate(self):
        invalid_csv = self.request_analysis(content=b"label,note\nartifact,none\n")
        self.assertEqual(invalid_csv.status_code, 422)

        invalid_rate = self.request_analysis(sample_rate="0")
        self.assertEqual(invalid_rate.status_code, 422)

    def test_csv_still_requires_a_sampling_rate(self):
        response = self.request_analysis(sample_rate=None)
        self.assertEqual(response.status_code, 422)

    def test_endpoint_respects_disabled_eeg_analysis_setting(self):
        with patch.object(settings, "enable_eeg_analysis", False):
            response = self.request_analysis()
        self.assertEqual(response.status_code, 503)

    def test_eeg_analysis_does_not_require_private_vault_uploads(self):
        with patch.object(settings, "enable_uploads", False):
            response = self.request_analysis()
        self.assertEqual(response.status_code, 200)

    def test_health_reports_eeg_analysis_availability(self):
        response = self.client.get("/api/v1/health")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["eeg_analysis_enabled"])
        self.assertIn("research_inspection_enabled", response.json())
        self.assertIn("uploads_enabled", response.json())
        self.assertIn("ocr_enabled", response.json())
        self.assertEqual(response.json()["database"], "ok")

    def test_cors_allows_cross_origin_vault_delete_preflight(self):
        response = self.client.options(
            "/api/v1/uploads/1",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "DELETE",
                "Access-Control-Request-Headers": "x-csrf-token",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("DELETE", response.headers["access-control-allow-methods"])


    def test_researcher_account_without_completed_onboarding_is_forbidden(self):
        with self.session_factory() as db:
            user = db.get(User, 1)
            user.account_type = "researcher"
            user.onboarding_completed = False
            db.commit()
        response = self.request_analysis()
        self.assertEqual(response.status_code, 403)

    def test_patient_account_can_temporarily_process_deidentified_eeg(self):
        with self.session_factory() as db:
            user = db.get(User, 1)
            user.account_type = "patient"
            db.commit()

        response = self.request_analysis()
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["storage"], "not_persisted")
        self.assertEqual(payload["analysis"]["channel_count"], 2)


if __name__ == "__main__":
    unittest.main()
