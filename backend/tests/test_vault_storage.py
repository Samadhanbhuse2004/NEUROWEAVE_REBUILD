import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from app.core.config import settings
from app.services.vault_storage import (
    StorageError,
    _parse_private_locator,
    durable_vault_configured,
    persist_private_upload,
    quarantine_private_object,
    restore_private_object,
)


class VaultObjectStorageTests(unittest.TestCase):
    def test_local_development_upload_keeps_private_filesystem_behavior(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            staged = root / ".staged.upload"
            staged.write_bytes(b"research report")

            with (
                patch.object(settings, "vault_storage_backend", "local"),
                patch.object(settings, "private_upload_dir", temp_dir),
            ):
                locator = persist_private_upload(
                    staged, 12, "random-id", ".pdf", "application/pdf", "abc123"
                )

            self.assertEqual(Path(locator).read_bytes(), b"research report")
            self.assertFalse(staged.exists())

    def test_s3_upload_uses_private_per_user_key_and_checksum_metadata(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            staged = Path(temp_dir) / ".staged.upload"
            staged.write_bytes(b"research report")
            client = Mock()

            with (
                patch.object(settings, "vault_storage_backend", "s3"),
                patch.object(settings, "object_storage_bucket", "neuroweave-private"),
                patch.object(settings, "object_storage_access_key_id", "access"),
                patch.object(settings, "object_storage_secret_access_key", "secret"),
                patch.object(settings, "object_storage_prefix", "neuroweave/private"),
                patch("app.services.vault_storage._client", return_value=client),
            ):
                locator = persist_private_upload(
                    staged, 12, "random-id", ".pdf", "application/pdf", "abc123"
                )

            self.assertEqual(
                locator,
                "s3://neuroweave-private/neuroweave/private/users/12/random-id.pdf",
            )
            client.upload_file.assert_called_once_with(
                str(staged),
                "neuroweave-private",
                "neuroweave/private/users/12/random-id.pdf",
                ExtraArgs={
                    "ContentType": "application/pdf",
                    "Metadata": {"sha256": "abc123"},
                },
            )

    def test_locator_cannot_cross_user_prefix(self):
        with (
            patch.object(settings, "object_storage_bucket", "neuroweave-private"),
            patch.object(settings, "object_storage_prefix", "neuroweave/private"),
        ):
            with self.assertRaises(StorageError):
                _parse_private_locator(
                    "s3://neuroweave-private/neuroweave/private/users/13/secret.pdf",
                    user_id=12,
                )

    def test_object_delete_can_be_rolled_back_from_quarantine(self):
        client = Mock()
        locator = (
            "s3://neuroweave-private/neuroweave/private/users/12/random-id.pdf"
        )
        with (
            patch.object(settings, "object_storage_bucket", "neuroweave-private"),
            patch.object(settings, "object_storage_access_key_id", "access"),
            patch.object(settings, "object_storage_secret_access_key", "secret"),
            patch.object(settings, "object_storage_prefix", "neuroweave/private"),
            patch("app.services.vault_storage._client", return_value=client),
        ):
            quarantine = quarantine_private_object(locator, user_id=12)
            restore_private_object(quarantine, locator, user_id=12)

        self.assertTrue(quarantine.startswith(
            "s3://neuroweave-private/neuroweave/private/.quarantine/"
        ))
        self.assertEqual(client.copy_object.call_count, 2)
        self.assertEqual(client.delete_object.call_count, 2)

    def test_readiness_is_not_reported_for_ephemeral_local_storage(self):
        with (
            patch.object(settings, "vault_storage_backend", "local"),
            patch.object(settings, "object_storage_bucket", "neuroweave-private"),
            patch.object(settings, "object_storage_access_key_id", "access"),
            patch.object(settings, "object_storage_secret_access_key", "secret"),
        ):
            self.assertFalse(durable_vault_configured())

        with (
            patch.object(settings, "vault_storage_backend", "s3"),
            patch.object(settings, "object_storage_bucket", "neuroweave-private"),
            patch.object(settings, "object_storage_access_key_id", "access"),
            patch.object(settings, "object_storage_secret_access_key", "secret"),
        ):
            self.assertTrue(durable_vault_configured())


if __name__ == "__main__":
    unittest.main()
