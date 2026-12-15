# barYResto — Guía de Deployment

**Actualizado:** 2026-12-15 (Fase 1.2)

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
| Node.js | 22-alpine (Docker image) |
| Next.js | 15.5.29 (backport, CVEs parcheados) |

---

## Procedimiento de deploy (10 pasos)

### Paso 1: Backup preventivo

```bash
ssh root@31.97.167.30
cd /opt/baryresto
bash scripts/backup.sh
# Verificar que el backup se creó
ls -la backups/ | head -3
```

### Paso 2: Verificación local pre-deploy

```bash
# En máquina local
git status                    # Branch limpio
npx tsc --noEmit              # TypeScript compila
pnpm test                     # Tests pasan (61+ tests)
pnpm audit --prod             # Sin vulnerabilidades críticas
```

### Paso 3: Pull del código

```bash
# En VPS
git pull origin main
```

### Paso 4: Aplicar migraciones

```bash
# Primera vez: marcar baseline como aplicada
docker exec baryresto-app-1 npx prisma migrate resolve --applied 0_baseline

# Migración incremental de idempotencia de pagos
docker exec baryresto-app-1 npx prisma migrate resolve --applied 20261215_payment_idempotency

# Aplicar migraciones futuras
docker exec baryresto-app-1 npx prisma migrate deploy
```

> **IMPORTANTE:** La migración `20261215_payment_idempotency` agrega un unique partial index
> en `Payment(orderId) WHERE status = 'APPROVED'`. Es idempotente — si ya existe, no falla.
> Si hay pagos duplicados en producción, limpiar ANTES de aplicar la migración.

### Paso 5: Rebuild

```bash
docker compose up -d --build
```

### Paso 6: Verificar que inicia

```bash
# Esperar ~30s a que arranque
docker logs baryresto-app-1 --tail 20
# Debe mostrar "Ready in Xs" sin errores
```

### Paso 7: Health check local

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3004/login
# Debe devolver 200
```

### Paso 8: Health check dominios

```bash
curl -s -o /dev/null -w "%{http_code}" https://baryresto-admin.qngine.com.ar/login
curl -s -o /dev/null -w "%{http_code}" https://baryresto.qngine.com.ar/
curl -s -o /dev/null -w "%{http_code}" https://platform-baryresto.qngine.com.ar/login
# Todos 200
```

### Paso 9: Rotación de credenciales (solo en primer deploy post-Fase 1)

Ver sección "Rotación de credenciales" más abajo.

### Paso 10: Verificar funcionalidad

- [ ] Login admin OK
- [ ] Dashboard carga
- [ ] Sitio público del restaurante demo carga
- [ ] Logout funciona
- [ ] CSS/JS cargan correctamente (sin errores en consola)

---

## Migraciones incrementales

| Migración | Archivo | Descripción |
|-----------|---------|-------------|
| `0_baseline` | `prisma/migrations/0_baseline/migration.sql` | Schema completo inicial (28 tablas) |
| `20261215_payment_idempotency` | `prisma/migrations/20261215_payment_idempotency/migration.sql` | Unique partial index para un solo pago APPROVED por orden |

**Convención:** Las migraciones se crean en `prisma/migrations/YYYYMMDD_descripcion/migration.sql`.
Usar `prisma migrate resolve --applied` para migraciones manuales, `prisma migrate deploy` para las generadas.

---

## Rollback

```bash
ssh root@31.97.167.30
cd /opt/baryresto

# 1. Identificar commit anterior
git log --oneline -5

# 2. Volver al commit anterior
git checkout <commit_anterior>

# 3. Rebuild
docker compose up -d --build

# 4. Si la migración falló, restaurar BD
bash scripts/restore.sh backups/baryresto_ULTIMO_BACKUP.sql.gz
docker compose restart
```

> **Nota:** El unique partial index `Payment_orderId_approved_unique` es seguro de mantener
> incluso en un rollback — no rompe la aplicación anterior. No es necesario eliminarlo.

---

## Rotación de credenciales (post Fase 1)

### 1. Password PostgreSQL

```bash
docker exec -it baryresto-db-1 psql -U baryresto
ALTER USER baryresto WITH PASSWORD 'NUEVA_PASSWORD_SEGURA';
\q

# Actualizar .env en /opt/baryresto
# DATABASE_URL=postgresql://baryresto:NUEVA_PASSWORD_SEGURA@db:5432/baryresto

docker compose restart
```

### 2. Password super admin

```bash
docker exec -it baryresto-app-1 node -e "
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const hash = await bcrypt.hash('NUEVA_PASSWORD', 10);
  await prisma.user.update({
    where: { email: 'admin@baryresto.app' },
    data: { passwordHash: hash }
  });
  console.log('Password actualizado');
  await prisma.\$disconnect();
})();
"
```

### 3. AUTH_SECRET

```bash
openssl rand -base64 32
# Actualizar en .env del VPS: AUTH_SECRET=nuevo_secret
# Esto invalida todas las sesiones JWT activas
docker compose restart
```

---

## Configuración de seguridad nginx

Archivo: `/etc/nginx/sites-available/baryresto`

### Rate limiting recomendado en nginx

Agregar al bloque `http` de `/etc/nginx/nginx.conf`:

```nginx
# Rate limit zones
limit_req_zone $binary_remote_addr zone=login:10m rate=10r/m;
limit_req_zone $binary_remote_addr zone=register:10m rate=5r/m;
limit_req_zone $binary_remote_addr zone=api:10m rate=30r/s;
```

Agregar dentro de cada `server` block de baryresto:

```nginx
# Login rate limit
location /api/auth {
    limit_req zone=login burst=5 nodelay;
    proxy_pass http://127.0.0.1:3004;
    # headers estándar...
}

# Registration rate limit
location /registro {
    limit_req zone=register burst=3 nodelay;
    proxy_pass http://127.0.0.1:3004;
}

# API general
location /api/ {
    limit_req zone=api burst=10 nodelay;
    proxy_pass http://127.0.0.1:3004;
}
```

### Headers de IP confiables

**IMPORTANTE:** nginx DEBE pasar `X-Real-IP` desde la conexión directa del cliente.
Con Cloudflare, el IP real viene en `CF-Connecting-IP`:

```nginx
# En cada server block
set_real_ip_from 173.245.48.0/20;
set_real_ip_from 103.21.244.0/22;
set_real_ip_from 103.22.200.0/22;
set_real_ip_from 103.31.4.0/22;
set_real_ip_from 141.101.64.0/18;
set_real_ip_from 108.162.192.0/18;
set_real_ip_from 190.93.240.0/20;
set_real_ip_from 188.114.96.0/20;
set_real_ip_from 197.234.240.0/22;
set_real_ip_from 198.41.128.0/17;
set_real_ip_from 162.158.0.0/15;
set_real_ip_from 104.16.0.0/13;
set_real_ip_from 104.24.0.0/14;
set_real_ip_from 172.64.0.0/13;
set_real_ip_from 131.0.72.0/22;
real_ip_header CF-Connecting-IP;
```

### Cloudflare WAF (recomendado)

En Cloudflare Dashboard → Security → WAF:
1. Habilitar "Bot Fight Mode"
2. Crear regla: bloquear requests a `/api/auth` si threat score > 30
3. Rate limiting rule: `/api/auth/*` → max 10 req/min por IP

---

## Restricción de PostgreSQL

En producción, PostgreSQL solo debe escuchar en la red Docker:

```yaml
# docker-compose.yml - quitar port mapping del servicio db
# Antes:
#   ports:
#     - "5432:5432"
# Después: sin ports (solo accesible desde containers en la misma network)
```

---

## nginx (referencia)

Archivo: `/etc/nginx/sites-available/baryresto`

Contiene 3 server blocks:
1. `baryresto.qngine.com.ar` → proxy_pass localhost:3004
2. `baryresto-admin.qngine.com.ar` → proxy_pass localhost:3004
3. `platform-baryresto.qngine.com.ar` → proxy_pass localhost:3004

La diferenciación de rutas la hace el middleware de Next.js por host header.
