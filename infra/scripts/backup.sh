#!/usr/bin/env bash
# ------------------------------------------------------------------
# Backup do banco da API (SQLite). Agende no cron do usuário:
#   15 4 * * * /home/tora/radio-tora/infra/scripts/backup.sh >> /home/tora/backup.log 2>&1
# Guarda 14 dias. Copie a pasta de backups para fora da VPS de vez em quando.
# O AzuraCast tem backup próprio: Administração > Backups.
# ------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")/.."
DEST="${BACKUP_DIR:-$HOME/backups/radio-tora}"
STAMP="$(date +%Y-%m-%d_%H%M)"
mkdir -p "$DEST" && chmod 700 "$DEST"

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
