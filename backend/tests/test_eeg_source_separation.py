import math
import unittest

import numpy as np

from app.services.eeg_source_separation import separate_eeg_sources
from app.services.eeg import analyze_eeg_csv


def mixed_recording(samples=2048, sample_rate=256):
    rng = np.random.default_rng(23)
    time = np.arange(samples, dtype=float) / sample_rate
    sources = np.vstack([
        np.sin(2 * np.pi * 7.0 * time),
        np.sin(2 * np.pi * 13.0 * time + 0.31),
        np.sign(np.sin(2 * np.pi * 2.0 * time)),
        rng.normal(0.0, 0.2, samples),
    ])
    mixing = np.array([
        [1.0, 0.4, 0.2, 0.5],
        [0.2, 1.0, 0.5, 0.1],
        [0.3, 0.1, 1.0, 0.2],
        [0.7, 0.2, 0.1, 1.0],
    ])
    return mixing @ sources


class EegSourceSeparationTests(unittest.TestCase):
    def test_returns_bounded_fastica_components_and_channel_weights(self):
        data = mixed_recording()
        names = ["Fp1", "Fp2", "C3", "C4"]

        result = separate_eeg_sources(names, data, 256)

        self.assertEqual(result["algorithm"], "MNE-Python FastICA")
        self.assertGreaterEqual(result["component_count"], 2)
        self.assertLessEqual(result["component_count"], 4)
        self.assertEqual(result["input_channel_count"], 4)
        self.assertEqual(result["used_channel_count"], 4)
        self.assertEqual(len(result["components"]), result["component_count"])
        self.assertTrue(any("not source localization" in note for note in result["notes"]))
        for component in result["components"]:
            self.assertLessEqual(len(component["preview_values"]), 480)
            self.assertEqual(
                [weight["channel"] for weight in component["channel_weights"]],
                names,
            )
            self.assertTrue(all(math.isfinite(value) for value in component["preview_values"]))
            self.assertAlmostEqual(
                max(abs(item["weight"]) for item in component["channel_weights"]),
                1.0,
                places=3,
            )

    def test_rejects_fewer_than_three_channels(self):
        with self.assertRaisesRegex(ValueError, "at least 3 EEG channels"):
            separate_eeg_sources(["Fp1", "Fp2"], np.ones((2, 1024)), 256)

    def test_rejects_too_short_recording(self):
        with self.assertRaisesRegex(ValueError, "at least 256 samples"):
            separate_eeg_sources(
                ["Fp1", "Fp2", "C3"],
                np.ones((3, 200)),
                256,
            )

    def test_excludes_flat_channels_and_reports_them(self):
        data = mixed_recording()
        data = np.vstack([data, np.zeros(data.shape[1])])

        result = separate_eeg_sources(
            ["Fp1", "Fp2", "C3", "C4", "Flat"],
            data,
            256,
        )

        self.assertEqual(result["input_channel_count"], 5)
        self.assertEqual(result["used_channel_count"], 4)
        self.assertTrue(any("Flat" in note for note in result["notes"]))
        self.assertTrue(
            all(
                item["channel"] != "Flat"
                for component in result["components"]
                for item in component["channel_weights"]
            )
        )

    def test_csv_analysis_includes_ica_only_when_requested(self):
        sample_rate = 256
        data = mixed_recording(samples=1024, sample_rate=sample_rate)
        headers = ["Fp1", "Fp2", "C3", "C4"]
        lines = [",".join(headers)]
        for sample in range(data.shape[1]):
            lines.append(",".join(f"{data[channel, sample]:.9f}" for channel in range(data.shape[0])))
        content = ("\\n".join(lines) + "\\n").encode()

        standard = analyze_eeg_csv(content, sample_rate)
        separated = analyze_eeg_csv(content, sample_rate, separate_sources=True)

        self.assertNotIn("source_separation", standard)
        self.assertIn("source_separation", separated)
        self.assertGreaterEqual(separated["source_separation"]["component_count"], 2)


if __name__ == "__main__":
    unittest.main()
