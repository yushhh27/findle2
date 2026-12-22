#!/usr/bin/env bash
# Full MongoDB backup (users, scores, word bank, daily words, everything) using mongodump.
# Usage: scripts/backup_db.sh [output_dir]      (reads MONGO_URL / DB_NAME from backend/.env)
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source backend/.env; set +a
OUT="${1:-backups/findle-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$OUT"
mongodump --uri="$MONGO_URL" --db="$DB_NAME" --out="$OUT"
echo "Backup written to $OUT/$DB_NAME"
