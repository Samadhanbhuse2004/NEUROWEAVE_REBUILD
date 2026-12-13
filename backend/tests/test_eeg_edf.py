import io
import unittest
from unittest.mock import patch

import numpy as np
from edfio import Edf, EdfAnnotation, EdfSignal

from app.services import eeg_edf


def make_edf(sample_rate=256, samples=1024, include_ecg=True, annotations=True):
    times = np.arange(samples, dtype=float) / sample_rate
    signals = [
        EdfSignal(
            np.sin(2 * np.pi * 10 * times),
            sampling_frequency=sample_rate,
            label="EEG Fp1",
            physical_dimension="uV",
        ),
        EdfSignal(
            0.8 * np.sin(2 * np.pi * 3 * times),
            sampling_frequency=sample_rate,
            label="EEG Fp2",
            physical_dimension="uV",
        ),
    ]
    if include_ecg:
        signals.append(
            EdfSignal(
                np.sin(2 * np.pi * np.arange(samples // sample_rate)),
                sampling_frequency=1,
                label="ECG ECG",
                physical_dimension="uV",
            )
        )

    edf = Edf(
        signals,
        annotations=[EdfAnnotation(1.0, None, "Research marker")] if annotations else None,
    )
    stream = io.BytesIO()
    edf.write(stream)
    return stream.getvalue()


class EegEdfAnalysisTests(unittest.TestCase):
    def test_reads_edf_and_returns_eeg_only_band_power(self):
        result = eeg_edf.analyze_eeg_edf(make_edf())
        self.assertEqual(result["source_format"], "EDF/EDF+")
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual([channel["name"] for channel in result["channels"]], ["Fp1", "Fp2"])
        self.assertGreaterEqual(result["annotation_count"], 1)
        self.assertEqual(result["channels"][0]["signal_units"], "V")
        self.assertEqual(result["channels"][0]["band_power_units"], "V^2")
        self.assertGreater(result["channels"][0]["bands"]["alpha"]["relative_percent"], 90.0)
        self.assertGreater(result["channels"][1]["bands"]["delta"]["relative_percent"], 90.0)

    def test_rejects_invalid_edf_bytes(self):
        with self.assertRaisesRegex(ValueError, "valid EDF/EDF"):
            eeg_edf.analyze_eeg_edf(b"not an EDF file")

    def test_rejects_edf_without_eeg_channels(self):
        times = np.arange(1024, dtype=float) / 256
        edf = Edf([
            EdfSignal(
                np.sin(2 * np.pi * times),
                sampling_frequency=256,
                label="ECG ECG",
                physical_dimension="uV",
            )
        ])
        stream = io.BytesIO()
        edf.write(stream)
        with self.assertRaisesRegex(ValueError, "No EEG channels"):
            eeg_edf.analyze_eeg_edf(stream.getvalue())

    def test_enforces_memory_limit_before_loading_data(self):
        content = make_edf(samples=1024)
        with patch.object(eeg_edf, "MAX_EDF_DATA_POINTS", 100):
            with self.assertRaisesRegex(ValueError, "memory limit"):
                eeg_edf.analyze_eeg_edf(content)

    def test_flags_flatline_channel(self):
        edf = Edf([
            EdfSignal(
                np.zeros(256, dtype=float),
                sampling_frequency=128,
                label="EEG Fp1",
                physical_dimension="uV",
            )
        ])
        stream = io.BytesIO()
        edf.write(stream)
        result = eeg_edf.analyze_eeg_edf(stream.getvalue())
        self.assertIn(
            "constant_or_flatline_channel",
            result["channels"][0]["quality_flags"],
        )


if __name__ == "__main__":
    unittest.main()
