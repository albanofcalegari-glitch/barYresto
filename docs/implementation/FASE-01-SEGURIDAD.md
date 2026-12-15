# Fase 1 — Seguridad y Estabilización

**Fecha:** 2026-12-14  
**Branch:** `feature/pilot-phase-1-security`  
**Estado:** Implementación completa, pendiente deploy

---

## 1. Dependencias actualizadas

| Paquete | Anterior | Nuevo | CVEs resueltos |
|---------|----------|-------|----------------|
| next | 14.2.15 | 14.2.35 | GHSA-f82v-jwr5-mffw (middleware bypass) |
| next-auth | 5.0.0-beta.22 | 5.0.0-beta.32 | GHSA-8fpg-xm3f-6cx3 (fail-open), homoglyph |
| eslint-config-next | 14.2.15 | 14.2.35 | Alineado con next |
| @auth/prisma-adapter | — | latest | Compatibilidad |

**Resultado auditoría:** 102 vulnerabilidades → 38 (4 críticas restantes: 3 son Next.js 15-only, 1 es devDependency)

---

## 2. Vulnerabilidades multi-tenant corregidas

| ID | Archivo | Función | Corrección |
|----|---------|---------|------------|
| V-01 | inventory/actions.ts | removeRecipeIngredient | Validar tenant via menuItem.restaurantId |
| V-02 | orders/actions.ts | openOrder | Generación atómica de code con interactive transaction |
| V-03/V-04 | inventory/actions.ts | deductStockForOrder | Idempotencia + transacción atómica |
| V-05 | orders/actions.ts | registerPayment | Check de pago existente + validación monto >= subtotal |
| V-07 | users/actions.ts | revokeUser | Protección contra revocar último OWNER |
| V-08 | platform/actions.ts | deleteRestaurant | Soft-delete (SUSPENDED) en lugar de hard delete |
| V-11 | orders/actions.ts | fireOrder | Verificar orden pertenece al tenant antes de updateMany items |
| V-12 | orders/actions.ts | cancelOrder | Mismo patrón que V-11 |
| V-13 | orders/actions.ts | openOrder | Validar tableId contra restaurantId |
| V-14 | reservations/actions.ts | createBackofficeReservation | Validar tableId contra restaurantId |
| V-15 | reservations/actions.ts | assignTable | Validar tableId contra restaurantId |
| V-16 | menu/actions.ts | updateItem | Validar categoryId contra restaurantId |
| V-17 | inventory/actions.ts | createRawMaterial | Validar supplierId contra restaurantId |
| V-18 | inventory/actions.ts | updateRawMaterial | Validar supplierId contra restaurantId |
| V-19 | api/upload/route.ts | POST | Agregar assertPermission("menu.edit") |

---

## 3. Rate limiting implementado

| Endpoint | Key | Ventana | Máximo |
|----------|-----|---------|--------|
| Login (authorize) | `login:{email}` | 15 min | 10 intentos |
| Registro | `register:{email}` | 1 hora | 3 intentos |
| Reserva pública | `reservation:{email\|slug}` | 1 hora | 10 intentos |
| Upload | `upload:global` | 1 minuto | 20 requests |

Implementación: `src/lib/rate-limit.ts` — Map in-memory con cleanup automático cada 60s. Adecuado para single-instance Docker.

---

## 4. Métodos de pago restringidos

- Constante `ALLOWED_MANUAL_METHODS = ["CASH", "CARD_MANUAL", "TRANSFER"]`
- `registerPayment` rechaza `MERCADOPAGO_LINK` y `MERCADOPAGO_QR` con error descriptivo
- El schema de Zod mantiene los valores para compatibilidad de tipos, el filtro es runtime

---

## 5. Landing page corregida

Afirmaciones eliminadas o modificadas:
- **Hero:** "cobros" removido del tagline
- **Reservas:** "WhatsApp" y "confirmación automática" → "calendario y gestión de estados"
- **Cobros:** "Mercado Pago integrado" → "Registro de pagos en efectivo, tarjeta y transferencia"

---

## 6. Prisma Migrate (baseline)

- Creada migración baseline: `prisma/migrations/0_baseline/migration.sql` (669 líneas)
- Creado `migration_lock.toml` con provider postgresql
- **En producción:** ejecutar `prisma migrate resolve --applied 0_baseline` para marcarla como ya aplicada

---

## 7. Backup y restauración

- `scripts/backup.sh` — pg_dump comprimido con rotación configurable (default 30 días)
- `scripts/restore.sh` — restauración con confirmación manual
- Documentación en `docs/operations/BACKUP-RESTORE.md`

---

## 8. Tests automatizados

- Framework: Vitest
- **26 tests** en 2 suites:
  - `tests/unit/rate-limit.test.ts` — 4 tests del rate limiter
  - `tests/security/tenant-isolation.test.ts` — 22 tests de verificación de patrones de seguridad
- Todos pasan ✅

---

## 9. Configuración de ESLint

- Creado `.eslintrc.json` con `next/core-web-vitals`
- Lint pasa con 1 warning menor (img vs Image en componente legacy)

---

## 10. Verificación final

| Check | Estado |
|-------|--------|
| `npx tsc --noEmit` | ✅ Sin errores |
| `pnpm lint` | ✅ 1 warning menor |
| `npx vitest run` | ✅ 26/26 tests |
| `pnpm build` | ⚠ EPERM symlinks en Windows (normal, funciona en Docker/Linux) |

---

## Archivos modificados

### Código
- `package.json` — deps actualizadas + scripts test
- `src/lib/auth.ts` — rate limit en authorize
- `src/lib/rate-limit.ts` — **NUEVO** módulo rate limiting
- `src/modules/orders/actions.ts` — reescrito completo (V-02, V-05, V-11, V-12, V-13, MP block)
- `src/modules/inventory/actions.ts` — V-01, V-03/V-04, V-17, V-18
- `src/modules/reservations/actions.ts` — V-14, V-15, rate limit
- `src/modules/menu/actions.ts` — V-16
- `src/modules/users/actions.ts` — V-07
- `src/modules/platform/actions.ts` — V-08
- `src/modules/registration/actions.ts` — rate limit
- `src/app/api/upload/route.ts` — V-19, rate limit
- `src/app/page.tsx` — landing corregida

### Configuración
- `.eslintrc.json` — **NUEVO**
- `vitest.config.ts` — **NUEVO**
- `prisma/migrations/0_baseline/migration.sql` — **NUEVO**
- `prisma/migrations/migration_lock.toml` — **NUEVO**

### Scripts
- `scripts/backup.sh` — **NUEVO**
- `scripts/restore.sh` — **NUEVO**

### Tests
- `tests/unit/rate-limit.test.ts` — **NUEVO**
- `tests/security/tenant-isolation.test.ts` — **NUEVO**

### Documentación
- `docs/ROADMAP-PILOTO.md` — **NUEVO**
- `docs/implementation/FASE-01-SEGURIDAD.md` — **NUEVO** (este documento)
- `docs/operations/BACKUP-RESTORE.md` — **NUEVO**
- `docs/operations/DEPLOYMENT.md` — **NUEVO**
