"""Constrained MATLAB MAT EEG ingestion (numeric 2-D matrices, v4/v5/v7)."""
from __future__ import annotations

import io
from typing import Any

MAX_MAT_DATA_POINTS = 8_000_000
MAX_MAT_SAMPLES = 100_000
MAX_MAT_CHANNELS = 32

from app.services.eeg import _channel_result
from app.services.eeg_processing import detect_active_segments, filter_eeg_data, validate_filter_settings


def _sample_rate_from_mat(payload: dict[str, Any]) -> float | None:
    import numpy as np

    for key in ("sample_rate_hz", "sampling_rate", "sample_rate", "srate", "fs"):
        value = payload.get(key)
        if value is None:
            continue
        try:
            array = np.asarray(value, dtype=float).reshape(-1)
            if array.size and np.isfinite(array[0]) and array[0] > 0:
                return float(array[0])
        except (TypeError, ValueError):
            continue
    return None


def analyze_eeg_mat(
    content: bytes,
    sample_rate_hz: float | None = None,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
    separate_sources: bool = False,
) -> dict[str, Any]:
    """Read a bounded numeric MATLAB matrix (samples × channels or transpose).

    MAT v7.3/HDF5, nested EEGLAB structs and non-numeric matrices are intentionally
    rejected with an actionable validation message rather than guessed at.
    """
    import math
    import numpy as np
    from scipy.io import loadmat

    if not content:
        raise ValueError("The MATLAB MAT file is empty")
    try:
        payload = loadmat(io.BytesIO(content), squeeze_me=True, struct_as_record=False)
    except (NotImplementedError, ValueError, OSError, TypeError) as exc:
        raise ValueError(
            "MAT file could not be parsed. Use MATLAB v4/v5/v7 with a numeric 2-D data matrix; v7.3/HDF5 is not supported."
        ) from exc

    rate = float(sample_rate_hz) if sample_rate_hz is not None else _sample_rate_from_mat(payload)
    if rate is None or not math.isfinite(rate) or not 2.0 <= rate <= 4096.0:
        raise ValueError("MAT files need a sampling rate between 2 and 4096 Hz, either in the file (srate/fs) or the form.")

    preferred = ("data", "signal", "eeg", "X", "samples")
    matrix = None
    for key in preferred:
        candidate = payload.get(key)
        if candidate is None:
            continue
        array = np.asarray(candidate)
        if array.ndim == 2 and np.issubdtype(array.dtype, np.number):
            matrix = np.asarray(array, dtype=float)
            break

    if matrix is None:
        candidates = [
            np.asarray(value, dtype=float)
            for key, value in payload.items()
            if not key.startswith("__")
            and np.asarray(value).ndim == 2
            and np.issubdtype(np.asarray(value).dtype, np.number)
        ]
        if candidates:
            matrix = max(candidates, key=lambda item: item.size)

    if matrix is None or matrix.ndim != 2:
        raise ValueError("MAT file must contain a numeric 2-D matrix named data, signal, eeg, X or samples.")
    if matrix.shape[0] <= MAX_MAT_CHANNELS and matrix.shape[1] >= 64:
        matrix = matrix.T
    elif matrix.shape[1] <= MAX_MAT_CHANNELS and matrix.shape[0] >= 64:
        pass
    else:
        raise ValueError("MAT matrix must have 64–100,000 samples and 1–32 channels; use samples × channels or channels × samples.")
    sample_count, channel_count = matrix.shape
    if sample_count > MAX_MAT_SAMPLES or channel_count > MAX_MAT_CHANNELS:
        raise ValueError("MAT matrix exceeds the 100,000-sample or 32-channel processing limit.")
    if sample_count * channel_count > MAX_MAT_DATA_POINTS:
        raise ValueError("MAT matrix exceeds the in-memory processing budget.")
    if not np.isfinite(matrix).all():
        raise ValueError("MAT matrix contains NaN or infinite values.")

    validate_filter_settings(rate, highpass_hz, lowpass_hz, notch_hz)
    channels = [
        _channel_result(
            f"Channel {index + 1}",
            matrix[:, index].astype(float).tolist(),
            rate,
            highpass_hz,
            lowpass_hz,
            notch_hz,
        )
        for index in range(channel_count)
    ]
    nyquist = rate / 2.0
    notes = [
        "MAT data matrix is interpreted as samples × channels after orientation checks; signal units are taken as supplied in the file.",
        "MAT v7.3/HDF5 and nested EEGLAB structures are not supported by this reader.",
        "Quality flags are simple signal heuristics, not validated artifact rejection or clinical review.",
        "No diagnosis, seizure prediction or treatment recommendation is produced.",
    ]
    if nyquist < 45:
        notes.append(f"Nyquist frequency is {nyquist:g} Hz; upper frequency bands may not be resolvable.")
    segment_length = 1 << (min(sample_count, 2048).bit_length() - 1)
    result = {
        "processor_version": "0.4.0",
        "source_format": "MATLAB MAT",
        "analysis_method": "Numeric MATLAB matrix + Welch PSD with Hann window and 50% overlap",
        "sample_rate_hz": round(rate, 6),
        "sample_count": sample_count,
        "duration_seconds": round(sample_count / rate, 6),
        "channel_count": channel_count,
        "frequency_resolution_hz": round(rate / segment_length, 6),
        "annotation_count": 0,
        "filter_settings": {
            "highpass_hz": highpass_hz or None,
            "lowpass_hz": lowpass_hz or None,
            "notch_hz": notch_hz or None,
        },
        "channels": channels,
        "notes": notes,
    }
    filtered_source_data = filter_eeg_data(
        np.asarray(matrix.T, dtype=float),
        rate,
        highpass_hz,
        lowpass_hz,
        notch_hz,
    )
    result["active_segment_detection"] = detect_active_segments(
        filtered_source_data, rate
    )
    if separate_sources:
        from app.services.eeg_source_separation import separate_eeg_sources

        result["source_separation"] = separate_eeg_sources(
            [f"Channel {index + 1}" for index in range(channel_count)],
            filtered_source_data,
            rate,
        )
    return result
