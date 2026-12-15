# barYResto — Guía de Deployment

**Actualizado:** 2026-12-14

---

## Infraestructura actual

| Componente | Detalle |
|------------|---------|
| VPS | 31.97.167.30, Ubuntu, 8GB RAM, 96GB disco |
| App | Docker container `baryresto-app-1`, puerto 3004:3000 |
| BD | Docker container `baryresto-db-1`, PostgreSQL 16-alpine |
| Reverse proxy | nginx en host |
| SSL | Cloudflare (terminación en edge) |
| Dominios | 3 subdominios de qngine.com.ar |

---

## Pre-deploy checklist

- [ ] Backup de BD productiva: `bash scripts/backup.sh`
- [ ] Verificar que el branch está limpio: `git status`
- [ ] TypeScript compila: `npx tsc --noEmit`
- [ ] Build exitoso: `pnpm build`
- [ ] Tests pasan (cuando existan)
- [ ] Revisar cambios: `git diff main..HEAD --stat`

---

## Procedimiento de deploy

### 1. Conectar al VPS

```bash
ssh root@31.97.167.30
cd /opt/baryresto
```

### 2. Backup preventivo

```bash
bash scripts/backup.sh
```

### 3. Pull del código

```bash
git pull origin main
```

### 4. Aplicar migraciones (si hay nuevas)

```bash
# Marcar baseline como aplicada (solo la primera vez)
docker exec baryresto-app-1 npx prisma migrate resolve --applied 0_baseline

# Aplicar migraciones pendientes
docker exec baryresto-app-1 npx prisma migrate deploy
```

### 5. Rebuild y restart

```bash
docker compose up -d --build
```

### 6. Verificación post-deploy

```bash
# Logs de la app
docker logs baryresto-app-1 --tail 20

# Health check
curl -s -o /dev/null -w "%{http_code}" http://localhost:3004/login

# Verificar dominios
curl -s -o /dev/null -w "%{http_code}" https://baryresto-admin.qngine.com.ar/login
curl -s -o /dev/null -w "%{http_code}" https://baryresto.qngine.com.ar/
curl -s -o /dev/null -w "%{http_code}" https://platform-baryresto.qngine.com.ar/login
```

---

## Rotación de credenciales (post Fase 1)

### 1. Password PostgreSQL

```bash
# Dentro del container de BD
docker exec -it baryresto-db-1 psql -U baryresto
ALTER USER baryresto WITH PASSWORD 'NUEVA_PASSWORD_SEGURA';
\q

# Actualizar .env en /opt/baryresto
# DATABASE_URL=postgresql://baryresto:NUEVA_PASSWORD_SEGURA@db:5432/baryresto

# Restart
docker compose restart
```

### 2. Password super admin

```bash
docker exec -it baryresto-app-1 npx ts-node -e "
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  const hash = await bcrypt.hash('NUEVA_PASSWORD', 10);
  await prisma.user.update({
    where: { email: 'admin@baryresto.app' },
    data: { passwordHash: hash }
  });
  console.log('Password actualizado');
}
main().finally(() => prisma.\$disconnect());
"
```

### 3. AUTH_SECRET

```bash
# Generar nuevo secret
openssl rand -base64 32

# Actualizar en .env del VPS
# AUTH_SECRET=nuevo_secret_generado

# Restart (invalida todas las sesiones JWT activas)
docker compose restart
```

---

## Rollback

```bash
ssh root@31.97.167.30
cd /opt/baryresto

# 1. Volver al commit anterior
git log --oneline -5  # identificar commit
git checkout <commit_anterior>

# 2. Rebuild
docker compose up -d --build

# 3. Si la migración falló, restaurar BD
bash scripts/restore.sh backups/baryresto_ULTIMO_BACKUP.sql.gz
docker compose restart
```

---

## nginx (referencia)

Archivo: `/etc/nginx/sites-available/baryresto`

Contiene 3 server blocks:
1. `baryresto.qngine.com.ar` → proxy_pass localhost:3004
2. `baryresto-admin.qngine.com.ar` → proxy_pass localhost:3004
3. `platform-baryresto.qngine.com.ar` → proxy_pass localhost:3004

La diferenciación de rutas la hace el middleware de Next.js por host header.
