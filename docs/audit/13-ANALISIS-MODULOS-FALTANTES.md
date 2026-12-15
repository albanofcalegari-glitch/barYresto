# 13 — Análisis de Módulos Faltantes

**Fecha:** 2026-12-14

---

## 1. Estados automáticos de mesas

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Model `Table` con enum `TableStatus` (FREE/OCCUPIED/RESERVED/CLOSING/OUT_OF_SERVICE). Campos `posX`, `posY` para plano |
| **Qué falta** | Lógica de transición automática: FREE→OCCUPIED al abrir orden, OCCUPIED→CLOSING al pedir cuenta, CLOSING→FREE al cerrar, FREE→RESERVED al confirmar reserva con mesa asignada |
| **Modelos reutilizables** | Table (100%), TableStatus enum (100%) |
| **Componentes reutilizables** | admin/salon/page.tsx (badges de estado ya existen) |
| **Cambios backend** | Agregar `table.update({status})` en: openOrder, requestClose, registerPayment, confirmReservation, markArrived |
| **Cambios frontend** | Actualizar badges de estado en tiempo real (revalidatePath ya se usa) |
| **Cambios BD** | Ninguno |
| **Dependencias externas** | Ninguna |
| **Complejidad** | Baja |
| **Estimación** | 6h dev + 2h test |
| **Criterios de aceptación** | Mesa cambia automáticamente con cada acción. Revalidación visual inmediata |

---

## 2. Comandas de cocina y barra (KDS)

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Order + OrderItem con status (PENDING/FIRED/READY/DELIVERED/CANCELED). `fireOrder` cambia PENDING→FIRED. Campo `notes` en OrderItem |
| **Qué falta** | Página dedicada `/admin/cocina` con vista de pedidos activos (FIRED), botones para marcar READY/DELIVERED, agrupación por mesa/zona, timer de espera |
| **Modelos reutilizables** | Order, OrderItem, Zone, Table (100%) |
| **Componentes reutilizables** | Badges de status de ordenes/page.tsx |
| **Cambios backend** | Nuevas actions: `markItemReady`, `markItemDelivered`. Separar por zona (cocina vs barra) |
| **Cambios frontend** | Nueva página `/admin/cocina` con cards de pedidos, agrupados por mesa, con countdown desde firedAt |
| **Cambios BD** | Opcional: agregar `zone` a MenuItem o MenuCategory para rutear cocina vs barra |
| **Dependencias externas** | Ninguna (ideal: WebSocket/SSE para real-time, pero polling cada 10s funciona para MVP) |
| **Complejidad** | Media |
| **Estimación** | 16h dev + 4h test |
| **Criterios de aceptación** | Cocina ve pedidos FIRED, marca READY. Mozo ve items READY. Sin refresh manual necesario |

---

## 3. Kitchen Display System (KDS) avanzado

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Todo lo del punto 2 |
| **Qué falta** | Real-time (WebSocket/SSE), audio/visual alert en nuevo pedido, estadísticas de tiempo de preparación, pantalla full-screen tipo tablet, separación por estación (parrilla, pastas, postres) |
| **Dependencias externas** | Socket.io o Server-Sent Events |
| **Complejidad** | Alta |
| **Estimación** | 32h dev + 8h test (adicional al punto 2) |

---

## 4. Impresión de comandas térmicas

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Nada |
| **Qué falta** | Todo: bridge ESC/POS (servidor local que conecta browser→impresora USB/red), templates de comanda (mesa, items, notas, hora), configuración de impresora por zona |
| **Modelos reutilizables** | Order, OrderItem (datos para la comanda) |
| **Cambios backend** | Endpoint para generar payload ESC/POS o PDF de comanda |
| **Cambios frontend** | Botón "Imprimir" en orden, configuración de impresora en settings |
| **Cambios BD** | Nuevo: PrinterConfig (restaurantId, name, type, connectionString, zoneId) |
| **Dependencias externas** | Librería ESC/POS (ej: `escpos`, `node-thermal-printer`). Requiere hardware de prueba |
| **Complejidad** | Alta |
| **Estimación** | 40h dev + 8h test |
| **Criterios de aceptación** | Al enviar comanda a cocina, se imprime automáticamente en la impresora configurada para esa zona |

---

## 5. Pedidos adicionales sobre mesa abierta

| Aspecto | Detalle |
|---|---|
| **Qué existe** | `addItemToOrder` funciona pero SOLO para órdenes en status OPEN. Después de `fireOrder` (→FIRED) no se pueden agregar items |
| **Qué falta** | Permitir agregar items a órdenes FIRED/SERVING. Nueva ronda de items queda en PENDING hasta próximo fire |
| **Modelos reutilizables** | Todos (Order, OrderItem, MenuItem) |
| **Cambios backend** | Modificar validación en `addItemToOrder`: aceptar status IN ('OPEN', 'FIRED', 'SERVING') |
| **Cambios frontend** | Botón "Agregar items" en detalle de orden FIRED/SERVING |
| **Cambios BD** | Ninguno |
| **Dependencias externas** | Ninguna |
| **Complejidad** | Baja |
| **Estimación** | 4h dev + 2h test |
| **Criterios de aceptación** | Mozo puede agregar items después de enviar primera comanda. Nuevos items quedan PENDING. Se puede hacer segundo fire |

---

## 6. Cambio y unión de mesas

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Order tiene `tableId`. Table tiene `zoneId` |
| **Qué falta** | Action `changeTable(orderId, newTableId)` + action `mergeOrders(orderIds[])` |
| **Cambios backend** | 2 nuevas actions. MergeOrders debe mover items y recalcular totales en transacción |
| **Cambios frontend** | Selector de mesa en detalle de orden. Botón "Unir mesas" |
| **Cambios BD** | Ninguno (tableId ya es editable) |
| **Complejidad** | Media |
| **Estimación** | 12h dev + 4h test |

---

## 7. División de cuentas

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Payment modelo con orderId. Actualmente 1 pago = 1 orden |
| **Qué falta** | Permitir múltiples pagos parciales por orden. UI para seleccionar items por comensal. Cálculo de subtotal por selección |
| **Cambios backend** | Modificar `registerPayment` para pagos parciales. Nueva lógica: orden CLOSED solo cuando sum(payments) >= subtotal. Action `splitOrder` que crea sub-órdenes o marca items por "tab" |
| **Cambios frontend** | Selector de items para cada pago. Progress bar de pago parcial |
| **Cambios BD** | Opcional: agregar `seatNumber` o `tabId` a OrderItem |
| **Complejidad** | Alta |
| **Estimación** | 24h dev + 6h test |

---

## 8. Pagos parciales y combinados

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Payment modelo con method enum (5 métodos). Solo 1 pago por orden actualmente |
| **Qué falta** | Permitir N pagos por orden con distintos métodos. Ej: $10.000 efectivo + $15.000 tarjeta. Orden cierra cuando sum >= total |
| **Cambios backend** | Modificar `registerPayment` para no cerrar orden si sum(payments) < subtotal. Nuevo check de cierre |
| **Cambios frontend** | Lista de pagos parciales registrados. Monto pendiente. Botón "Cerrar" cuando está completo |
| **Cambios BD** | Ninguno (Payment ya soporta múltiples por orderId) |
| **Complejidad** | Media |
| **Estimación** | 12h dev + 4h test |

---

## 9. Apertura, cierre y arqueo de caja

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Nada |
| **Qué falta** | Todo: modelo CashRegister (openedAt, closedAt, openingBalance, closingBalance, expectedBalance, difference, notes, userId). UI de apertura con monto inicial. UI de cierre con conteo de billetes. Reporte de diferencia |
| **Cambios backend** | Nuevo módulo `cashRegister` con actions: open, close, getCurrentShift. Vincular payments a shift activo |
| **Cambios frontend** | Nueva sección en /admin. Apertura al inicio de turno. Cierre con formulario de conteo |
| **Cambios BD** | Nuevas tablas: CashRegisterShift, CashRegisterCount. FK de Payment a shiftId |
| **Dependencias externas** | Ninguna |
| **Complejidad** | Alta |
| **Estimación** | 24h dev + 6h test |

---

## 10. Integración real con Mercado Pago

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Env vars (MP_ACCESS_TOKEN, MP_PUBLIC_KEY), enum MERCADOPAGO_LINK/QR, feature flag. Payment se marca APPROVED sin verificación |
| **Qué falta** | SDK mercadopago, creación de preferencia, webhook handler, verificación de estado, QR dinámico |
| **Cambios backend** | Nuevo: `src/lib/mercadopago.ts`, `src/app/api/webhooks/mp/route.ts`. Modificar `registerPayment` para crear preferencia y esperar webhook |
| **Cambios frontend** | Botón "Pagar con MP" que redirige a checkout. QR dinámico en pantalla |
| **Cambios BD** | Ninguno (mpPreferenceId y mpPaymentId ya existen en Payment) |
| **Dependencias externas** | npm `mercadopago`, Access Token productivo, certificación MP |
| **Complejidad** | Alta |
| **Estimación** | 40h dev + 10h test |

---

## 11. Facturación electrónica ARCA

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Nada |
| **Qué falta** | Todo: certificado digital AFIP, SDK, tipos de comprobante, punto de venta, CAE/CAEA, PDF, libro IVA |
| **Cambios BD** | Nuevas tablas: Invoice (invoiceNumber, cae, caeExpiry, type, amounts), InvoiceItem, TaxConfig |
| **Dependencias externas** | `afip.js`, certificado AFIP de la persona jurídica, punto de venta habilitado |
| **Complejidad** | Muy alta (regulatoria + técnica) |
| **Estimación** | 80h dev + 20h test + tiempo gestión AFIP |

---

## 12. Recuperación de contraseñas

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Modelo VerificationToken (Auth.js adapter). No se usa |
| **Qué falta** | Formulario "Olvidé mi contraseña", generación de token, email con link, página de reset, expiración de token |
| **Cambios backend** | Nuevas actions: `requestPasswordReset`, `resetPassword`. Integrar Resend para envío |
| **Cambios frontend** | 2 páginas: /forgot-password, /reset-password?token=X |
| **Cambios BD** | Ninguno (VerificationToken ya existe) |
| **Dependencias externas** | Resend (npm package + API key + dominio verificado) |
| **Complejidad** | Media |
| **Estimación** | 12h dev + 4h test |

---

## 13. Notificaciones WhatsApp y email

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Link wa.me (abre WhatsApp manual). Env vars de WA Cloud API. Env var RESEND_API_KEY |
| **Qué falta** | Resend integration, WA Cloud API integration, templates de mensaje, triggers en reservas/órdenes |
| **Email (Resend):** | Confirmación de reserva, reminder 24h, cancelación, bienvenida, cambio de password |
| **WhatsApp:** | Meta Business Account, número verificado, templates aprobados, webhook |
| **Complejidad** | Email: media. WhatsApp: alta (aprobación Meta) |
| **Estimación** | Email: 16h. WhatsApp: 40h + tiempo aprobación Meta |

---

## 14. Importación masiva CSV/Excel

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Nada |
| **Qué falta** | Upload de CSV/Excel, parsing, validación, preview, creación batch de items |
| **Cambios backend** | Nueva action: `importMenuItems(file)`. Usar `papaparse` o `xlsx` para parsing |
| **Cambios frontend** | Uploader en /admin/menu con preview de datos antes de importar |
| **Cambios BD** | Ninguno |
| **Dependencias externas** | npm `papaparse` o `xlsx` |
| **Complejidad** | Media |
| **Estimación** | 12h dev + 4h test |

---

## 15. Exportación de reportes

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Reportes en pantalla (ventas, reservas, top items) |
| **Qué falta** | Generación de CSV y PDF. Botones de descarga en /admin/reportes |
| **Cambios backend** | Actions o API routes para generar CSV (nativo Node.js) y PDF (`@react-pdf/renderer` o `pdfkit`) |
| **Cambios frontend** | Botones "Exportar CSV" y "Exportar PDF" en reportes |
| **Complejidad** | Baja-media |
| **Estimación** | 12h dev + 2h test |

---

## 16. Costos y rentabilidad por plato

| Aspecto | Detalle |
|---|---|
| **Qué existe** | RecipeIngredient (vincula plato→materia prima con quantity). RawMaterial tiene costPerUnit |
| **Qué falta** | Cálculo: sum(ingredient.quantity * rawMaterial.costPerUnit) = costo del plato. Margen = priceCents - costoCents. Vista de rentabilidad por categoría |
| **Cambios backend** | Query que calcula costos por receta. Puede ser computed field o vista |
| **Cambios frontend** | Nueva columna "Costo" y "Margen %" en listado de menú. Reporte de rentabilidad |
| **Cambios BD** | Ninguno (datos ya existen) |
| **Complejidad** | Baja |
| **Estimación** | 8h dev + 2h test |

---

## 17. Gestión de múltiples sucursales

| Aspecto | Detalle |
|---|---|
| **Qué existe** | UserRestaurant (many-to-many User↔Restaurant). Un usuario puede pertenecer a múltiples restaurantes. `loadUserContext()` toma el PRIMERO |
| **Qué falta** | Restaurant switcher UI. Selector en header/sidebar. Cambio de contexto sin re-login |
| **Cambios backend** | Action `switchRestaurant(restaurantId)` que actualiza el JWT. O pasar restaurantId por query param |
| **Cambios frontend** | Dropdown de restaurantes en el header. Mostrar nombre del restaurante activo |
| **Cambios BD** | Ninguno |
| **Complejidad** | Media |
| **Estimación** | 12h dev + 4h test |

---

## 18. Funcionamiento offline

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Nada |
| **Qué falta** | Service Worker, cache de datos esenciales (menú, mesas, órdenes abiertas), cola de operaciones offline, sync al reconectar |
| **Cambios** | PWA manifest, Service Worker con Workbox, IndexedDB para datos locales, cola de mutations |
| **Dependencias** | Workbox (Google), estrategia de conflicto sync |
| **Complejidad** | Muy alta |
| **Estimación** | 60h dev + 20h test |
| **Nota** | Considerar como Fase 4. Para MVP, documentar que se necesita internet |

---

## 19. Automatización de suscripciones comerciales

| Aspecto | Detalle |
|---|---|
| **Qué existe** | Model Plan con code (BASIC/PRO), priceCents, features (JSON). Restaurant tiene planId. No hay billing ni feature gating |
| **Qué falta** | Checkout de suscripción (MP Subscriptions API), cobro automático mensual, feature gating por plan, upgrade/downgrade, período de prueba con expiración, facturación |
| **Cambios backend** | Nuevo módulo `billing`. MP Subscriptions. Cron de verificación de pagos. Middleware de feature gating |
| **Cambios frontend** | Página de planes, checkout, gestión de suscripción, upgrade |
| **Cambios BD** | Nuevas tablas: Subscription (restaurantId, planId, status, currentPeriodStart/End, mpSubscriptionId), BillingEvent |
| **Dependencias** | MP Subscriptions API, facturación ARCA (opcional) |
| **Complejidad** | Muy alta |
| **Estimación** | 60h dev + 15h test |

---

## Resumen de esfuerzo

| # | Módulo | Complejidad | Horas | Necesario para 1er cliente? |
|---|---|---|---|---|
| 1 | Estados automáticos de mesas | Baja | 8h | ✅ Si |
| 2 | Comandas cocina (KDS básico) | Media | 20h | ✅ Si (si vende Nivel 3) |
| 3 | KDS avanzado (real-time) | Alta | 40h | No |
| 4 | Impresión térmica | Alta | 48h | No |
| 5 | Pedidos adicionales post-fire | Baja | 6h | ✅ Si |
| 6 | Cambio/unión de mesas | Media | 16h | No (nice-to-have) |
| 7 | División de cuentas | Alta | 30h | No |
| 8 | Pagos parciales/combinados | Media | 16h | No |
| 9 | Apertura/cierre de caja | Alta | 30h | No (si Nivel 1-2) |
| 10 | Mercado Pago | Alta | 50h | No para Nivel 1-2, si para Nivel 3 |
| 11 | Facturación ARCA | Muy alta | 100h | No |
| 12 | Recuperación de contraseña | Media | 16h | ✅ Si |
| 13 | Notificaciones email | Media | 16h | ✅ Si |
| 13b | Notificaciones WhatsApp | Alta | 40h | No |
| 14 | Importación CSV | Media | 16h | No (facilita onboarding) |
| 15 | Exportación reportes | Baja-media | 14h | No |
| 16 | Costos/rentabilidad | Baja | 10h | No |
| 17 | Multi-sucursal | Media | 16h | No |
| 18 | Offline | Muy alta | 80h | No |
| 19 | Suscripciones | Muy alta | 75h | No |

**Total para 1er cliente (mínimo):** ~66h (módulos 1, 2, 5, 12, 13)
**Total para 1er cliente (ideal):** ~116h (+ módulos 6, 9, 10)
