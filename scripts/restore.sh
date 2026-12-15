#!/usr/bin/env bash
set -euo pipefail

CONTAINER="${DB_CONTAINER:-baryresto-db-1}"
DB_NAME="${DB_NAME:-baryresto}"
DB_USER="${DB_USER:-baryresto}"

if [ $# -lt 1 ]; then
  echo "Uso: $0 <backup_file.sql.gz>"
  echo "ADVERTENCIA: Esto REEMPLAZA la base de datos actual."
  exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Error: No se encontro el archivo $BACKUP_FILE"
  exit 1
fi

echo "ADVERTENCIA: Vas a reemplazar la base de datos '$DB_NAME'."
echo "Archivo: $BACKUP_FILE"
read -rp "Escribi 'RESTAURAR' para confirmar: " CONFIRM
if [ "$CONFIRM" != "RESTAURAR" ]; then
  echo "Cancelado."
  exit 1
fi

echo "[$(date -Iseconds)] Restaurando desde $BACKUP_FILE..."
gunzip -c "$BACKUP_FILE" | docker exec -i "$CONTAINER" psql -U "$DB_USER" "$DB_NAME"
echo "[$(date -Iseconds)] Restauracion completada."
