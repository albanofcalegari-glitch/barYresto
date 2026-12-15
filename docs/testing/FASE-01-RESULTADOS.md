# Fase 1 — Resultados de Testing

**Fecha:** 2026-12-15 (actualizado)  
**Framework:** Vitest 5.1.2  
**Comando:** `pnpm test`

---

## Resumen

| Suite | Tests | Pasados | Fallidos |
|-------|-------|---------|----------|
| unit/rate-limit.test.ts | 4 | 4 | 0 |
| security/tenant-isolation.test.ts | 22 | 22 | 0 |
| integration/tenant-isolation.test.ts | 11 | 11 | 0 |
| integration/concurrency.test.ts | 6 | 6 | 0 |
| **Total** | **43** | **43** | **0** |

**Duración:** ~11s

---

## Detalle por suite

### Rate Limiter — Unit (4 tests)

| Test | Resultado |
|------|-----------|
| Permite requests dentro del límite | ✅ |
| Bloquea requests que exceden el límite | ✅ |
| Incluye retryAfterMs en el error | ✅ |
| Ventanas separadas por key | ✅ |

### Tenant Isolation — Static Analysis (22 tests)

Verifican presencia de patrones de seguridad en código fuente.

| Test | Vuln | Resultado |
|------|------|-----------|
| openOrder valida tableId contra restaurante | V-13 | ✅ |
| openOrder usa transacción para código atómico | V-02 | ✅ |
| fireOrder valida orden pertenece al tenant | V-11 | ✅ |
| cancelOrder valida orden pertenece al tenant | V-12 | ✅ |
| registerPayment chequea idempotencia | V-05 | ✅ |
| registerPayment valida monto >= subtotal | — | ✅ |
| registerPayment bloquea métodos MP | — | ✅ |
| removeRecipeIngredient valida tenant via menuItem | V-01 | ✅ |
| createRawMaterial valida supplierId | V-17 | ✅ |
| updateRawMaterial valida supplierId | V-18 | ✅ |
| deductStockForOrder es idempotente | V-03/V-04 | ✅ |
| createBackofficeReservation valida tableId | V-14 | ✅ |
| assignTable valida tableId | V-15 | ✅ |
| updateItem valida categoryId | V-16 | ✅ |
| createItem también valida categoryId | — | ✅ |
| revokeUser previene revocar último OWNER | V-07 | ✅ |
| deleteRestaurant usa soft-delete | V-08 | ✅ |
| Upload chequea permiso menu.edit | V-19 | ✅ |
| Login tiene rate limiting | — | ✅ |
| Registration tiene rate limiting | — | ✅ |
| Reservas públicas tienen rate limiting | — | ✅ |
| Upload tiene rate limiting | — | ✅ |

### Tenant Isolation — Integration con PostgreSQL (11 tests)

Ejecutados contra PostgreSQL 16-alpine real (Docker, puerto 5499).  
Seed: 2 restaurantes con roles, permisos, mesas, menú, proveedores.

| Test | Vuln | Resultado |
|------|------|-----------|
| No puede borrar ingrediente de otro restaurante | V-01 | ✅ |
| No puede encontrar orden de otro restaurante | V-11/V-12 | ✅ |
| No puede asociar mesa de otro restaurante | V-13 | ✅ |
| No puede asignar mesa de otro restaurante a reserva | V-14/V-15 | ✅ |
| No puede asociar categoría de otro restaurante | V-16 | ✅ |
| No puede asociar proveedor de otro restaurante | V-17/V-18 | ✅ |
| Cuenta owners correctamente para protección | V-07 | ✅ |
| SUSPENDED impide acceso (soft-delete) | V-08 | ✅ |
| Detecta pago duplicado (idempotencia) | V-05 | ✅ |
| Restaurante A no ve items de Restaurante B | — | ✅ |
| Restaurante B no ve mesas de Restaurante A | — | ✅ |

### Concurrencia — Integration con PostgreSQL (6 tests)

| Test | Vuln | Resultado | Nota |
|------|------|-----------|------|
| 20 órdenes simultáneas = códigos únicos | V-02 | ✅ | Algunas fallan por serialización — esperado |
| Solo 1 pago aprobado por orden | V-05 | ✅ | Race window documentada |
| Deducción stock idempotente | V-03/V-04 | ✅ | |
| Orden cancelada no descuenta stock | — | ✅ | |
| Monto < subtotal rechazado | — | ✅ | |
| Propina separada de subtotal | — | ✅ | |

---

## Verificaciones adicionales

| Check | Comando | Resultado |
|-------|---------|-----------|
| TypeScript | `npx tsc --noEmit` | ✅ Sin errores |
| ESLint | `pnpm lint` | ✅ 1 warning menor |
| Docker Build (Linux) | `docker compose build` | ✅ Exitoso |
| Audit | `pnpm audit` | 81 vulns (3 critical accionables — Next.js upgrade recomendado) |

---

## Bug encontrado durante testing

**`role.name` vs `role.code` en `revokeUser`:** La protección de último OWNER usaba `role.name === "OWNER"` pero `name` es "Propietario" (display name). Corregido a `role.code === "OWNER"`. Verificado con test de integración.
