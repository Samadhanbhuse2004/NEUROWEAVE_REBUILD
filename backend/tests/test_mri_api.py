import io
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import nibabel as nib
import numpy as np
import pydicom
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, MRImageStorage, generate_uid
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_db
from app.core.config import settings
from app.db.base import Base
from app.db.models import User
from app.main import app


def make_nifti_bytes():
    data = np.zeros((24, 20, 12), dtype=np.float32)
    data[4:20, 3:17, 2:10] = 80.0
    image = nib.Nifti1Image(data, np.diag([1.0, 1.1, 1.5, 1.0]))
    with TemporaryDirectory() as temp_dir:
        path = Path(temp_dir) / "volume.nii.gz"
        nib.save(image, str(path))
        return path.read_bytes()


def make_dicom_bytes(series_uid=None, slice_position=0):
    file_meta = FileMetaDataset()
    file_meta.MediaStorageSOPClassUID = MRImageStorage
    file_meta.MediaStorageSOPInstanceUID = generate_uid()
    file_meta.TransferSyntaxUID = ExplicitVRLittleEndian
    dataset = FileDataset(
        "image.dcm", {}, file_meta=file_meta, preamble=b"\0" * 128
    )
    dataset.SOPClassUID = MRImageStorage
    dataset.SOPInstanceUID = file_meta.MediaStorageSOPInstanceUID
    dataset.Modality = "MR"
    dataset.SeriesInstanceUID = series_uid or generate_uid()
    dataset.PatientName = "DoNotReturn^Test"
    dataset.PatientID = "PHI-DO-NOT-RETURN"
    dataset.Rows = 24
    dataset.Columns = 20
    dataset.SamplesPerPixel = 1
    dataset.PhotometricInterpretation = "MONOCHROME2"
    dataset.BitsAllocated = 16
    dataset.BitsStored = 16
    dataset.HighBit = 15
    dataset.PixelRepresentation = 1
    dataset.PixelSpacing = [0.8, 0.9]
    dataset.SliceThickness = 1.5
    dataset.ImagePositionPatient = [0.0, 0.0, float(slice_position)]
    dataset.ImageOrientationPatient = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0]
    dataset.InstanceNumber = int(slice_position) + 1
    dataset.PixelData = np.arange(24 * 20, dtype=np.int16).reshape(24, 20).tobytes()
    stream = io.BytesIO()
    pydicom.dcmwrite(stream, dataset, enforce_file_format=True)
    return stream.getvalue()


def make_dicom_zip():
    series_uid = generate_uid()
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for index in range(3):
            archive.writestr(
                f"series/slice-{index}.dcm",
                make_dicom_bytes(series_uid=series_uid, slice_position=index),
            )
    return stream.getvalue()


class MriInspectionApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False)

        with self.session_factory() as db:
            db.add(User(email="mri-api@example.com", hashed_password="test-hash", account_type="researcher", onboarding_completed=True))
            db.commit()

        def override_get_db():
            db = self.session_factory()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.enable_research_patch = patch.object(settings, "enable_research_inspection", True)
        self.guard_token_patch = patch(
            "app.core.upload_guard.decode_access_token", return_value="1"
        )
        self.deps_token_patch = patch(
            "app.api.deps.decode_access_token", return_value="1"
        )
        self.enable_research_patch.start()
        self.guard_token_patch.start()
        self.deps_token_patch.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.deps_token_patch.stop()
        self.guard_token_patch.stop()
        self.enable_research_patch.stop()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def request_inspection(self, filename="volume.nii.gz", content=None):
        return self.client.post(
            "/api/v1/mri/inspect",
            headers={"Authorization": "Bearer test-token"},
            files={
                "file": (
                    filename,
                    content if content is not None else make_nifti_bytes(),
                    "application/octet-stream",
                )
            },
        )

    def test_authenticated_nifti_inspection_returns_preview_without_storage(self):
        response = self.request_inspection()
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["storage"], "not_persisted")
        self.assertEqual(payload["inspection"]["source_format"], "NIfTI")
        self.assertEqual(payload["inspection"]["dimensions_voxels"], [24, 20, 12])
        self.assertTrue(payload["inspection"]["preview_png_base64"])
        self.assertEqual(set(payload["inspection"]["views"]), {"axial", "coronal", "sagittal"})

    def test_authenticated_dicom_series_zip_returns_preview_without_phi(self):
        response = self.request_inspection("mri-series.zip", make_dicom_zip())
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["inspection"]["source_format"], "DICOM")
        self.assertEqual(payload["inspection"]["slice_count"], 3)
        self.assertNotIn("PHI-DO-NOT-RETURN", response.text)
        self.assertNotIn("DoNotReturn", response.text)

    def test_endpoint_rejects_unauthenticated_request(self):
        response = self.client.post(
            "/api/v1/mri/inspect",
            files={"file": ("volume.nii", make_nifti_bytes(), "application/octet-stream")},
        )
        self.assertEqual(response.status_code, 401)

    def test_endpoint_rejects_invalid_mri_and_unsupported_extension(self):
        invalid = self.request_inspection("bad.nii", b"not a NIfTI")
        self.assertEqual(invalid.status_code, 422)

        unsupported = self.request_inspection("scan.png", b"not an MRI scan")
        self.assertEqual(unsupported.status_code, 415)

    def test_endpoint_respects_disabled_research_inspection_setting(self):
        with patch.object(settings, "enable_research_inspection", False):
            response = self.request_inspection()
        self.assertEqual(response.status_code, 503)

    def test_mri_inspection_does_not_require_private_vault_uploads(self):
        with patch.object(settings, "enable_uploads", False):
            response = self.request_inspection()
        self.assertEqual(response.status_code, 200)


    def test_patient_account_is_forbidden_from_mri_inspection(self):
        with self.session_factory() as db:
            user = db.get(User, 1)
            user.account_type = "patient"
            db.commit()
        response = self.request_inspection()
        self.assertEqual(response.status_code, 403)


if __name__ == "__main__":
    unittest.main()
