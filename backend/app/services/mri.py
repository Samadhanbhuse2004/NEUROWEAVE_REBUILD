"""Privacy-conscious NIfTI and DICOM MRI metadata inspection and slice preview."""
from __future__ import annotations

import base64
import io
import math
import struct
import zipfile
import zlib
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

MAX_VOLUME_VOXELS = 20_000_000
MAX_DICOM_FILES = 512
MAX_DICOM_ARCHIVE_BYTES = 128 * 1024 * 1024
MAX_PREVIEW_EDGE = 1024


def _png_chunk(kind: bytes, data: bytes) -> bytes:
    body = kind + data
    return (
        struct.pack(">I", len(data))
        + body
        + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
    )


def _encode_grayscale_png(slice_data: Any, np, invert: bool = False) -> str:
    """Encode a 2D numeric slice as a bounded-size grayscale PNG."""
    image = np.asarray(slice_data, dtype=np.float32)
    if image.ndim != 2 or not image.size:
        raise ValueError("MRI preview slice is empty or invalid")
    if not np.isfinite(image).all():
        raise ValueError("MRI slice contains non-finite pixel values")

    row_step = max(1, math.ceil(image.shape[0] / MAX_PREVIEW_EDGE))
    col_step = max(1, math.ceil(image.shape[1] / MAX_PREVIEW_EDGE))
    image = image[::row_step, ::col_step]

    lower, upper = np.percentile(image, [1.0, 99.0])
    if not np.isfinite(lower) or not np.isfinite(upper) or upper <= lower:
        pixels = np.zeros(image.shape, dtype=np.uint8)
    else:
        pixels = np.clip((image - lower) * (255.0 / (upper - lower)), 0, 255).astype(np.uint8)
    if invert:
        pixels = 255 - pixels

    height, width = pixels.shape
    scanlines = b"".join(b"\x00" + pixels[row].tobytes() for row in range(height))
    png = (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", struct.pack(">2I5B", width, height, 8, 0, 0, 0, 0))
        + _png_chunk(b"IDAT", zlib.compress(scanlines, level=6))
        + _png_chunk(b"IEND", b"")
    )
    return base64.b64encode(png).decode("ascii")


def _validate_volume_shape(shape: tuple[int, ...] | list[int]) -> tuple[int, int, int]:
    if len(shape) != 3:
        raise ValueError("Only 3D structural MRI volumes are supported in this workspace")
    dimensions = tuple(int(value) for value in shape)
    if any(value <= 0 for value in dimensions):
        raise ValueError("MRI volume contains an invalid dimension")
    voxel_count = math.prod(dimensions)
    if voxel_count > MAX_VOLUME_VOXELS:
        raise ValueError(
            "MRI volume exceeds the processing memory limit; use a smaller volume"
        )
    return dimensions  # type: ignore[return-value]


def _inspect_nifti(content: bytes, filename: str) -> dict[str, Any]:
    import nibabel as nib
    import numpy as np

    with TemporaryDirectory(prefix="neuroweave-nifti-") as temp_dir:
        temporary_name = "recording.nii.gz" if filename.lower().endswith(".nii.gz") else "recording.nii"
        path = Path(temp_dir) / temporary_name
        path.write_bytes(content)
        try:
            image = nib.load(str(path))
        except Exception as exc:
            raise ValueError("The file could not be parsed as a valid NIfTI image") from exc

        canonical = nib.as_closest_canonical(image)
        dimensions = _validate_volume_shape(canonical.shape)
        # Validate the voxel budget before materialising the proxy-backed volume.
        data = np.asarray(canonical.dataobj, dtype=np.float32)
        if not np.isfinite(data).all():
            raise ValueError("NIfTI volume contains non-finite voxel values")

        spacing = [round(float(value), 5) for value in canonical.header.get_zooms()[:3]]
        if len(spacing) != 3 or any(not math.isfinite(value) or value <= 0 for value in spacing):
            raise ValueError("NIfTI volume has invalid voxel spacing")

        axial_index = dimensions[2] // 2
        coronal_index = dimensions[1] // 2
        sagittal_index = dimensions[0] // 2
        views = {
            "axial": {
                "slice_index": axial_index,
                "slice_count": dimensions[2],
                "preview_png_base64": _encode_grayscale_png(data[:, :, axial_index], np),
            },
            "coronal": {
                "slice_index": coronal_index,
                "slice_count": dimensions[1],
                "preview_png_base64": _encode_grayscale_png(data[:, coronal_index, :], np),
            },
            "sagittal": {
                "slice_index": sagittal_index,
                "slice_count": dimensions[0],
                "preview_png_base64": _encode_grayscale_png(data[sagittal_index, :, :], np),
            },
        }
        preview = views["axial"]["preview_png_base64"]
        percentile_range = np.percentile(data, [1.0, 99.0])

        return {
            "source_format": "NIfTI",
            "modality": "MRI",
            "dimensions_voxels": list(dimensions),
            "voxel_spacing_mm": spacing,
            "voxel_count": math.prod(dimensions),
            "slice_count": dimensions[2],
            "preview_slice_index": axial_index,
            "views": views,
            "intensity_percentile_range": [
                round(float(percentile_range[0]), 5),
                round(float(percentile_range[1]), 5),
            ],
            "preview_png_base64": preview,
            "notes": [
                "NIfTI orientation was converted to closest canonical RAS orientation before generating axial, coronal and sagittal central-slice previews.",
                "All three previews are intensity-normalized central slices, not a diagnostic display.",
                "The source volume is processed temporarily and is not saved to the NEUROWEAVE vault.",
            ],
        }


def _read_dicom_dataset(content: bytes):
    import pydicom
    from pydicom.errors import InvalidDicomError

    try:
        return pydicom.dcmread(io.BytesIO(content), force=False)
    except (InvalidDicomError, OSError, EOFError) as exc:
        raise ValueError("A file in the DICOM input is not a valid DICOM dataset") from exc


def _dicom_pixel_array(dataset, np):
    try:
        pixels = np.asarray(dataset.pixel_array)
    except Exception as exc:
        raise ValueError(
            "DICOM pixel data could not be decoded; compressed transfer syntaxes may need an additional codec"
        ) from exc

    if pixels.ndim == 2:
        pixels = pixels[np.newaxis, :, :]
    elif pixels.ndim != 3:
        raise ValueError("DICOM pixel data must be a 2D image or a multi-frame 3D image")

    slope = float(getattr(dataset, "RescaleSlope", 1.0))
    intercept = float(getattr(dataset, "RescaleIntercept", 0.0))
    if not math.isfinite(slope) or not math.isfinite(intercept):
        raise ValueError("DICOM rescale metadata is invalid")
    return pixels.astype(np.float32) * slope + intercept


def _inspect_dicom_datasets(datasets: list[Any]) -> dict[str, Any]:
    import numpy as np

    if not datasets:
        raise ValueError("No DICOM image instances were found")
    if len(datasets) > MAX_DICOM_FILES:
        raise ValueError(f"DICOM series exceeds the {MAX_DICOM_FILES}-file limit")

    if any(str(getattr(dataset, "Modality", "")).upper() != "MR" for dataset in datasets):
        raise ValueError("The DICOM input must contain MR modality images only")

    series_ids = {
        str(getattr(dataset, "SeriesInstanceUID", ""))
        for dataset in datasets
    }
    if len(series_ids) != 1 or "" in series_ids:
        raise ValueError("DICOM input must contain exactly one identified image series")

    if len(datasets) == 1:
        first = datasets[0]
        volume = _dicom_pixel_array(first, np)
        if volume.shape[0] == 1:
            rows, columns = volume.shape[1:]
        else:
            rows, columns = volume.shape[1:]
        slice_spacing = float(
            getattr(first, "SpacingBetweenSlices", getattr(first, "SliceThickness", 1.0))
        )
        pixel_spacing = getattr(first, "PixelSpacing", [1.0, 1.0])
        orientation = getattr(first, "ImageOrientationPatient", None)
        invert = str(getattr(first, "PhotometricInterpretation", "")).upper() == "MONOCHROME1"
    else:
        if any(int(getattr(dataset, "NumberOfFrames", 1)) > 1 for dataset in datasets):
            raise ValueError("DICOM ZIP series must contain single-frame slice files")

        reference_shape = (
            int(datasets[0].Rows),
            int(datasets[0].Columns),
        )
        reference_orientation = getattr(datasets[0], "ImageOrientationPatient", None)
        row_cosines = np.asarray(reference_orientation[:3], dtype=float) if reference_orientation else None
        column_cosines = np.asarray(reference_orientation[3:], dtype=float) if reference_orientation else None
        normal = (
            np.cross(row_cosines, column_cosines)
            if row_cosines is not None and column_cosines is not None
            else None
        )

        def position_key(dataset):
            position = getattr(dataset, "ImagePositionPatient", None)
            if position is not None and normal is not None:
                return float(np.dot(np.asarray(position, dtype=float), normal))
            try:
                return float(dataset.InstanceNumber)
            except (AttributeError, TypeError, ValueError):
                return 0.0

        datasets = sorted(datasets, key=position_key)
        # Preallocate the final volume and fill it slice-by-slice. Building a
        # Python list of decoded slices and then np.stack() duplicates the
        # entire volume in memory, which is costly on the 512 MB free service.
        volume = np.empty((len(datasets), *reference_shape), dtype=np.float32)
        for slice_number, dataset in enumerate(datasets):
            if (int(dataset.Rows), int(dataset.Columns)) != reference_shape:
                raise ValueError("DICOM series contains inconsistent slice dimensions")
            current_orientation = getattr(dataset, "ImageOrientationPatient", None)
            if reference_orientation is not None and current_orientation is not None:
                if not np.allclose(
                    np.asarray(current_orientation, dtype=float),
                    np.asarray(reference_orientation, dtype=float),
                    atol=1e-4,
                ):
                    raise ValueError("DICOM series contains inconsistent slice orientations")
            pixels = _dicom_pixel_array(dataset, np)
            if pixels.shape != (1, *reference_shape):
                raise ValueError("Each DICOM series file must contain one slice")
            volume[slice_number] = pixels[0]
            del pixels
        rows, columns = reference_shape
        first = datasets[0]
        pixel_spacing = getattr(first, "PixelSpacing", [1.0, 1.0])
        orientation = reference_orientation
        invert = str(getattr(first, "PhotometricInterpretation", "")).upper() == "MONOCHROME1"

        positions = [
            getattr(dataset, "ImagePositionPatient", None)
            for dataset in datasets
        ]
        if normal is not None and all(position is not None for position in positions):
            projections = [
                float(np.dot(np.asarray(position, dtype=float), normal))
                for position in positions
            ]
            gaps = [
                abs(projections[index + 1] - projections[index])
                for index in range(len(projections) - 1)
            ]
            slice_spacing = float(np.median(gaps)) if gaps else float(
                getattr(first, "SliceThickness", 1.0)
            )
        else:
            slice_spacing = float(
                getattr(first, "SpacingBetweenSlices", getattr(first, "SliceThickness", 1.0))
            )

        # PixelData byte buffers are no longer needed once the final float32
        # volume has been assembled. Release them before preview generation.
        del positions
        del first
        del datasets

    dimensions = _validate_volume_shape(volume.shape)
    if volume.size > MAX_VOLUME_VOXELS:
        raise ValueError("DICOM volume exceeds the processing memory limit")
    pixel_spacing_values = [float(value) for value in pixel_spacing]
    if (
        len(pixel_spacing_values) != 2
        or any(not math.isfinite(value) or value <= 0 for value in pixel_spacing_values)
        or not math.isfinite(slice_spacing)
        or slice_spacing <= 0
    ):
        raise ValueError("DICOM voxel spacing metadata is invalid")

    if volume.ndim != 3 or not np.isfinite(volume).all():
        raise ValueError("DICOM volume contains invalid image data")
    axial_index = dimensions[0] // 2
    coronal_index = dimensions[1] // 2
    sagittal_index = dimensions[2] // 2
    views = {
        "axial": {
            "slice_index": axial_index,
            "slice_count": dimensions[0],
            "preview_png_base64": _encode_grayscale_png(volume[axial_index, :, :], np, invert=invert),
        },
        "coronal": {
            "slice_index": coronal_index,
            "slice_count": dimensions[1],
            "preview_png_base64": _encode_grayscale_png(volume[:, coronal_index, :], np, invert=invert),
        },
        "sagittal": {
            "slice_index": sagittal_index,
            "slice_count": dimensions[2],
            "preview_png_base64": _encode_grayscale_png(volume[:, :, sagittal_index], np, invert=invert),
        },
    }
    preview = views["axial"]["preview_png_base64"]
    intensity_range = np.percentile(volume, [1.0, 99.0])

    return {
        "source_format": "DICOM",
        "modality": "MRI",
        "dimensions_voxels": list(dimensions),
        "voxel_spacing_mm": [
            round(slice_spacing, 5),
            round(pixel_spacing_values[0], 5),
            round(pixel_spacing_values[1], 5),
        ],
        "voxel_count": int(volume.size),
        "slice_count": int(dimensions[0]),
        "preview_slice_index": int(axial_index),
        "views": views,
        "intensity_percentile_range": [
            round(float(intensity_range[0]), 5),
            round(float(intensity_range[1]), 5),
        ],
        "preview_png_base64": preview,
        "notes": [
            "DICOM pixel values were transformed using RescaleSlope and RescaleIntercept when present.",
            "DICOM patient identifiers and free-text header fields are not included in the response.",
            "Axial, coronal and sagittal previews are intensity-normalized central slices, not a diagnostic display.",
            "The source images are processed in memory and are not saved to the NEUROWEAVE vault.",
        ],
    }


def inspect_mri_file(filename: str, content: bytes) -> dict[str, Any]:
    """Inspect one NIfTI volume, one DICOM image or a ZIP with one DICOM series."""
    if not content:
        raise ValueError("The MRI file is empty")

    lower_name = filename.lower()
    if lower_name.endswith((".nii", ".nii.gz")):
        return _inspect_nifti(content, filename)
    if lower_name.endswith(".dcm"):
        dataset = _read_dicom_dataset(content)
        return _inspect_dicom_datasets([dataset])
    if lower_name.endswith(".zip"):
        try:
            archive = zipfile.ZipFile(io.BytesIO(content))
        except (zipfile.BadZipFile, OSError) as exc:
            raise ValueError("The file is not a valid ZIP archive") from exc

        datasets = []
        total_uncompressed = 0
        with archive:
            members = [item for item in archive.infolist() if not item.is_dir()]
            if len(members) > MAX_DICOM_FILES:
                raise ValueError(f"DICOM ZIP exceeds the {MAX_DICOM_FILES}-file limit")
            for item in members:
                total_uncompressed += item.file_size
                if total_uncompressed > MAX_DICOM_ARCHIVE_BYTES:
                    raise ValueError("DICOM ZIP exceeds the uncompressed size limit")
                if item.file_size == 0:
                    continue
                try:
                    payload = archive.read(item)
                    dataset = _read_dicom_dataset(payload)
                    if hasattr(dataset, "PixelData") and getattr(dataset, "Modality", None):
                        datasets.append(dataset)
                except (ValueError, zipfile.BadZipFile, RuntimeError):
                    continue
        if not datasets:
            raise ValueError("ZIP archive contains no readable DICOM images")
        return _inspect_dicom_datasets(datasets)

    raise ValueError("MRI inspection accepts NIfTI (.nii/.nii.gz), DICOM (.dcm) or DICOM ZIP (.zip)")
