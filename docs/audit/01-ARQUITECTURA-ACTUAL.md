# 01 — Arquitectura Actual

**Fecha de auditoría:** 2026-12-14
**Último commit:** a15addc (2026-05-18) — `feat: multi-currency support with dual price display`

---

## Ubicación del proyecto

- **Local:** `C:\Users\DELL\Desktop\proyectos python\baryresto`
- **Repositorio:** https://github.com/albanofcalegari-glitch/barYresto.git
- **Rama activa:** `main` (única rama)
- **Commits totales:** 20 (2026-05-03 → 2026-05-18)
- **Archivos sin commitear:** `links.txt` (untracked)

## Stack tecnológico

| Componente | Tecnología | Versión |
|---|---|---|
| Framework | Next.js (App Router) | 14.2.15 |
| Lenguaje | TypeScript | 5.6.3 |
| ORM | Prisma | 5.22.0 |
| Base de datos | PostgreSQL | 16-alpine (Docker) |
| Autenticación | Auth.js (NextAuth) | 5.0.0-beta.22 |
| CSS | Tailwind CSS | 3.4.14 |
| Validación | Zod | 3.23.8 |
| Formularios | React Hook Form | 7.53.1 |
| Imágenes | Cloudinary SDK + sharp | 2.9.0 / 0.34.5 |
| QR | qrcode | 1.5.4 |
| Package manager | pnpm | 10.33.0 |
| Runtime | Node.js | 20-alpine |
| Containerización | Docker + Docker Compose | — |
| Reverse proxy | nginx | — |
| DNS/SSL | Cloudflare | — |

## Arquitectura de la aplicación

### Monolito Next.js con routing por host

La aplicación es un **único proyecto Next.js** que sirve tres dominios diferentes mediante detección del header `Host` en el middleware (`src/middleware.ts`):

```
baryresto.qngine.com.ar        → Sitio público del restaurante (/{slug})
baryresto-admin.qngine.com.ar  → Panel de administración (/admin, /login, /registro)
platform-baryresto.qngine.com.ar → Super-admin de la plataforma (/platform, /login)
```

### Separación de rutas

| Dominio | Rutas permitidas | Autenticación |
|---|---|---|
| Público | `/{slug}`, `/{slug}/menu`, `/{slug}/reservar`, `/{slug}/cancelar` | No |
| Admin | `/admin/*`, `/login`, `/registro`, `/login-redirect` | JWT (Credentials) |
| Platform | `/platform/*`, `/login`, `/login-redirect` | JWT + isPlatformAdmin |
| Dev (localhost) | Todas las rutas | Según ruta |

### Flujo de datos

```
Cliente → Cloudflare (SSL/DNS) → nginx (reverse proxy :80/:443) → Docker app (:3004→:3000) → Next.js
                                                                    → Docker db (:5432) → PostgreSQL
```

## Base de datos

### Motor y conexión
- **PostgreSQL 16-alpine** en contenedor Docker
- Volumen persistente: `pgdata` (Docker volume)
- Conexión interna: `postgresql://baryresto:baryresto_secret@db:5432/baryresto`
- **Sin migraciones Prisma** — se usa `prisma db push` (sincronización directa del schema)

### Modelos de datos (20 tablas)

| Dominio | Modelos | Descripción |
|---|---|---|
| Plataforma | Plan, Restaurant | Planes comerciales, restaurantes multi-tenant |
| Auth/RBAC | User, UserRestaurant, Role, Permission, RolePermission, Account, Session, VerificationToken | Autenticación y permisos granulares |
| Salón | Zone, Table | Zonas y mesas con estado |
| Menú | MenuCategory, MenuItem | Categorías y platos con precios en centavos |
| Reservas | Reservation, Customer | Reservas con ciclo de vida completo |
| Órdenes | Order, OrderItem, Payment | Órdenes con items, pagos multi-método |
| CMS | SiteContent, MediaAsset, BusinessHours, SpecialDay | Contenido del sitio público |
| Auditoría | AuditLog | Log de acciones (parcial) |
| Inventario | Supplier, RawMaterial, RecipeIngredient, StockMovement | Stock con BOM y movimientos |

### Relaciones clave
- Todo scoped por `restaurantId` (multi-tenant)
- `UserRestaurant` es la tabla pivot User↔Restaurant con rol asignado
- `Role` puede ser global (restaurantId=null) o específico del tenant
- `RecipeIngredient` vincula MenuItem con RawMaterial (BOM)
- `Payment` vincula Order con métodos de pago

## Autenticación y autorización

### Auth.js v5 (NextAuth)
- **Proveedor:** Credentials (email + password con bcrypt)
- **Estrategia de sesión:** JWT
- **Adapter:** PrismaAdapter (para Account/Session/VerificationToken)
- **Cookie segura:** Detecta HTTPS via AUTH_URL para prefijo `__Secure-`

### RBAC (Control de acceso basado en roles)
- **6 roles:** SUPER_ADMIN, OWNER, MANAGER, WAITER, CASHIER, KITCHEN
- **32 permisos granulares** agrupados por módulo
- Verificación en 2 niveles:
  - Middleware: protege `/admin` y `/platform` (requiere sesión)
  - Server actions: `assertPermission()` verifica permisos específicos
  - Páginas: `requirePermission()` redirige si no tiene acceso

## Infraestructura de producción

### VPS
- **IP:** 31.97.167.30
- **OS:** (no verificado — no hay acceso SSH en esta auditoría)
- **Docker Compose** en `/opt/baryresto`

### Contenedores
| Servicio | Imagen | Puerto |
|---|---|---|
| app | Build local (Dockerfile 3-stage) | 3004:3000 |
| db | postgres:16-alpine | interno :5432 |

### nginx
- 3 server blocks (público, admin, platform) — solo 2 en el archivo de config (falta platform)
- Cloudflare maneja SSL termination
- nginx escucha :80 y :443 con certificados locales

### DNS (Cloudflare)
- 3 registros A proxied → 31.97.167.30:
  - `baryresto.qngine.com.ar`
  - `baryresto-admin.qngine.com.ar`
  - `platform-baryresto.qngine.com.ar`

## Variables de entorno

### Configuradas (requeridas)
- `DATABASE_URL`, `DIRECT_URL` — conexión PostgreSQL
- `AUTH_SECRET`, `AUTH_URL` — NextAuth
- `APP_BASE_URL` — URL del sitio público

### Opcionales (feature flags)
- `CLOUDINARY_*` — Almacenamiento de imágenes
- `MP_*` — Mercado Pago (deshabilitado: `FEATURE_MP_ENABLED=false`)
- `RESEND_API_KEY` — Email transaccional
- `WA_*` — WhatsApp Cloud API (deshabilitado: `FEATURE_WA_CLOUD_API=false`)
- `SENTRY_DSN` — Monitoreo de errores
- `RECAPTCHA_*` — Anti-spam

## Código vs deploy

### Diferencias detectadas
- El último commit local es del **2026-05-18**
- No se pudo verificar qué versión está corriendo en producción (no hay acceso SSH)
- El archivo `links.txt` no está commiteado
- La configuración de nginx solo tiene 2 server blocks (falta `platform-baryresto.qngine.com.ar`)

### Riesgos
- Sin migraciones Prisma: `db push` puede causar pérdida de datos en producción si se ejecuta con cambios destructivos
- Auth.js en beta (5.0.0-beta.22): posibles breaking changes al actualizar
- Imágenes de Unsplash hotlinkeadas en el seed y la landing (no son assets propios)

## Dependencias entre componentes

```
Landing (público)
  └── Lee: Restaurant, SiteContent, BusinessHours, MenuItem, MediaAsset
  └── Escribe: Reservation, Customer (formulario público)

Admin
  └── Lee/Escribe: Todo excepto Plan
  └── Depende de: Auth (JWT), Tenant (restaurantId en sesión)

Platform
  └── Lee/Escribe: Restaurant, User (gestión global)
  └── Depende de: Auth (JWT + isPlatformAdmin)

Todos
  └── Dependen de: PostgreSQL, AUTH_SECRET, APP_BASE_URL
```
