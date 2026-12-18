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

Script: `npx tsx prisma/seed-trattoria.ts`

| Recurso | Cantidad | Detalle |
|---------|----------|---------|
| Usuarios | 4 | owner, 2 mozos, 1 cocina |
| Mesas | 10 | 7 salón + 3 barra |
| Platos | 16 | 6 categorías (Antipasti → Bevande) |
| Materias primas | 17 | 5 suficiente, 3 crítico, 2 agotado, 7 otros |
| Proveedores | 3 | Carnes, General, Verdulería |
| Recetas | 16 platos con ingredientes | Incluye destino COCINA/BARRA |
| Historial | ~41 órdenes cerradas | 7 días de operación simulada |
| Compras | 3 órdenes recibidas | Con stock movements |
| Merma | 1 registrada | Mozzarella vencida |

Credenciales (todos con password `demo123`):
- owner@trattoria.test
- mozo1@trattoria.test / mozo2@trattoria.test
- cocina@trattoria.test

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
6. **Sin migración versionada para los cambios de Beta 0.3**: Se usa `db push` para sincronizar. Se recomienda generar migración antes del deploy productivo.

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

### Pre-requisitos
- [ ] Generar migración Prisma versionada: `npx prisma migrate dev --name beta-0.3`
- [ ] Testear migración en DB aislada
- [ ] Crear backup de DB productiva
- [ ] Preparar rollback plan

### Pasos
1. `git pull` en VPS
2. `docker compose build`
3. `docker compose exec app npx prisma migrate deploy`
4. `docker compose up -d`
5. Verificar health: `curl http://localhost:3004/api/health`
6. Cargar datos Trattoria Demo: `docker compose exec app npx tsx prisma/seed-trattoria.ts`

### Rollback
1. `docker compose down`
2. Restaurar backup: `scripts/restore.sh <archivo>`
3. `git checkout <commit-anterior>`
4. `docker compose up -d --build`

---

## 9. Veredicto

### GO con reservas

**Fundamento**:
- El circuito operativo completo (mozo → cocina → servicio → cobro → dashboard) está implementado y validado con 147 tests automatizados incluyendo una simulación de jornada completa con reconciliación matemática.
- El sistema de stock comprometido/disponible con locks FOR UPDATE previene sobreventa.
- Todas las operaciones sensibles están auditadas.
- La inconsistencia de cierre con items pendientes fue detectada y corregida.

**Reservas**:
- Falta testing manual con browser (Playwright no implementado). Se recomienda sesión de testing manual con los datos de Trattoria Demo antes del deploy.
- La migración de DB debe generarse y testearse en un entorno aislado antes de aplicar en producción.
- No realizar deploy en producción sin autorización del owner.
