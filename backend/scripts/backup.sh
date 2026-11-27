#!/usr/bin/env bash
# Daily MySQL backup, keeps 14 days. Cron:  0 2 * * * /var/www/hotel-qr/backend/scripts/backup.sh
set -euo pipefail
source "$(dirname "$0")/../.env"
DIR="${BACKUP_DIR:-/var/backups/hotelqr}"; mkdir -p "$DIR"
mysqldump -h "$DB_HOST" -P "${DB_PORT:-3306}" -u "$DB_USER" -p"$DB_PASSWORD" --single-transaction --routines "$DB_NAME" | gzip > "$DIR/hotelqr-$(date +%F-%H%M).sql.gz"
find "$DIR" -name 'hotelqr-*.sql.gz' -mtime +14 -delete
echo "Backup done: $DIR"
