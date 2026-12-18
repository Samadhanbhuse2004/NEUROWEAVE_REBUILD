import math
import unittest
from pathlib import Path

from app.services.eeg import analyze_eeg_csv


def make_csv(sample_rate=256, samples=1024):
    lines = ["sample,time_s,Fp1,Fp2"]
    for index in range(samples):
        time_s = index / sample_rate
        alpha = math.sin(2.0 * math.pi * 10.0 * time_s)
        delta = 0.8 * math.sin(2.0 * math.pi * 3.0 * time_s)
        lines.append(f"{index},{time_s:.8f},{alpha:.8f},{delta:.8f}")
    return ("\n".join(lines) + "\n").encode("utf-8")


class EegCsvAnalysisTests(unittest.TestCase):
    def test_finds_alpha_and_delta_dominant_channels(self):
        result = analyze_eeg_csv(make_csv(), 256)
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual(result["sample_count"], 1024)
        self.assertEqual([channel["name"] for channel in result["channels"]], ["Fp1", "Fp2"])

        fp1 = result["channels"][0]["bands"]
        fp2 = result["channels"][1]["bands"]
        self.assertGreater(fp1["alpha"]["relative_percent"], 90.0)
        self.assertGreater(fp2["delta"]["relative_percent"], 90.0)

    def test_excludes_numeric_target_column_y_from_eeg_channels(self):
        lines = ["X1,X2,y"]
        for index in range(256):
            time_s = index / 256
            lines.append(
                f"{math.sin(2 * math.pi * 10 * time_s):.8f},"
                f"{math.sin(2 * math.pi * 6 * time_s):.8f},"
                f"{index % 2}"
            )
        result = analyze_eeg_csv(("\n".join(lines) + "\n").encode(), 256)
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual([channel["name"] for channel in result["channels"]], ["X1", "X2"])
        self.assertEqual(result["ignored_columns"], ["y"])
        self.assertTrue(any("excluded from EEG calculations: y" in note for note in result["notes"]))

    def test_beed_style_16_channel_csv_excludes_numeric_label_and_checks_metrics(self):
        sample_rate = 256
        samples = 1024
        frequencies = [3.0, 6.0, 10.0, 20.0]
        headers = ["sample", "time_s"] + [f"X{index}" for index in range(1, 17)] + ["y"]
        lines = [",".join(headers)]

        for sample in range(samples):
            time_s = sample / sample_rate
            values = [
                f"{math.sin(2.0 * math.pi * frequencies[index % 4] * time_s):.8f}"
                for index in range(16)
            ]
            label = str((sample // 256) % 2)
            lines.append(",".join([str(sample), f"{time_s:.8f}", *values, label]))

        result = analyze_eeg_csv(("\n".join(lines) + "\n").encode(), sample_rate)

        self.assertEqual(result["sample_rate_hz"], 256)
        self.assertEqual(result["sample_count"], samples)
        self.assertEqual(result["duration_seconds"], 4.0)
        self.assertEqual(result["channel_count"], 16)
        self.assertEqual([channel["name"] for channel in result["channels"]], [f"X{i}" for i in range(1, 17)])
        self.assertEqual(result["ignored_columns"], ["y"])
        self.assertTrue(all(len(channel["preview_values"]) <= 600 for channel in result["channels"]))
        self.assertTrue(all("outlier_sample_percent" in channel["quality_metrics"] for channel in result["channels"]))
        for channel in result["channels"]:
            resolvable_bands = [
                band["relative_percent"]
                for band in channel["bands"].values()
                if band["resolvable"]
            ]
            self.assertAlmostEqual(sum(resolvable_bands), 100.0, places=2)
        self.assertGreater(result["channels"][2]["bands"]["alpha"]["relative_percent"], 90.0)

    def test_analyzes_published_synthetic_waveform_sample(self):
        sample_path = (
            Path(__file__).resolve().parents[2]
            / "frontend" / "public" / "neuroweave_synthetic_eeg.csv"
        )
        result = analyze_eeg_csv(sample_path.read_bytes(), 256)

        self.assertEqual(result["sample_rate_hz"], 256)
        self.assertEqual(result["sample_count"], 1024)
        self.assertEqual(result["duration_seconds"], 4.0)
        self.assertEqual(result["channel_count"], 3)
        self.assertEqual(
            [channel["name"] for channel in result["channels"]],
            ["Fp1_uV", "Fp2_uV", "C3_uV"],
        )
        self.assertTrue(all(channel["quality_metrics"] for channel in result["channels"]))
        self.assertIn("active_segment_detection", result)
        self.assertIn("active_segments", result["active_segment_detection"])
        self.assertTrue(all("alpha" in channel["bands"] for channel in result["channels"]))

    def test_rejects_published_precomputed_feature_sample_as_waveform(self):
        sample_path = (
            Path(__file__).resolve().parents[2]
            / "frontend" / "public" / "research-lab" / "sample_eeg_features.csv"
        )
        with self.assertRaisesRegex(ValueError, "precomputed EEG features"):
            analyze_eeg_csv(sample_path.read_bytes(), 256)

    def test_reports_flatline_as_a_quality_flag(self):
        content = ("Fp1\n" + "\n".join(["0.0"] * 128) + "\n").encode()
        result = analyze_eeg_csv(content, 128)
        self.assertIn("constant_or_flatline_channel", result["channels"][0]["quality_flags"])

    def test_trims_whitespace_from_csv_channel_headers(self):
        content = (" Fp1 , Fp2 \n" + "\n".join(["0.1,0.2"] * 128) + "\n").encode()
        result = analyze_eeg_csv(content, 128)
        self.assertEqual([channel["name"] for channel in result["channels"]], ["Fp1", "Fp2"])

    def test_rejects_too_few_samples(self):
        content = ("Fp1\n" + "\n".join(["0.1"] * 20) + "\n").encode()
        with self.assertRaisesRegex(ValueError, "at least 64"):
            analyze_eeg_csv(content, 128)

    def test_rejects_missing_and_non_finite_values(self):
        missing = ("Fp1,Fp2\n" + "\n".join(["0.1,0.2"] * 70 + [",0.2"]) + "\n").encode()
        with self.assertRaises(ValueError):
            analyze_eeg_csv(missing, 128)

        non_finite = ("Fp1\n" + "\n".join(["0.1"] * 70 + ["NaN"]) + "\n").encode()
        with self.assertRaisesRegex(ValueError, "Non-finite"):
            analyze_eeg_csv(non_finite, 128)

    def test_rejects_invalid_sampling_rate(self):
        with self.assertRaisesRegex(ValueError, "Sampling rate"):
            analyze_eeg_csv(make_csv(), 0)

    def test_rejects_csv_without_numeric_channels(self):
        content = ("annotation,notes\n" + "\n".join("artifact,artifact" for _ in range(80))).encode()
        with self.assertRaisesRegex(ValueError, "No numeric EEG channels"):
            analyze_eeg_csv(content, 128)


if __name__ == "__main__":
    unittest.main()
