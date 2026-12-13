import io
import unittest
import zipfile
from unittest.mock import patch

import numpy as np
from pathlib import Path
from tempfile import TemporaryDirectory
from pybv import write_brainvision

from app.services.eeg_brainvision import analyze_eeg_brainvision_zip


def make_brainvision_zip(include_eeg=True, include_vmrk=True, header_data="sample.eeg", header_marker="sample.vmrk", unsafe_name=False):
    header = (
        "Brain Vision Data Exchange Header File Version 1.0\n"
        "[Common Infos]\n"
        f"DataFile={header_data}\n"
        f"MarkerFile={header_marker}\n"
        "DataFormat=BINARY\n"
        "DataOrientation=MULTIPLEXED\n"
        "NumberOfChannels=2\n"
        "DataPoints=512\n"
        "SamplingInterval=3906.25\n"
        "[Binary Infos]\n"
        "BinaryFormat=IEEE_FLOAT_32\n"
        "[Channel Infos]\n"
        "Ch1=Fp1,,1,uV\n"
        "Ch2=Fp2,,1,uV\n"
    ).encode()
    marker = (
        "Brain Vision Data Exchange Marker File Version 1.0\n"
        "[Common Infos]\n"
        "DataFile=sample.eeg\n"
        "[Marker Infos]\n"
        "Mk1=New Segment,,1,1,0,20260101000000000000\n"
    ).encode()
    values = np.arange(512, dtype=np.float32) / 512
    eeg = np.column_stack([
        np.sin(2 * np.pi * 10 * values),
        np.sin(2 * np.pi * 3 * values),
    ]).astype("<f4").tobytes()

    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("sample.vhdr", header)
        if include_eeg:
            archive.writestr("../outside.eeg" if unsafe_name else "sample.eeg", eeg)
        if include_vmrk:
            archive.writestr("sample.vmrk", marker)
    return stream.getvalue()


class FakeRaw:
    def __init__(self):
        times = np.arange(512) / 256
        self.info = {"sfreq": 256.0}
        self.n_times = 512
        self.ch_names = ["Fp1", "Fp2", "ECG"]
        self.annotations = [object()]
        self._data = np.vstack([
            np.sin(2 * np.pi * 10 * times) * 1e-6,
            np.sin(2 * np.pi * 3 * times) * 1e-6,
            np.ones(512),
        ])
        self.closed = False

    def get_channel_types(self):
        return ["eeg", "eeg", "ecg"]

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


class BrainVisionAnalysisTests(unittest.TestCase):
    def test_reads_valid_brainvision_zip_and_returns_eeg_only_band_power(self):
        fake = FakeRaw()
        with patch("mne.io.read_raw_brainvision", return_value=fake) as reader:
            result = analyze_eeg_brainvision_zip(make_brainvision_zip())

        self.assertEqual(result["source_format"], "BrainVision")
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual(result["sample_rate_hz"], 256)
        self.assertEqual(result["annotation_count"], 1)
        self.assertEqual(result["channels"][0]["name"], "Fp1")
        self.assertGreater(result["channels"][0]["bands"]["alpha"]["relative_percent"], 90)
        self.assertTrue(fake.closed)
        reader.assert_called_once()
        self.assertTrue(reader.call_args.args[0].endswith("sample.vhdr"))


    def test_mne_reads_a_real_brainvision_triplet_generated_by_pybv(self):
        sample_rate = 256
        times = np.arange(1024, dtype=float) / sample_rate
        signals = np.vstack([
            np.sin(2 * np.pi * 10 * times),
            0.8 * np.sin(2 * np.pi * 3 * times),
        ])
        with TemporaryDirectory() as folder:
            write_brainvision(
                data=signals,
                sfreq=sample_rate,
                ch_names=["Fp1", "Fp2"],
                fname_base="integration",
                folder_out=folder,
                unit="µV",
            )
            archive_buffer = io.BytesIO()
            with zipfile.ZipFile(archive_buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for path in Path(folder).iterdir():
                    archive.write(path, arcname=path.name)

            result = analyze_eeg_brainvision_zip(archive_buffer.getvalue())

        self.assertEqual(result["source_format"], "BrainVision")
        self.assertEqual(result["sample_rate_hz"], 256)
        self.assertEqual(result["channel_count"], 2)
        self.assertEqual([channel["name"] for channel in result["channels"]], ["Fp1", "Fp2"])
        self.assertGreater(result["channels"][0]["bands"]["alpha"]["relative_percent"], 90)
        self.assertGreater(result["channels"][1]["bands"]["delta"]["relative_percent"], 90)

    def test_rejects_invalid_zip_and_missing_components(self):
        with self.assertRaisesRegex(ValueError, "valid BrainVision ZIP"):
            analyze_eeg_brainvision_zip(b"not zip")
        with self.assertRaisesRegex(ValueError, "exactly one"):
            analyze_eeg_brainvision_zip(make_brainvision_zip(include_vmrk=False))

    def test_rejects_unsafe_paths_and_header_references(self):
        with self.assertRaisesRegex(ValueError, "flat filenames"):
            analyze_eeg_brainvision_zip(make_brainvision_zip(unsafe_name=True))
        with self.assertRaisesRegex(ValueError, "unsafe external file path"):
            analyze_eeg_brainvision_zip(
                make_brainvision_zip(header_data="../outside.eeg")
            )

    def test_rejects_header_referencing_missing_bundle_component(self):
        with self.assertRaisesRegex(ValueError, "missing ZIP component"):
            analyze_eeg_brainvision_zip(
                make_brainvision_zip(header_data="other.eeg")
            )


if __name__ == "__main__":
    unittest.main()
