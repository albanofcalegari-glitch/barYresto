# barYResto — SaaS multi-tenant para bares y restaurantes

## Stack
- Next.js 15 (App Router, backport 15.5.29) + TypeScript
- Prisma 5 + PostgreSQL
- Auth.js v5 (NextAuth, Credentials + JWT)
- Tailwind CSS + tema Qngine (dark purple)
- Cloudinary (imagenes)
- Docker + nginx + Cloudflare DNS

## Comandos
- `pnpm dev` — Dev server (puerto 3000)
- `npx prisma db push` — Sincronizar schema
- `npx prisma db seed` — Seed de datos demo
- `npx prisma studio` — UI de la DB
- `pnpm build` — Build de produccion
- `docker compose up -d --build` — Deploy con Docker

## Arquitectura de hosts (3 subdominios)

| Host | Dominio | Rutas |
|------|---------|-------|
| **Publico** | `baryresto.qngine.com.ar` | `/{slug}` (carta, reservas, sitio del restaurante) |
| **Admin** | `baryresto-admin.qngine.com.ar` | `/admin`, `/login`, `/registro` |
| **Platform** | `platform-baryresto.qngine.com.ar` | `/platform`, `/login` (super-admin) |

- Middleware (`src/middleware.ts`) rutea por host header
- En localhost dev se accede a todo: `/admin`, `/platform`, `/{slug}`
- `/registro` es publico en admin y dev (no requiere auth)

### Env vars clave
- `ADMIN_HOST` / `ADMIN_URL` — hostname y URL base del admin
- `PLATFORM_HOST` / `PLATFORM_URL` — hostname y URL base de platform
- `APP_BASE_URL` — URL del sitio publico
- `AUTH_SECRET` — secreto JWT para next-auth
- `AUTH_URL` — URL del admin (usada internamente por next-auth)
- NO usar `NEXT_PUBLIC_*` para URLs — usar `force-dynamic` + `process.env` en runtime

### Auth gotchas
- `getToken()` en middleware: NO pasar `salt` — en HTTPS las cookies tienen prefijo `__Secure-` y el salt por defecto cambia
- Landing page usa `export const dynamic = "force-dynamic"` para leer env vars en runtime (no build time)

## URLs produccion
- **Publico**: `https://baryresto.qngine.com.ar/{slug}`
- **Admin**: `https://baryresto-admin.qngine.com.ar`
- **Platform**: `https://platform-baryresto.qngine.com.ar`
- **VPS**: 31.97.167.30, Docker puerto 3004:3000, nginx reverse proxy

## Credenciales dev (seed)
- **Super Admin**: admin@baryresto.app / admin123 → /platform
- **Owner demo**: owner@parrilla-bary.test / owner123 → /admin
- **Restaurante demo**: La Parrilla del Bary (slug: parrilla-bary)
- **DB local**: postgresql://postgres:postgres@localhost:5432/baryresto
- **DB prod**: postgresql://baryresto:baryresto_secret@db:5432/baryresto (container)

## Arquitectura
- Multi-tenant: todas las tablas scoped por `restaurantId`
- RBAC: 5 roles (OWNER, MANAGER, WAITER, CASHIER, KITCHEN) con permisos granulares
- Platform admin (`/platform`): gestion global de restaurantes, usuarios, estados
- Restaurant admin (`/admin`): gestion del restaurante propio
- Self-registration (`/registro`): crea restaurante + owner + roles en transaccion

## Modulos
- Reservas (CRUD, publica por slug, estados, mesas)
- Ordenes (items, comandas, precuenta, cobro parcial multi-metodo, descuento stock automatico, descuentos/recargos)
- Salon (zonas + mesas, vista operativa con estados, lifecycle automatico FREE↔OCCUPIED↔CLOSING)
- Cocina (comandas pendientes, acknowledge, marcar listo)
- Menu (categorias, platos, variantes, disponibilidad)
- Clientes (email como clave unica, historial visitas)
- Inventario (materias primas, proveedores, recetas BOM, stock, alertas)
- Usuarios (RBAC, invite, roles por modulo)
- Sitio web (landing, carta QR, reserva online, galeria, horarios)
- Configuracion (datos, slug editable, timezone)
- Reportes (ventas, reservas, top productos)
- Registro self-service (restaurante + owner en una transaccion)

## Convenciones
- UI en espanol (es-AR)
- Tema oscuro Qngine: bg #07070f, accent #7c5cfc, fonts Syne + DM Sans
- Server actions con `createSafeAction` + `SafeForm`
- Slug publico configurable desde admin y platform
- Brand component: `src/components/brand.tsx` (BrandIcon + BrandLogo)

## Deploy
- Docker build con standalone output + sharp para imagenes
- Dockerfile: base node:22-alpine, 3 stages (deps → builder → runner)
- nginx config: `/etc/nginx/sites-available/baryresto` con 3 server blocks (publico, admin, platform)
- Cloudflare DNS: 3 A records proxied → 31.97.167.30
- Backup: `scripts/backup.sh` (pg_dump comprimido, 30 días retención)
- Restore: `scripts/restore.sh` (pide confirmación "RESTAURAR")

## Testing
- Framework: Vitest (`pnpm test`)
- Tests unitarios: `tests/unit/rate-limit.test.ts` (8 tests)
- Tests unitarios: `tests/unit/availability.test.ts` (47 tests)
- Tests estáticos de seguridad: `tests/security/tenant-isolation.test.ts` (26 tests)
- Tests de integración (PostgreSQL real): `tests/integration/tenant-isolation.test.ts` (11 tests)
- Tests de concurrencia y pagos (PostgreSQL real): `tests/integration/concurrency.test.ts` (10 tests)
- Tests de autorización (PostgreSQL real): `tests/integration/authorization.test.ts` (7 tests)
- Tests de integridad inventario (PostgreSQL real): `tests/integration/inventory-phase1.test.ts` (7 tests)
- Tests de ciclo de stock (PostgreSQL real): `tests/integration/stock-lifecycle.test.ts` (18 tests)
- Tests de salon Phase 2A (PostgreSQL real): `tests/integration/phase2a-salon.test.ts` (13 tests)
- Tests de simulación gastronómica (PostgreSQL real): `tests/integration/gastro-simulation.test.ts` (1 test, 15 pedidos + reconciliación)
- Total: 147 tests (81 unit/static + 66 integration)
- Re-runnable: todos los tests pueden ejecutarse múltiples veces sin limpiar la DB
- Infra de test: `docker-compose.test.yml` (PostgreSQL 16-alpine en puerto 5499)
- Config test DB: `.env.test` (127.0.0.1:5499, NO usar localhost por IPv6)
- Nota: El indice `Payment_orderId_approved_unique` fue ELIMINADO para soportar pagos parciales

## Auditoría (AuditLog)
- Helper: `src/lib/audit.ts` — `writeAuditLog()` centralizado
- Operaciones auditadas: cancelOrder, cancelOrderItem, applyDiscount, applySurcharge, markUnpaid, registerPayment, registerStockEntry, updateRawMaterial, addRecipeIngredient, removeRecipeIngredient, receivePurchaseOrder, cancelPurchaseOrder, site.edit, restaurant.edit

## Trattoria Demo (testing piloto)
- Seed: `npx tsx prisma/seed-trattoria.ts`
- Slug: `trattoria-demo`
- Credenciales: owner/encargado/mozo1/mozo2/cocina @trattoria.test / demo123
- 10 mesas (7 salón + 3 barra), 3 ocupadas con órdenes activas
- 16 platos, 17 materias primas, 3 proveedores
- Stock variado: suficiente/crítico/agotado
- Historial: ~41 cerradas + 2 impagas + 3 activas, 3 compras, 1 merma
- Idempotente: re-ejecutar no duplica órdenes

## Seguridad (Fase 1 aplicada)
- Rate limiting: `src/lib/rate-limit.ts` — in-memory Map, aplicado en login/registro/reservas/upload
- Tenant isolation: TODAS las server actions validan `restaurantId` antes de operar
- Pagos MP deshabilitados: solo CASH, CARD_MANUAL, TRANSFER permitidos
- Upload requiere permiso `menu.edit`
- Platform delete = soft-delete (SUSPENDED), no hard delete
- Prisma Migrate: baseline en `prisma/migrations/0_baseline/`

## Integraciones (estado actual)
- Cloudinary: módulo existe, NO configurado en producción
- Resend (emails): NO integrado
- Mercado Pago: módulo existe, DESHABILITADO en Fase 1
- Sentry: NO integrado
- reCAPTCHA: NO integrado

## Documentación
- Auditoría: `docs/audit/` (16 documentos, 00 a 14)
- Estado: `docs/PROJECT-STATUS.md`
- Roadmap: `docs/ROADMAP-PILOTO.md`
- Implementación Fase 1: `docs/implementation/FASE-01-SEGURIDAD.md`
- Backup/Restore: `docs/operations/BACKUP-RESTORE.md`
- Deployment: `docs/operations/DEPLOYMENT.md`
- Tests: `docs/testing/FASE-01-RESULTADOS.md`
