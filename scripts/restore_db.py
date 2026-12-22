#!/usr/bin/env bash
# Restore a mongodump backup into the database configured in backend/.env.
# Usage: scripts/restore_db.sh backups/findle-YYYYmmdd-HHMMSS/<old_db_name> [--drop]
#   --drop replaces existing collections in the target database (asks for confirmation).
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source backend/.env; set +a
SRC="${1:?path to the dumped database folder}"
EXTRA=""
if [[ "${2:-}" == "--drop" ]]; then
  read -r -p "This REPLACES collections in '$DB_NAME'. Type RESTORE to continue: " ok
  [[ "$ok" == "RESTORE" ]] || { echo "Aborted."; exit 1; }
  EXTRA="--drop"
fi
mongorestore --uri="$MONGO_URL" --nsInclude="*" --db="$DB_NAME" $EXTRA "$SRC"
echo "Restored $SRC into $DB_NAME"
