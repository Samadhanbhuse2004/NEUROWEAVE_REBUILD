"""Additional MNE-readable EEG formats: BioSemi BDF, EEGLAB SET and FIF."""
from __future__ import annotations

from pathlib import Path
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
from app.services.eeg_processing import (
    detect_active_segments,
    filter_eeg_data,
    signal_quality_details,
    validate_filter_settings,
)


def analyze_eeg_mne_file(
    content: bytes,
    filename: str,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
    separate_sources: bool = False,
) -> dict[str, Any]:
    """Parse one BDF, SET (embedded data) or FIF file in a temporary directory."""
    if not content:
        raise ValueError("The EEG file is empty")

    lower_name = filename.lower()
    if lower_name.endswith(".bdf"):
        suffix = ".bdf"
        source_format = "BioSemi BDF"
        reader_name = "read_raw_bdf"
    elif lower_name.endswith(".set"):
        suffix = ".set"
        source_format = "EEGLAB SET"
        reader_name = "read_raw_eeglab"
    elif lower_name.endswith(".fif.gz"):
        suffix = ".fif.gz"
        source_format = "MNE FIF (gzip)"
        reader_name = "read_raw_fif"
    elif lower_name.endswith(".fif"):
        suffix = ".fif"
        source_format = "MNE FIF"
        reader_name = "read_raw_fif"
    else:
        raise ValueError("Unsupported MNE EEG format. Choose BDF, SET or FIF.")

    try:
        import mne
        import numpy as np
        from scipy.signal import welch
    except ImportError as exc:
        raise RuntimeError(
            "MNE scientific dependencies are not installed on the EEG backend"
        ) from exc

    with TemporaryDirectory(prefix="neuroweave-mne-eeg-") as temp_dir:
        source_path = Path(temp_dir) / f"recording{suffix}"
        source_path.write_bytes(content)
        raw = None
        try:
            try:
                reader = getattr(mne.io, reader_name)
                raw = reader(str(source_path), preload=False, verbose="ERROR")
            except (OSError, ValueError, EOFError, RuntimeError, TypeError) as exc:
                if suffix == ".set":
                    raise ValueError(
                        "Could not read the EEGLAB SET file. This endpoint supports embedded-data .set files; linked .fdt companion files must be embedded before upload."
                    ) from exc
                raise ValueError(
                    f"The uploaded file could not be parsed as a valid {source_format} recording"
                ) from exc

            sample_rate_hz = float(raw.info["sfreq"])
            sample_count = int(raw.n_times)
            if not MIN_SAMPLE_RATE_HZ <= sample_rate_hz <= MAX_SAMPLE_RATE_HZ:
                raise ValueError(
                    f"{source_format} sampling rate must be between {MIN_SAMPLE_RATE_HZ:g} and {MAX_SAMPLE_RATE_HZ:g} Hz"
                )
            if sample_count < MIN_EDF_SAMPLES:
                raise ValueError(
                    f"{source_format} must contain at least {MIN_EDF_SAMPLES} samples per channel"
                )

            channel_types = raw.get_channel_types()
            eeg_picks = [
                index for index, channel_type in enumerate(channel_types)
                if channel_type == "eeg"
            ]
            if not eeg_picks:
                raise ValueError(
                    f"No channels marked as EEG were found in the {source_format} file"
                )
            if len(eeg_picks) > MAX_EDF_CHANNELS:
                raise ValueError(
                    f"{source_format} exceeds the {MAX_EDF_CHANNELS}-EEG-channel limit"
                )
            if sample_count * len(eeg_picks) > MAX_EDF_DATA_POINTS:
                raise ValueError(
                    f"{source_format} recording exceeds the processing memory limit"
                )

            filter_settings = validate_filter_settings(
                sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
            )
            channel_names = [raw.ch_names[index] for index in eeg_picks]
            annotation_count = len(raw.annotations)
            raw.pick(eeg_picks)
            raw.load_data()
            data = raw.get_data()
            if data.ndim != 2 or data.shape[0] != len(channel_names):
                raise ValueError("EEG channel data could not be read consistently")
            if not np.isfinite(data).all():
                raise ValueError("EEG file contains non-finite signal samples")

            data = filter_eeg_data(
                data, sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
            )
            channels = []
            for index in range(data.shape[0]):
                channel = _summarize_channel(
                    channel_names[index], data[index], sample_rate_hz, welch, np
                )
                details = signal_quality_details(data[index], sample_rate_hz)
                channel["preview_values"] = details["preview_values"]
                channel["quality_metrics"] = details["quality_metrics"]
                channel["quality_flags"].extend(details["quality_flags"])
                channels.append(channel)

            nyquist = sample_rate_hz / 2.0
            notes = [
                "MNE-Python returns EEG signal values in SI volts; band power is reported in V^2.",
                "The file is processed in a temporary directory and is not saved to the NEUROWEAVE Vault.",
                "Quality metrics are simple signal heuristics, not validated artifact rejection.",
                "No diagnosis, seizure prediction or treatment recommendation is produced.",
            ]
            if suffix == ".set":
                notes.append(
                    "Only EEGLAB SET files with data embedded in the .set file are supported; external .fdt companions are not accepted by this single-file upload."
                )
            if nyquist < 45.0:
                notes.append(
                    f"Nyquist frequency is {nyquist:g} Hz; upper frequency bands may not be resolvable."
                )

            result = {
                "processor_version": "0.4.0",
                "source_format": source_format,
                "analysis_method": f"MNE-Python {source_format} reader + SciPy Welch PSD, Hann window and 50% overlap",
                "sample_rate_hz": round(sample_rate_hz, 6),
                "sample_count": sample_count,
                "duration_seconds": round(sample_count / sample_rate_hz, 6),
                "channel_count": len(channels),
                "frequency_resolution_hz": round(
                    sample_rate_hz / min(2048, sample_count), 6
                ),
                "annotation_count": annotation_count,
                "filter_settings": filter_settings,
                "channels": channels,
                "notes": notes,
            }
            result["active_segment_detection"] = detect_active_segments(data, sample_rate_hz)

            if separate_sources:
                from app.services.eeg_source_separation import separate_eeg_sources

                result["source_separation"] = separate_eeg_sources(
                    channel_names, data, sample_rate_hz
                )
            return result
        finally:
            if raw is not None:
                raw.close()
