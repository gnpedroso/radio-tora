#!/usr/bin/env bash
# ------------------------------------------------------------------
# Backup of the API database (SQLite). Schedule it in tora's crontab:
#   15 4 * * * /home/tora/radio-tora/infra/scripts/backup.sh >> /home/tora/backup.log 2>&1
# Keeps 14 days. Copy the backup folder off the VPS from time to time.
# AzuraCast has its own backups: Administration > Backups.
# Restore procedure: docs/operations.md, "Backups".
# ------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")/.."
DEST="${BACKUP_DIR:-$HOME/backups/radio-tora}"
STAMP="$(date +%Y-%m-%d_%H%M)"
mkdir -p "$DEST" && chmod 700 "$DEST"

# VACUUM INTO makes a consistent copy while the API keeps running.
docker compose exec -T api bun -e "
  const { Database } = require('bun:sqlite');
  const db = new Database('/data/radio-tora.sqlite');
  db.exec(\"VACUUM INTO '/data/backup.tmp.sqlite'\");
"
docker compose cp api:/data/backup.tmp.sqlite "$DEST/radio-tora_$STAMP.sqlite"
docker compose exec -T api rm -f /data/backup.tmp.sqlite
gzip -9 "$DEST/radio-tora_$STAMP.sqlite"
chmod 600 "$DEST/radio-tora_$STAMP.sqlite.gz"
find "$DEST" -name 'radio-tora_*.sqlite.gz' -mtime +14 -delete
echo "Backup ok: $DEST/radio-tora_$STAMP.sqlite.gz"
