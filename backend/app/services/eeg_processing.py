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


def detect_active_segments(
    data: Any,
    sample_rate_hz: float,
    window_seconds: float = 1.0,
    hop_seconds: float = 0.5,
    relative_activity_floor: float = 0.10,
    merge_gap_seconds: float = 0.5,
    minimum_segment_seconds: float = 1.0,
    max_segments: int = 200,
) -> dict[str, Any]:
    """Identify candidate time regions with meaningful signal variation.

    Uses per-channel window standard deviation and mean absolute successive
    difference (line length), normalized to that channel's 90th-percentile
    window feature. This is an adaptive statistical screen for flat/low-
    variation intervals, not neural-event detection or artifact rejection.
    Input is a channels × samples array and should already have selected filters.
    """
    import math
    import numpy as np

    values = np.asarray(data, dtype=float)
    rate = float(sample_rate_hz)
    if values.ndim == 1:
        values = values.reshape(1, -1)
    if values.ndim != 2 or values.shape[0] < 1 or values.shape[1] < 1:
        raise ValueError("Active-segment detection needs a non-empty channels × samples matrix")
    if not math.isfinite(rate) or rate <= 0:
        raise ValueError("Active-segment detection needs a finite positive sampling rate")
    if not np.isfinite(values).all():
        raise ValueError("Active-segment detection input contains NaN or infinite values")

    channel_count, sample_count = values.shape
    duration = sample_count / rate
    window_samples = min(sample_count, max(8, int(round(rate * window_seconds))))
    hop_samples = max(1, min(window_samples, int(round(rate * hop_seconds))))
    starts = list(range(0, max(1, sample_count - window_samples + 1), hop_samples))
    final_start = max(0, sample_count - window_samples)
    if not starts or starts[-1] != final_start:
        starts.append(final_start)
    starts = sorted(set(starts))

    window_std = np.empty((channel_count, len(starts)), dtype=float)
    window_line = np.empty_like(window_std)
    for window_index, start in enumerate(starts):
        segment = values[:, start : start + window_samples]
        centered = segment - np.mean(segment, axis=1, keepdims=True)
        window_std[:, window_index] = np.sqrt(np.mean(centered * centered, axis=1))
        window_line[:, window_index] = (
            np.mean(np.abs(np.diff(segment, axis=1)), axis=1)
            if window_samples > 1 else 0.0
        )

    global_std = np.std(values, axis=1)
    numeric_floor = max(float(np.max(np.abs(values))) * 1e-12, np.finfo(float).eps)
    usable = global_std > numeric_floor
    usable_indices = np.flatnonzero(usable)
    if usable_indices.size == 0:
        return {
            "algorithm": "Adaptive window statistics: normalized variability + line length",
            "window_seconds": round(window_samples / rate, 6),
            "hop_seconds": round(hop_samples / rate, 6),
            "total_windows": len(starts),
            "active_window_count": 0,
            "active_percent": 0.0,
            "candidate_segment_count": 0,
            "segments_truncated": False,
            "active_segments": [],
            "notes": ["No channel contained measurable variation above the numerical flatline floor."],
        }

    scale_std = np.maximum(
        np.percentile(window_std[usable], 90, axis=1), numeric_floor
    )
    scale_line = np.maximum(
        np.percentile(window_line[usable], 90, axis=1), numeric_floor
    )
    std_ratio = window_std[usable] / scale_std[:, None]
    line_ratio = window_line[usable] / scale_line[:, None]
    channel_scores = np.sqrt(
        np.clip(std_ratio, 0.0, 1.0) * np.clip(line_ratio, 0.0, 1.0)
    )
    channel_active = (
        (std_ratio >= relative_activity_floor)
        & (line_ratio >= relative_activity_floor)
    )

    usable_count = int(usable_indices.size)
    required_channels = max(1, int(math.ceil(usable_count * 0.10)))
    active_mask = np.zeros(len(starts), dtype=bool)
    activity_scores = np.zeros(len(starts), dtype=float)
    active_channel_counts = np.zeros(len(starts), dtype=int)
    for index in range(len(starts)):
        count = int(np.count_nonzero(channel_active[:, index]))
        active_channel_counts[index] = count
        if count >= required_channels:
            selected = np.sort(channel_scores[channel_active[:, index], index])
            activity_scores[index] = float(np.mean(selected[-required_channels:]))
            active_mask[index] = True

    max_gap_windows = max(0, int(math.floor(merge_gap_seconds / (hop_samples / rate))))
    if max_gap_windows:
        active_indices = np.flatnonzero(active_mask)
        for left, right in zip(active_indices, active_indices[1:]):
            if 1 < right - left <= max_gap_windows + 1:
                active_mask[left + 1 : right] = True

    runs: list[tuple[int, int]] = []
    index = 0
    while index < len(active_mask):
        if not active_mask[index]:
            index += 1
            continue
        end_index = index
        while end_index + 1 < len(active_mask) and active_mask[end_index + 1]:
            end_index += 1
        runs.append((index, end_index))
        index = end_index + 1

    segments: list[dict[str, Any]] = []
    for first, last in runs:
        start_sample = int(starts[first])
        end_sample = int(min(sample_count, starts[last] + window_samples))
        segment_duration = (end_sample - start_sample) / rate
        if segment_duration + 1e-9 < min(minimum_segment_seconds, duration):
            continue
        scores = activity_scores[first : last + 1]
        segments.append({
            "start_sample": start_sample,
            "end_sample": end_sample,
            "start_seconds": round(start_sample / rate, 6),
            "end_seconds": round(end_sample / rate, 6),
            "duration_seconds": round(segment_duration, 6),
            "mean_activity_score": round(float(np.mean(scores)), 4),
            "peak_activity_score": round(float(np.max(scores)), 4),
            "max_active_channels": int(np.max(active_channel_counts[first : last + 1])),
        })

    candidate_count = len(segments)
    segments_truncated = candidate_count > max_segments
    if segments_truncated:
        chosen = sorted(
            segments,
            key=lambda item: (
                float(item["mean_activity_score"]) * math.sqrt(float(item["duration_seconds"]))
            ),
            reverse=True,
        )[:max_segments]
        segments = sorted(chosen, key=lambda item: int(item["start_sample"]))

    total_active_samples = sum(
        int(item["end_sample"]) - int(item["start_sample"]) for item in segments
    )
    return {
        "algorithm": "Adaptive window statistics: normalized variability + line length",
        "window_seconds": round(window_samples / rate, 6),
        "hop_seconds": round(hop_samples / rate, 6),
        "total_windows": len(starts),
        "active_window_count": int(np.count_nonzero(active_mask)),
        "active_percent": round(min(100.0, total_active_samples / sample_count * 100.0), 2),
        "candidate_segment_count": candidate_count,
        "segments_truncated": segments_truncated,
        "active_segments": segments,
        "notes": [
            "Active segments are candidate regions with measurable signal variation across channels; they are not confirmed neural events.",
            "Low-variation periods are de-emphasized, not deleted. Original recordings remain unchanged.",
            "The score is a relative signal-activity heuristic, not a diagnosis or validated artifact rejection.",
        ],
    }
