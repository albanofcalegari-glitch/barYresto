# 05 — Simulación de Onboarding de Cliente

**Fecha de auditoría:** 2026-12-14

---

## Flujo paso a paso: desde el alta hasta la primera venta

### Paso 1 — Crear el establecimiento

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | Opción A: Self-registration en `/registro` (el cliente lo hace solo). Opción B: Super-admin desde `/platform/restaurants/new` |
| **Intervención técnica?** | No para Opción A. Para Opción B, el super-admin necesita crear manualmente (la action `createRestaurant` desde platform NO existe — solo hay updateRestaurant) |
| **Bloqueo?** | Opción B tiene un bloqueo: la página `/platform/restaurants/new` existe pero NO hay action de creación backend. Solo funciona el self-registration |
| **Qué falta?** | Action de creación de restaurante desde platform, o guiar al cliente a usar `/registro` |

### Paso 2 — Configurar datos del establecimiento

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/config` (nombre, slug, teléfono, WhatsApp, dirección, moneda, moneda secundaria, tipo de cambio) |
| **Intervención técnica?** | No |
| **Bloqueo?** | Ninguno |
| **Qué falta?** | Logo (campo existe en BD pero no hay UI de upload de logo). Colores personalizados (no soportado) |

### Paso 3 — Crear el usuario administrador

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si (automático con self-registration) |
| **Desde dónde?** | El registro en `/registro` crea automáticamente el usuario como OWNER del restaurante |
| **Intervención técnica?** | No |
| **Bloqueo?** | Si se usa platform para crear el restaurante, habría que crear el owner manualmente (no hay flow para eso desde platform) |
| **Qué falta?** | Nada si se usa self-registration |

### Paso 4 — Cargar productos y precios

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/menu` → crear categorías → crear items con nombre, descripción, precio, imagen, tags, featured, disponibilidad |
| **Intervención técnica?** | No |
| **Bloqueo?** | La carga de imágenes requiere Cloudinary configurado. Sin Cloudinary, los items se crean sin foto |
| **Qué falta?** | Importación masiva (CSV). Cargar 50+ platos uno por uno es tedioso |

### Paso 5 — Configurar la carta digital

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si (automático) |
| **Desde dónde?** | La carta se genera automáticamente desde los items del menú en `/[slug]/menu` |
| **Intervención técnica?** | No |
| **Bloqueo?** | Ninguno |
| **Qué falta?** | Nada. Las categorías se muestran en orden, items con foto/precio/tags |

### Paso 6 — Configurar mesas

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/salon` → crear zonas (Salón, Patio, Barra) → crear mesas con código y capacidad |
| **Intervención técnica?** | No |
| **Bloqueo?** | Ninguno |
| **Qué falta?** | Editor visual de distribución (posX/posY existen en modelo pero sin UI) |

### Paso 7 — Crear usuarios y empleados

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/usuarios` → formulario de invitación (nombre, email, contraseña, rol) |
| **Intervención técnica?** | No |
| **Bloqueo?** | La contraseña la define el owner al invitar (no hay invitación por email con link de activación). El owner debe comunicar la contraseña al empleado manualmente |
| **Qué falta?** | Invitación por email con link de creación de contraseña |

### Paso 8 — Generar códigos QR

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si (QR general) |
| **Desde dónde?** | `/admin/sitio/qr` → genera QR de la carta, descargable como PNG |
| **Intervención técnica?** | No |
| **Bloqueo?** | Solo QR general. No hay QR por mesa |
| **Qué falta?** | QR por mesa (marcado como "Próximamente" en la UI) |

### Paso 9 — Publicar su sitio web

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si (automático al crear el restaurante) |
| **Desde dónde?** | El sitio se publica automáticamente en `baryresto.qngine.com.ar/{slug}`. Contenido editable desde `/admin/sitio` |
| **Intervención técnica?** | No |
| **Bloqueo?** | El sitio es público desde el momento de la creación (incluso sin contenido cargado). No hay botón "publicar/despublicar" |
| **Qué falta?** | Opción de mantener el sitio en modo borrador hasta que esté listo |

### Paso 10 — Recibir una reserva

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | Un cliente accede a `/{slug}/reservar` y completa el formulario. Queda como PENDING |
| **Intervención técnica?** | No |
| **Bloqueo?** | No hay validación de horario ni capacidad. El cliente puede reservar a las 3am un lunes cerrado. No se envía email de confirmación |
| **Qué falta?** | Validación de horarios y capacidad, emails de notificación |

### Paso 11 — Abrir una mesa

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/ordenes/nueva` → seleccionar mesa, comensales, tipo |
| **Intervención técnica?** | No |
| **Bloqueo?** | No se actualiza el estado de la mesa a OCCUPIED |
| **Qué falta?** | Sincronización automática mesa↔orden |

### Paso 12 — Cargar un pedido

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/ordenes/[id]` → agregar items del menú con cantidad y notas |
| **Intervención técnica?** | No |
| **Bloqueo?** | Ninguno |
| **Qué falta?** | Búsqueda de productos (actualmente se selecciona de un listado) |

### Paso 13 — Enviar el pedido a cocina

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si (como registro) |
| **Desde dónde?** | Botón "Enviar a cocina" en `/admin/ordenes` cambia estado a FIRED |
| **Intervención técnica?** | No |
| **Bloqueo?** | No hay pantalla de cocina (KDS). La cocina no tiene forma de ver los pedidos |
| **Qué falta?** | Vista de cocina (KDS) para que el personal vea y gestione los pedidos |

### Paso 14 — Registrar el cobro

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | "Pedir cuenta" → `/admin/ordenes/[id]/cobrar` → método, monto, propina → "Registrar pago" |
| **Intervención técnica?** | No |
| **Bloqueo?** | Ninguno para efectivo/tarjeta/transferencia. Mercado Pago no está integrado |
| **Qué falta?** | Integración real con MP. Vuelto calculado para efectivo |

### Paso 15 — Cerrar la mesa

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si (automático al pagar) |
| **Desde dónde?** | Al registrar el pago, la orden pasa a CLOSED automáticamente. Se descuenta stock |
| **Intervención técnica?** | No |
| **Bloqueo?** | La mesa no vuelve a estado FREE (Table.status no se actualiza) |
| **Qué falta?** | Actualizar Table.status al cerrar orden |

### Paso 16 — Consultar reporte de ventas

| Aspecto | Detalle |
|---|---|
| **Posible hoy?** | Si |
| **Desde dónde?** | `/admin/reportes` → ventas del día/semana/mes, reservas, órdenes, clientes, top 10 productos |
| **Intervención técnica?** | No |
| **Bloqueo?** | Ninguno |
| **Qué falta?** | Ticket promedio, desglose por método de pago, exportación |

---

## Resumen del flujo de onboarding

| Paso | Posible? | Sin intervención técnica? | Funciona bien? |
|---|---|---|---|
| 1. Crear establecimiento | Si | Si (via /registro) | Si |
| 2. Configurar datos | Si | Si | Falta logo |
| 3. Crear admin | Si (auto) | Si | Si |
| 4. Cargar productos | Si | Si | Tedioso sin import |
| 5. Carta digital | Si (auto) | Si | Si |
| 6. Configurar mesas | Si | Si | Si |
| 7. Crear empleados | Si | Si | Contraseña manual |
| 8. Generar QR | Si | Si | Solo general |
| 9. Publicar sitio | Si (auto) | Si | Sin modo borrador |
| 10. Recibir reserva | Si | Si | Sin validar horario/cupo |
| 11. Abrir mesa | Si | Si | Mesa no cambia estado |
| 12. Cargar pedido | Si | Si | Si |
| 13. Enviar a cocina | Parcial | Si | Sin pantalla de cocina |
| 14. Registrar cobro | Si | Si | Sin MP real |
| 15. Cerrar mesa | Si (auto) | Si | Mesa no libera estado |
| 16. Consultar reportes | Si | Si | Básico pero funcional |

**Conclusión:** Los 16 pasos son posibles sin intervención técnica directa en la base de datos. El flujo completo funciona de punta a punta para un escenario básico (sin MP ni cocina). Los gaps más importantes son: falta de pantalla de cocina (el personal necesita ver pedidos), falta de validación de reservas (horario + cupo), y falta de integración real con Mercado Pago.
