# barYResto — Backup y Restauración

**Actualizado:** 2026-12-14

---

## Scripts

| Script | Ubicación | Propósito |
|--------|-----------|-----------|
| `backup.sh` | `scripts/backup.sh` | Dump + gzip de PostgreSQL desde Docker |
| `restore.sh` | `scripts/restore.sh` | Restaurar un backup `.sql.gz` |

---

## Backup

### Ejecución manual

```bash
ssh root@31.97.167.30
cd /opt/baryresto
bash scripts/backup.sh
```

### Variables de entorno opcionales

| Variable | Default | Descripción |
|----------|---------|-------------|
| `BACKUP_DIR` | `/opt/baryresto/backups` | Directorio de backups |
| `DB_CONTAINER` | `baryresto-db-1` | Nombre del container PostgreSQL |
| `DB_NAME` | `baryresto` | Nombre de la base de datos |
| `DB_USER` | `baryresto` | Usuario PostgreSQL |
| `RETENTION_DAYS` | `30` | Días de retención |

### Cron recomendado (diario a las 03:00)

```bash
echo "0 3 * * * cd /opt/baryresto && bash scripts/backup.sh >> /var/log/baryresto-backup.log 2>&1" | crontab -
```

### Verificación

```bash
ls -lh /opt/baryresto/backups/
```

Un backup típico de BD vacía pesa ~50KB comprimido. Con datos de operación normal: ~1-5MB.

---

## Restauración

### ADVERTENCIA

La restauración **reemplaza completamente** la base de datos actual. Hacer un backup previo antes de restaurar.

### Pasos

```bash
ssh root@31.97.167.30
cd /opt/baryresto

# 1. Backup preventivo
bash scripts/backup.sh

# 2. Restaurar
bash scripts/restore.sh backups/baryresto_20261214_030000.sql.gz

# 3. Reiniciar la app para limpiar caches
docker compose restart app
```

El script pide confirmación escribiendo "RESTAURAR".

---

## Estrategia recomendada para producción

1. **Backup diario** vía cron a las 03:00 UTC-3
2. **Retención** de 30 días local
3. **Copia semanal** a almacenamiento externo (S3/Backblaze — pendiente)
4. **Test mensual** de restauración en entorno de staging
5. **Monitoreo**: verificar que el archivo existe y pesa > 0 bytes

---

## Rotación de credenciales

Después de deploy de Fase 1, cambiar en producción:

1. `baryresto_secret` — password del usuario PostgreSQL
2. `admin123` — password del super admin (seed)
3. `AUTH_SECRET` — secreto JWT

Procedimiento documentado en `DEPLOYMENT.md`.
