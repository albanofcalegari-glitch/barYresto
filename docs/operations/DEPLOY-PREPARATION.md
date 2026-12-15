# barYResto — Informe de Preparación para Despliegue Fase 1

**Fecha:** 2026-12-15  
**Branch:** `feature/pilot-phase-1-security` (3 commits sobre main)  
**Último commit aprobado:** `3d13662`

---

## 1. Estado actual de producción

| Aspecto | Estado |
|---------|--------|
| VPS | 31.97.167.30, Ubuntu, 8GB RAM, 48GB disco libre |
| Container app | `baryresto-app-1` — Up 8+ semanas, puerto 3004:3000 |
| Container DB | `baryresto-db-1` — PostgreSQL 16-alpine, healthy |
| Nginx | Activo, 3 server blocks, SSL Cloudflare |
| Código VPS | `main@a15addc`, sincronizado con GitHub |
| Restaurantes | 2 (La Parrilla del Bary ACTIVE, Burzaco.pe TRIAL) |
| Usuarios | 3 (super admin, owner demo, usuario real) |
| Datos operativos | 19 items menú, 7 categorías, 8 mesas, 3 proveedores |
| Órdenes/Pagos/Reservas | 0 (sin operaciones registradas) |
| `_prisma_migrations` | No existe (DB creada con `db push`) |
| Otros contenedores | caloria-app/db, qngine-brain — no afectados |

---

## 2. Resultado del build definitivo

**Imagen:** `baryresto-phase1-test:latest` — **735MB**  
**Base:** `node:22-alpine` (node v22.24.0, pulleada exitosamente en VPS)  
**Next.js:** 15.5.29  
**Prisma:** 5.22.0  
**Build:** Exitoso en VPS (aislado en `/tmp/`, sin tocar producción)  
**Startup:** Ready in 1092ms  

**Smoke test aislado en VPS (container independiente + DB temporal):**

| Test | Resultado |
|------|-----------|
| Landing redirect (follow) | PASS (200) |
| Login page | PASS (200) |
| Registro page | PASS (200) |
| Admin sin auth → redirect | PASS (307) |
| Platform sin auth → redirect | PASS (307) |
| Assets estáticos (CSS/JS) | PASS (200) |
| Node.js version | v22.24.0 |

**Warnings de build (informativos, no errores):**
- `SecretsUsedInArgOrEnv`: sobre dummy env vars de build-time (placeholders, no secretos reales)

**Validaciones previas al build (local):**
- TypeScript: 0 errores (`npx tsc --noEmit`)
- ESLint: 1 warning menor (tag `<img>` en componente público)
- Tests: 61/61 PASS (3 corridas consecutivas, re-runnable)
- Smoke test Docker local: 14/14 PASS + 6 verificaciones extendidas

---

## 3. Estado del backup y restauración

| Paso | Resultado |
|------|-----------|
| Backup generado | `baryresto_pre_phase1_20261215_134107.sql.gz` (14KB) |
| Ubicación | `/opt/baryresto/backups/` |
| Permisos | `600` (solo root) |
| Contenido | 2219 líneas SQL, header PostgreSQL válido |
| Restauración en DB aislada | Exitosa (container temporal `baryresto-verify-db`) |
| Datos restaurados | 2 restaurantes, 3 usuarios, 19 items, 8 mesas, 3 proveedores |
| Comparación schemas | IDÉNTICOS (prod vs restaurada) |
| Container de verificación | Eliminado después de la prueba |

**Pendiente:** Copiar backup fuera del VPS antes del deploy.

---

## 4. Resultado de simulación de migraciones

Sobre la base restaurada (aislada):

| Paso | Resultado |
|------|-----------|
| Crear tabla `_prisma_migrations` | OK |
| Marcar `0_baseline` como aplicada | OK |
| Aplicar `20261215_payment_idempotency` | OK — índice creado |
| Verificar índice `Payment_orderId_approved_unique` | Presente |
| Verificar datos existentes | Todos preservados |
| Drift de schema | Ninguno (schemas idénticos pre/post) |
| Datos incompatibles | Ninguno (0 pagos, el índice no conflictúa) |

---

## 5. Vulnerabilidades residuales

### `pnpm audit --prod`

| Severidad | Paquete | Advisory | Aplicabilidad |
|-----------|---------|----------|---------------|
| **high** | zod `<4.6.6` | GHSA-mrhx-c7xc-m3w5 (DoS por colecciones) | **No explotable** — schemas de validación son fijos en server actions, no controlados por el atacante |

**Versión instalada:** Zod 3.25.76  
**Versión parcheada:** Zod 4.6.6+  
**Migración posible:** No sin reescribir todas las validaciones (Zod 4.x es una reescritura completa con API incompatible)  
**Decisión:** Aceptar riesgo. Los schemas de Zod se definen server-side con campos fijos. Un atacante no puede inyectar colecciones arbitrarias.

### `pnpm audit` (dev + prod)

10 vulnerabilidades adicionales — todas en dependencias transitivas de **eslint** (dev-only):
- cross-spawn (high)
- brace-expansion (high)  
- js-yaml (moderate)
- browserslist → caniuse-lite (moderate)

**No afectan producción** — eslint no se incluye en el Docker image.

---

## 6. Riesgos residuales

| Riesgo | Severidad | Mitigación |
|--------|-----------|------------|
| Zod DoS (teórico) | Baja | Schemas fijos server-side, no explotable |
| Rate limit in-memory (se pierde en restart) | Baja | Suficiente para escala actual; nginx rate limit como segunda capa |
| JWT stateless (cambio de rol sin re-login) | Media | Verificación de membresía en DB por request |
| PostgreSQL host en 0.0.0.0:5432 | Media | Es el PostgreSQL del HOST (no baryresto); baryresto-db NO expone puertos |
| Cloudinary no configurado | Baja | Upload de imágenes deshabilitado en producción |
| Emails no integrados | Baja | No hay flujos que dependan de email aún |

---

## 7. Procedimiento de despliegue

### Pre-requisitos
- [ ] Backup externo descargado (`scp root@31.97.167.30:/opt/baryresto/backups/*.sql.gz .`)
- [ ] Build de imagen verificado en VPS
- [ ] Credenciales nuevas preparadas (ver sección 8)

### Secuencia (tiempo estimado: 10-15 minutos)

```
PASO 1: Push y merge (local)
─────────────────────────────
git push origin feature/pilot-phase-1-security
git checkout main
git merge feature/pilot-phase-1-security
git push origin main

PASO 2: Backup preventivo (VPS)
───────────────────────────────
ssh root@31.97.167.30
cd /opt/baryresto
bash scripts/backup.sh
ls -la backups/   # verificar

PASO 3: Pull código (VPS)
─────────────────────────
git pull origin main

PASO 4: Migraciones (VPS)
─────────────────────────
# Marcar baseline como aplicada (primera vez)
docker exec baryresto-app-1 npx prisma migrate resolve --applied 0_baseline

# NOTA: La migración incremental se aplicará con migrate deploy
# después del rebuild, cuando el nuevo código esté en el container.

PASO 5: Rebuild container (VPS)
───────────────────────────────
docker compose up -d --build
# Esperar ~3-5 min al build

PASO 6: Aplicar migración incremental (VPS)
────────────────────────────────────────────
docker exec baryresto-app-1 npx prisma migrate deploy
# Esto aplica 20261215_payment_idempotency

PASO 7: Verificar arranque (VPS)
────────────────────────────────
docker logs baryresto-app-1 --tail 30
# Debe mostrar "Ready in Xs" sin errores

PASO 8: Health checks locales (VPS)
────────────────────────────────────
curl -s -o /dev/null -w "%{http_code}" http://localhost:3004/login
# Debe devolver 200

PASO 9: Health checks dominios (VPS)
─────────────────────────────────────
curl -s -o /dev/null -w "%{http_code}" https://baryresto-admin.qngine.com.ar/login
curl -s -o /dev/null -w "%{http_code}" https://baryresto.qngine.com.ar/parrilla-bary
curl -s -o /dev/null -w "%{http_code}" https://platform-baryresto.qngine.com.ar/login
# Todos deben devolver 200

PASO 10: Rotación de credenciales (VPS)
───────────────────────────────────────
Ver sección 8 (requiere autorización específica).

PASO 11: Configurar backup automático (VPS)
────────────────────────────────────────────
crontab -e
# Agregar:
# 0 3 * * * /opt/baryresto/scripts/backup.sh >> /var/log/baryresto-backup.log 2>&1

PASO 12: Verificar backup automático (VPS)
──────────────────────────────────────────
bash scripts/backup.sh   # ejecutar manual
ls -la backups/           # verificar archivo nuevo
```

---

## 8. Plan de rotación de credenciales

**NO EJECUTAR hasta recibir autorización.**

### 8.1 Password PostgreSQL

```bash
# 1. Generar password segura
openssl rand -base64 24
# Ejemplo resultado: xK9mR2vL7pQ4nH8jW3cF6tA1

# 2. Cambiar en PostgreSQL
docker exec -it baryresto-db-1 psql -U baryresto -c "ALTER USER baryresto WITH PASSWORD '<NUEVO_PASSWORD>';"

# 3. Actualizar DATABASE_URL en .env.production
# DATABASE_URL=postgresql://baryresto:<NUEVO_PASSWORD>@db:5432/baryresto

# 4. Reiniciar app (no DB)
docker compose restart app
```

### 8.2 AUTH_SECRET (invalida todas las sesiones)

```bash
# 1. Generar nuevo secreto
openssl rand -base64 32

# 2. Actualizar en .env.production
# AUTH_SECRET=<NUEVO_SECRET>

# 3. Reiniciar app
docker compose restart app
# EFECTO: Todos los usuarios deberán re-loguearse
```

### 8.3 Password super admin (admin@baryresto.app)

```bash
# 1. Dentro del container app
docker exec -it baryresto-app-1 node -e "
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  const hash = await bcrypt.hash('<NUEVO_PASSWORD>', 10);
  await prisma.user.update({
    where: { email: 'admin@baryresto.app' },
    data: { passwordHash: hash }
  });
  console.log('Password actualizado');
  await prisma.\$disconnect();
})();
"
```

### 8.4 Password owner demo (owner@parrilla-bary.test)

Mismo procedimiento que 8.3, cambiando el email a `owner@parrilla-bary.test`.

### Orden recomendado

1. Rotar AUTH_SECRET (invalida sesiones)
2. Rotar passwords de usuarios (admin + owner)
3. Rotar password PostgreSQL
4. Reiniciar app una sola vez al final
5. Verificar login de cada usuario

### Preservación de acceso

- **Bruno Streppone** (burzaca.pe@gmail.com): usuario real, su password NO se toca.
- El cambio de AUTH_SECRET le pedirá re-loguearse, pero su password sigue vigente.
- Los otros 2 usuarios tienen passwords del seed (admin123, owner123) que deben rotarse.

---

## 9. Procedimiento de rollback

### Escenario A: La app no arranca después del rebuild

```bash
# Volver al commit anterior
cd /opt/baryresto
git checkout a15addc     # commit actual en prod
docker compose up -d --build
# La migración (índice) es compatible con el código anterior
```

### Escenario B: La migración falla

```bash
# El índice Payment_orderId_approved_unique es seguro de mantener
# Si falla por datos duplicados (no debería, hay 0 pagos):
docker exec baryresto-db-1 psql -U baryresto baryresto \
  -c "DROP INDEX IF EXISTS \"Payment_orderId_approved_unique\";"
# Luego rollback al código anterior (Escenario A)
```

### Escenario C: Problemas críticos después del deploy

```bash
# 1. Restaurar backup (ADVERTENCIA: descarta todo lo posterior)
bash scripts/restore.sh backups/baryresto_pre_phase1_<TIMESTAMP>.sql.gz
# 2. Volver al código anterior
git checkout a15addc
docker compose up -d --build
```

**IMPORTANTE:** Una restauración de backup descarta TODAS las operaciones realizadas después del despliegue. Si hay actividad legítima posterior, se pierden datos. Evaluar antes de restaurar.

---

## 10. Checklist pruebas post-deploy

### Acceso y autenticación
- [ ] Landing comercial (`baryresto.qngine.com.ar`) carga correctamente
- [ ] Login admin (`baryresto-admin.qngine.com.ar/login`) funciona
- [ ] Login plataforma (`platform-baryresto.qngine.com.ar/login`) funciona
- [ ] CSS y JavaScript cargan sin errores en consola

### Sitio público
- [ ] Sitio de La Parrilla del Bary (`/parrilla-bary`) carga
- [ ] Carta digital (`/parrilla-bary/menu`) muestra items
- [ ] Reservas (`/parrilla-bary/reservar`) muestra formulario
- [ ] Cancelar (`/parrilla-bary/cancelar`) carga

### Panel administrativo (autenticado como owner)
- [ ] Dashboard con métricas
- [ ] Reservas — listado y creación de prueba
- [ ] Salón — mesas visibles
- [ ] Órdenes — listado (vacío esperado)
- [ ] Inventario — materias primas y recetas
- [ ] Reportes — cargan sin error
- [ ] Menú — categorías e items

### Seguridad
- [ ] Acceso admin sin auth redirige a login (307)
- [ ] Acceso platform sin auth redirige a login (307)
- [ ] MP deshabilitado (no aparecen métodos de pago MP)
- [ ] Aislamiento: datos de Parrilla del Bary NO visibles desde Burzaco.pe

### Infraestructura
- [ ] Archivos estáticos (`/_next/static/`) cargan con 200
- [ ] Container healthy (`docker ps`)
- [ ] Logs sin errores críticos (`docker logs baryresto-app-1 --tail 50`)
- [ ] Backup manual exitoso (`bash scripts/backup.sh`)
- [ ] Backup automático configurado (crontab)

### Notas para las pruebas de escritura
Las pruebas que impliquen crear reservas, órdenes u otros registros deben hacerse con datos de prueba claramente identificables y eliminarse después, o realizarse sobre el restaurante Burzaco.pe (TRIAL), no sobre La Parrilla del Bary si tiene operaciones reales.

---

## 11. Credenciales y configuraciones requeridas

Para ejecutar el despliegue necesitamos:

| Item | Estado | Acción |
|------|--------|--------|
| Acceso SSH al VPS | Disponible | — |
| Acceso root | Disponible | — |
| Nuevo password PostgreSQL | **Por definir** | Generar con `openssl rand -base64 24` |
| Nuevo AUTH_SECRET | **Por definir** | Generar con `openssl rand -base64 32` |
| Nuevo password super admin | **Por definir** | Elegir o generar |
| Nuevo password owner demo | **Por definir** | Elegir o generar |
| Backup externo descargado | **Pendiente** | `scp` antes de deploy |

---

## 12. Tiempo estimado de indisponibilidad

| Fase | Duración | Servicio |
|------|----------|----------|
| Pull código | ~5s | Sin impacto |
| Docker rebuild | 3-5 min | **Servicio caído** |
| Migración | ~2s | Sin impacto adicional |
| Health checks | ~30s | Sin impacto |
| Rotación credenciales | ~1 min | Restart ~10s |
| **Total indisponibilidad** | **~4-6 minutos** | Durante rebuild |

**Horario recomendado:** Fuera de horario pico (madrugada o mañana temprano).

---

## 13. Veredicto

**GO**

Condiciones cumplidas:
- [x] Build Docker con node:22-alpine exitoso en VPS (735MB, v22.24.0)
- [x] Smoke test aislado en VPS: 6/6 PASS (landing, login, registro, auth redirect, assets)
- [x] Next.js 15.5.29 arranca en <1.1s
- [x] Código verificado (61 tests, 14/14 smoke test local, TypeScript limpio)
- [x] Backup restaurable verificado (restore + comparación de datos)
- [x] Migraciones simuladas exitosamente sobre datos reales
- [x] 0 vulnerabilidades críticas en producción (Zod aceptada)
- [x] Rollback documentado y practicable
- [x] Datos existentes preservados (0 órdenes/pagos = riesgo mínimo)

Pendiente para ejecutar:
- [ ] Descarga de backup externo (`scp root@31.97.167.30:/opt/baryresto/backups/*.sql.gz .`)
- [ ] Autorización del propietario

**Tiempo de indisponibilidad estimado: 4-6 minutos**
