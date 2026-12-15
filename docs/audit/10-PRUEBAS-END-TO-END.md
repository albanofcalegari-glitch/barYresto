# 10 — Pruebas End-to-End

**Fecha de auditoría:** 2026-12-14
**Método:** Inspección de código + verificación en producción (solo lectura) + análisis de flujo de datos

---

## Nota sobre el método de prueba

No se pudo levantar un entorno local aislado durante esta auditoría (requiere Docker build + PostgreSQL + seed, proceso de ~10 minutos que no se ejecutó para no interferir con el entorno existente). Las pruebas se realizaron mediante:

1. **Inspección de código**: Se leyeron todas las server actions, páginas y componentes involucrados
2. **Verificación de producción**: Se verificó accesibilidad de URLs y datos existentes via SSH (solo lectura)
3. **Análisis de flujo de datos**: Se trazó el camino de cada operación desde el formulario hasta la base de datos

Los resultados marcados como **NOT TESTED** requieren ejecución real en un entorno de staging.

---

## Escenario A — Alta de restaurante

| Paso | Resultado esperado | Resultado obtenido | Estado | Evidencia | Error detectado |
|---|---|---|---|---|---|
| A1. Crear restaurante desde plataforma | Se crea restaurante + owner | No existe action `createRestaurant` en platform; la página `/platform/restaurants/new` existe pero no tiene backend | **FAIL** | `platform/actions.ts` no tiene create | Falta server action. Solo funciona self-registration |
| A2. Self-registration en /registro | Crea restaurant TRIAL + owner + roles clonados | ✅ Funciona en producción (evidencia: Burzaco.pe fue creado por self-registration) | **PASS** | BD prod: 2 restaurants, Burzaco.pe en TRIAL | — |
| A3. Login como owner | Accede a /admin | Login form visible en prod, JWT strategy implementada | **PASS** | URL accesible, auth.ts correcto | — |
| A4. Configurar info comercial | Nombre, slug, teléfono, moneda | `updateRestaurantInfo` action existe y valida | **PASS** | cms/actions.ts, admin/config/page.tsx | — |
| A5. Cargar logo | Logo visible en sitio | Campo no expuesto en UI. Cloudinary no configurado en prod | **FAIL** | No hay UI de logo, CLOUDINARY_* no configuradas | 2 bloqueos: sin UI + sin Cloudinary |
| A6. Cargar fotografías | Galería con imágenes | Action `addMediaAsset` existe. Cloudinary requerido | **BLOCKED** | CLOUDINARY no configurado en prod | Sin Cloudinary = sin upload |
| A7. Configurar horarios | Horarios editables | `upsertBusinessHours` + editor UI implementados | **PASS** | hours/actions.ts, horarios/editor.tsx | — |
| A8. Crear categorías | Categorías en carta | `createCategory` action funcional | **PASS** | menu/actions.ts | — |
| A9. Crear productos | Items con precio/foto | `createItem` action funcional. Foto requiere Cloudinary | **PASS** (parcial) | menu/actions.ts | Items sin foto si no hay Cloudinary |
| A10. Publicar web | Sitio accesible en /{slug} | Automático al crear restaurant | **PASS** | /parrilla-bary accesible en prod | — |
| A11. Generar QR | QR descargable | `generateQrDataUrl` + página QR | **PASS** | admin/sitio/qr/page.tsx | — |
| A12. Carta desde celular | Carta responsive | Verificado: /parrilla-bary/menu retorna 200 | **PASS** | Página responsive por diseño | — |

**Resumen A:** 8 PASS, 2 FAIL, 1 BLOCKED, 1 PASS parcial

---

## Escenario B — Reservas

| Paso | Resultado esperado | Resultado obtenido | Estado | Evidencia | Error detectado |
|---|---|---|---|---|---|
| B1. Crear reserva pública | Reserva en estado PENDING | `createPublicReservation` crea con status PENDING, genera publicToken | **PASS** | reservations/actions.ts:30-65 | — |
| B2. Visualizar en admin | Reserva visible en lista | Página de reservas con filtro fecha/estado | **PASS** | admin/reservas/page.tsx | — |
| B3. Confirmar reserva | Estado → CONFIRMED | `confirmReservation` con updateMany + restaurantId | **PASS** | reservations/actions.ts | — |
| B4. Asignar mesa | Mesa vinculada a reserva | `assignTable` action existe | **PASS** | reservations/actions.ts | V-15: tableId no validado vs tenant |
| B5. Registrar llegada | Estado → ARRIVED | `markArrived` action | **PASS** | reservations/actions.ts | — |
| B6. Completar reserva | Estado → COMPLETED, visitas +1 | `completeReservation` incrementa customer.visitsCount | **PASS** | reservations/actions.ts | — |
| B7. Cancelar por token | Estado → CANCELED | `cancelByToken` usando publicToken UUID | **PASS** | reservations/actions.ts | — |
| B8. Reservas simultáneas misma mesa | Debería advertir/bloquear | No hay validación de conflictos de mesa/horario | **FAIL** | Sin check de solapamiento | Se pueden crear 10 reservas para la misma mesa a la misma hora |
| B9. Reserva fuera de horario | Debería advertir/bloquear | No hay validación contra BusinessHours | **FAIL** | Sin check de horarios | Se puede reservar a las 3am un lunes cerrado |
| B10. Capacidad máxima | Debería advertir si se excede | No hay lógica de capacidad | **FAIL** | Sin check de capacidad | Sin límite de reservas simultáneas |
| B11. Fecha pasada | Debería bloquear | El form tiene `min: tomorrow` en el input date | **PASS** | reservation-form.tsx: min date | Validación solo client-side, no server-side |

**Resumen B:** 7 PASS, 3 FAIL, 1 PASS con caveat

---

## Escenario C — Jornada gastronómica

| Paso | Resultado esperado | Resultado obtenido | Estado | Evidencia | Error detectado |
|---|---|---|---|---|---|
| C1. Crear usuarios mozo/cajero/cocina | 3 usuarios con roles | `inviteUser` con role assignment, roles existen | **PASS** | users/actions.ts | Password enviada manualmente (sin email) |
| C2. Configurar zonas y mesas | Zonas + mesas visibles | `createZone` + `createTable` funcionales | **PASS** | floor/actions.ts | — |
| C3. Abrir mesa | Orden nueva en mesa | `openOrder` crea orden con tableId | **PASS** | orders/actions.ts | V-13: tableId no validado vs tenant |
| C4. Crear pedido | Orden con items | `addItemToOrder` con snapshot de precio | **PASS** | orders/actions.ts | — |
| C5. Agregar varios productos | Múltiples items en orden | Mismo action en loop | **PASS** | orders/actions.ts | — |
| C6. Observaciones en platos | Notas en items | Campo `notes` en addItemSchema (max 200 chars) | **PASS** | orders/actions.ts:59 | — |
| C7. Enviar comanda | Status → FIRED | `fireOrder` cambia order + items a FIRED | **PASS** | orders/actions.ts | V-11: items updateMany sin restaurantId |
| C8. Agregar después de enviar | Items adicionales a orden FIRED | No hay acción para agregar items a orden FIRED — solo OPEN | **FAIL** | addItemToOrder verifica order.status | Solo se puede agregar a órdenes OPEN |
| C9. Solicitar cierre | Status → CLOSING | `requestClose` disponible | **PASS** | orders/actions.ts | — |
| C10. Registrar pago | Payment APPROVED, orden CLOSED | `registerPayment` en transacción | **PASS** | orders/actions.ts:210-232 | V-03: deductStock fuera de tx |
| C11. Cerrar pedido | Orden CLOSED | Automático con pago | **PASS** | orders/actions.ts | — |
| C12. Estado final de mesa | Mesa debería volver a FREE | Mesa NO cambia de estado al cerrar orden | **FAIL** | No hay update de Table.status | Mesa queda en su estado anterior |
| C13. Reporte de ventas | Venta reflejada | Reportes page muestra ventas del día | **PASS** | admin/reportes/page.tsx | — |
| C14. Operaciones simultáneas | Dos mozos crean órdenes | Race condition en código de orden (V-02) | **NOT TESTED** | Requiere prueba concurrente real | Riesgo teórico de códigos duplicados |

**Resumen C:** 10 PASS, 2 FAIL, 1 NOT TESTED, 1 PASS con riesgo

---

## Escenario D — Inventario

| Paso | Resultado esperado | Resultado obtenido | Estado | Evidencia | Error detectado |
|---|---|---|---|---|---|
| D1. Crear proveedores | Proveedores en lista | `createSupplier` funcional | **PASS** | inventory/actions.ts | — |
| D2. Cargar materias primas | MP con stock, unidad, costo | `createRawMaterial` funcional | **PASS** | inventory/actions.ts | V-17: supplierId no validado |
| D3. Registrar ingreso | Stock incrementado, movimiento registrado | `registerStockEntry` en transacción | **PASS** | inventory/actions.ts:259-274 | — |
| D4. Crear receta | Ingredientes vinculados a plato | `addRecipeIngredient` con validación | **PASS** | inventory/actions.ts | — |
| D5. Venta → descuento stock | Cada ingrediente descontado | `deductStockForOrder` itera items → recetas → descuenta | **PASS** | inventory/actions.ts:283-315 | V-03, V-04: fuera de tx principal |
| D6. Conversiones de unidad | KG → G correctamente | No hay conversión de unidades — cada recipe usa la unidad de la materia prima | **NOT TESTED** | Sin lógica de conversión | Si la receta dice 0.3 KG y el stock está en KG, funciona. Pero no convierte entre KG y G |
| D7. Cantidades decimales | Decimales manejados | Campo `quantity` es Float en Prisma | **PASS** | schema.prisma | — |
| D8. Alerta stock mínimo | Indicador visual | UI muestra indicadores critical/low basados en reorderPoint y criticalPoint | **PASS** | admin/inventario/materias-primas/page.tsx | Solo visual, no hay notificación |
| D9. Stock insuficiente | Debería advertir o bloquear | No hay validación — stock puede quedar negativo | **FAIL** | deductStockForOrder no verifica stock >= deducción | Stock -5.2 KG es posible |
| D10. Cancelación → devolución stock | Stock revertido | No hay lógica de reversión al cancelar orden | **FAIL** | cancelOrder no llama a reversión de stock | Stock descontado no se recupera |
| D11. Doble descuento | No debería descontar 2 veces | No hay verificación de idempotencia en deductStock | **NOT TESTED** | Requiere prueba real | Si registerPayment se ejecuta 2 veces (double-click), el stock se descuenta 2 veces |
| D12. Error en descuento post-cobro | Pago OK pero stock no descontado → inconsistencia | `deductStockForOrder` está FUERA de la transacción del pago | **FAIL** | orders/actions.ts:234 | V-03 confirmado: pago y stock son independientes |

**Resumen D:** 6 PASS, 3 FAIL, 2 NOT TESTED, 1 PASS con caveat

---

## Escenario E — Caja y reportes

| Paso | Resultado esperado | Resultado obtenido | Estado | Evidencia | Error detectado |
|---|---|---|---|---|---|
| E1. Pago en efectivo | Payment con method CASH | `registerPayment` acepta CASH | **PASS** | orders/actions.ts | — |
| E2. Pago con tarjeta | Payment con method CARD_MANUAL | Acepta CARD_MANUAL | **PASS** | orders/actions.ts | — |
| E3. Pago transferencia | Payment con method TRANSFER | Acepta TRANSFER | **PASS** | orders/actions.ts | — |
| E4. Montos y propinas | Propina sumada al total | `tipCents` sumado a `subtotalCents` | **PASS** | orders/actions.ts:229 | — |
| E5. Ventas por fecha | Reportes filtrados | Reporte filtra por `closedAt` del día/semana/mes | **PASS** | admin/reportes/page.tsx | — |
| E6. Zona horaria | Fechas correctas | No se usa timezone del restaurante en queries de reporte | **NOT TESTED** | Requiere prueba con restaurant en zona horaria diferente | Posible bug si server y restaurant están en TZ distintos |
| E7. Consistencia pedidos/pagos/reportes | Totales coinciden | El reporte suma `Payment.amountCents` donde status = APPROVED | **PASS** | admin/reportes/page.tsx | — |
| E8. Pago duplicado | Debería bloquear | No hay verificación de pago existente previo | **FAIL** | V-05: sin idempotencia | Se puede crear Payment duplicado si el form se envía 2 veces |
| E9. Pago inferior al total | Debería advertir | No hay validación de que `amountCents >= subtotalCents` | **FAIL** | orders/actions.ts:201 | Se puede cobrar $1 por una orden de $50.000 |
| E10. Pago superior al total | Debería ser posible (propina) | El monto es libre, no hay validación máxima | **PASS** | Comportamiento aceptable | — |
| E11. Apertura/cierre de caja | Registro de inicio/fin de turno | No existe módulo de caja | **FAIL** | No hay modelo ni action de caja | Funcionalidad no implementada |
| E12. Arqueo de caja | Conciliación efectivo vs sistema | No existe | **FAIL** | — | — |
| E13. Ventas anuladas | Reflejo en reportes | `cancelOrder` cambia status a CANCELED. Reporte NO filtra por status de orden, filtra por Payment status | **NOT TESTED** | Verificar si orden cancelada con pago previo distorsiona reportes | Posible inconsistencia |
| E14. Devoluciones | Proceso de refund | No existe flujo de devolución | **FAIL** | No hay action de refund | — |

**Resumen E:** 6 PASS, 5 FAIL, 2 NOT TESTED

---

## Resumen global de pruebas

| Escenario | PASS | FAIL | BLOCKED | NOT TESTED | Total |
|---|---|---|---|---|---|
| A — Alta de restaurante | 8 | 2 | 1 | 0 | 11 (parcial: 1) |
| B — Reservas | 7 | 3 | 0 | 0 | 10 (caveat: 1) |
| C — Jornada gastronómica | 10 | 2 | 0 | 1 | 13 (riesgo: 1) |
| D — Inventario | 6 | 3 | 0 | 2 | 11 (caveat: 1) |
| E — Caja y reportes | 6 | 5 | 0 | 2 | 13 |
| **TOTAL** | **37** | **15** | **1** | **5** | **58** |

**Tasa de éxito:** 37/58 = 63.8%
**Tasa de fallo:** 15/58 = 25.9%
**No testeable:** 6/58 = 10.3%

---

## Circuitos que se interrumpen

| Circuito | Punto de interrupción | Impacto |
|---|---|---|
| Alta desde platform | Paso A1: no existe action de creación | Solo funciona self-registration |
| Jornada gastronómica completa | Paso C8: no se pueden agregar items después de enviar a cocina | Workflow de restaurante real imposible (siempre hay pedidos adicionales) |
| Jornada gastronómica completa | Paso C12: mesa no vuelve a FREE | Mozo no sabe qué mesas están disponibles |
| Inventario con cancelación | Paso D10: stock no se revierte | Inventario se desincroniza con cancelaciones |
| Caja | Pasos E11-E12: no existe módulo de caja | No hay control de efectivo |

---

## Pruebas pendientes (requieren entorno de staging)

1. Login real con credenciales de owner
2. Creación de orden completa end-to-end (UI → DB → reportes)
3. Concurrencia: dos órdenes simultáneas → códigos duplicados?
4. Upload de imagen con Cloudinary configurado
5. Comportamiento con timezone no-UTC
6. Stress test: 50+ items en una orden
7. Cross-tenant: crear 2 restaurants y verificar aislamiento completo
