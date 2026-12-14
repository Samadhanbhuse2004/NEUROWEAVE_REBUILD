from pathlib import Path
from urllib.parse import unquote, urlsplit
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings


class StorageError(RuntimeError):
    """A private-storage operation failed or is not configured."""


class StorageNotFound(StorageError):
    """The requested private object does not exist."""


def uses_object_storage() -> bool:
    return settings.vault_storage_backend == "s3"


def object_storage_ready() -> bool:
    return bool(
        settings.object_storage_bucket
        and settings.object_storage_access_key_id
        and settings.object_storage_secret_access_key
    )


def durable_vault_configured() -> bool:
    return uses_object_storage() and object_storage_ready()


def _client():
    if not object_storage_ready():
        raise StorageError("Private object storage is not configured")
    try:
        return boto3.client(
            "s3",
            endpoint_url=settings.object_storage_endpoint_url or None,
            region_name=settings.object_storage_region or None,
            aws_access_key_id=settings.object_storage_access_key_id,
            aws_secret_access_key=settings.object_storage_secret_access_key,
            config=Config(
                signature_version="s3v4",
                connect_timeout=5,
                read_timeout=30,
                retries={"max_attempts": 3, "mode": "standard"},
            ),
        )
    except (BotoCoreError, ValueError) as exc:
        raise StorageError("Could not initialize private object storage") from exc


def _prefix() -> str:
    prefix = settings.object_storage_prefix.strip("/")
    if not prefix or any(part in {".", ".."} for part in prefix.split("/")):
        raise StorageError("Private object storage prefix is invalid")
    return prefix


def is_object_locator(locator: str) -> bool:
    return locator.startswith("s3://")


def _parse_private_locator(locator: str, user_id: int) -> tuple[str, str]:
    parsed = urlsplit(locator)
    bucket = parsed.netloc
    key = unquote(parsed.path.lstrip("/"))
    expected_prefix = f"{_prefix()}/users/{user_id}/"
    if (
        parsed.scheme != "s3"
        or bucket != settings.object_storage_bucket
        or not key.startswith(expected_prefix)
        or not key[len(expected_prefix):]
        or any(part in {"", ".", ".."} for part in key.split("/"))
    ):
        raise StorageError("Private object locator failed its ownership boundary check")
    return bucket, key


def _parse_quarantine_locator(locator: str) -> tuple[str, str]:
    parsed = urlsplit(locator)
    bucket = parsed.netloc
    key = unquote(parsed.path.lstrip("/"))
    expected_prefix = f"{_prefix()}/.quarantine/"
    if (
        parsed.scheme != "s3"
        or bucket != settings.object_storage_bucket
        or not key.startswith(expected_prefix)
        or not key[len(expected_prefix):]
        or "/" in key[len(expected_prefix):]
    ):
        raise StorageError("Private object quarantine locator is invalid")
    return bucket, key


def persist_private_upload(
    temporary_path: Path,
    user_id: int,
    file_id: str,
    suffix: str,
    content_type: str,
    sha256: str,
) -> str:
    """Persist a completed, size-limited temporary upload and return its private locator."""
    if uses_object_storage():
        bucket = settings.object_storage_bucket
        if not object_storage_ready() or not bucket:
            raise StorageError("Private object storage is not configured")
        key = f"{_prefix()}/users/{user_id}/{file_id}{suffix}"
        try:
            _client().upload_file(
                str(temporary_path),
                bucket,
                key,
                ExtraArgs={
                    "ContentType": content_type,
                    "Metadata": {"sha256": sha256},
                },
            )
        except (BotoCoreError, ClientError, OSError) as exc:
            raise StorageError("Could not save the private object") from exc
        return f"s3://{bucket}/{key}"

    root = Path(settings.private_upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    target = root / f"{file_id}{suffix}"
    try:
        temporary_path.replace(target)
    except OSError as exc:
        raise StorageError("Could not save the private file") from exc
    return str(target)


def get_private_object_body(locator: str, user_id: int):
    bucket, key = _parse_private_locator(locator, user_id)
    try:
        return _client().get_object(Bucket=bucket, Key=key)["Body"]
    except ClientError as exc:
        code = str(exc.response.get("Error", {}).get("Code", ""))
        if code in {"NoSuchKey", "NotFound", "404"}:
            raise StorageNotFound("Private object is missing") from exc
        raise StorageError("Could not retrieve the private object") from exc
    except (BotoCoreError, KeyError) as exc:
        raise StorageError("Could not retrieve the private object") from exc


def delete_private_object(locator: str, user_id: int) -> None:
    bucket, key = _parse_private_locator(locator, user_id)
    try:
        _client().delete_object(Bucket=bucket, Key=key)
    except (BotoCoreError, ClientError) as exc:
        raise StorageError("Could not remove the private object") from exc


def quarantine_private_object(locator: str, user_id: int) -> str:
    """Move an object out of its live key before its database row is deleted."""
    bucket, key = _parse_private_locator(locator, user_id)
    quarantine_key = f"{_prefix()}/.quarantine/{uuid4().hex}"
    client = _client()
    try:
        client.copy_object(
            Bucket=bucket,
            Key=quarantine_key,
            CopySource={"Bucket": bucket, "Key": key},
            MetadataDirective="COPY",
        )
        client.delete_object(Bucket=bucket, Key=key)
    except (BotoCoreError, ClientError) as exc:
        try:
            client.delete_object(Bucket=bucket, Key=quarantine_key)
        except (BotoCoreError, ClientError):
            pass
        raise StorageError("Could not quarantine the private object for deletion") from exc
    return f"s3://{bucket}/{quarantine_key}"


def restore_private_object(
    quarantine_locator: str,
    original_locator: str,
    user_id: int,
) -> None:
    bucket, quarantine_key = _parse_quarantine_locator(quarantine_locator)
    original_bucket, original_key = _parse_private_locator(original_locator, user_id)
    if bucket != original_bucket:
        raise StorageError("Private object restore bucket mismatch")
    client = _client()
    try:
        client.copy_object(
            Bucket=bucket,
            Key=original_key,
            CopySource={"Bucket": bucket, "Key": quarantine_key},
            MetadataDirective="COPY",
        )
        client.delete_object(Bucket=bucket, Key=quarantine_key)
    except (BotoCoreError, ClientError) as exc:
        raise StorageError("Could not restore the private object after a database failure") from exc


def finalize_quarantined_delete(quarantine_locator: str) -> None:
    bucket, key = _parse_quarantine_locator(quarantine_locator)
    try:
        _client().delete_object(Bucket=bucket, Key=key)
    except (BotoCoreError, ClientError) as exc:
        raise StorageError("Private object cleanup is pending") from exc
