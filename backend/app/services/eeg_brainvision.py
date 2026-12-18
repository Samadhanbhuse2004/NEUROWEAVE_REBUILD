"""BrainVision EEG ingestion from a validated .vhdr/.eeg/.vmrk ZIP bundle."""
from __future__ import annotations

import re
import stat
import zipfile
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from typing import Any

from app.services.eeg_edf import (
    MAX_EDF_CHANNELS,
    MAX_EDF_DATA_POINTS,
    MAX_SAMPLE_RATE_HZ,
    MIN_EDF_SAMPLES,
    MIN_SAMPLE_RATE_HZ,
    _summarize_channel,
)

MAX_BRAINVISION_ENTRIES = 8
MAX_BRAINVISION_UNCOMPRESSED_BYTES = 40 * 1024 * 1024

from app.services.eeg_processing import detect_active_segments, filter_eeg_data, signal_quality_details, validate_filter_settings


def _safe_member_name(name: str) -> bool:
    path = PurePosixPath(name)
    return (
        bool(name)
        and not path.is_absolute()
        and len(path.parts) == 1
        and name not in {".", ".."}
        and "\\" not in name
        and ":" not in name
    )


def _header_references(header_bytes: bytes) -> tuple[str, str]:
    try:
        header = header_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            header = header_bytes.decode("latin-1")
        except UnicodeDecodeError as exc:
            raise ValueError("BrainVision header is not a supported text encoding") from exc

    data_match = re.search(r"(?im)^\s*DataFile\s*=\s*(.*?)\s*$", header)
    marker_match = re.search(r"(?im)^\s*MarkerFile\s*=\s*(.*?)\s*$", header)
    if not data_match or not marker_match:
        raise ValueError("BrainVision header must reference both DataFile and MarkerFile")

    data_name = data_match.group(1).strip().strip('"')
    marker_name = marker_match.group(1).strip().strip('"')
    if not _safe_member_name(data_name) or not _safe_member_name(marker_name):
        raise ValueError("BrainVision header contains an unsafe external file path")
    if Path(data_name).suffix.lower() != ".eeg":
        raise ValueError("BrainVision DataFile reference must point to an .eeg file")
    if Path(marker_name).suffix.lower() != ".vmrk":
        raise ValueError("BrainVision MarkerFile reference must point to a .vmrk file")
    return data_name, marker_name


def analyze_eeg_brainvision_zip(
    content: bytes,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
    separate_sources: bool = False,
) -> dict[str, Any]:
    """Read a flat BrainVision bundle temporarily and return bounded EEG summaries."""
    if not content:
        raise ValueError("The BrainVision ZIP file is empty")

    try:
        import mne
        import numpy as np
        from scipy.signal import welch
    except ImportError as exc:
        raise RuntimeError(
            "BrainVision support is unavailable because MNE scientific dependencies are not installed"
        ) from exc

    try:
        archive = zipfile.ZipFile(__import__("io").BytesIO(content))
    except (zipfile.BadZipFile, OSError) as exc:
        raise ValueError("The file is not a valid BrainVision ZIP bundle") from exc

    with archive:
        entries = [entry for entry in archive.infolist() if not entry.is_dir()]
        if len(entries) > MAX_BRAINVISION_ENTRIES:
            raise ValueError(
                f"BrainVision ZIP exceeds the {MAX_BRAINVISION_ENTRIES}-file limit"
            )
        total_size = sum(entry.file_size for entry in entries)
        if total_size > MAX_BRAINVISION_UNCOMPRESSED_BYTES:
            raise ValueError("BrainVision ZIP exceeds the uncompressed size limit")

        for entry in entries:
            unix_mode = (entry.external_attr >> 16) & 0xFFFF
            if stat.S_ISLNK(unix_mode):
                raise ValueError("Symbolic links are not allowed in BrainVision ZIP bundles")
            if not _safe_member_name(entry.filename):
                raise ValueError("BrainVision ZIP must contain flat filenames without directories")
            if entry.file_size <= 0:
                raise ValueError("BrainVision ZIP contains an empty component file")

        vhdr_entries = [entry for entry in entries if entry.filename.lower().endswith(".vhdr")]
        eeg_entries = [entry for entry in entries if entry.filename.lower().endswith(".eeg")]
        vmrk_entries = [entry for entry in entries if entry.filename.lower().endswith(".vmrk")]
        if len(vhdr_entries) != 1 or len(eeg_entries) != 1 or len(vmrk_entries) != 1:
            raise ValueError(
                "BrainVision ZIP must contain exactly one .vhdr, one .eeg and one .vmrk file"
            )

        header_bytes = archive.read(vhdr_entries[0])
        data_name, marker_name = _header_references(header_bytes)
        exact_names = {entry.filename for entry in entries}
        if data_name not in exact_names or marker_name not in exact_names:
            raise ValueError("BrainVision header references a missing ZIP component file")
        if data_name != eeg_entries[0].filename or marker_name != vmrk_entries[0].filename:
            raise ValueError("BrainVision header references do not match the ZIP component files")

        component_data = {
            entry.filename: archive.read(entry)
            for entry in (vhdr_entries[0], eeg_entries[0], vmrk_entries[0])
        }

    with TemporaryDirectory(prefix="neuroweave-brainvision-") as temp_dir:
        root = Path(temp_dir).resolve()
        for name, payload in component_data.items():
            destination = (root / name).resolve()
            if destination.parent != root:
                raise ValueError("BrainVision component path escaped the temporary processing directory")
            destination.write_bytes(payload)

        raw = None
        try:
            try:
                raw = mne.io.read_raw_brainvision(
                    str(root / vhdr_entries[0].filename),
                    preload=False,
                    verbose="ERROR",
                )
            except (OSError, ValueError, EOFError, RuntimeError) as exc:
                raise ValueError("The ZIP components could not be parsed as a valid BrainVision recording") from exc

            sample_rate_hz = float(raw.info["sfreq"])
            sample_count = int(raw.n_times)
            channel_types = raw.get_channel_types()
            eeg_picks = [
                index for index, channel_type in enumerate(channel_types)
                if channel_type == "eeg"
            ]

            if not eeg_picks:
                raise ValueError("No EEG channels were found in the BrainVision recording")
            if len(eeg_picks) > MAX_EDF_CHANNELS:
                raise ValueError(
                    f"BrainVision recording contains more than the {MAX_EDF_CHANNELS}-EEG-channel limit"
                )
            if sample_count < MIN_EDF_SAMPLES:
                raise ValueError(
                    f"BrainVision recording must contain at least {MIN_EDF_SAMPLES} samples per channel"
                )
            if not MIN_SAMPLE_RATE_HZ <= sample_rate_hz <= MAX_SAMPLE_RATE_HZ:
                raise ValueError(
                    f"BrainVision sampling rate must be between {MIN_SAMPLE_RATE_HZ:g} and {MAX_SAMPLE_RATE_HZ:g} Hz"
                )
            if sample_count * len(eeg_picks) > MAX_EDF_DATA_POINTS:
                raise ValueError(
                    "BrainVision recording exceeds the processing memory limit; use a shorter recording or fewer EEG channels"
                )
            filter_settings = validate_filter_settings(
                sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
            )

            names = [raw.ch_names[index] for index in eeg_picks]
            annotation_count = len(raw.annotations)
            raw.pick(eeg_picks)
            raw.load_data()
            data = raw.get_data()
            if data.ndim != 2 or data.shape[0] != len(names):
                raise ValueError("BrainVision channel data could not be read consistently")
            if not np.isfinite(data).all():
                raise ValueError("BrainVision contains non-finite signal samples")
            data = filter_eeg_data(
                data, sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
            )

            channels = []
            for index in range(data.shape[0]):
                channel = _summarize_channel(
                    names[index], data[index], sample_rate_hz, welch, np
                )
                details = signal_quality_details(data[index], sample_rate_hz)
                channel["preview_values"] = details["preview_values"]
                channel["quality_metrics"] = details["quality_metrics"]
                channel["quality_flags"].extend(details["quality_flags"])
                channels.append(channel)
            nyquist = sample_rate_hz / 2.0
            notes = [
                "MNE-Python converts BrainVision EEG physical values to SI volts; band powers are reported in V^2.",
                "Marker/annotation count is returned; marker text is not exposed.",
                "Quality metrics are simple signal heuristics and do not perform validated artifact rejection.",
                "The three BrainVision component files are processed temporarily and not saved to the NEUROWEAVE vault.",
                "No diagnosis, seizure prediction or treatment recommendation is produced.",
            ]
            if nyquist < 45.0:
                notes.append(
                    f"Sampling rate limits the Nyquist frequency to {nyquist:g} Hz; upper frequency bands may be only partially resolvable."
                )

            result = {
                "processor_version": "0.3.0",
                "source_format": "BrainVision",
                "analysis_method": "MNE-Python BrainVision reader + SciPy Welch PSD, Hann window and 50% overlap",
                "sample_rate_hz": round(sample_rate_hz, 6),
                "sample_count": sample_count,
                "duration_seconds": round(sample_count / sample_rate_hz, 6),
                "channel_count": len(channels),
                "frequency_resolution_hz": round(sample_rate_hz / min(2048, sample_count), 6),
                "annotation_count": annotation_count,
                "filter_settings": filter_settings,
                "channels": channels,
                "notes": notes,
            }
            result["active_segment_detection"] = detect_active_segments(data, sample_rate_hz)

            if separate_sources:
                from app.services.eeg_source_separation import separate_eeg_sources

                result["source_separation"] = separate_eeg_sources(
                    names, data, sample_rate_hz
                )
            return result
        finally:
            if raw is not None:
                raw.close()
