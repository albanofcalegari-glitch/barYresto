# 02 — Inventario Funcional Completo

**Fecha de auditoría:** 2026-12-14

---

## Resumen cuantitativo

| Métrica | Cantidad |
|---|---|
| Modelos Prisma | 25+ |
| Server Actions | 42 |
| Páginas / Rutas | 45+ |
| API Routes | 2 |
| Componentes compartidos | 6 |
| Módulos de negocio | 12 |
| Permisos RBAC | 33 |
| Roles | 6 |
| Variables de entorno | 27+ |

---

## Módulos de negocio

### 1. Autenticación (`src/lib/auth.ts`, `src/lib/rbac.ts`)

| Funcionalidad | Archivo | Estado |
|---|---|---|
| Login email/password | `src/app/login/page.tsx` | 🟢 Implementado |
| Session JWT | `src/lib/auth.ts` | 🟢 Implementado |
| Middleware host-routing | `src/middleware.ts` | 🟢 Implementado |
| Login redirect por rol | `src/app/login-redirect/page.tsx` | 🟢 Implementado |
| `requireSession()` | `src/lib/rbac.ts` | 🟢 Implementado |
| `requirePermission()` | `src/lib/rbac.ts` | 🟢 Implementado |
| `assertPermission()` | `src/lib/rbac.ts` | 🟢 Implementado |
| `requirePlatformAdmin()` | `src/lib/rbac.ts` | 🟢 Implementado |
| Recuperación de contraseña | — | 🔴 No existe |
| Email verification | — | 🔴 No existe |
| OAuth / social login | — | 🔴 No existe |
| Logout button | — | 🟡 No localizado en UI |

### 2. Registro (`src/modules/registration/`)

| Funcionalidad | Archivo | Estado |
|---|---|---|
| Self-registration | `actions.ts` | 🟢 Implementado |
| Validación slug único | `actions.ts:35` | 🟢 Implementado |
| Validación email único | `actions.ts:42` | 🟢 Implementado |
| Creación restaurante TRIAL | `actions.ts:50` | 🟢 Implementado |
| Clonación de roles globales | `actions.ts:60-80` | 🟢 Implementado |
| Creación user OWNER | `actions.ts:85-95` | 🟢 Implementado |
| Todo en transacción | `actions.ts:48` | 🟢 Implementado |

### 3. Reservas (`src/modules/reservations/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Crear reserva pública | `createPublicReservation` | 🟢 Implementado |
| Crear reserva backoffice | `createBackofficeReservation` | 🟢 Implementado |
| Confirmar reserva | `confirmReservation` | 🟢 Implementado |
| Cancelar reserva | `cancelReservation` | 🟢 Implementado |
| Marcar llegada | `markArrived` | 🟢 Implementado |
| Marcar no-show | `markNoShow` | 🟢 Implementado |
| Completar reserva | `completeReservation` | 🟢 Implementado |
| Asignar mesa | `assignTable` | 🟢 Implementado |
| Cancelar por token público | `cancelByToken` | 🟢 Implementado |
| Upsert de cliente | `createPublicReservation` | 🟢 Auto (email como key) |
| Incremento de visitas | `completeReservation` | 🟢 Implementado |
| Validación de horario | — | 🔴 No existe |
| Validación de capacidad | — | 🔴 No existe |
| Email de confirmación | — | 🔴 No existe |
| Reminder 24h | — | 🔴 No existe |

**UI:** Listado con filtro fecha/estado, contadores de resumen, tarjetas con acciones.

### 4. Órdenes (`src/modules/orders/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Abrir orden | `openOrder` | 🟢 Implementado |
| Agregar item | `addItemToOrder` | 🟢 Con snapshot de precio |
| Eliminar item | `removeItemFromOrder` | 🟢 Implementado |
| Enviar a cocina (fire) | `fireOrder` | 🟢 OPEN→FIRED |
| Pedir cuenta | `requestClose` | 🟢 →CLOSING |
| Registrar pago | `registerPayment` | 🟢 Cierra orden + descuenta stock |
| Cancelar orden | `cancelOrder` | 🟢 Implementado |
| Código secuencial | `openOrder` | 🟢 Auto-incremental por restaurante |
| Tipo DINE_IN/TAKEAWAY | Schema | 🟡 Enum existe, sin UI dedicada |
| Split payment | — | 🔴 No existe |
| Kitchen Display (KDS) | — | 🔴 No existe |
| Item status READY/DELIVERED | Schema | 🔴 Enums existen, nunca se setean |

**UI:** Grilla de órdenes con tabs por estado, detalle con items, formulario de cobro.

### 5. Menú (`src/modules/menu/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Crear categoría | `createCategory` | 🟢 Implementado |
| Editar categoría | `updateCategory` | 🟢 Implementado |
| Eliminar categoría | `deleteCategory` | 🟢 Con validación (no si tiene items) |
| Crear item | `createItem` | 🟢 Con parsing ARS |
| Editar item | `updateItem` | 🟢 Implementado |
| Eliminar item | `deleteItem` | 🟢 Implementado |
| Toggle disponibilidad | `toggleItemAvailability` | 🟢 Permiso específico |
| Imagen de plato | Upload a Cloudinary | 🟢 Implementado |
| Tags (etiquetas) | String array | 🟢 Implementado |
| Featured (destacado) | Boolean | 🟢 Implementado |
| Orden de categorías | `orderIndex` | 🟢 Auto-incremental |
| Importación masiva CSV | — | 🔴 No existe |
| Variantes / tamaños | — | 🔴 No existe |

**UI:** Lista de categorías con items en tabla, creación/edición en páginas dedicadas.

### 6. Salón (`src/modules/floor/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Crear zona | `createZone` | 🟢 Implementado |
| Editar zona | `updateZone` | 🟢 Implementado |
| Eliminar zona | `deleteZone` | 🟢 Con validación (no si tiene mesas) |
| Crear mesa | `createTable` | 🟢 Código uppercase, validación tenant |
| Editar mesa | `updateTable` | 🟢 Implementado |
| Eliminar mesa | `deleteTable` | 🟢 Con validación (no si tiene órdenes abiertas) |
| Editor visual (plano) | — | 🔴 Campos posX/posY existen, sin UI |
| Sync mesa↔orden | — | 🔴 Mesa no cambia estado al abrir/cerrar orden |

**UI:** Formulario de zonas inline, creación de mesas por zona, badges de estado.

### 7. Clientes (`src/modules/customers/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Crear cliente | `createCustomer` | 🟢 Implementado |
| Editar cliente | `updateCustomer` | 🟢 Implementado |
| Eliminar cliente | `deleteCustomer` | 🟢 Con validación (no si tiene reservas) |
| Búsqueda | UI | 🟢 Implementado |
| Contador de visitas | Auto en `completeReservation` | 🟢 Implementado |
| Historial de reservas | — | 🔴 No visible en UI |
| Historial de órdenes | — | 🔴 No visible en UI |

**UI:** Listado con búsqueda, creación inline, edición en página dedicada.

### 8. Usuarios / RBAC (`src/modules/users/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Invitar usuario | `inviteUser` | 🟢 Con role assignment |
| Cambiar rol | `changeUserRole` | 🟢 Implementado |
| Revocar acceso | `revokeUser` | 🟢 Elimina UserRestaurant |
| 33 permisos | `src/lib/permissions.ts` | 🟢 Definidos y usados |
| 6 roles | `src/lib/permissions.ts` | 🟢 Con asignaciones por defecto |
| Invitación por email | — | 🔴 No existe (password manual) |
| Multi-restaurant switcher | — | 🔴 No existe (toma el primero) |

**UI:** Formulario de invitación, tabla de miembros con cambio de rol/revocación, referencia de roles.

### 9. CMS / Sitio web (`src/modules/cms/`, `src/modules/media/`, `src/modules/hours/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Editar contenido (hero, about, etc.) | `updateSiteContent` | 🟢 Con audit log |
| Editar info restaurante | `updateRestaurantInfo` | 🟢 Con audit log |
| Galería: agregar imagen | `addMediaAsset` | 🟢 Implementado |
| Galería: eliminar imagen | `deleteMediaAsset` | 🟢 Con cleanup Cloudinary |
| Galería: reordenar | `reorderMediaAsset` | 🟢 Swap orderIndex |
| Horarios: guardar | `upsertBusinessHours` | 🟢 Delete-all + create-many |
| Días especiales: crear | `createSpecialDay` | 🟢 Upsert por fecha |
| Días especiales: eliminar | `deleteSpecialDay` | 🟢 Implementado |
| QR del menú | `src/app/admin/sitio/qr/page.tsx` | 🟢 PNG descargable |
| QR por mesa | — | 🔴 Marcado "Próximamente" |
| Colores personalizados | — | 🔴 Diseño fijo |
| Logo upload | — | 🔴 Campo no expuesto en UI |

**UI:** Editor CMS, uploader drag-drop, editor de horarios, generador QR.

### 10. Inventario (`src/modules/inventory/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| CRUD proveedores | `createSupplier`, `updateSupplier`, `deleteSupplier` | 🟢 Implementado |
| CRUD materias primas | `createRawMaterial`, `updateRawMaterial`, `deleteRawMaterial` | 🟢 Implementado |
| Recetas (BOM) | `addRecipeIngredient`, `removeRecipeIngredient` | 🟢 Implementado |
| Entrada de stock | `registerStockEntry` | 🟢 Con transacción |
| Descuento auto al cobrar | `deductStockForOrder` | 🟢 Auto en registerPayment |
| Alertas low stock | UI | 🟢 Indicadores visual (critical/low) |
| Punto de reorden | Model | 🟢 Campo reorderPoint |
| Historial movimientos | UI | 🟢 Filtro 7/15/30 días |
| Costo por unidad | Model | 🟢 Campo costPerUnit |
| Reporte de costos | — | 🔴 No existe |
| Alerta automática (email/push) | — | 🔴 Solo visual |

**UI:** Dashboard de inventario, CRUD de materias primas con indicadores de stock, proveedores, recetas agrupadas por categoría, movimientos de stock.

### 11. Platform / Super-admin (`src/modules/platform/`)

| Funcionalidad | Archivo / Action | Estado |
|---|---|---|
| Editar restaurante | `updateRestaurant` | 🟢 Implementado |
| Cambiar estado | `changeRestaurantStatus` | 🟢 ACTIVE/SUSPENDED/TRIAL |
| Eliminar restaurante | `deleteRestaurant` | 🟢 Hard delete |
| Crear restaurante | — | 🔴 Página existe, action NO |
| Dashboard métricas | `/platform` | 🟢 4 contadores globales |
| Listado restaurantes | `/platform/restaurants` | 🟢 Con stats |
| Listado usuarios | `/platform/users` | 🟢 Con membresías |
| Gestión de planes | — | 🔴 No existe |
| Billing / suscripciones | — | 🔴 No existe |

**UI:** Dashboard con métricas, tabla de restaurantes, detalle con edición y usuarios, tabla global de usuarios.

### 12. Reportes (`src/app/admin/reportes/`)

| Funcionalidad | Estado |
|---|---|
| Ventas del día | 🟢 Implementado |
| Ventas de la semana | 🟢 Implementado |
| Ventas del mes | 🟢 Implementado |
| Reservas del mes por estado | 🟢 Implementado |
| Órdenes del mes | 🟢 Implementado |
| Clientes totales | 🟢 Implementado |
| Top 10 productos | 🟢 Implementado |
| Ticket promedio | 🔴 No calculado |
| Desglose por método de pago | 🔴 No existe |
| Ventas por mozo | 🔴 No existe |
| Exportación CSV/PDF | 🔴 No existe |
| Gráficos | 🔴 Solo texto/números |

---

## API Endpoints

| Método | Ruta | Autenticación | Descripción |
|---|---|---|---|
| GET/POST | `/api/auth/[...nextauth]` | — | Handler NextAuth |
| POST | `/api/upload` | Si (sesión) | Upload imagen a Cloudinary |

---

## Componentes compartidos

| Componente | Archivo | Uso |
|---|---|---|
| `Brand` | `src/components/brand.tsx` | Logo/icono Qngine en headers |
| `CopyUrlBanner` | `src/components/copy-url-banner.tsx` | Banner con URL copiable del sitio público |
| `ImageUpload` | `src/components/image-upload.tsx` | Uploader de imágenes (menú, galería) |
| `SafeForm` | `src/components/safe-form.tsx` | Wrapper de form con server action + error handling |
| `ThemeProvider` | `src/components/theme-provider.tsx` | Dark/light mode (next-themes) |
| `ThemeToggle` | `src/components/theme-toggle.tsx` | Botón toggle de tema |

---

## Utilidades

| Utilidad | Archivo | Función |
|---|---|---|
| `cn()` | `src/lib/utils.ts` | Merge de clases Tailwind |
| `formatMoney()` | `src/lib/utils.ts` | Formato moneda (Intl.NumberFormat) |
| `formatDualMoney()` | `src/lib/utils.ts` | Display doble moneda |
| `generateQrDataUrl()` | `src/lib/qr.ts` | QR como data URL |
| `generateQrSvg()` | `src/lib/qr.ts` | QR como SVG |
| `uploadImage()` | `src/lib/cloudinary.ts` | Upload a Cloudinary |
| `deleteImage()` | `src/lib/cloudinary.ts` | Eliminar de Cloudinary |
| `loadUserContext()` | `src/lib/auth.ts` | Carga membresía del usuario |
| `getCurrentRestaurantId()` | `src/lib/tenant.ts` | ID del restaurante actual |
| `requireCurrentRestaurant()` | `src/lib/tenant.ts` | Restaurante actual o error |
| `getPublicRestaurantBySlug()` | `src/lib/tenant.ts` | Restaurante público por slug |
| `createSafeAction()` | `src/lib/action-utils.ts` | Wrapper de server action con Zod |
