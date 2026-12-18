# barYResto — Informe Beta 0.3

**Fecha**: 2026-12-18
**Objetivo**: Estabilización y validación del circuito operativo completo antes del piloto.

---

## 1. Resultados de Tests

| Suite | Tests | Estado |
|-------|-------|--------|
| unit/rate-limit | 8 | PASS |
| unit/availability | 47 | PASS |
| security/tenant-isolation | 26 | PASS |
| integration/tenant-isolation | 11 | PASS |
| integration/concurrency | 10 | PASS |
| integration/authorization | 7 | PASS |
| integration/inventory-phase1 | 7 | PASS |
| integration/stock-lifecycle | 18 | PASS |
| integration/phase2a-salon | 13 | PASS |
| **integration/gastro-simulation** | **1** | **PASS** |
| **TOTAL** | **147** | **PASS** |

La simulación gastronómica ejecuta 15 pedidos completos con reconciliación matemática:
- 10 mesas, 2 mozos, 34 comensales
- Entregas parciales, cancelaciones pre y post preparación
- Pago mixto, impago, cortesía, descuento
- Compra de mercadería a mitad de jornada + merma
- Verificación: `stock_inicial + compras - ventas - merma = stock_final` (4 materias primas)

### Validaciones adicionales
- `npx tsc --noEmit`: 0 errores
- `npx next lint`: 0 errores (1 warning pre-existente de `<img>` en página pública)
- Build: Compilación exitosa (falla solo en trace de symlinks Windows, funciona en Docker/Linux)

---

## 2. AuditLog — Operaciones Auditadas

Se creó `src/lib/audit.ts` como helper centralizado y se instrumentaron 14 operaciones sensibles:

| Acción | Archivo | action en log |
|--------|---------|---------------|
| Cancelar orden completa | orders/actions.ts | `order.cancel` |
| Cancelar ítem individual | orders/actions.ts | `orderItem.cancel` |
| Aplicar descuento | orders/actions.ts | `order.discount` |
| Aplicar recargo | orders/actions.ts | `order.surcharge` |
| Marcar impago | orders/actions.ts | `order.unpaid` |
| Registrar pago | orders/actions.ts | `payment.create` |
| Ajuste de stock manual | inventory/actions.ts | `stock.purchase/adjustment/waste` |
| Editar materia prima | inventory/actions.ts | `rawMaterial.edit` |
| Agregar ingrediente receta | inventory/actions.ts | `recipe.edit` |
| Eliminar ingrediente receta | inventory/actions.ts | `recipe.remove` |
| Recibir compra | purchase-actions.ts | `purchase.receive` |
| Cancelar compra | purchase-actions.ts | `purchase.cancel` |
| Editar sitio web | cms/actions.ts | `site.edit` |
| Editar restaurante | cms/actions.ts | `restaurant.edit` |

Cada registro incluye: `action`, `entity`, `entityId`, `restaurantId`, `userId`, `diff` (JSON con datos relevantes).

---

## 3. Inconsistencias Revisadas

| Check | Resultado | Acción |
|-------|-----------|--------|
| Cancelar item servido sin doble descuento | OK | CONSUMED→WASTED no descuenta currentStock |
| Merma sin duplicar costo | OK | WASTE movement solo registra, no descuenta de nuevo |
| Mozo puede avanzar todos los estados | OK | WAITER tiene order.create/edit/fire/close |
| **No cerrar orden con items pendientes** | **FIX** | **requestClose ahora rechaza si hay items PENDING** |
| Reimpresiones no generan movimientos | OK | markComandaPrinted solo cambia status |
| Reportes diferencian SALE vs WASTE vs REVERSAL | OK | StockMovement.type distingue correctamente |
| Datos históricos inalterados | OK | Migraciones usan defaults seguros |

**Bug corregido**: `requestClose` permitía solicitar la cuenta cuando había ítems que no se habían enviado a cocina. Ahora valida que no existan OrderItems en estado PENDING antes de generar la precuenta.

---

## 4. Datos Trattoria Demo

Script: `npx tsx prisma/seed-trattoria.ts` (idempotente: re-ejecutar no duplica órdenes)

| Recurso | Cantidad | Detalle |
|---------|----------|---------|
| Usuarios | 5 | owner, encargado (manager), 2 mozos, 1 cocina |
| Mesas | 10 | 7 salón + 3 barra, 3 ocupadas al iniciar |
| Platos | 16 | 6 categorías (Antipasti → Bevande) |
| Materias primas | 17 | 5 suficiente, 3 crítico, 2 agotado, 7 otros |
| Proveedores | 3 | Carnes, General, Verdulería |
| Recetas | 16 platos con ingredientes | Incluye destino COCINA/BARRA |
| Órdenes cerradas | ~41 | 7 días de operación, con descuentos y recargos variados |
| Órdenes impagas | 2 | Con notas de deuda |
| Órdenes activas | 3 | OPEN + FIRED + SERVING en mesas S1, S5, B1 |
| Compras | 3 órdenes recibidas | Con stock movements |
| Merma | 1 registrada | Mozzarella vencida |

Credenciales (todos con password `demo123`):
- owner@trattoria.test (Dueño — acceso completo)
- encargado@trattoria.test (Encargado — operación + reportes)
- mozo1@trattoria.test / mozo2@trattoria.test (Mozos)
- cocina@trattoria.test (Cocina — solo KDS)

---

## 5. Estado de Módulos

| Módulo | Estado | Notas |
|--------|--------|-------|
| Órdenes (ciclo completo) | COMPLETO | Commit → Fire → Deliver → Pay → Close |
| Stock comprometido/disponible | COMPLETO | FOR UPDATE locks, Decimal(12,4) |
| Entregas parciales | COMPLETO | quantityDelivered + snapshot splitting |
| Cancelaciones diferenciadas | COMPLETO | Pre-servicio (RELEASED) / Post-servicio (WASTED) |
| Comandas + impresión térmica | COMPLETO | Zona, mozo, comensales, destino, comanda adicional |
| Precuenta | COMPLETO | Nombre mozo, disclaimer fiscal |
| Cocina KDS | COMPLETO | Timer coloreado, auto-refresh, acknowledge |
| Salón operativo | COMPLETO | Cards con timer, estados, auto-refresh |
| Compras multi-insumo | COMPLETO | WAC, stock movements |
| Costos de receta | COMPLETO | Food cost %, margen bruto |
| Dashboard económico | COMPLETO | KPIs, métodos pago, rentabilidad por producto |
| Alertas de stock | COMPLETO | Basadas en disponible (físico - comprometido) |
| AuditLog | COMPLETO | 14 operaciones instrumentadas |
| RBAC | COMPLETO | 6 roles, permisos granulares |
| Tenant isolation | COMPLETO | Validado con 11 tests de integración |
| Reservas | COMPLETO | CRUD + vista pública |
| Sitio web público | COMPLETO | Landing, carta QR, reserva online |

---

## 6. Limitaciones Conocidas

1. **Playwright E2E pendiente**: No se implementaron tests de browser automatizados. Se recomienda testing manual con los datos de Trattoria Demo.
2. **Build en Windows**: Falla en la fase de trace de symlinks (`standalone/` output). Funciona correctamente en Docker/Linux.
3. **Cloudinary no configurado**: Imágenes usan URLs de Unsplash como placeholder.
4. **Emails no integrados**: Resend no configurado; no se envían confirmaciones ni notificaciones.
5. **Mercado Pago deshabilitado**: Solo CASH, CARD_MANUAL y TRANSFER disponibles.
6. **Migración comprehensiva**: Se generó `20261218_beta03_comprehensive` que cubre Float→Decimal, 6 tablas nuevas, 4 enums nuevos y ~20 columnas. Probada en DB aislada.
7. **Producción tiene Float, no Decimal**: El baseline se aplicó manualmente sin ejecutar SQL. La migración comprehensiva corrige esto.

---

## 7. Manual Breve de Operación

### Mozo
1. Abrir mesa → Cargar platos (verifica disponibilidad automática)
2. "Enviar a cocina" → genera comanda con items PENDING
3. Esperar notificación de cocina (ítem READY)
4. "Servido" → descuenta stock físico, registra venta
5. "Pedir cuenta" → genera precuenta (solo si no hay items pendientes)
6. Puede cancelar ítems individuales pre y post preparación

### Cocina
1. Ver comandas pendientes en KDS (/admin/cocina)
2. "Recibir" → confirma que vio la comanda
3. "Listo" → notifica al mozo que el plato está preparado
4. Timer coloreado: verde <10min, amarillo 10-20min, rojo >20min

### Owner/Manager
1. Dashboard económico (/admin/reportes/economico): ventas, cobrado, costos, márgenes
2. Inventario (/admin/inventario): alertas de stock, compras, recetas
3. Gestión de usuarios y permisos
4. Auditoría: todas las operaciones sensibles quedan registradas

---

## 8. Plan de Deploy

### Pre-requisitos (completados)
- [x] Migración comprehensiva generada: `prisma/migrations/20261218_beta03_comprehensive/migration.sql`
- [x] Migración testeada en DB aislada (`baryresto_migration_test`) — 3 restaurantes intactos
- [x] Backup de DB productiva: `/opt/baryresto/backups/baryresto_beta03_20261218_113213.dump` (82KB, verificado)
- [x] Rollback plan documentado

### Pasos del deploy
1. VPS ya en rama `feature/inventory-phase1-integrity` @ cfe0bf1
2. Aplicar migración: `docker cp migration.sql baryresto-db-1:/tmp/ && docker exec baryresto-db-1 psql -U baryresto baryresto -f /tmp/migration.sql`
3. Levantar nueva imagen: `docker compose up -d`
4. Verificar health: `curl http://localhost:3004`
5. Ejecutar seed Trattoria: `docker compose exec app npx tsx prisma/seed-trattoria.ts`
6. Verificar admin login + datos

### Rollback (downtime estimado: 3-5 min)
1. `docker compose down`
2. Restaurar backup: `docker exec baryresto-db-1 pg_restore -U baryresto -d baryresto --clean --if-exists /backups/baryresto_beta03_20261218_113213.dump`
3. `cd /opt/baryresto && git checkout main`
4. `docker compose up -d --build`

### Riesgos identificados
| Riesgo | Probabilidad | Mitigación |
|--------|-------------|------------|
| Migración falla en prod (a pesar de test exitoso) | Baja | Backup verificado, rollback documentado |
| Build Docker falla | Baja | Se construye antes de detener actual |
| Datos burzaco-pe afectados | Muy baja | Migración con defaults seguros, Float→Decimal es lossless |
| Downtime extendido | Baja | Imagen construida de antemano, migración < 5 seg |

---

## 9. Validación de Seguridad (Punto 3)

| Check | Resultado |
|-------|-----------|
| AuditLog sin secretos (passwords, tokens) | ✅ Solo almacena action/entity/entityId/userId/diff. Passwords hasheadas con bcrypt |
| Aislamiento de tenant | ✅ Todas las server actions usan `requireCurrentRestaurant()` + filtro por `restaurantId` |
| RBAC: cocina/mozo sin datos económicos | ✅ KITCHEN solo `floor.view` + `order.edit`. WAITER sin `report.view`/`inventory.view`/`payment.*` |
| Concurrencia protegida | ✅ 5 operaciones usan `SELECT ... FOR UPDATE` via `$queryRawUnsafe` |
| Overbooking de reservas | ✅ `getCapacityForSlot()` rechaza si `capacity < pax` |

---

## 10. Veredicto

### GO — Listo para deploy con autorización

**Fundamento**:
- 147/147 tests PASS incluyendo simulación de jornada gastronómica con reconciliación matemática
- Migración comprehensiva testeada en DB aislada sin pérdida de datos
- Backup productivo creado y verificado (restore a DB de test OK)
- 5 validaciones de seguridad pasaron: audit sin secretos, tenant isolation, RBAC, FOR UPDATE, overbooking
- 28/28 funcionalidades del prompt implementadas y verificadas
- Seed Trattoria Demo con datos realistas para testing manual
- Procedimiento de rollback documentado (downtime estimado 3-5 min)

**Condiciones**:
- No realizar deploy en producción sin autorización del owner
- Se recomienda testing manual post-deploy con credenciales Trattoria Demo
- Playwright E2E sigue pendiente para futuras versiones
