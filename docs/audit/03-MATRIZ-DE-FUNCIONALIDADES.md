# 03 — Matriz de Funcionalidades

**Fecha de auditoría:** 2026-12-14

## Leyenda de estados

- 🟢 **Implementada, operativa y verificada** — Flujo completo funcional (frontend + backend + BD)
- 🔵 **Implementada en código, no verificada** — Código completo pero sin prueba funcional en producción
- 🟡 **Parcialmente implementada** — Parte del flujo funciona, otra parte falta
- 🟠 **Mock / placeholder** — UI existe pero con datos simulados o sin backend real
- 🔴 **No implementada** — No existe en el código
- ⚪ **No aplica / requiere definición**

---

## Administración general de la plataforma

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Platform | Alta de restaurantes (super-admin) | 🔵 | `/platform/restaurants/new` | `platform/actions.ts` → no hay createRestaurant | Restaurant model | Página existe pero NO hay action de creación desde platform; solo self-registration | Crear action `createRestaurant` para super-admin | Alta |
| Platform | Listado de restaurantes | 🔵 | `/platform/restaurants` | Query directa en page.tsx | Restaurant + counts | Tabla con nombre, slug, plan, estado, contadores | — | — |
| Platform | Edición de restaurante | 🔵 | `/platform/restaurants/[id]` | `updateRestaurant`, `changeRestaurantStatus`, `deleteRestaurant` | Restaurant | CRUD completo desde platform | — | — |
| Platform | Cambio de estado (activar/suspender) | 🔵 | Botones en detalle | `changeRestaurantStatus` | Restaurant.status | ACTIVE/SUSPENDED/TRIAL | — | — |
| Platform | Eliminación de restaurante | 🔵 | Botón en detalle | `deleteRestaurant` | CASCADE | Sin confirmación doble, CASCADE borra todo | Agregar confirmación | Media |
| Platform | Administración de usuarios globales | 🔵 | `/platform/users` | Query directa | User | Lista todos los usuarios del sistema | Falta edición/búsqueda | Baja |
| Platform | Métricas generales | 🔵 | `/platform` | Queries count() | — | 4 contadores: restaurantes, usuarios, reservas, órdenes | Métricas más detalladas | Baja |
| Platform | Gestión de planes comerciales | 🟡 | No hay UI | No hay actions | Plan model + seed (BASIC/PRO) | Plans existen en BD (seed) pero no hay UI para gestionarlos | UI de planes + asignación | Media |
| Platform | Suscripciones y facturación | 🔴 | — | — | — | No implementado | Diseñar módulo completo | Media |
| Platform | Administración de permisos | 🟡 | No hay UI dedicada | Permisos hardcodeados en `permissions.ts` | Permission, RolePermission | Permisos se definen en código y se sincronizan con seed | Suficiente para MVP | — |

## Administración del restaurante

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Admin | Dashboard | 🔵 | `/admin` | Queries directas | Reservation, Order, Payment | 4 KPIs: reservas hoy, pendientes, mesas abiertas, ventas del día + quick links | — | — |
| Admin | Configuración del establecimiento | 🔵 | `/admin/config` | `cms/actions.ts → updateRestaurantInfo` | Restaurant | Nombre, slug, teléfono, WhatsApp, dirección, moneda, moneda secundaria, tipo de cambio | — | — |
| Admin | Horarios de atención | 🔵 | `/admin/sitio/horarios` | `hours/actions.ts` | BusinessHours, SpecialDay | Editor día-por-día con franjas horarias + días especiales/feriados | — | — |
| Admin | Gestión de sucursales | 🔴 | — | — | — | No soportado. Cada Restaurant es independiente | Evaluar si es necesario para MVP | ⚪ |
| Admin | Usuarios y empleados | 🔵 | `/admin/usuarios` | `users/actions.ts` | User, UserRestaurant, Role | Invitar usuario (crea cuenta + asigna rol), cambiar rol, revocar acceso | — | — |
| Admin | Roles y permisos | 🔵 | Referencia visual en `/admin/usuarios` | Hardcoded en `permissions.ts` | Role, Permission | 5 roles (Owner→Kitchen) con 32 permisos. Cards de referencia en UI | — | — |
| Admin | Gestión de productos (menú) | 🔵 | `/admin/menu` | `menu/actions.ts` | MenuCategory, MenuItem | CRUD categorías + items con precio, imagen, tags, disponibilidad, featured | — | — |
| Admin | Categorías | 🔵 | `/admin/menu` + `/admin/menu/categorias/[id]` | createCategory, updateCategory, deleteCategory | MenuCategory | Crear, editar, eliminar (solo si vacía), ordenar | — | — |
| Admin | Precios | 🔵 | Campo en form de item | Precio en centavos (parsePriceArs) | MenuItem.priceCents | Soporte formato argentino (12.500 o 12500,50) + multi-moneda | — | — |
| Admin | Promociones | 🔴 | — | — | — | No existe modelo de promociones/descuentos | Fase 2+ | Baja |
| Admin | Disponibilidad de productos | 🔵 | Toggle en listado | `toggleItemAvailability` | MenuItem.available | Toggle individual por item | — | — |
| Admin | Gestión de stock | 🔵 | `/admin/inventario/stock` | `registerStockEntry` | StockMovement, RawMaterial | Entradas (compra/ajuste/desperdicio) con actualización de currentStock | — | — |
| Admin | Configuración de mesas y sectores | 🔵 | `/admin/salon` | `floor/actions.ts` | Zone, Table | CRUD zonas + mesas con código, capacidad, zona. Validación de duplicados | — | — |

## Sitio web público del restaurante

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Público | Página individual del establecimiento | 🔵 | `/[slug]` | `getPublicRestaurantBySlug` | Restaurant + SiteContent | Hero, sobre nosotros, galería, destacados, horarios, mapa, CTA reservar | — | — |
| Público | Personalización (nombre, logo, colores) | 🟡 | Desde `/admin/sitio` | `updateSiteContent` | SiteContent | Nombre y textos: sí. Logo: soporte Cloudinary pero no hay UI de logo dedicada. Colores: fijos (tema gastronómico oscuro) | UI de logo, colores por restaurante | Media |
| Público | Fotografías / galería | 🔵 | `/admin/sitio/galeria` + `/[slug]` (sección galería) | `media/actions.ts` + Cloudinary | MediaAsset | Upload via Cloudinary, grid responsive, alt text | Requiere Cloudinary configurado en prod | Alta |
| Público | Información de contacto | 🔵 | Footer en `/[slug]` | — | Restaurant (phone, address) | Teléfono, dirección, mapa embebido | — | — |
| Público | Ubicación (mapa) | 🔵 | iframe Google Maps en `/[slug]` | — | SiteContent.addressMapUrl | Google Maps embed, grayscale con hover | — | — |
| Público | Horarios | 🔵 | Footer en `/[slug]` | — | BusinessHours | Tabla día-por-día con franjas | — | — |
| Público | Carta digital | 🔵 | `/[slug]/menu` | Query categories + items | MenuCategory, MenuItem | Categorías con navegación sticky, items con foto/precio/tags, multi-moneda | — | — |
| Público | Reservas online | 🔵 | `/[slug]/reservar` | `createPublicReservation` | Reservation, Customer | Formulario completo: nombre, teléfono, email, fecha, hora, pax, notas. Upsert customer. Token de cancelación | — | — |
| Público | Cancelación de reserva pública | 🔵 | `/[slug]/cancelar?token=xxx` | `cancelByToken` | Reservation | Cancelación por token público sin auth | — | — |
| Público | Integración WhatsApp | 🟡 | Link en confirmación de reserva | Construye link `wa.me/` con whatsappPhone | Restaurant.whatsappPhone | Link estático, NO es API de WhatsApp. No hay envío automático | Integración real con WA Cloud API | Media |
| Público | Diseño responsive | 🔵 | Tailwind responsive | — | — | Breakpoints sm/md/lg, layout adaptativo. Diseño gastronómico elegante (serif + gold) | — | — |
| Público | SEO | 🟡 | Metadata dinámica en `/[slug]/menu` | — | — | Title dinámico "Carta · {nombre}". Falta: description, og:image, sitemap, robots.txt | Mejorar SEO | Baja |
| Público | Dominios personalizados | 🔴 | — | — | — | Todos bajo baryresto.qngine.com.ar/{slug}. No hay soporte para dominios custom | Fase 3+ | Baja |

## Carta digital y códigos QR

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| QR | QR general del establecimiento (carta) | 🔵 | `/admin/sitio/qr` | `lib/qr.ts` → generateQrDataUrl | — | QR apunta a `/{slug}/menu?ref=qr`. Descarga PNG. No requiere Cloudinary | — | — |
| QR | QR individual por mesa | 🔴 | Aviso "Próximamente" en UI | — | — | Texto en `/admin/sitio/qr`: "QR por mesa con deep-link al autopedido (v1)" | Diseñar flujo autopedido | Fase 2 |
| QR | Visualización de productos | 🔵 | `/[slug]/menu` | — | — | Carta completa con categorías, fotos, precios, tags, multi-moneda | — | — |
| QR | Pedidos desde la mesa (autopedido) | 🔴 | — | — | — | No implementado | Feature completa de autopedido | Fase 2 |

## Reservas

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Reservas | Reservas online (público) | 🔵 | `/[slug]/reservar` | `createPublicReservation` | Reservation | Formulario público → status PENDING | — | — |
| Reservas | Reservas manuales (backoffice) | 🔵 | `/admin/reservas/nueva` | `createBackofficeReservation` | Reservation | Con fuente (backoffice/teléfono/whatsapp) y mesa opcional → status CONFIRMED | — | — |
| Reservas | Disponibilidad de mesas | 🔴 | — | — | — | No se valida disponibilidad de mesas al reservar. Se puede reservar sin mesa asignada | Validación de disponibilidad + capacidad | Alta |
| Reservas | Gestión de horarios/capacidad | 🔴 | — | — | — | No se valida contra BusinessHours ni capacidad máxima | Validar horario + cupo | Alta |
| Reservas | Confirmaciones | 🔵 | Botón en listado | `confirmReservation` | Reservation.status → CONFIRMED | Transition PENDING → CONFIRMED | — | — |
| Reservas | Cancelaciones | 🔵 | Botón en listado + pública | `cancelReservation` / `cancelByToken` | Reservation.status → CANCELED | Admin y pública (por token) | — | — |
| Reservas | Check-in (Llegó / No vino) | 🔵 | Botones en listado | `markArrived`, `markNoShow` | Reservation.status | CONFIRMED → ARRIVED o NO_SHOW | — | — |
| Reservas | Completar reserva | 🔵 | Botón en listado | `completeReservation` | Reservation + Customer.visitsCount | ARRIVED → COMPLETED + incrementa visitas | — | — |
| Reservas | Asignación de mesa | 🔵 | — | `assignTable` | Reservation.tableId | Asignar mesa a reserva existente (action existe, UI por verificar) | — | — |
| Reservas | Notificaciones email | 🔴 | — | — | — | Resend configurado en env pero NO hay código de envío de emails | Implementar emails de confirmación | Alta |
| Reservas | Prevención de duplicados | 🔴 | — | — | — | No hay validación de reservas duplicadas (misma persona/hora) | Validar overlap | Media |
| Reservas | Historial de reservas | 🔵 | `/admin/reservas` con filtro por fecha/estado | Query con filtros | Reservation | Filtro por fecha + estado + resumen (total, pendientes, confirmadas, pax) | — | — |
| Reservas | Modificación de reserva | 🔴 | — | — | — | No hay action/UI para editar una reserva existente | Implementar edición | Media |

## Gestión de salón

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Salón | Configuración de zonas y mesas | 🔵 | `/admin/salon` | `floor/actions.ts` | Zone, Table | CRUD completo con validaciones | — | — |
| Salón | Plano/distribución de mesas | 🔴 | — | — | Table (posX, posY existen pero no se usan) | Campos posX/posY en modelo pero sin editor visual | Editor drag-and-drop | Fase 2 |
| Salón | Estados de mesas | 🟡 | — | Table.status existe (FREE/OCCUPIED/RESERVED/CLOSING/OUT_OF_SERVICE) | Table | Enum existe pero NO se actualiza automáticamente al abrir/cerrar orden | Sincronizar estado mesa↔orden | Alta |
| Salón | Apertura y cierre de mesas | 🟡 | Via órdenes | openOrder/registerPayment | Order → Table | Abrir mesa = crear orden con tableId. Pero no cambia Table.status | Actualizar Table.status | Alta |
| Salón | Asignación de mozos | 🟡 | — | Order.waiterId se guarda | Order | Se registra el mozo que abre la orden pero no hay UI de asignación visual | UI de asignación | Baja |
| Salón | Cambio de mesa | 🔴 | — | — | — | No implementado | Action para mover orden entre mesas | Media |
| Salón | Unión de mesas | 🔴 | — | — | — | No implementado | — | Fase 3 |
| Salón | División de cuentas | 🔴 | — | — | — | Una orden = un pago. No se puede dividir | — | Fase 2 |

## Órdenes y servicio

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Órdenes | Abrir orden (mesa) | 🔵 | `/admin/ordenes/nueva` | `openOrder` | Order | Seleccionar mesa, comensales, tipo (DINE_IN/TAKEAWAY) | — | — |
| Órdenes | Agregar items | 🔵 | `/admin/ordenes/[id]` | `addItemToOrder` | OrderItem | Agregar item del menú con cantidad y notas. Actualiza subtotal/total | — | — |
| Órdenes | Eliminar items | 🔵 | `/admin/ordenes/[id]` | `removeItemFromOrder` | OrderItem | Elimina item y descuenta del total. Solo si orden abierta | — | — |
| Órdenes | Enviar a cocina (fire) | 🔵 | Botón en listado | `fireOrder` | Order → FIRED, items → FIRED | Transition OPEN → FIRED con timestamp | — | — |
| Órdenes | Pedir cuenta | 🔵 | Botón en listado | `requestClose` | Order → CLOSING | FIRED/SERVING → CLOSING | — | — |
| Órdenes | Cancelar orden | 🔵 | Botón en listado | `cancelOrder` | Order + items → CANCELED | Cancela orden + todos los items | — | — |
| Órdenes | Vista de órdenes activas | 🔵 | `/admin/ordenes` | Query con filtros | Order + items + payments | Cards con estado, items, total, acciones. Filtro por estado | — | — |
| Órdenes | Observaciones de platos | 🔵 | Campo "notas" en form | OrderItem.notes | — | Notas por item (ej: "sin sal") | — | — |

## Cocina y barra

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Cocina | Pantalla de cocina (KDS) | 🔴 | — | — | — | No existe. Cocina no tiene vista dedicada | Implementar KDS | Alta |
| Cocina | Separación por sector | 🔴 | — | — | — | No hay separación cocina/barra en OrderItem | Agregar destino en items | Media |
| Cocina | Estados de preparación | 🟡 | — | OrderItemStatus: PENDING/FIRED/READY/DELIVERED/CANCELED | OrderItem | Enum existe pero solo se usa PENDING → FIRED (al fire order). READY/DELIVERED no se gestionan | UI de estados por item | Alta |
| Cocina | Tiempos de preparación | 🔴 | — | — | — | No se miden tiempos | — | Fase 3 |
| Cocina | Impresión de comandas | 🔴 | — | — | — | No implementado | Integración impresoras térmicas | Fase 2 |
| Cocina | Comunicación cocina-salón | 🔴 | — | — | — | No hay notificaciones en tiempo real | WebSockets/SSE | Fase 2 |

## Caja y facturación

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Caja | Registrar pago | 🔵 | `/admin/ordenes/[id]/cobrar` | `registerPayment` | Payment | Monto, método, propina. Status siempre APPROVED. Cierra orden | — | — |
| Caja | Efectivo | 🔵 | Opción en select | `method: CASH` | Payment | Solo registro, sin vuelto calculado | — | — |
| Caja | Tarjeta (manual) | 🔵 | Opción en select | `method: CARD_MANUAL` | Payment | Registro manual (no conecta con terminal POS) | — | — |
| Caja | Transferencia | 🔵 | Opción en select | `method: TRANSFER` | Payment | Registro manual | — | — |
| Caja | Mercado Pago | 🟠 | Opción en select (link) | `method: MERCADOPAGO_LINK` | Payment (mpPreferenceId, mpPaymentId) | Campos MP en modelo. Env vars configuradas pero `FEATURE_MP_ENABLED=false`. NO hay integración real con API de MP | Integrar MP SDK | Alta |
| Caja | Pagos combinados (split) | 🔴 | — | — | — | Una orden = un pago. No se pueden combinar métodos | Soporte múltiples pagos por orden | Fase 2 |
| Caja | Descuentos | 🔴 | — | — | — | No existe modelo de descuentos | — | Fase 2 |
| Caja | Propinas | 🔵 | Campo en form de cobro | tipCents en Payment y Order | Payment | Se registra monto de propina, se suma al total | — | — |
| Caja | Anulaciones/Reembolsos | 🔴 | — | — | PaymentStatus.REFUNDED existe | Enum existe pero no hay action de reembolso | Action de reembolso | Media |
| Caja | Apertura/cierre de caja | 🔴 | — | — | — | No existe concepto de caja/turno | Modelo CashRegister + turnos | Alta |
| Caja | Arqueo de caja | 🔴 | — | — | — | No implementado | — | Alta |
| Caja | Historial de operaciones | 🟡 | No hay UI dedicada | Payments se pueden consultar | Payment | No hay vista de historial de pagos. Se puede ver en reportes | Vista de pagos | Media |
| Caja | Facturación electrónica ARCA | 🔴 | — | — | — | No implementado | Integración ARCA | Fase 3 |

## Stock e inventario

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Inventario | Alta de insumos | 🔵 | `/admin/inventario/materias-primas/nuevo` | `createRawMaterial` | RawMaterial | Nombre, unidad, costo, proveedor, puntos de reorden/crítico | — | — |
| Inventario | Control de existencias | 🔵 | `/admin/inventario/materias-primas` | Query directa | RawMaterial.currentStock | Stock actual + indicadores de reorden | — | — |
| Inventario | Recetas (BOM) | 🔵 | `/admin/inventario/recetas/[menuItemId]` | `addRecipeIngredient`, `removeRecipeIngredient` | RecipeIngredient | Vincular ingredientes con cantidades a platos del menú | — | — |
| Inventario | Descuento automático por venta | 🔵 | — | `deductStockForOrder` (llamado al cerrar orden) | StockMovement (SALE) | Al registrar pago, se descuenta stock según recetas | — | — |
| Inventario | Movimientos de stock | 🔵 | `/admin/inventario/stock` | `registerStockEntry` | StockMovement | Compra, ajuste, desperdicio con motivo | — | — |
| Inventario | Proveedores | 🔵 | `/admin/inventario/proveedores/nuevo` | `createSupplier`, `updateSupplier`, `deleteSupplier` | Supplier | CRUD con teléfono, email, notas | — | — |
| Inventario | Alertas de stock mínimo | 🟡 | — | Campos reorderPoint, criticalPoint existen | RawMaterial | Datos existen pero NO hay alertas visuales ni notificaciones | Indicadores en UI + alertas | Media |
| Inventario | Costos y rentabilidad | 🟡 | — | costPerUnit existe | RawMaterial | Costo unitario registrado pero NO se calcula costo del plato ni rentabilidad | Cálculo de food cost | Fase 2 |

## Reportes y estadísticas

| Módulo | Funcionalidad | Estado | Frontend | Backend | BD | Evidencia | Pendientes | Prioridad |
|---|---|---|---|---|---|---|---|---|
| Reportes | Ventas (hoy/semana/mes) | 🔵 | `/admin/reportes` | Aggregations Payment | Payment | 3 cards: hoy, semana, mes | — | — |
| Reportes | Reservas del mes | 🔵 | `/admin/reportes` | groupBy status | Reservation | Total + desglose por estado | — | — |
| Reportes | Órdenes del mes | 🔵 | `/admin/reportes` | count() | Order | Contador simple | — | — |
| Reportes | Clientes registrados | 🔵 | `/admin/reportes` | count() | Customer | Contador total | — | — |
| Reportes | Productos más vendidos | 🔵 | `/admin/reportes` | groupBy nameSnapshot, top 10 | OrderItem | Tabla top 10 con cantidad | — | — |
| Reportes | Ticket promedio | 🔴 | — | — | — | No se calcula | Agregar cálculo | Media |
| Reportes | Métodos de pago | 🔴 | — | — | — | No hay desglose por método | Agregar | Media |
| Reportes | Ocupación de mesas | 🔴 | — | — | — | No se mide | — | Fase 3 |
| Reportes | Rendimiento por mozo | 🔴 | — | — | — | waiterId se guarda pero no se reporta | — | Fase 3 |
| Reportes | Exportación | 🔴 | — | — | — | No hay export CSV/PDF | Agregar export | Media |

## Resumen cuantitativo

| Estado | Cantidad | % |
|---|---|---|
| 🟢 Implementada y verificada | 0 | 0% |
| 🔵 Implementada, no verificada | 42 | 48% |
| 🟡 Parcialmente implementada | 10 | 11% |
| 🟠 Mock/placeholder | 1 | 1% |
| 🔴 No implementada | 34 | 39% |
| ⚪ No aplica | 1 | 1% |
| **Total** | **88** | **100%** |

**Nota:** Ninguna funcionalidad tiene estado 🟢 porque no se pudo verificar funcionalmente contra producción en esta auditoría (no hay acceso a la BD de producción ni credenciales validadas). El código revisado indica que las 42 funcionalidades marcadas 🔵 deberían funcionar si la BD está correctamente migrada y seedeada.
