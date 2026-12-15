#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/baryresto/backups}"
CONTAINER="${DB_CONTAINER:-baryresto-db-1}"
DB_NAME="${DB_NAME:-baryresto}"
DB_USER="${DB_USER:-baryresto}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
FILENAME="baryresto_${TIMESTAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"

docker exec "$CONTAINER" pg_dump -U "$DB_USER" "$DB_NAME" \
  --no-owner --no-acl --clean --if-exists \
  | gzip > "${BACKUP_DIR}/${FILENAME}"

FILESIZE=$(stat -c%s "${BACKUP_DIR}/${FILENAME}" 2>/dev/null || stat -f%z "${BACKUP_DIR}/${FILENAME}")
echo "[$(date -Iseconds)] Backup OK: ${FILENAME} (${FILESIZE} bytes)"

find "$BACKUP_DIR" -name "baryresto_*.sql.gz" -mtime +${RETENTION_DAYS} -delete
echo "[$(date -Iseconds)] Cleaned backups older than ${RETENTION_DAYS} days"
