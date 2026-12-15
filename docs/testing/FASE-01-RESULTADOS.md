# Fase 1 — Resultados de Testing

**Fecha:** 2026-12-15 (Fase 1.2)  
**Framework:** Vitest 5.1.2  
**Comando:** `pnpm test`

---

## Resumen

| Suite | Tests | Pasados | Fallidos |
|-------|-------|---------|----------|
| unit/rate-limit.test.ts | 8 | 8 | 0 |
| security/tenant-isolation.test.ts | 26 | 26 | 0 |
| integration/tenant-isolation.test.ts | 11 | 11 | 0 |
| integration/concurrency.test.ts | 9 | 9 | 0 |
| integration/authorization.test.ts | 7 | 7 | 0 |
| **Total** | **61** | **61** | **0** |

**Duración:** ~5-7s  
**Re-runnability:** Verificada (3 corridas consecutivas sin limpiar DB)

---

## Detalle por suite

### Rate Limiter — Unit (8 tests)

| Test | Resultado |
|------|-----------|
| Permite requests dentro del límite | ✅ |
| Bloquea requests que exceden el límite | ✅ |
| Incluye retryAfterMs en el error | ✅ |
| Ventanas separadas por key | ✅ |
| getClientIp extrae IP de x-real-ip | ✅ |
| getClientIp extrae primer IP de x-forwarded-for | ✅ |
| getClientIp prefiere x-real-ip sobre x-forwarded-for | ✅ |
| getClientIp retorna 'unknown' sin headers | ✅ |

### Tenant Isolation — Static Analysis (26 tests)

Verifican presencia de patrones de seguridad en código fuente.

| Test | Vuln | Resultado |
|------|------|-----------|
| openOrder valida tableId contra restaurante | V-13 | ✅ |
| openOrder usa transacción para código atómico | V-02 | ✅ |
| fireOrder valida orden pertenece al tenant | V-11 | ✅ |
| cancelOrder valida orden pertenece al tenant | V-12 | ✅ |
| Payment usa SELECT FOR UPDATE + unique index | V-05 | ✅ |
| Payment valida monto >= subtotal en core | — | ✅ |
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
| requireCurrentRestaurant rechaza SUSPENDED | — | ✅ |
| requireCurrentRestaurant verifica membresía | — | ✅ |
| assertPermission rechaza no autenticado | — | ✅ |
| Middleware requiere auth para rutas protegidas | — | ✅ |
| Login tiene rate limiting | — | ✅ |
| Registration tiene rate limiting per email + per IP | — | ✅ |
| Reservas públicas tienen rate limiting per email + per IP | — | ✅ |
| Upload tiene rate limiting | — | ✅ |

### Tenant Isolation — Integration con PostgreSQL (11 tests)

Ejecutados contra PostgreSQL 16-alpine real (Docker, puerto 5499).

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

### Concurrency + Payment — Integration con PostgreSQL (9 tests)

Tests ejecutan la función real `executePaymentTransaction`, no una reproducción.

| Test | Resultado | Nota |
|------|-----------|------|
| 20 órdenes simultáneas = códigos únicos | ✅ | Serialization failures esperadas |
| **20 pagos concurrentes → exactamente 1 APPROVED** | ✅ | FOR UPDATE + unique index |
| Segundo pago en orden CLOSED rechazado | ✅ | |
| Pago con monto < subtotal rechazado atómicamente | ✅ | Orden queda en CLOSING |
| Propina tracked correctamente | ✅ | |
| Pago a restaurante incorrecto rechazado | ✅ | |
| DB rechaza segundo APPROVED via unique index | ✅ | Raw insert directo |
| PENDING/REJECTED permitidos junto a APPROVED | ✅ | Partial index solo aplica a APPROVED |
| Stock deduction idempotente | ✅ | |

### Authorization — Integration con PostgreSQL (7 tests)

| Test | Resultado |
|------|-----------|
| Restaurante SUSPENDED bloqueado | ✅ |
| Restaurante SUSPENDED en endpoint público | ✅ |
| Membresía revocada bloquea acceso | ✅ |
| Conteo de OWNERs correcto | ✅ |
| Remoción de OWNER extra funciona | ✅ |
| 5 intentos concurrentes de revocar OWNERs → al menos 1 sobrevive | ✅ |
| Cross-tenant: datos de restaurante B invisibles para A | ✅ |

---

## Verificaciones adicionales

| Check | Comando | Resultado |
|-------|---------|-----------|
| TypeScript | `npx tsc --noEmit` | ✅ Sin errores |
| ESLint | `pnpm lint` | ✅ 1 warning menor (`<img>` en componente público) |
| Audit prod | `pnpm audit --prod` | 1 vuln (Zod, aceptada) — de 38 iniciales |
| Docker Build | `docker compose -f docker-compose.test.yml build` | ✅ Exitoso (image 636MB) |
| Docker Smoke Test | 14 escenarios curl | ✅ 14/14 PASS + 6 extended |
| Node.js 22 build | Dockerfile `node:22-alpine` | ⚠ Pendiente pull registry (DNS timeout local) |

---

## Bug encontrado durante Fase 1.1

**`role.name` vs `role.code` en `revokeUser`:** La protección de último OWNER usaba `role.name === "OWNER"` pero `name` es "Propietario" (display name). Corregido a `role.code === "OWNER"`. Verificado con test de integración.
