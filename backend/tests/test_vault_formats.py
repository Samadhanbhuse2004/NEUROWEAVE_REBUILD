import unittest

from app.api.routes import ALLOWED


class EegVaultFormatTests(unittest.TestCase):
    def test_vault_allowlist_contains_only_supported_eeg_inputs(self):
        self.assertEqual(
            ALLOWED,
            {".csv", ".edf", ".bdf", ".fif", ".fif.gz", ".set", ".mat", ".zip"},
        )

    def test_non_eeg_medical_formats_are_not_accepted(self):
        for suffix in (".nii", ".nii.gz", ".dcm", ".pdf", ".png", ".jpg"):
            self.assertNotIn(suffix, ALLOWED)


if __name__ == "__main__":
    unittest.main()
