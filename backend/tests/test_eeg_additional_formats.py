import io
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import mne
import numpy as np
from scipy.io import savemat

from app.services.eeg_mat import analyze_eeg_mat
from app.services.eeg_mne import analyze_eeg_mne_file


class FakeRaw:
    def __init__(self):
        times = np.arange(1024) / 256
        self.info = {"sfreq": 256.0}
        self.n_times = 1024
        self.ch_names = ["Fp1", "Fp2"]
        self.annotations = []
        self._data = np.vstack([
            np.sin(2 * np.pi * 10 * times) * 1e-6,
            np.sin(2 * np.pi * 3 * times) * 1e-6,
        ])
        self.closed = False

    def get_channel_types(self):
        return ["eeg", "eeg"]

    def pick(self, picks):
        self._data = self._data[picks]
        self.ch_names = [self.ch_names[index] for index in picks]
        return self

    def load_data(self):
        return self

    def get_data(self):
        return self._data

    def close(self):
        self.closed = True


class EegAdditionalFormatsTests(unittest.TestCase):
    def test_fif_reader_returns_real_waveform_and_band_results(self):
        sample_rate = 256
        times = np.arange(1024) / sample_rate
        data = np.vstack([
            np.sin(2 * np.pi * 10 * times) * 1e-6,
            0.8 * np.sin(2 * np.pi * 3 * times) * 1e-6,
        ])
        info = mne.create_info(["Fp1", "Fp2"], sample_rate, ch_types=["eeg", "eeg"])
        raw = mne.io.RawArray(data, info, verbose="ERROR")
        with TemporaryDirectory() as folder:
            path = Path(folder) / "recording.fif"
            raw.save(str(path), overwrite=True, verbose="ERROR")
            content = path.read_bytes()
        raw.close()

        result = analyze_eeg_mne_file(content, "recording.fif")
        self.assertEqual(result["source_format"], "MNE FIF")
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual(len(result["channels"][0]["preview_values"]), 600)
        self.assertGreater(
            result["channels"][0]["bands"]["alpha"]["relative_percent"], 90
        )
        self.assertIn("quality_metrics", result["channels"][0])

    def test_bdf_and_set_dispatch_to_the_expected_mne_readers(self):
        for filename, reader_name, expected in (
            ("recording.bdf", "read_raw_bdf", "BioSemi BDF"),
            ("recording.set", "read_raw_eeglab", "EEGLAB SET"),
        ):
            fake = FakeRaw()
            with patch(f"mne.io.{reader_name}", return_value=fake) as reader:
                result = analyze_eeg_mne_file(b"synthetic file bytes", filename)
            self.assertEqual(result["source_format"], expected)
            self.assertEqual(result["channel_count"], 2)
            self.assertTrue(fake.closed)
            reader.assert_called_once()

    def test_mat_matrix_reads_sampling_rate_and_channel_orientation(self):
        sample_rate = 256
        times = np.arange(1024) / sample_rate
        data = np.column_stack([
            np.sin(2 * np.pi * 10 * times),
            np.sin(2 * np.pi * 3 * times),
        ])
        stream = io.BytesIO()
        savemat(stream, {"data": data, "srate": sample_rate})
        result = analyze_eeg_mat(stream.getvalue())
        self.assertEqual(result["source_format"], "MATLAB MAT")
        self.assertEqual(result["sample_rate_hz"], sample_rate)
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual(result["sample_count"], 1024)
        self.assertEqual(len(result["channels"][0]["preview_values"]), 600)

    def test_mat_frequency_resolution_matches_welch_segment_length(self):
        sample_rate = 256
        times = np.arange(1000) / sample_rate
        data = np.column_stack([
            np.sin(2 * np.pi * 10 * times),
            np.sin(2 * np.pi * 3 * times),
        ])
        stream = io.BytesIO()
        savemat(stream, {"data": data, "srate": sample_rate})
        result = analyze_eeg_mat(stream.getvalue())
        # The Welch segment length is the largest power of two not exceeding 1,000: 512.
        self.assertEqual(result["frequency_resolution_hz"], 0.5)

    def test_mat_requires_numeric_matrix_and_sampling_rate(self):
        stream = io.BytesIO()
        savemat(stream, {"metadata": "not an EEG matrix"})
        with self.assertRaisesRegex(ValueError, "sampling rate"):
            analyze_eeg_mat(stream.getvalue())
        with self.assertRaisesRegex(ValueError, "numeric 2-D matrix"):
            analyze_eeg_mat(stream.getvalue(), sample_rate_hz=256)


if __name__ == "__main__":
    unittest.main()
