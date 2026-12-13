import unittest

import numpy as np
from scipy.signal import welch

from app.services.eeg_processing import (
    filter_eeg_data,
    signal_quality_details,
    validate_filter_settings,
)


class EegProcessingTests(unittest.TestCase):
    def test_filter_reduces_50hz_interference(self):
        sample_rate = 256
        times = np.arange(4096) / sample_rate
        signal = np.sin(2 * np.pi * 10 * times) + 0.5 * np.sin(2 * np.pi * 50 * times)
        filtered = filter_eeg_data(
            signal.reshape(1, -1), sample_rate, lowpass_hz=100, notch_hz=50
        )[0]
        frequencies, raw_power = welch(signal, fs=sample_rate, nperseg=1024)
        _, filtered_power = welch(filtered, fs=sample_rate, nperseg=1024)
        raw_50 = raw_power[np.argmin(np.abs(frequencies - 50))]
        filtered_50 = filtered_power[np.argmin(np.abs(frequencies - 50))]
        self.assertLess(filtered_50, raw_50 * 0.05)

    def test_filter_rejects_cutoffs_at_or_above_nyquist(self):
        with self.assertRaisesRegex(ValueError, "Nyquist"):
            validate_filter_settings(128, lowpass_hz=64)
        with self.assertRaisesRegex(ValueError, "lower"):
            validate_filter_settings(256, highpass_hz=30, lowpass_hz=20)

    def test_preview_is_bounded_and_preserves_endpoints(self):
        details = signal_quality_details(np.arange(5000, dtype=float), 250)
        self.assertLessEqual(len(details["preview_values"]), 600)
        self.assertEqual(details["preview_values"][0], 0.0)
        self.assertEqual(details["preview_values"][-1], 4999.0)

    def test_transient_spike_is_flagged_as_a_heuristic(self):
        signal = np.zeros(1000, dtype=float)
        signal[500:508] = 100
        details = signal_quality_details(signal, 250)
        self.assertGreater(details["quality_metrics"]["outlier_sample_percent"], 0)
        self.assertIn("possible_transient_artifact", details["quality_flags"])

    def test_constant_channel_is_reported_as_flatline_windows(self):
        details = signal_quality_details(np.zeros(1000), 250)
        self.assertEqual(details["quality_metrics"]["flatline_window_percent"], 100.0)


if __name__ == "__main__":
    unittest.main()
