# 11 — Estado del Entorno de Producción

**Fecha de inspección:** 2026-12-14
**Método:** Inspección SSH de solo lectura al VPS 31.97.167.30

---

## Verificación de infraestructura

### Ubicación del proyecto
- **Ruta:** `/opt/baryresto/`
- **Repo:** https://github.com/albanofcalegari-glitch/barYresto.git

### Commit desplegado vs local vs GitHub
| Entorno | Commit | Fecha | Match? |
|---|---|---|---|
| Producción (VPS) | `a15addc` | 2026-05-18 | ✅ |
| Local (desktop) | `a15addc` | 2026-05-18 | ✅ |
| GitHub (origin) | `a15addc` | 2026-05-18 | ✅ |

**Resultado:** Los tres entornos están sincronizados en el mismo commit.

**Archivos sin commitear en VPS:** `.env.production`, `.pnpm-store/` (ambos esperados)

### Contenedores Docker

| Container | Imagen | Estado | Uptime | Puertos |
|---|---|---|---|---|
| baryresto-app-1 | baryresto-app | Up | 8+ semanas | 0.0.0.0:3004→3000 |
| baryresto-db-1 | postgres:16-alpine | Up (healthy) | 8+ semanas | interno 5432 |

**Otros containers en el VPS:** caloria-app, caloria-db, qngine-brain (no interfieren)

### PostgreSQL

| Aspecto | Estado |
|---|---|
| Accesibilidad | ✅ Accepting connections |
| Tablas | 28 tablas creadas correctamente |
| Health check | ✅ Docker healthcheck passing |

### Datos en producción

| Entidad | Cantidad |
|---|---|
| Restaurantes | 2 (La Parrilla del Bary + Burzaco.pe) |
| Usuarios | 3 (super admin + 2 owners) |
| Items de menú | 19 |
| Zonas | 2 |
| Mesas | 8 |
| Reservas | 0 |
| Órdenes | 0 |
| Clientes | 0 |

**Nota:** Existe un segundo restaurante "Burzaco.pe" (slug: burzaco-pe, moneda PEN, status TRIAL) creado por un usuario externo (burzaca.pe@gmail.com). Esto confirma que el self-registration funciona en producción.

### Puertos y servicios

| Puerto | Servicio | Acceso |
|---|---|---|
| 80 | nginx (HTTP) | Público |
| 443 | nginx (HTTPS) | Público |
| 3004 | baryresto-app (Docker) | Solo localhost (via nginx) |
| 5432 | PostgreSQL (host, NO containerizado también) | ⚠️ Escuchando en 0.0.0.0 |
| 8000 | gunicorn (trading-assist) | Solo localhost |
| 8001 | python3 | Solo localhost |
| 8002 | qngine-brain | Solo localhost |

**⚠️ RIESGO:** PostgreSQL en el host (no el container) escucha en 0.0.0.0:5432. Verificar que no sea accesible desde internet.

### Configuración nginx

| Aspecto | Estado |
|---|---|
| Config file | `/etc/nginx/sites-enabled/baryresto` |
| Test de sintaxis | ✅ OK |
| Server blocks | 3 (público + admin + platform) — ✅ COMPLETO |
| Proxy a | `127.0.0.1:3004` |
| SSL | Certificados en `/etc/nginx/ssl/baryresto.crt` (autogestionados, NO Let's Encrypt para baryresto) |
| Client max body | 10MB en admin |

**Nota:** La configuración nginx en producción tiene los 3 server blocks (incluido platform), mientras que el archivo en el repo local (`deploy/nginx-baryresto.conf`) solo tiene 2. Producción es correcta.

### Certificados SSL

| Aspecto | Estado |
|---|---|
| Tipo | Certificados propios en `/etc/nginx/ssl/` |
| Let's Encrypt | No para baryresto (sí para otros proyectos) |
| Cloudflare | Proxied (SSL termination en Cloudflare) |

**Configuración real:** Cloudflare → nginx (con cert local) → app. Funciona correctamente.

### Accesibilidad de dominios

| Dominio | HTTP Status | Título | Estado |
|---|---|---|---|
| baryresto.qngine.com.ar | 200 | baryresto | ✅ Landing visible |
| baryresto.qngine.com.ar/parrilla-bary | 200 | La Parrilla del Bary | ✅ Sitio público OK |
| baryresto.qngine.com.ar/parrilla-bary/menu | 200 | Carta | ✅ Menú OK |
| baryresto-admin.qngine.com.ar/login | 200 | Ingresar | ✅ Login form OK |
| platform-baryresto.qngine.com.ar/login | 200 | Ingresar | ✅ Login form OK |

### Variables de entorno

| Variable | ¿Configurada? |
|---|---|
| DATABASE_URL | ✅ Si |
| AUTH_SECRET | ✅ Si |
| AUTH_URL | ✅ Si |
| AUTH_TRUST_HOST | ✅ Si |
| APP_BASE_URL | ✅ Si |
| ADMIN_HOST / ADMIN_URL | ✅ Si |
| PLATFORM_HOST / PLATFORM_URL | ✅ Si |
| CLOUDINARY_* | ❌ No |
| RESEND_API_KEY | ❌ No |
| MP_* | ❌ No |
| FEATURE_MP_ENABLED | ❌ No (default false) |
| FEATURE_WA_CLOUD_API | ❌ No (default false) |
| SENTRY_DSN | ❌ No |
| RECAPTCHA_* | ❌ No |
| WA_* | ❌ No |

**Resultado:** Solo las variables core están configuradas. Ninguna integración opcional está activa.

### Recursos del servidor

| Recurso | Valor | Estado |
|---|---|---|
| Disco total | 96 GB | — |
| Disco usado | 49 GB (51%) | ✅ Aceptable |
| Disco libre | 48 GB | ✅ Suficiente |
| RAM total | 7.9 GB | — |
| RAM usada | 2.8 GB (35%) | ✅ Aceptable |
| RAM libre + cache | 5.2 GB | ✅ Holgada |
| Swap | 0 MB | ⚠️ Sin swap configurado |

### Volúmenes Docker

| Volumen | Driver | Estado |
|---|---|---|
| baryresto_pgdata | local | ✅ Montado y activo |

**Persistencia:** Los datos de PostgreSQL sobreviven reinicio del container gracias al volumen. Sin embargo, si se pierde el disco del VPS, se pierde todo.

### Backups

| Aspecto | Estado |
|---|---|
| Directorio de backups | ❌ No existe (`/opt/baryresto/backups/` no encontrado) |
| Cron de backup | ❌ No configurado (ningún cron para baryresto) |
| Backup automático | ❌ **NO HAY BACKUPS** |
| Evidencia de restauraciones | ❌ Nunca se hizo |
| Backup del hosting/VPS | No verificable desde SSH |

**⚠️ CRITICO:** No hay ningún mecanismo de backup configurado. Si el disco falla o se corrompe la BD, se pierde toda la información de los restaurantes.

### Migraciones Prisma

| Aspecto | Estado |
|---|---|
| Directorio migrations | ❌ No existe |
| Método usado | `prisma db push` |
| Riesgo | ALTO — `db push` puede eliminar columnas/tablas al sincronizar cambios de schema |

### Logs de aplicación

Los logs del container muestran actividad normal de Next.js. No se observaron errores críticos en las últimas 20 líneas (el container lleva 8+ semanas corriendo sin reinicio).

---

## Diferencias entre entornos

### Repo local vs VPS

| Aspecto | Local | VPS | Diferencia |
|---|---|---|---|
| Commit | a15addc | a15addc | ✅ Iguales |
| Archivos nuevos | docs/audit/* (creados hoy) | — | Solo auditoría |
| nginx config | 2 server blocks | 3 server blocks | ⚠️ VPS tiene el config correcto |
| .env.production | No existe | Existe | Esperado |

### Hallazgo: nginx config desincronizado
El archivo `deploy/nginx-baryresto.conf` en el repo **no tiene** el server block de platform-baryresto. En producción **sí** está. Esto significa que si se redeploya desde el repo, se perdería el acceso a platform.

**Acción recomendada:** Actualizar el archivo en el repo para que coincida con producción.

---

## Resumen ejecutivo del estado de producción

| Aspecto | Estado | Veredicto |
|---|---|---|
| Código desplegado | ✅ Sincronizado | OK |
| Containers | ✅ Running 8+ semanas | OK |
| BD | ✅ Healthy, 28 tablas | OK |
| Dominios | ✅ 3/3 accesibles | OK |
| nginx | ✅ Config completa | OK |
| SSL | ✅ Via Cloudflare | OK |
| Env vars core | ✅ Todas configuradas | OK |
| Env vars opcionales | ❌ Ninguna | Funcionalidad limitada |
| Backups | ❌ No existen | **CRITICO** |
| Cloudinary | ❌ No configurado | Sin upload de imágenes |
| Monitoreo | ❌ No existe | Riesgo medio |
| Swap | ❌ No configurado | Riesgo bajo |
| PostgreSQL host expuesto | ⚠️ Verificar | Riesgo medio |
