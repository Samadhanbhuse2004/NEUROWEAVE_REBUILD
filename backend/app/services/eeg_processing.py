"""Shared EEG filtering, waveform preview and conservative quality heuristics."""
from __future__ import annotations

from typing import Any

MAX_PREVIEW_POINTS = 600


def validate_filter_settings(
    sample_rate_hz: float,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
) -> dict[str, float | None]:
    """Validate optional zero-phase filters. A zero cutoff disables that filter."""
    import math

    nyquist = float(sample_rate_hz) / 2.0
    values = {
        "highpass_hz": float(highpass_hz),
        "lowpass_hz": float(lowpass_hz),
        "notch_hz": float(notch_hz),
    }
    for name, value in values.items():
        if not math.isfinite(value) or value < 0:
            raise ValueError(f"{name} must be a finite non-negative number")
        if value and value >= nyquist:
            raise ValueError(f"{name} must be below the Nyquist frequency ({nyquist:g} Hz)")
    if values["highpass_hz"] and values["lowpass_hz"]:
        if values["highpass_hz"] >= values["lowpass_hz"]:
            raise ValueError("High-pass cutoff must be lower than the low-pass cutoff")

    return {
        "highpass_hz": values["highpass_hz"] or None,
        "lowpass_hz": values["lowpass_hz"] or None,
        "notch_hz": values["notch_hz"] or None,
    }


def filter_eeg_data(
    data: Any,
    sample_rate_hz: float,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
):
    """Apply optional Butterworth high/low/band-pass and notch filters.

    Input and output are channel-by-sample NumPy arrays. Filtering is zero-phase
    and performed in memory; the source recording is not modified or persisted.
    """
    import numpy as np
    from scipy.signal import butter, filtfilt, iirnotch, sosfiltfilt

    settings = validate_filter_settings(
        sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
    )
    values = np.asarray(data, dtype=float)
    if values.ndim == 1:
        values = values.reshape(1, -1)
    if values.ndim != 2 or values.shape[1] < 64:
        raise ValueError("EEG signal must be a channel-by-sample matrix with at least 64 samples")
    if not np.isfinite(values).all():
        raise ValueError("EEG contains non-finite signal samples")

    filtered = values.copy()
    high = float(highpass_hz or 0.0)
    low = float(lowpass_hz or 0.0)
    notch = float(notch_hz or 0.0)

    if high and low:
        sos = butter(4, [high, low], btype="bandpass", fs=sample_rate_hz, output="sos")
        filtered = sosfiltfilt(sos, filtered, axis=-1)
    elif high:
        sos = butter(4, high, btype="highpass", fs=sample_rate_hz, output="sos")
        filtered = sosfiltfilt(sos, filtered, axis=-1)
    elif low:
        sos = butter(4, low, btype="lowpass", fs=sample_rate_hz, output="sos")
        filtered = sosfiltfilt(sos, filtered, axis=-1)

    if notch:
        b, a = iirnotch(notch, Q=30.0, fs=sample_rate_hz)
        filtered = filtfilt(b, a, filtered, axis=-1)

    if not np.isfinite(filtered).all():
        raise ValueError("Signal filtering produced non-finite values; review the filter settings")
    return filtered


def signal_quality_details(values: Any, sample_rate_hz: float) -> dict[str, Any]:
    """Return a compact waveform preview and non-diagnostic quality heuristics."""
    import numpy as np

    signal = np.asarray(values, dtype=float).reshape(-1)
    count = int(signal.size)
    if count == 0:
        return {
            "preview_values": [],
            "quality_metrics": {"outlier_sample_percent": 0.0, "flatline_window_percent": 0.0},
            "quality_flags": [],
        }

    preview_count = min(MAX_PREVIEW_POINTS, count)
    indices = np.linspace(0, count - 1, num=preview_count, dtype=np.int64)
    preview = [round(float(signal[index]), 12) for index in indices]

    median = float(np.median(signal))
    mad = float(np.median(np.abs(signal - median)))
    standard_deviation = float(np.std(signal))
    robust_scale = 1.4826 * mad
    if robust_scale <= np.finfo(float).eps:
        robust_scale = max(standard_deviation * 0.25, np.finfo(float).eps)
    robust_z = np.abs(signal - median) / robust_scale
    outlier_percent = float(np.mean(robust_z > 8.0) * 100.0)

    window_samples = max(1, int(round(float(sample_rate_hz))))
    windows = [
        signal[start : start + window_samples]
        for start in range(0, count, window_samples)
    ]
    flatline_tolerance = max(standard_deviation * 1e-3, 1e-15)
    flatline_windows = sum(
        1 for window in windows
        if window.size >= min(window_samples, 8)
        and float(np.ptp(window)) <= flatline_tolerance
    )
    flatline_percent = (flatline_windows / len(windows) * 100.0) if windows else 0.0

    flags: list[str] = []
    if outlier_percent >= 0.5:
        flags.append("possible_transient_artifact")
    if flatline_percent >= 5.0:
        flags.append("repeated_flatline_windows")

    return {
        "preview_values": preview,
        "quality_metrics": {
            "outlier_sample_percent": round(outlier_percent, 3),
            "flatline_window_percent": round(flatline_percent, 3),
        },
        "quality_flags": flags,
    }
