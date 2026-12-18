"""CSV EEG ingestion and Welch power-spectrum estimates.

Uses only the Python standard library. Results are for research exploration,
not clinical interpretation.
"""
from __future__ import annotations

import csv
import math
import re
from typing import Any

MAX_SAMPLES = 100_000
MAX_CHANNELS = 32
MIN_SAMPLES = 64
MAX_SAMPLE_RATE_HZ = 4096.0

BANDS = (
    ("delta", 0.5, 4.0),
    ("theta", 4.0, 8.0),
    ("alpha", 8.0, 13.0),
    ("beta", 13.0, 30.0),
    ("gamma", 30.0, 45.0),
)
TIME_COLUMNS = {
    "time", "times", "timestamp", "timestamps", "sample", "samples",
    "sampleindex", "index", "seconds", "sec",
}
# Numeric outcome/annotation columns are not physiological EEG channels.
# The common single-letter `y` label is included because many ML datasets
# append it beside X1..Xn signal columns.
NON_SIGNAL_COLUMNS = {
    "y", "label", "labels", "class", "target", "targetclass", "outcome",
    "annotation", "annotations", "event", "events", "marker", "markers",
    "trigger", "triggers", "status", "state", "subject", "subjectid",
    "trial", "trialid", "recordingid", "patientid", "diagnosis",
}


def _is_numeric_token(value: str | None) -> bool:
    if value is None or not value.strip():
        return False
    try:
        float(value)
        return True
    except ValueError:
        return False


def _fft(values: list[complex]) -> list[complex]:
    """Radix-2 Cooley-Tukey FFT."""
    n = len(values)
    if n < 2 or n & (n - 1):
        raise ValueError("FFT input length must be a power of two")

    output = values[:]
    j = 0
    for i in range(1, n):
        bit = n >> 1
        while j & bit:
            j ^= bit
            bit >>= 1
        j ^= bit
        if i < j:
            output[i], output[j] = output[j], output[i]

    size = 2
    while size <= n:
        angle = -2.0 * math.pi / size
        root = complex(math.cos(angle), math.sin(angle))
        half = size // 2
        for start in range(0, n, size):
            factor = 1.0 + 0.0j
            for offset in range(half):
                even = output[start + offset]
                odd = output[start + offset + half] * factor
                output[start + offset] = even + odd
                output[start + offset + half] = even - odd
                factor *= root
        size *= 2
    return output


def _welch_psd(values: list[float], sample_rate_hz: float) -> tuple[list[float], list[float], int]:
    """Return frequency bins, one-sided PSD and segment length."""
    segment_length = 1 << (min(len(values), 2048).bit_length() - 1)
    if segment_length < 32:
        raise ValueError("At least 64 samples are required for a stable preview")

    step = max(1, segment_length // 2)
    window = [
        0.5 - 0.5 * math.cos(2.0 * math.pi * index / (segment_length - 1))
        for index in range(segment_length)
    ]
    window_energy = sum(weight * weight for weight in window)
    bin_count = segment_length // 2 + 1
    accumulated = [0.0] * bin_count
    segment_count = 0

    for start in range(0, len(values) - segment_length + 1, step):
        segment = values[start : start + segment_length]
        segment_mean = sum(segment) / segment_length
        transformed = _fft([
            complex((value - segment_mean) * window[index], 0.0)
            for index, value in enumerate(segment)
        ])
        for index in range(bin_count):
            power = transformed[index].real ** 2 + transformed[index].imag ** 2
            power /= sample_rate_hz * window_energy
            if index not in (0, segment_length // 2):
                power *= 2.0
            accumulated[index] += power
        segment_count += 1

    if segment_count == 0:
        raise ValueError("Not enough samples to calculate a spectrum")

    psd = [power / segment_count for power in accumulated]
    frequencies = [
        index * sample_rate_hz / segment_length
        for index in range(bin_count)
    ]
    return frequencies, psd, segment_length


def _channel_result(
    name: str,
    values: list[float],
    sample_rate_hz: float,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
) -> dict[str, Any]:
    from app.services.eeg_processing import filter_eeg_data, signal_quality_details

    filtered = filter_eeg_data(
        [values], sample_rate_hz, highpass_hz, lowpass_hz, notch_hz
    )[0].tolist()
    count = len(filtered)
    mean = sum(filtered) / count
    variance = sum((value - mean) ** 2 for value in filtered) / count
    standard_deviation = math.sqrt(variance)

    frequencies, psd, segment_length = _welch_psd(filtered, sample_rate_hz)
    frequency_step = sample_rate_hz / segment_length
    nyquist = sample_rate_hz / 2.0
    bands: dict[str, dict[str, float | bool]] = {}
    for band_name, lower_hz, nominal_upper_hz in BANDS:
        upper_hz = min(nominal_upper_hz, nyquist)
        indices = [
            index for index, frequency in enumerate(frequencies)
            if lower_hz <= frequency < upper_hz
        ] if upper_hz > lower_hz else []
        power = sum(psd[index] for index in indices) * frequency_step
        bands[band_name] = {
            "lower_hz": lower_hz,
            "upper_hz": upper_hz,
            "power": power,
            "relative_percent": 0.0,
            "resolvable": bool(indices),
        }

    total_band_power = sum(
        float(item["power"])
        for item in bands.values()
        if item["resolvable"]
    )
    for item in bands.values():
        if item["resolvable"] and total_band_power > 0.0:
            item["relative_percent"] = float(item["power"]) / total_band_power * 100.0

    quality_details = signal_quality_details(filtered, sample_rate_hz)
    quality_flags: list[str] = []
    if standard_deviation <= 1e-12:
        quality_flags.append("constant_or_flatline_channel")
    quality_flags.extend(quality_details["quality_flags"])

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
        "peak_to_peak": round(max(filtered) - min(filtered), 12),
        "signal_units": "source units",
        "band_power_units": "source units squared",
        "quality_flags": quality_flags,
        "quality_metrics": quality_details["quality_metrics"],
        "preview_values": quality_details["preview_values"],
        "bands": rounded_bands,
    }

def analyze_eeg_csv(
    content: bytes,
    sample_rate_hz: float,
    highpass_hz: float = 0.0,
    lowpass_hz: float = 0.0,
    notch_hz: float = 0.0,
    separate_sources: bool = False,
) -> dict[str, Any]:
    """Parse a wide-format CSV and return per-channel statistics/band power."""
    if not math.isfinite(sample_rate_hz) or not 2.0 <= sample_rate_hz <= MAX_SAMPLE_RATE_HZ:
        raise ValueError(f"Sampling rate must be between 2 and {MAX_SAMPLE_RATE_HZ:g} Hz")
    from app.services.eeg_processing import validate_filter_settings

    filter_settings = validate_filter_settings(sample_rate_hz, highpass_hz, lowpass_hz, notch_hz)
    if not content:
        raise ValueError("The CSV file is empty")

    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("CSV must use UTF-8 text encoding") from exc
    if not text.strip():
        raise ValueError("The CSV file is empty")

    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel

    reader = csv.DictReader(text.splitlines(), dialect=dialect)
    if not reader.fieldnames:
        raise ValueError("CSV must include a header row with channel names")

    headers = [header.strip() for header in reader.fieldnames if header and header.strip()]
    if len(headers) != len(reader.fieldnames):
        raise ValueError("CSV contains an empty column name")
    if len({header.lower() for header in headers}) != len(headers):
        raise ValueError("CSV column names must be unique")

    # DictReader otherwise keeps the untrimmed header cells as dictionary keys.
    reader.fieldnames = headers

    rows: list[dict[str, str | None]] = []
    for row in reader:
        if None in row and row[None]:
            raise ValueError("CSV rows have more values than the header")
        if not any((value or "").strip() for key, value in row.items() if key is not None):
            continue
        rows.append(row)
        if len(rows) > MAX_SAMPLES:
            raise ValueError(f"CSV exceeds the {MAX_SAMPLES:,}-sample limit")

    if len(rows) < MIN_SAMPLES:
        raise ValueError(f"CSV must contain at least {MIN_SAMPLES} data samples")

    normalized_headers = {
        header: re.sub(r"[^a-z0-9]", "", header.lower())
        for header in headers
    }

    # Feature-summary datasets are not continuous voltage waveforms. Treating
    # their powers/entropy/mobility columns as channels would produce false PSDs.
    precomputed_feature_names = {
        "deltapower",
        "thetapower",
        "alphapower",
        "betapower",
        "gammapower",
        "spectralentropy",
        "hjorthmobility",
        "hjorthcomplexity",
    }
    precomputed_feature_columns = [
        header for header in headers
        if normalized_headers[header] in precomputed_feature_names
    ]
    if len(precomputed_feature_columns) >= 3:
        raise ValueError(
            "CSV appears to contain precomputed EEG features rather than continuous waveform samples. "
            "Upload raw time-series data with one numeric column per channel."
        )
    ignored_columns = [
        header for header in headers
        if normalized_headers[header] in NON_SIGNAL_COLUMNS
    ]
    candidate_headers = [
        header for header in headers
        if normalized_headers[header] not in TIME_COLUMNS
        and normalized_headers[header] not in NON_SIGNAL_COLUMNS
    ]
    channel_headers: list[str] = []
    for header in candidate_headers:
        nonempty = [
            row.get(header) for row in rows
            if row.get(header) is not None and str(row.get(header)).strip()
        ][:50]
        if nonempty and all(_is_numeric_token(value) for value in nonempty):
            channel_headers.append(header)

    if not channel_headers:
        raise ValueError("No numeric EEG channels found. Use one numeric column per channel.")
    if len(channel_headers) > MAX_CHANNELS:
        raise ValueError(f"CSV contains more than the {MAX_CHANNELS}-channel limit")

    channels: list[dict[str, Any]] = []
    source_channel_values: list[list[float]] = []
    for header in channel_headers:
        values: list[float] = []
        for row_number, row in enumerate(rows, start=2):
            raw_value = row.get(header)
            if raw_value is None or not raw_value.strip():
                raise ValueError(f"Missing value in channel '{header}' at CSV row {row_number}")
            try:
                value = float(raw_value)
            except ValueError as exc:
                raise ValueError(
                    f"Non-numeric value in channel '{header}' at CSV row {row_number}"
                ) from exc
            if not math.isfinite(value):
                raise ValueError(
                    f"Non-finite value in channel '{header}' at CSV row {row_number}"
                )
            values.append(value)
        channels.append(_channel_result(header, values, sample_rate_hz, highpass_hz, lowpass_hz, notch_hz))
        source_channel_values.append(values)

    sample_count = len(rows)
    nyquist = sample_rate_hz / 2.0
    notes = [
        "Band-power values are estimates in the input signal's units; they are not calibrated clinical measurements.",
        "Quality metrics are simple signal heuristics and do not perform validated artifact rejection.",
        "No diagnosis, seizure prediction, or treatment recommendation is produced.",
    ]
    if nyquist < 45.0:
        notes.append(
            f"Sampling rate limits the Nyquist frequency to {nyquist:g} Hz; upper frequency bands may be only partially resolvable."
        )
    if ignored_columns:
        notes.append(
            "Non-signal CSV columns excluded from EEG calculations: "
            + ", ".join(ignored_columns)
            + "."
        )

    segment_length = 1 << (min(sample_count, 2048).bit_length() - 1)
    result = {
        "processor_version": "0.4.0",
        "analysis_method": "Welch PSD with Hann window and 50% overlap; optional Butterworth/notch filtering",
        "filter_settings": filter_settings,
        "sample_rate_hz": sample_rate_hz,
        "sample_count": sample_count,
        "duration_seconds": round(sample_count / sample_rate_hz, 6),
        "channel_count": len(channels),
        "frequency_resolution_hz": round(sample_rate_hz / segment_length, 6),
        "ignored_columns": ignored_columns,
        "channels": channels,
        "notes": notes,
    }

    import numpy as np
    from app.services.eeg_processing import detect_active_segments, filter_eeg_data

    filtered_source_data = filter_eeg_data(
        np.asarray(source_channel_values, dtype=float),
        sample_rate_hz,
        highpass_hz,
        lowpass_hz,
        notch_hz,
    )
    result["active_segment_detection"] = detect_active_segments(
        filtered_source_data, sample_rate_hz
    )

    if separate_sources:
        from app.services.eeg_source_separation import separate_eeg_sources

        result["source_separation"] = separate_eeg_sources(
            channel_headers, filtered_source_data, sample_rate_hz
        )
    return result
