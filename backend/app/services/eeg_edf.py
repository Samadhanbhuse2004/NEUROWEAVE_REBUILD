"""EDF/EDF+ EEG ingestion and Welch PSD summaries using MNE-Python."""
from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

MAX_EDF_CHANNELS = 32
MIN_EDF_SAMPLES = 64
MAX_EDF_DATA_POINTS = 8_000_000
MIN_SAMPLE_RATE_HZ = 2.0
MAX_SAMPLE_RATE_HZ = 4096.0

from app.services.eeg_processing import detect_active_segments, filter_eeg_data, signal_quality_details, validate_filter_settings

BANDS = (
    ("delta", 0.5, 4.0),
    ("theta", 4.0, 8.0),
    ("alpha", 8.0, 13.0),
    ("beta", 13.0, 30.0),
    ("gamma", 30.0, 45.0),
)


def _summarize_channel(name: str, values: Any, sample_rate_hz: float, welch, np) -> dict[str, Any]:
    count = int(values.size)
    mean = float(np.mean(values))
    standard_deviation = float(np.std(values))
    peak_to_peak = float(np.ptp(values))
    segment_length = min(2048, count)

    frequencies, psd = welch(
        values,
        fs=sample_rate_hz,
        window="hann",
        nperseg=segment_length,
        noverlap=segment_length // 2,
        detrend="constant",
        scaling="density",
        average="mean",
    )
    frequency_step = float(frequencies[1] - frequencies[0])
    nyquist = sample_rate_hz / 2.0
    bands: dict[str, dict[str, float | bool]] = {}

    for band_name, lower_hz, nominal_upper_hz in BANDS:
        upper_hz = min(nominal_upper_hz, nyquist)
        selected = (frequencies >= lower_hz) & (frequencies < upper_hz)
        power = float(np.sum(psd[selected]) * frequency_step) if np.any(selected) else 0.0
        bands[band_name] = {
            "lower_hz": lower_hz,
            "upper_hz": upper_hz,
            "power": power,
            "relative_percent": 0.0,
            "resolvable": bool(np.any(selected)),
        }

    total_band_power = sum(
        float(value["power"])
        for value in bands.values()
        if value["resolvable"]
    )
    for value in bands.values():
        if value["resolvable"] and total_band_power > 0.0:
            value["relative_percent"] = float(value["power"]) / total_band_power * 100.0

    quality_flags: list[str] = []
    if standard_deviation <= 1e-12:
        quality_flags.append("constant_or_flatline_channel")

    rounded_bands = {
        key: {
            "lower_hz": round(float(value["lower_hz"]), 3),
            "upper_hz": round(float(value["upper_hz"]), 3),
            "power": round(float(value["power"]), 14),
            "relative_percent": round(float(value["relative_percent"]), 3),
            "resolvable": bool(value["resolvable"]),
        }
        for key, value in bands.items()
    }
    return {
        "name": name,
        "mean": round(mean, 12),
        "standard_deviation": round(standard_deviation, 12),
        "peak_to_peak": round(peak_to_peak, 12),
        "signal_units": "V",
        "band_power_units": "V^2",
        "quality_flags": quality_flags,
        "bands": rounded_bands,
    }


def analyze_eeg_edf(
    content: bytes,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
    separate_sources: bool = False,
) -> dict[str, Any]:
    """Analyze EDF/EDF+ EEG channels from a temporary server-side file.

    MNE returns EEG physical values in SI units (volts). The temporary file is
    closed and removed after parsing and processing; it is not user storage.
    """
    if not content:
        raise ValueError("The EDF file is empty")

    try:
        import mne
        import numpy as np
        from scipy.signal import welch
    except ImportError as exc:
        raise RuntimeError(
            "EDF support is unavailable because MNE scientific dependencies are not installed"
        ) from exc

    with TemporaryDirectory(prefix="neuroweave-edf-") as temp_dir:
        edf_path = Path(temp_dir) / "recording.edf"
        edf_path.write_bytes(content)
        raw = None
        try:
            try:
                raw = mne.io.read_raw_edf(
                    str(edf_path),
                    preload=False,
                    infer_types=True,
                    verbose="ERROR",
                )
            except (OSError, ValueError, EOFError, RuntimeError) as exc:
                raise ValueError(
                    "The file could not be parsed as a valid EDF/EDF+ recording"
                ) from exc

            sample_rate_hz = float(raw.info["sfreq"])
            sample_count = int(raw.n_times)
            channel_types = raw.get_channel_types()
            eeg_picks = [
                index for index, channel_type in enumerate(channel_types)
                if channel_type == "eeg"
            ]

            if not eeg_picks:
                raise ValueError("No EEG channels were found in the EDF file")
            if len(eeg_picks) > MAX_EDF_CHANNELS:
                raise ValueError(
                    f"EDF contains more than the {MAX_EDF_CHANNELS}-EEG-channel limit"
                )
            if sample_count < MIN_EDF_SAMPLES:
                raise ValueError(
                    f"EDF must contain at least {MIN_EDF_SAMPLES} samples per channel"
                )
            if not MIN_SAMPLE_RATE_HZ <= sample_rate_hz <= MAX_SAMPLE_RATE_HZ:
                raise ValueError(
                    f"EDF sampling rate must be between {MIN_SAMPLE_RATE_HZ:g} and {MAX_SAMPLE_RATE_HZ:g} Hz"
                )
            if sample_count * len(eeg_picks) > MAX_EDF_DATA_POINTS:
                raise ValueError(
                    "EDF recording exceeds the processing memory limit; use a shorter recording or fewer EEG channels"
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
                raise ValueError("EDF channel data could not be read consistently")
            if not np.isfinite(data).all():
                raise ValueError("EDF contains non-finite signal samples")
            data = filter_eeg_data(
                data, sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
            )

            channels = []
            for index in range(data.shape[0]):
                channel = _summarize_channel(
                    name=channel_names[index],
                    values=data[index],
                    sample_rate_hz=sample_rate_hz,
                    welch=welch,
                    np=np,
                )
                details = signal_quality_details(data[index], sample_rate_hz)
                channel["preview_values"] = details["preview_values"]
                channel["quality_metrics"] = details["quality_metrics"]
                channel["quality_flags"].extend(details["quality_flags"])
                channels.append(channel)

            duration_seconds = sample_count / sample_rate_hz
            nyquist = sample_rate_hz / 2.0
            notes = [
                "MNE-Python converts EDF EEG channel data to SI volts; band powers are reported in V^2.",
                "EDF+ annotations are counted but annotation text is not exposed in the API response.",
                "Quality metrics are simple signal heuristics and do not perform validated artifact rejection.",
                "No diagnosis, seizure prediction, or treatment recommendation is produced.",
            ]
            if nyquist < 45.0:
                notes.append(
                    f"Sampling rate limits the Nyquist frequency to {nyquist:g} Hz; upper frequency bands may be only partially resolvable."
                )

            result = {
                "processor_version": "0.4.0",
                "source_format": "EDF/EDF+",
                "analysis_method": "MNE-Python EDF reader + SciPy Welch PSD, Hann window and 50% overlap",
                "sample_rate_hz": round(sample_rate_hz, 6),
                "sample_count": sample_count,
                "duration_seconds": round(duration_seconds, 6),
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
