#!/usr/bin/env bash
# Restore an encrypted backup into a NEW, EMPTY PostgreSQL database only.
# Requires Docker, age, TARGET_DATABASE_URL, and the matching age passphrase.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: TARGET_DATABASE_URL='postgresql://...?...sslmode=require' $0 /path/to/backup.dump.age" >&2
  exit 2
fi
: "\${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to a new, empty test/Neon database}"
command -v docker >/dev/null 2>&1 || { echo "Docker is required." >&2; exit 1; }
command -v age >/dev/null 2>&1 || { echo "age is required (https://age-encryption.org/)." >&2; exit 1; }
command -v shasum >/dev/null 2>&1 || { echo "shasum is required." >&2; exit 1; }

ENCRYPTED="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
BACKUP_DIR="$(dirname "$ENCRYPTED")"
ENCRYPTED_NAME="$(basename "$ENCRYPTED")"
CHECKSUM="$ENCRYPTED.sha256"
[[ -s "$ENCRYPTED" ]] || { echo "Encrypted backup file is missing or empty." >&2; exit 1; }
[[ -s "$CHECKSUM" ]] || { echo "Checksum sidecar is missing: $CHECKSUM" >&2; exit 1; }

(
  cd "$BACKUP_DIR"
  shasum -a 256 --check "$ENCRYPTED_NAME.sha256"
)

DUMP_NAME="\${ENCRYPTED_NAME%.age}.restore.dump"
PLAIN="$BACKUP_DIR/$DUMP_NAME"
export DUMP_NAME
cleanup() { rm -f "$PLAIN"; }
trap cleanup EXIT

echo "Decrypting backup. Enter the original age passphrase."
age --decrypt --output "$PLAIN" "$ENCRYPTED"
test -s "$PLAIN"

echo "Checking that the target database is empty before restoring..."
docker run --rm \\
  --env TARGET_DATABASE_URL \\
  --env DUMP_NAME \\
  --volume "$BACKUP_DIR:/backup:ro" \\
  --entrypoint sh postgres:18-alpine \\
  -lc '
    set -eu
    table_count="$(psql "$TARGET_DATABASE_URL" -X -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = '\''public'\''")"
    if [ "$table_count" != "0" ]; then
      echo "Refusing to restore: target public schema already contains tables." >&2
      exit 1
    fi
    pg_restore --exit-on-error --no-owner --no-privileges --dbname="$TARGET_DATABASE_URL" "/backup/$DUMP_NAME"
    users_table="$(psql "$TARGET_DATABASE_URL" -X -v ON_ERROR_STOP=1 -Atc "SELECT to_regclass('\''public.users'\'')")"
    if [ -z "$users_table" ]; then
      echo "Restore completed but public.users was not found." >&2
      exit 1
    fi
    echo "Restore verified: application table public.users exists."
  '

echo "Restore and application-table verification succeeded."
echo "Temporary plaintext dump removed."
