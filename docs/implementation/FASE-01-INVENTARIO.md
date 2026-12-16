# Inventario Phase 1 — Integridad de datos y atomicidad

**Branch:** `feature/inventory-phase1-integrity`
**Fecha:** 2026-12-16
**Estado:** Código completo, verificado, pendiente merge y deploy

---

## Resumen de cambios

Migración completa del módulo de inventario de tipos Float a Decimal, implementación de deducción atómica de stock dentro de la transacción de pago, snapshots históricos de costos, órdenes de compra con costo promedio ponderado (WAC), y reversión auditable de stock.

---

## Migración Float → Decimal

### Campos migrados

| Modelo | Campo | Antes | Después |
|--------|-------|-------|---------|
| RawMaterial | currentStock | Float | Decimal @db.Decimal(12,4) |
| RawMaterial | reorderPoint | Float | Decimal @db.Decimal(12,4) |
| RawMaterial | criticalPoint | Float | Decimal @db.Decimal(12,4) |
| RawMaterial | costPerUnit | Float | Decimal @db.Decimal(12,4) |
| RecipeIngredient | quantity | Float | Decimal @db.Decimal(12,4) |
| StockMovement | quantity | Float | Decimal @db.Decimal(12,4) |

### Nuevos campos Decimal

| Modelo | Campo | Tipo | Propósito |
|--------|-------|------|-----------|
| StockMovement | previousStock | Decimal? @db.Decimal(12,4) | Stock antes del movimiento |
| StockMovement | newStock | Decimal? @db.Decimal(12,4) | Stock después del movimiento |
| StockMovement | costPerUnitSnapshot | Decimal? @db.Decimal(12,4) | Costo por unidad al momento |
| OrderStockSnapshot | quantity | Decimal @db.Decimal(12,4) | Cantidad deducida |
| OrderStockSnapshot | costPerUnitSnapshot | Decimal @db.Decimal(12,4) | Costo al momento de venta |
| PurchaseOrderItem | quantity | Decimal @db.Decimal(12,4) | Cantidad comprada |

### Estrategia de migración en producción

```sql
-- 1. Backup obligatorio antes de migrar
-- scripts/backup.sh

-- 2. Los cambios de tipo Float → Decimal en PostgreSQL son seguros:
--    ALTER TABLE "RawMaterial" ALTER COLUMN "currentStock" TYPE DECIMAL(12,4);
--    PostgreSQL convierte automáticamente Float8 → Decimal sin pérdida de datos
--    para valores con hasta 4 decimales.

-- 3. Prisma db push aplica estos cambios automáticamente.
--    En producción usar: npx prisma db push --accept-data-loss
--    (--accept-data-loss necesario porque Prisma marca Float→Decimal como destructivo,
--    pero PostgreSQL lo maneja sin pérdida real)

-- 4. Nuevas tablas (OrderStockSnapshot, PurchaseOrder, PurchaseOrderItem)
--    se crean sin afectar datos existentes.

-- 5. Nuevos campos (previousStock, newStock, etc.) son nullable,
--    datos existentes quedan como NULL (correcto: no hay snapshot pre-Phase 1).
```

### Estrategia de rollback

```sql
-- Rollback: revertir Decimal → Float (si fuera necesario)
-- ALTER TABLE "RawMaterial" ALTER COLUMN "currentStock" TYPE FLOAT8;
-- ALTER TABLE "RawMaterial" ALTER COLUMN "reorderPoint" TYPE FLOAT8;
-- ALTER TABLE "RawMaterial" ALTER COLUMN "criticalPoint" TYPE FLOAT8;
-- ALTER TABLE "RawMaterial" ALTER COLUMN "costPerUnit" TYPE FLOAT8;
-- ALTER TABLE "RecipeIngredient" ALTER COLUMN "quantity" TYPE FLOAT8;
-- ALTER TABLE "StockMovement" ALTER COLUMN "quantity" TYPE FLOAT8;

-- Nuevas tablas pueden eliminarse sin impacto:
-- DROP TABLE IF EXISTS "OrderStockSnapshot";
-- DROP TABLE IF EXISTS "PurchaseOrderItem";
-- DROP TABLE IF EXISTS "PurchaseOrder";

-- Nuevas columnas pueden eliminarse:
-- ALTER TABLE "StockMovement" DROP COLUMN IF EXISTS "previousStock";
-- ALTER TABLE "StockMovement" DROP COLUMN IF EXISTS "newStock";
-- ALTER TABLE "StockMovement" DROP COLUMN IF EXISTS "costPerUnitSnapshot";
-- ALTER TABLE "StockMovement" DROP COLUMN IF EXISTS "purchaseOrderId";
-- ALTER TABLE "RawMaterial" DROP COLUMN IF EXISTS "isActive";
-- ALTER TABLE "MenuItem" DROP COLUMN IF EXISTS "requiresStock";
-- ALTER TABLE "RecipeIngredient" DROP COLUMN IF EXISTS "unit";

-- Revertir código: checkout de main (antes del merge)
```

---

## Modelos nuevos

### OrderStockSnapshot
Registro histórico exacto de qué se dedujo por cada orden. Inmutable.

### PurchaseOrder + PurchaseOrderItem
Órdenes de compra multi-ítem con estados DRAFT → RECEIVED | CANCELED.
Al recibir, se actualiza stock y costo promedio ponderado (WAC).

---

## Cambios en lógica de negocio

### Deducción atómica de stock
- **Antes:** try/catch best-effort después del pago (podía fallar sin revertir el pago)
- **Después:** deducción dentro de la misma `$transaction` que el pago. Si falla, todo se revierte.

### Audit trail completo
Cada StockMovement registra: previousStock, newStock, costPerUnitSnapshot.

### Conversión de unidades
Recetas pueden especificar unidades diferentes a la materia prima (ej: receta en G, materia en KG). Conversión automática KG↔G (×1000), LT↔ML (×1000).

### Flag requiresStock
Items de menú con `requiresStock=false` (bebidas, extras sin receta) no deducen stock.

### Idempotencia reforzada
El guard de idempotencia verifica tanto orderId como restaurantId (multi-tenant).

### Reversión auditable
Nueva función `reverseStockForOrder()` lee de OrderStockSnapshot (no de receta) para garantizar exactitud. Crea movimientos tipo REVERSAL.

---

## Resultados de verificación

### Tests (115/115 PASS)

| Suite | Tests | Resultado |
|-------|-------|-----------|
| unit/rate-limit | 8 | ✅ PASS |
| unit/availability | 47 | ✅ PASS |
| security/tenant-isolation | 26 | ✅ PASS |
| integration/tenant-isolation | 11 | ✅ PASS |
| integration/concurrency | 9 | ✅ PASS |
| integration/authorization | 7 | ✅ PASS |
| **integration/inventory-phase1** | **7** | **✅ PASS** |
| **Total** | **115** | **✅ PASS** |

### Tests de inventario Phase 1 (detalle)

1. **Decimal precision** — 0.1 + 0.2 = 0.3 exacto (sin drift de float)
2. **Atomic payment + stock** — Pago y deducción en una transacción
3. **Rollback on failure** — Pago insuficiente revierte stock
4. **Audit trail** — previousStock, newStock, costPerUnitSnapshot registrados
5. **OrderStockSnapshot** — Snapshot exacto por orden
6. **restaurantId guard** — Idempotencia multi-tenant
7. **requiresStock flag** — Items sin receta no deducen stock

### Otras verificaciones

| Verificación | Resultado |
|-------------|-----------|
| TypeScript `tsc --noEmit` | ✅ 0 errores |
| ESLint | ✅ 0 errores (1 warning pre-existente: `<img>` tag) |
| Next.js build | ✅ Compilación exitosa (5/5 static pages) |
| Prisma validate | ✅ Schema válido |
| Prisma generate | ✅ Client generado (v5.22.0) |
| Migración Float→Decimal en test DB | ✅ db push exitoso |
| Idempotencia de pagos | ✅ Unique partial index funcional |
| Concurrencia (20 pagos simultáneos) | ✅ Exactamente 1 APPROVED |
| Aislamiento multi-tenant | ✅ 11 escenarios de cross-tenant |
| Autorización RBAC | ✅ 7 escenarios |

---

## Archivos modificados

### Nuevos
- `src/lib/stock-units.ts` — Conversión de unidades
- `src/modules/inventory/purchase-actions.ts` — CRUD de compras con WAC
- `tests/integration/inventory-phase1.test.ts` — 7 tests
- `docs/implementation/FASE-01-INVENTARIO.md` — Este documento

### Modificados
- `prisma/schema.prisma` — Decimal + 3 modelos + campos + enums
- `src/modules/inventory/actions.ts` — Deducción atómica, audit trail, reversión
- `src/modules/orders/payment-core.ts` — Stock dentro de transacción de pago
- `src/modules/orders/actions.ts` — Removido try/catch best-effort
- `src/app/admin/inventario/stock/page.tsx` — Decimal + REVERSAL
- `src/app/admin/inventario/materias-primas/page.tsx` — Decimal
- `src/app/admin/inventario/materias-primas/[id]/page.tsx` — Decimal
- `src/app/admin/inventario/page.tsx` — Decimal
- `src/app/admin/inventario/recetas/page.tsx` — Decimal
- `src/app/admin/inventario/recetas/[menuItemId]/page.tsx` — Decimal
- `tests/integration/concurrency.test.ts` — Decimal assertions
- `docs/PROJECT-STATUS.md` — Estado actualizado
- `CLAUDE.md` — Tests actualizados
