import math
import unittest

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

    def test_rejects_chb_mit_seizure_timestamp_metadata_csv(self):
        header = (
            "Patient,Sub File,No of channels,No of Seizure,Seizure Start Time,"
            "Seizure End Time,Sampling Frequency,Ictal Start Row,Ictal End Row"
        )
        row = "1,chb01_03,23,1,2996,3036,256,766976,777216"
        content = (header + "\n" + row + "\n").encode()
        with self.assertRaisesRegex(ValueError, "timestamp/annotation table"):
            analyze_eeg_csv(content, 256)

    def test_rejects_beed_tabular_classification_csv(self):
        header = ",".join([f"X{index}" for index in range(1, 17)] + ["y"])
        row = ",".join([str(index) for index in range(1, 17)] + ["0"])
        content = (header + "\n" + row + "\n").encode()
        with self.assertRaisesRegex(ValueError, "BEED tabular classification layout"):
            analyze_eeg_csv(content, 256)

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
