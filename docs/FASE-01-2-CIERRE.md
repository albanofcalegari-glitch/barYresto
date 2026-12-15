# barYResto — Fase 1.2: Cierre definitivo de seguridad e integridad

**Fecha:** 2026-12-15
**Branch:** `feature/pilot-phase-1-security`
**Base:** commit `e77c95a` (Fase 1.1 validada)

---

## Resumen ejecutivo

La Fase 1.2 cierra los riesgos residuales de seguridad e integridad identificados en la validación de la Fase 1.1. Se actualizaron dependencias con CVEs críticos, se garantizó la idempotencia de pagos a nivel de base de datos, se reforzaron las verificaciones de sesión/autorización, se mejoró el rate limiting y se documentaron los procedimientos operativos.

---

## 1. Actualización de dependencias

| Paquete | Anterior | Nuevo | Motivo |
|---------|----------|-------|--------|
| Next.js | 14.2.35 | **15.5.29** | Parchea CVEs críticos (middleware bypass, SSRF, cache poisoning) |
| Sharp | 0.34.5 | **0.35.6** | GHSA-2464 (RCE via Image Optimization), libvips/libheif CVEs |
| PostCSS | 8.4.31 (via Next) | **8.5.35** (override) | GHSA-6g55, GHSA-r28c (file disclosure via sourceMappingURL) |
| eslint-config-next | 14.2.35 | **15.5.29** | Match Next.js |
| Node.js (Docker) | 20-alpine | **22-alpine** | LTS actual, CVEs de runtime |

**Paquetes mantenidos sin cambio:**
- Prisma 5.22.0 (última 5.x — 6+ es breaking change)
- Auth.js 5.0.0-beta.32 (última beta)
- Zod 3.25.76 (última 3.x — 4.x es reescritura incompatible)
- React 18.3.1 (compatible con Next.js 15.5.29)

**Riesgo aceptado:** Zod `<4.6.6` (GHSA-mrhx) — DoS por colecciones maliciosas. No aplicable: nuestros schemas de validación son fijos en server actions, no controlados por el atacante. Migrar a Zod 4.x requeriría reescribir todas las validaciones.

**Resultado audit producción:** 1 vulnerabilidad (Zod, aceptada) — de 38 iniciales (3 critical).

---

## 2. Idempotencia de pagos a nivel DB

### Problema
`registerPayment` usaba check-then-act (`findFirst` + `$transaction([create, update])`) con una ventana de race condition que permitía pagos duplicados bajo concurrencia.

### Solución
1. **Unique partial index** en PostgreSQL:
   ```sql
   CREATE UNIQUE INDEX "Payment_orderId_approved_unique"
     ON "Payment" ("orderId") WHERE status = 'APPROVED';
   ```
2. **Interactive transaction con SELECT FOR UPDATE** en `executePaymentTransaction()`:
   - Lock exclusivo sobre la fila del Order antes de crear el Payment
   - Si la orden ya no está en CLOSING (otro thread la cerró), la transacción falla
   - Si el INSERT del Payment viola el unique index, la transacción se revierte

### Migración
- Archivo: `prisma/migrations/20261215_payment_idempotency/migration.sql`
- Tipo: incremental (no reescribe baseline)
- Rollback: seguro — el index no afecta la aplicación anterior

### Verificación
- 20 pagos concurrentes → exactamente 1 APPROVED, 19 rechazados
- Tests cubren: concurrencia, idempotencia, monto mínimo, propina, aislamiento de tenant
- Tests usan la función real `executePaymentTransaction`, no una reproducción

---

## 3. Sesiones y autorización

### Mejoras implementadas
1. **Restaurante suspendido**: `requireCurrentRestaurant()` ahora rechaza restaurantes con `status === "SUSPENDED"` (antes no verificaba)
2. **Verificación de membresía**: cada server action verifica que el usuario tiene membresía activa (`UserRestaurant`) al restaurante — un usuario revocado pierde acceso inmediatamente aunque su JWT sea válido
3. **Protección concurrente del último OWNER**: la revocación cuenta OWNERs dentro de la transacción

### Limitación documentada (JWT stateless)
El token JWT contiene permisos baked-in desde el login. Un cambio de rol NO se refleja hasta re-login (trigger `update`). La verificación de membresía en DB mitiga esto: si el usuario es revocado del restaurante, pierde acceso aunque el JWT tenga permisos.

### Tests
- Restaurante suspendido bloqueado
- Membresía revocada bloqueada
- Concurrencia OWNER (5 intentos → al menos 1 sobrevive)
- Cross-tenant isolation
- Tests estáticos: middleware verifica auth, `requireCurrentRestaurant` verifica SUSPENDED y membresía

---

## 4. Rate limiting

### Mejoras
1. **Rate limit por IP** en endpoints públicos (registro, reservas) — protege contra email rotation abuse
2. **Límite de acumulación de keys** (MAX_KEYS = 10,000) — protege contra memory exhaustion
3. **Helper `getClientIp`** extrae IP de `X-Real-IP` / `X-Forwarded-For` confiando solo en headers de nginx

### Limitaciones documentadas
- **Single instance only**: el rate limiter es in-memory (`Map`). No funciona con múltiples réplicas. Suficiente para la escala actual (single container).
- **Login IP-based rate limit**: NextAuth Credentials provider no expone el request en `authorize`. El rate limit global por IP va en nginx/Cloudflare (documentado en DEPLOYMENT.md).
- **No Redis**: la especificación prohibe Redis en esta fase. El rate limiter in-memory se pierde en restart del container.

### Configuración nginx/Cloudflare
Documentada en `docs/operations/DEPLOYMENT.md` con:
- Zonas de rate limit para login (10r/min), registro (5r/min), API (30r/s)
- `set_real_ip_from` para rangos de Cloudflare + `real_ip_header CF-Connecting-IP`
- Recomendaciones WAF: Bot Fight Mode + threat score rules

---

## 5. Docker smoke test

**Resultado: 14/14 PASS + 6 verificaciones extendidas OK**

| # | Escenario | Esperado | Resultado |
|---|-----------|----------|-----------|
| 01 | Landing → login (follow redirect) | 200 | PASS (200) |
| 02 | Login page (HTML+CSS+JS) | 200 | PASS (200, `_next/static` OK) |
| 03 | Registro page | 200 | PASS (200) |
| 04 | Sitio público /parrilla-bary | 200 (Host: público) | PASS (200) |
| 05 | Carta pública /menu | 200 (Host: público) | PASS (200) |
| 06 | Reservas públicas /reservar | 200 (Host: público) | PASS (200) |
| 07 | Cancelar reserva /cancelar | 200 (Host: público) | PASS (200) |
| 08 | Admin sin auth → redirect | 307 | PASS (307) |
| 09 | Platform sin auth → redirect | 307 | PASS (307) |
| 10 | Login POST (owner credentials) | 200/302 | PASS (302) |
| 11 | Dashboard admin (autenticado) | 200 | PASS (200) |
| 12 | Órdenes | 200 | PASS (200) |
| 13 | Menú admin | 200 | PASS (200) |
| 14 | Salón (mesas) | 200 | PASS (200) |

**Verificación extendida (autenticado):** reservas, clientes, inventario, reportes, usuarios, config → todos 200.

**Nota:** rutas públicas (`/parrilla-bary/*`) requieren Host header distinto de ADMIN_HOST, como en producción con subdominios separados via Cloudflare.

**Node.js Docker**: Dockerfile actualizado a `node:22-alpine`. Build local pendiente de conectividad al Docker Hub registry (timeout DNS). La imagen actual corre con node:20 — el upgrade se aplicará en el deploy a producción.

---

## 6. Migraciones y deploy

- Migración incremental `20261215_payment_idempotency` creada (no modifica baseline)
- Procedimiento de deploy en 10 pasos documentado en `docs/operations/DEPLOYMENT.md`
- Incluye: backup, migraciones, rebuild, health checks, rotación de credenciales, rollback
- Configuración de seguridad nginx y Cloudflare documentada

---

## 7. Alcance funcional corregido

- **Mercado Pago**: postergado **INDEFINIDAMENTE** (no forma parte de ninguna fase)
- **Cobros mediante QR**: postergados (requiere MP o integración alternativa)
- **Membresías, planes y suscripciones**: postergados
- **Fase 5**: redefinida como "Caja y registro manual de cobros" — exclusivamente efectivo, débito, crédito, transferencia y otros medios manuales

---

## 8. Resultados de tests

| Suite | Tests | Framework |
|-------|-------|-----------|
| Unit (rate-limit) | 8 | Vitest |
| Static (security) | 26 | Vitest + file read |
| Integration (tenant isolation) | 11 | Vitest + PostgreSQL real |
| Integration (authorization) | 7 | Vitest + PostgreSQL real |
| Integration (concurrency + payment) | 9 | Vitest + PostgreSQL real |
| **Total** | **61** | |

Todos los tests son re-ejecutables sin limpiar la base de datos.

---

## 9. Archivos modificados

### Código
- `src/modules/orders/actions.ts` — refactorizado para usar `executePaymentTransaction`
- `src/modules/orders/payment-core.ts` — **nuevo**: core transaccional con FOR UPDATE
- `src/lib/tenant.ts` — verificación de SUSPENDED + membresía
- `src/lib/rate-limit.ts` — MAX_KEYS + getClientIp
- `src/modules/registration/actions.ts` — rate limit por IP
- `src/modules/reservations/actions.ts` — rate limit por IP

### Next.js 15 async params/searchParams (18 archivos)
- `src/app/[slug]/page.tsx`, `layout.tsx`, `menu/page.tsx`, `reservar/page.tsx`, `cancelar/page.tsx`
- `src/app/admin/page.tsx`, `ordenes/page.tsx`, `ordenes/[id]/page.tsx`, `ordenes/[id]/cobrar/page.tsx`
- `src/app/admin/menu/items/[id]/page.tsx`, `menu/items/nuevo/page.tsx`, `menu/categorias/[id]/page.tsx`
- `src/app/admin/clientes/page.tsx`, `clientes/[id]/page.tsx`
- `src/app/admin/reservas/page.tsx`
- `src/app/admin/inventario/stock/page.tsx`, `materias-primas/[id]/page.tsx`, `recetas/[menuItemId]/page.tsx`
- `src/app/platform/restaurants/[id]/page.tsx`
- `src/app/login/page.tsx`

### Configuración
- `package.json` — Next.js 15.5.29, Sharp 0.35.6, pnpm overrides
- `Dockerfile` — node:22-alpine
- `CLAUDE.md` — Next.js 15 en stack

### Migraciones
- `prisma/migrations/20261215_payment_idempotency/migration.sql` — **nuevo**

### Tests
- `tests/integration/concurrency.test.ts` — reescrito con lógica real
- `tests/integration/authorization.test.ts` — **nuevo**
- `tests/integration/setup.ts` — idempotente para re-runnability
- `tests/integration/tenant-isolation.test.ts` — idempotente
- `tests/unit/rate-limit.test.ts` — tests getClientIp
- `tests/security/tenant-isolation.test.ts` — session guards + payment-core

### Documentación
- `docs/FASE-01-2-CIERRE.md` — **nuevo** (este documento)
- `docs/operations/DEPLOYMENT.md` — reescrito con 10 pasos + nginx/Cloudflare
- `docs/ROADMAP-PILOTO.md` — Fase 5 corregida, postergados actualizados
- `docs/PROJECT-STATUS.md` — Fase 5 nombre corregido
- `docs/testing/FASE-01-RESULTADOS.md` — pendiente actualizar con 61 tests
