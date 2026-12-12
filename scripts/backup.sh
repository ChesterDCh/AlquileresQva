#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$APP_DIR/backups"

mkdir -p "$DEST"

tar -czf "$DEST/alquileresqva-$STAMP.tar.gz" \
  -C "$APP_DIR" data/db data/uploads api/.env .env

find "$DEST" -name 'alquileresqva-*.tar.gz' -mtime +14 -delete

echo "Backup creado: $DEST/alquileresqva-$STAMP.tar.gz"
