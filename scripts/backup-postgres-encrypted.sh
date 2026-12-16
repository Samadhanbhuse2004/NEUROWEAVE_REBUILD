#!/usr/bin/env bash
# Create an encrypted PostgreSQL custom-format backup without GitHub or cloud storage.
# Requires Docker, age, and NEUROWEAVE_DATABASE_URL in the local environment.
set -euo pipefail
umask 077

: "${NEUROWEAVE_DATABASE_URL:?Set NEUROWEAVE_DATABASE_URL locally (never commit it)}"
command -v docker >/dev/null 2>&1 || { echo "Docker is required." >&2; exit 1; }
command -v age >/dev/null 2>&1 || { echo "age is required (https://age-encryption.org/). " >&2; exit 1; }
command -v shasum >/dev/null 2>&1 || { echo "shasum is required." >&2; exit 1; }

OUTPUT_DIR="${1:-$HOME/neuroweave-backups}"
mkdir -p "$OUTPUT_DIR"
chmod 700 "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
STAMP="$(date -u +'%Y%m%dT%H%M%SZ')"
DUMP_NAME="neuroweave-$STAMP.dump"
ENCRYPTED_NAME="$DUMP_NAME.age"
PLAIN="$OUTPUT_DIR/$DUMP_NAME"
ENCRYPTED="$OUTPUT_DIR/$ENCRYPTED_NAME"
VERIFY="$OUTPUT_DIR/$DUMP_NAME.verify"
LIST="$OUTPUT_DIR/$DUMP_NAME.list"
export DUMP_NAME

cleanup() {
  rm -f "$PLAIN" "$VERIFY" "$LIST"
}
trap cleanup EXIT

echo "Creating PostgreSQL dump in a temporary local file..."
docker run --rm \
  --env NEUROWEAVE_DATABASE_URL \
  --env DUMP_NAME \
  --volume "$OUTPUT_DIR:/backup" \
  --entrypoint sh postgres:18-alpine \
  -lc 'pg_dump --no-owner --no-privileges --format=custom --compress=6 --dbname="$NEUROWEAVE_DATABASE_URL" --file="/backup/$DUMP_NAME"'

test -s "$PLAIN"
echo "Encrypting the dump with age. Enter a strong passphrase and keep it separately."
age --passphrase --output "$ENCRYPTED" "$PLAIN"
test -s "$ENCRYPTED"

echo "Decrypting a verification copy and checking the archive..."
age --decrypt --output "$VERIFY" "$ENCRYPTED"
cmp --silent "$PLAIN" "$VERIFY"
docker run --rm \
  --volume "$OUTPUT_DIR:/backup:ro" \
  --entrypoint pg_restore postgres:18-alpine \
  --list "/backup/$DUMP_NAME" > "$LIST"
test -s "$LIST"

(
  cd "$OUTPUT_DIR"
  shasum -a 256 "$ENCRYPTED_NAME" > "$ENCRYPTED_NAME.sha256"
)

echo "Encrypted backup verified."
echo "Encrypted file: $ENCRYPTED"
echo "Checksum file: $ENCRYPTED.sha256"
echo "The unencrypted temporary dump and verification copy will now be removed."
