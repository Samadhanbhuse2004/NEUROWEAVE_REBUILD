import io
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

import nibabel as nib
import numpy as np
import pydicom
from pydicom.dataset import Dataset, FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, MRImageStorage, generate_uid

from app.services.mri import inspect_mri_file


def make_nifti_bytes():
    data = np.zeros((32, 28, 16), dtype=np.float32)
    data[8:24, 7:21, 4:12] = 100.0
    image = nib.Nifti1Image(data, np.diag([1.0, 1.2, 2.0, 1.0]))
    with TemporaryDirectory() as temp_dir:
        path = Path(temp_dir) / "volume.nii.gz"
        nib.save(image, str(path))
        return path.read_bytes()


def make_dicom_bytes(slice_position=0.0, series_uid=None, pixels=None):
    file_meta = FileMetaDataset()
    file_meta.MediaStorageSOPClassUID = MRImageStorage
    file_meta.MediaStorageSOPInstanceUID = generate_uid()
    file_meta.TransferSyntaxUID = ExplicitVRLittleEndian

    dataset = FileDataset(
        "test.dcm",
        {},
        file_meta=file_meta,
        preamble=b"\0" * 128,
    )
    dataset.SOPClassUID = MRImageStorage
    dataset.SOPInstanceUID = file_meta.MediaStorageSOPInstanceUID
    dataset.Modality = "MR"
    dataset.SeriesInstanceUID = series_uid or generate_uid()
    dataset.PatientName = "Test^Patient"
    dataset.PatientID = "PRIVATE-TEST-ID"
    dataset.Rows = 32
    dataset.Columns = 24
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
    dataset.RescaleSlope = 1.0
    dataset.RescaleIntercept = -10.0
    pixels = (
        np.arange(32 * 24, dtype=np.int16).reshape(32, 24)
        if pixels is None
        else np.asarray(pixels, dtype=np.int16).reshape(32, 24)
    )
    dataset.PixelData = pixels.tobytes()
    stream = io.BytesIO()
    pydicom.dcmwrite(stream, dataset, enforce_file_format=True)
    return stream.getvalue()


def make_dicom_zip(series_uid=None):
    series_uid = series_uid or generate_uid()
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for index in range(3):
            archive.writestr(
                f"series/slice-{index}.dcm",
                make_dicom_bytes(index, series_uid=series_uid),
            )
    return stream.getvalue()


class MriInspectionTests(unittest.TestCase):
    def test_inspects_nifti_and_returns_png_preview(self):
        result = inspect_mri_file("brain.nii.gz", make_nifti_bytes())
        self.assertEqual(result["source_format"], "NIfTI")
        self.assertEqual(result["dimensions_voxels"], [32, 28, 16])
        self.assertEqual(result["voxel_spacing_mm"], [1.0, 1.2, 2.0])
        self.assertEqual(result["slice_count"], 16)
        self.assertTrue(result["preview_png_base64"])
        self.assertEqual(set(result["views"]), {"axial", "coronal", "sagittal"})
        self.assertEqual(result["views"]["axial"]["slice_count"], 16)
        self.assertTrue(all(view["preview_png_base64"] for view in result["views"].values()))
        self.assertNotIn("PatientName", result)

    def test_inspects_and_orders_dicom_zip_series(self):
        result = inspect_mri_file("series.zip", make_dicom_zip())
        self.assertEqual(result["source_format"], "DICOM")
        self.assertEqual(result["modality"], "MRI")
        self.assertEqual(result["dimensions_voxels"], [3, 32, 24])
        self.assertEqual(result["slice_count"], 3)
        self.assertEqual(result["voxel_spacing_mm"], [1.0, 0.8, 0.9])
        self.assertTrue(result["preview_png_base64"])
        self.assertEqual(set(result["views"]), {"axial", "coronal", "sagittal"})
        self.assertEqual(result["views"]["coronal"]["slice_count"], 32)
        self.assertEqual(result["views"]["sagittal"]["slice_count"], 24)
        self.assertNotIn("PRIVATE-TEST-ID", str(result))
        self.assertNotIn("Test^Patient", str(result))

    def test_inspects_single_dicom_file(self):
        result = inspect_mri_file("slice.dcm", make_dicom_bytes())
        self.assertEqual(result["source_format"], "DICOM")
        self.assertEqual(result["dimensions_voxels"], [1, 32, 24])

    def test_rejects_zip_with_multiple_dicom_series(self):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w") as archive:
            archive.writestr("slice-1.dcm", make_dicom_bytes(0, generate_uid()))
            archive.writestr("slice-2.dcm", make_dicom_bytes(1, generate_uid()))
        with self.assertRaisesRegex(ValueError, "exactly one"):
            inspect_mri_file("series.zip", stream.getvalue())

    def test_rejects_wrong_modality_and_unsupported_extension(self):
        payload = make_dicom_bytes()
        dataset = pydicom.dcmread(io.BytesIO(payload))
        dataset.Modality = "CT"
        output = io.BytesIO()
        pydicom.dcmwrite(output, dataset, enforce_file_format=True)
        with self.assertRaisesRegex(ValueError, "MR modality"):
            inspect_mri_file("ct.dcm", output.getvalue())

        with self.assertRaisesRegex(ValueError, "accepts NIfTI"):
            inspect_mri_file("scan.pdf", b"not an MRI")

    def test_rejects_invalid_nifti_and_invalid_dicom(self):
        with self.assertRaisesRegex(ValueError, "valid NIfTI"):
            inspect_mri_file("bad.nii", b"invalid")
        with self.assertRaisesRegex(ValueError, "valid DICOM"):
            inspect_mri_file("bad.dcm", b"invalid")

    def test_rejects_volume_above_voxel_limit(self):
        data = np.zeros((300, 300, 300), dtype=np.uint8)
        image = nib.Nifti1Image(data, np.eye(4))
        with TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "large.nii"
            nib.save(image, str(path))
            content = path.read_bytes()
        with self.assertRaisesRegex(ValueError, "memory limit"):
            inspect_mri_file("large.nii", content)


if __name__ == "__main__":
    unittest.main()
