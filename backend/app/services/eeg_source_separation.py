"""Optional ICA-based blind source separation for multichannel EEG research data.

ICA components are statistical sources, not anatomically localized brain regions.
The service deliberately returns reviewable component traces and mixing weights;
it never automatically removes components or produces a clinical interpretation.
"""
from __future__ import annotations

import math
from typing import Any, Sequence

MAX_ICA_COMPONENTS = 15
MAX_ICA_CHANNELS = 32
MAX_ICA_DATA_POINTS = 8_000_000
MAX_ICA_FIT_RATE_HZ = 256.0
MAX_ICA_PREVIEW_POINTS = 480


def separate_eeg_sources(
    channel_names: Sequence[str],
    data: Any,
    sample_rate_hz: float,
) -> dict[str, Any]:
    """Estimate independent components from a channels × samples EEG matrix.

    Data should already have passed the recording's selected filter settings.
    It is anti-aliased and downsampled to at most 256 Hz for bounded fitting.
    """
    try:
        import mne
        import numpy as np
        from scipy.signal import resample_poly
    except ImportError as exc:
        raise RuntimeError(
            "ICA source separation is unavailable because MNE, NumPy and SciPy are not installed"
        ) from exc

    values = np.asarray(data, dtype=float)
    names = [str(name).strip() for name in channel_names]
    if values.ndim != 2:
        raise ValueError("ICA needs a two-dimensional channels × samples EEG matrix")
    if values.shape[0] != len(names):
        raise ValueError("ICA channel names do not match the EEG data matrix")
    if not math.isfinite(float(sample_rate_hz)) or not 2.0 <= float(sample_rate_hz) <= 4096.0:
        raise ValueError("ICA sampling rate must be between 2 and 4096 Hz")
    if len(names) < 3:
        raise ValueError("ICA source separation needs at least 3 EEG channels; the recording has fewer")
    if len(names) > MAX_ICA_CHANNELS:
        raise ValueError(f"ICA supports up to {MAX_ICA_CHANNELS} EEG channels")
    if values.shape[1] < 256:
        raise ValueError("ICA needs at least 256 samples; use a longer multichannel recording")
    if values.size > MAX_ICA_DATA_POINTS:
        raise ValueError("ICA input exceeds the source-separation memory limit")
    if len(set(names)) != len(names) or any(not name for name in names):
        raise ValueError("ICA channel names must be non-empty and unique")
    if not np.isfinite(values).all():
        raise ValueError("ICA input contains NaN or infinite values")

    centered = values - np.mean(values, axis=1, keepdims=True)
    scales = np.std(centered, axis=1)
    active = scales > 1e-12
    dropped_channels = [name for name, keep in zip(names, active) if not keep]
    names = [name for name, keep in zip(names, active) if keep]
    centered = centered[active]
    if len(names) < 3:
        raise ValueError(
            "ICA needs at least 3 non-flat EEG channels after constant channels are excluded"
        )

    decimation = max(1, int(math.ceil(float(sample_rate_hz) / MAX_ICA_FIT_RATE_HZ)))
    fit_rate_hz = float(sample_rate_hz) / decimation
    if decimation > 1:
        centered = resample_poly(centered, up=1, down=decimation, axis=1)
    if centered.shape[1] < 256:
        raise ValueError("ICA needs at least 256 samples after anti-aliased downsampling")

    # Estimate numerical rank from a bounded, evenly sampled subset so the SVD
    # does not scale with the full recording duration.
    probe_stride = max(1, int(math.ceil(centered.shape[1] / 100_000)))
    rank = int(np.linalg.matrix_rank(centered[:, ::probe_stride]))
    component_count = min(MAX_ICA_COMPONENTS, len(names), rank)
    if component_count < 2:
        raise ValueError("ICA could not find at least 2 independent dimensions in these channels")

    info = mne.create_info(names, sfreq=fit_rate_hz, ch_types=["eeg"] * len(names))
    raw = mne.io.RawArray(centered, info, verbose="ERROR")
    ica = mne.preprocessing.ICA(
        n_components=component_count,
        method="fastica",
        random_state=42,
        max_iter=500,
        fit_params={"tol": 1e-4},
    )
    try:
        ica.fit(raw, picks="eeg", reject_by_annotation=False, verbose="ERROR")
        source_data = ica.get_sources(raw).get_data()
        mixing = ica.get_components()
    except (ValueError, RuntimeError, np.linalg.LinAlgError) as exc:
        raise ValueError(
            "ICA could not separate this recording. Check channel quality, duration and whether channels contain distinct signals."
        ) from exc

    if source_data.ndim != 2 or source_data.shape[0] < 2 or not np.isfinite(source_data).all():
        raise ValueError("ICA did not produce valid independent component signals")
    if mixing.shape != (len(names), source_data.shape[0]):
        raise ValueError("ICA returned inconsistent component mixing weights")

    variances = np.var(source_data, axis=1)
    variance_total = float(np.sum(variances))
    if not math.isfinite(variance_total) or variance_total <= 0:
        raise ValueError("ICA components have no measurable variation")

    order = np.argsort(variances)[::-1]
    stride = max(1, int(math.ceil(source_data.shape[1] / MAX_ICA_PREVIEW_POINTS)))
    components: list[dict[str, Any]] = []
    for output_index, source_index in enumerate(order, start=1):
        trace = source_data[int(source_index)]
        weights = mixing[:, int(source_index)]
        peak = float(np.max(trace) - np.min(trace))
        max_weight = float(np.max(np.abs(weights)))
        normalized_weights = weights / max_weight if max_weight > 0 else weights
        components.append({
            "name": f"ICA {output_index:02d}",
            "relative_activation_variance_percent": round(
                float(variances[int(source_index)]) / variance_total * 100.0, 3
            ),
            "peak_to_peak": round(peak, 8),
            "preview_values": [round(float(value), 10) for value in trace[::stride]],
            "channel_weights": [
                {
                    "channel": names[channel_index],
                    "weight": round(float(normalized_weights[channel_index]), 4),
                }
                for channel_index in range(len(names))
            ],
        })

    notes = [
        "FastICA estimates statistically independent components from a linear mixture of the supplied EEG channels.",
        "Component numbering, sign and scale are arbitrary; relative activation variance is descriptive and is not a measure of clinical importance.",
        "ICA can separate neural activity and non-neural sources such as eye, muscle and electrical artefacts; components require expert review.",
        "Channel weights are mixing-pattern estimates, not source localization or proof of a specific brain region.",
        "No component was automatically removed, labelled as pathological or used to make a diagnosis.",
        f"ICA fitting used anti-aliased data at {fit_rate_hz:g} Hz (maximum target 256 Hz).",
    ]
    if dropped_channels:
        notes.append("Flat channels excluded before ICA: " + ", ".join(dropped_channels) + ".")

    return {
        "algorithm": "MNE-Python FastICA",
        "component_count": len(components),
        "input_channel_count": len(channel_names),
        "used_channel_count": len(names),
        "sample_rate_hz": round(fit_rate_hz, 6),
        "sample_count": int(source_data.shape[1]),
        "duration_seconds": round(source_data.shape[1] / fit_rate_hz, 6),
        "components": components,
        "notes": notes,
    }
