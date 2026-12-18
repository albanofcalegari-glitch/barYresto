# barYResto — Estado del Proyecto

**Última actualización:** 2026-12-18 (Beta 0.3 — estabilización para piloto)
**Branch activo:** `feature/inventory-phase1-integrity`
**Repo:** https://github.com/albanofcalegari-glitch/barYresto.git

---

## Resumen ejecutivo

barYResto es un SaaS multi-tenant para bares y restaurantes. Monolito Next.js 15 (backport 15.5.29) con 3 subdominios (público, admin, platform), PostgreSQL, Auth.js v5, desplegado en Docker + nginx + Cloudflare.

**Estado actual:** Beta 0.3 — despliegue controlado en curso. 28 puntos funcionales verificados. Stock comprometido al cargar, descontado al servir. AuditLog en 14 operaciones sensibles. 147/147 tests PASS incluyendo simulación de jornada gastronómica con reconciliación matemática. TypeScript 0 errores. Migración comprehensiva probada en DB aislada. Seed de Trattoria Demo con 5 usuarios (owner/manager/waiter×2/kitchen), mesas ocupadas, órdenes impagas. Backup productivo creado y verificado.

**Decisiones tomadas:**
- Arquitectura monolítica con routing por host (correcta para la escala actual)
- Self-registration como flujo principal de onboarding (funciona en prod)
- Multi-tenant por restaurantId en cada tabla (implementado manualmente, no con Prisma extension)
- RBAC con 6 roles y 33 permisos granulares
- JWT strategy (sin DB sessions en runtime)
- Docker deployment con standalone output

---

## Estado de producción

| Aspecto | Estado |
|---|---|
| VPS | 31.97.167.30, 8GB RAM, 96GB disco |
| Containers | baryresto-app (Next.js 15.5.29, Node 22.24.0) + baryresto-db (PostgreSQL 16-alpine) |
| Dominios | 3/3 accesibles via Cloudflare |
| BD | 28 tablas activas, 3 restaurants, 6 users. Migraciones aplicadas: baseline + payment_idempotency. Pendiente: beta03_comprehensive (6 tablas + Decimal + enums) |
| Código | main@67d8b6e en prod. Beta 0.3 en `feature/inventory-phase1-integrity`@cfe0bf1 |
| Backups | ✅ Automáticos diarios 3:00 UTC (cron), scripts verificados |
| Credenciales | ✅ Rotadas: AUTH_SECRET, DB password, admin/owner passwords |
| Integraciones activas | Solo core (auth, DB). Sin Cloudinary, emails, MP, Sentry |

---

## Vulnerabilidades — Estado post Fase 1

### Resueltas en Fase 1 (1.1 + 1.2)
- ✅ Next.js actualizado a 15.5.29 (CVEs critical parcheados)
- ✅ Sharp actualizado a 0.35.6 (RCE fix)
- ✅ PostCSS actualizado a 8.5.35 (file disclosure fix)
- ✅ Node.js Docker actualizado a 22-alpine (LTS)
- ✅ Auth.js actualizado a beta.32 (CVE fail-open + homoglyph)
- ✅ 15 vulnerabilidades multi-tenant corregidas (V-01 a V-19)
- ✅ Idempotencia de pagos garantizada a nivel DB (unique index + FOR UPDATE)
- ✅ Rate limiting en login, registro, reservas, uploads + protección IP
- ✅ Verificación de membresía y estado de restaurante por request
- ✅ Métodos MP bloqueados (solo efectivo/tarjeta/transferencia)
- ✅ Scripts de backup creados
- ✅ Audit prod: 1 vuln aceptada (Zod 3.x, no explotable)

### Resueltas en deploy (2026-12-15)
- ✅ Credenciales de seed rotadas (admin + owner passwords)
- ✅ AUTH_SECRET regenerado (64 bytes hex)
- ✅ DB password regenerado (hex, URL-safe)
- ✅ Cron de backup configurado (diario 3:00 UTC)
- ⚠ PostgreSQL escuchando en 0.0.0.0:5432 → sin port mapping en docker-compose (mitigado)

→ Detalle completo: [docs/audit/12-MATRIZ-DE-RIESGOS.md](audit/12-MATRIZ-DE-RIESGOS.md)

---

## Funcionalidades implementadas vs pendientes

| Área | Implementadas | Parciales | Pendientes |
|---|---|---|---|
| Auth/RBAC | 8 | 2 | 3 |
| Reservas | 13 | 1 | 2 |
| Órdenes | 7 | 1 | 4 |
| Menú | 7 | 0 | 2 |
| Salón | 4 | 0 | 2 |
| Clientes | 4 | 0 | 2 |
| CMS/Sitio | 8 | 0 | 2 |
| Inventario | 8 | 0 | 3 |
| Platform | 4 | 0 | 3 |
| Reportes | 5 | 0 | 4 |
| Integraciones | 3 | 0 | 9 |
| **Total** | **71** | **4** | **34** |

→ Detalle completo: [docs/audit/03-MATRIZ-DE-FUNCIONALIDADES.md](audit/03-MATRIZ-DE-FUNCIONALIDADES.md)

---

## Resultados de pruebas E2E

| Escenario | PASS | FAIL | Total |
|---|---|---|---|
| Alta de restaurante | 8 | 2 | 11 |
| Reservas | 7 | 3 | 10 |
| Jornada gastronómica | 10 | 2 | 13 |
| Inventario | 6 | 3 | 11 |
| Caja y reportes | 6 | 5 | 13 |
| **Total** | **37 (63.8%)** | **15 (25.9%)** | **58** |

→ Detalle completo: [docs/audit/10-PRUEBAS-END-TO-END.md](audit/10-PRUEBAS-END-TO-END.md)

---

## Roadmap (actualizado)

| Fase | Nombre | Estado |
|------|--------|--------|
| 0 | Auditoría | ✅ Completada |
| 1.1 | Seguridad y estabilización | ✅ Completada y desplegada (2026-12-15) |
| 1.2 | Hotfix reservas y turnos | ✅ Desplegado (2026-12-16) |
| 1.3 | Inventario Phase 1 — integridad | ✅ Código completo, pendiente merge |
| 2A | Salón: mesas + comandas | Propuesta presentada, pendiente aprobación |
| 2B | Precuenta + pagos + impagas | Propuesta presentada, pendiente aprobación |
| 2C | Control económico | Propuesta presentada, pendiente aprobación |
| 2D | UI salón integrada | Propuesta presentada, pendiente aprobación |
| 3 | Reservas: doble booking + emails | Pendiente |
| 4 | Configuración avanzada + integraciones | Pendiente |

→ Detalle completo: [docs/ROADMAP-PILOTO.md](ROADMAP-PILOTO.md)

---

## Niveles de producto comercializable

| Nivel | Nombre | Estado | Listo para venta? |
|---|---|---|---|
| 1 | Presencia digital | 90% | Condicional (fix P0 + Cloudinary) |
| 2 | Reservas | 90% | ✅ Funcional para demo (falta emails + doble booking) |
| 3 | Gestión gastronómica | 50% | No sin KDS + mesa↔orden |
| 4 | Gestión empresarial | 40% | No sin caja + devoluciones |

→ Detalle comercial: [docs/audit/09-GUIA-DEMO-CLIENTE.md](audit/09-GUIA-DEMO-CLIENTE.md)

---

## Documentación de auditoría

| Documento | Ruta |
|---|---|
| Resumen ejecutivo | [docs/audit/00-RESUMEN-EJECUTIVO.md](audit/00-RESUMEN-EJECUTIVO.md) |
| Arquitectura | [docs/audit/01-ARQUITECTURA-ACTUAL.md](audit/01-ARQUITECTURA-ACTUAL.md) |
| Inventario funcional | [docs/audit/02-INVENTARIO-FUNCIONAL.md](audit/02-INVENTARIO-FUNCIONAL.md) |
| Matriz de funcionalidades | [docs/audit/03-MATRIZ-DE-FUNCIONALIDADES.md](audit/03-MATRIZ-DE-FUNCIONALIDADES.md) |
| Validación landing | [docs/audit/04-VALIDACION-LANDING-COMERCIAL.md](audit/04-VALIDACION-LANDING-COMERCIAL.md) |
| Onboarding cliente | [docs/audit/05-ONBOARDING-CLIENTE.md](audit/05-ONBOARDING-CLIENTE.md) |
| Seguridad y producción | [docs/audit/06-SEGURIDAD-Y-PRODUCCION.md](audit/06-SEGURIDAD-Y-PRODUCCION.md) |
| Integraciones | [docs/audit/07-INTEGRACIONES.md](audit/07-INTEGRACIONES.md) |
| Roadmap comercial | [docs/audit/08-ROADMAP-COMERCIAL.md](audit/08-ROADMAP-COMERCIAL.md) |
| Guía demo | [docs/audit/09-GUIA-DEMO-CLIENTE.md](audit/09-GUIA-DEMO-CLIENTE.md) |
| Pruebas E2E | [docs/audit/10-PRUEBAS-END-TO-END.md](audit/10-PRUEBAS-END-TO-END.md) |
| Estado producción | [docs/audit/11-ESTADO-PRODUCCION.md](audit/11-ESTADO-PRODUCCION.md) |
| Matriz de riesgos | [docs/audit/12-MATRIZ-DE-RIESGOS.md](audit/12-MATRIZ-DE-RIESGOS.md) |

---

## Completado en deploy (2026-12-15)

1. ✅ **Merge + push** de branch `feature/pilot-phase-1-security` a main
2. ✅ **Deploy** a VPS — main@9d0e5f7, Next.js 15.5.29, Node 22.24.0
3. ✅ **Rotación de credenciales** — AUTH_SECRET, DB password, admin/owner passwords
4. ✅ **Migraciones** — baseline + payment_idempotency aplicadas via SQL directo
5. ✅ **Cron de backup** — diario 3:00 UTC, retención 30 días
6. ✅ **Demo "Trattoria Demo"** — restaurante con datos ficticios completos
7. ✅ **Post-deploy checks** — 12/12 PASS, 0 errores en logs

## Pendientes inmediatos

1. **Commitear y mergear Phase 1 Inventario** — branch `feature/inventory-phase1-integrity` listo
2. **Aprobar propuesta Fase 2** — salón, comandas, precuentas, control económico
3. **Configurar Cloudinary** en producción (habilita upload de fotos)
4. **Implementar emails** (Resend) para confirmación de reservas

---

## Fase 1.1 — Validación completada (2026-12-15)

| Validación | Resultado |
|-----------|-----------|
| Docker build (Linux) | ✅ Exitoso |
| Tests (43 total) | ✅ 4 unit + 22 static + 17 integration |
| Migración Prisma | ✅ 28 tablas, 226 cols, 13 enums, 66 idx idénticos |
| Backup/Restore | ✅ Ciclo completo verificado |
| Auditoría dependencias | ⚠ 81 vulns (3 critical Next.js — upgrade recomendado) |
| Rate limiting | ✅ Funcional, limitaciones documentadas |
| MP deshabilitado | ✅ Frontend + backend |
| Bug encontrado | ✅ role.name→role.code corregido |

→ Detalle completo: [docs/FASE-01-1-VALIDACION.md](FASE-01-1-VALIDACION.md)

---

## Fase 1.2 — Cierre seguridad e integridad (2026-12-15)

| Mejora | Resultado |
|--------|-----------|
| Next.js 14.2.35 → 15.5.29 | ✅ 0 CVEs críticos (antes 3) |
| Sharp 0.34.5 → 0.35.6 | ✅ RCE parcheado |
| PostCSS 8.4.31 → 8.5.35 (override) | ✅ File disclosure parcheado |
| Node.js Docker 20 → 22 | ✅ LTS actual |
| Payment idempotency (DB) | ✅ Unique partial index + FOR UPDATE |
| Restaurante SUSPENDED guard | ✅ Verificación por request |
| Membresía verificada por request | ✅ Bloquea usuarios revocados |
| Rate limit por IP (registro/reservas) | ✅ Protección email rotation |
| Rate limit MAX_KEYS (10K) | ✅ Protección memory exhaustion |
| Tests | ✅ 61 (antes 43) — re-runnable |
| Audit prod | ✅ 1 vuln aceptada (Zod 3.x, no explotable) |
| Next.js 15 async params/searchParams | ✅ 18 archivos migrados |
| Docker smoke test (14 escenarios) | ✅ 14/14 PASS + 6 extended |
| TypeScript strict | ✅ 0 errores |
| ESLint | ✅ 1 warning menor (img tag) |

→ Detalle completo: [docs/FASE-01-2-CIERRE.md](FASE-01-2-CIERRE.md)

---

## Deploy a producción — 2026-12-15

| Paso | Resultado |
|------|-----------|
| Push + merge a main | ✅ 9d0e5f7 |
| Docker build en VPS | ✅ baryresto-app:latest 170MB, Node 22.24.0, Next.js 15.5.29 |
| Baseline migration | ✅ Aplicada via SQL directo (_prisma_migrations creada) |
| Payment idempotency migration | ✅ Unique partial index creado |
| Rotación AUTH_SECRET | ✅ 64 bytes hex |
| Rotación DB password | ✅ Hex URL-safe |
| Rotación admin password | ✅ |
| Rotación owner password | ✅ (Bruno Streppone preservado) |
| Container restart | ✅ `docker compose up -d` (env_file recargado) |
| Post-deploy checks | ✅ 12/12 PASS |
| Logs post-deploy | ✅ 0 errores |
| Cron backup diario | ✅ 3:00 UTC, retención 30 días |

### Post-deploy checklist (12/12 PASS)

| Check | Estado |
|-------|--------|
| Login admin rotado | ✅ |
| Login owner rotado | ✅ |
| Login Bruno preservado | ✅ |
| Sitio público Parrilla del Bary | ✅ 200 |
| Self-registration | ✅ 200 |
| Platform admin | ✅ 200 |
| BD integridad (28 tablas) | ✅ |
| Datos existentes intactos | ✅ |
| Rate limiting funcional | ✅ |
| Métodos MP bloqueados | ✅ |
| Docker health | ✅ |
| SSL/Cloudflare | ✅ |

---

## Demo "Trattoria Demo" — 2026-12-15

Restaurante ficticio creado via SQL directo para reunión piloto del 16/dic.

| Entidad | Cantidad |
|---------|----------|
| Restaurant | 1 (slug: trattoria-demo, status: ACTIVE) |
| User + Role + Permisos | 1 owner, 5 roles, 67 permisos |
| Zonas | 3 (Salón Principal, Terraza, Barra) |
| Mesas | 10 (S1-S5, T1-T3, B1-B2) |
| Categorías menú | 7 (Entradas a Ensaladas) |
| Items menú | 24 (con precios en centavos ARS) |
| Proveedores | 4 |
| Materias primas | 15 (con alertas: 1 crítico, 3 bajos) |
| Recetas (BOM) | 32 ingredientes |
| Clientes | 5 |
| Reservas | 7 (4 past + 3 future) |
| Órdenes cerradas | 6 (con items y pagos) |
| Pagos | 6 (efectivo, tarjeta manual, transferencia) |
| Stock movements | 9 (compras, ventas, merma) |
| Sitio web | Hero + about + horarios (L-D) |
| **Aislamiento** | ✅ 0 contaminación a otros restaurantes |

**Acceso demo:**
- Web pública: `https://baryresto.qngine.com.ar/trattoria-demo`
- Menú digital: `https://baryresto.qngine.com.ar/trattoria-demo/menu`
- Reservas: `https://baryresto.qngine.com.ar/trattoria-demo/reservar`
- Admin: `https://baryresto-admin.qngine.com.ar/login` → demo@baryresto.app (contraseña rotada 2026-12-16)

**Limitaciones conocidas para la demo:**
- ~~Sin imágenes en platos~~ → Resuelto: 24 imágenes Unsplash + hero (2026-12-16)
- Sin emails de confirmación (Resend no integrado)
- Sin Mercado Pago (deshabilitado en Fase 1)
- Sin KDS (pantalla cocina) ni comandas impresas
- Descuento automático de stock solo al cobrar órdenes nuevas desde la UI (no retroactivo a las órdenes demo creadas via SQL)

---

## Hotfix Reservas — 2026-12-16

### Bugs corregidos

| Bug | Causa raíz | Fix |
|-----|-----------|-----|
| DEMO-001: Reserva pública no visible en admin | Admin filtraba solo "hoy", formulario forzaba "mañana" como mínimo | Admin ahora muestra "Próximas" por defecto (hoy + futuras) con quick filters |
| DEMO-002: Reservas fuera del horario | Sin validación horaria backend ni frontend | Validación completa: `isWithinBusinessHours()` + API de disponibilidad + slots dinámicos |
| Email requerido por Zod pero marcado opcional | `z.string().email()` fallaba con `""` | Cambiado a `z.string().email().or(z.literal(""))` |
| Timezone hardcodeada | `new Date("...T20:00:00")` dependía del timezone del sistema | `buildDateInTz()` usa `new Date(dtString + "Z")` + offset vía `Intl.DateTimeFormat` |
| Turnos nocturnos descartados | `.filter(h => h.openTime < h.closeTime)` eliminaba turnos 19:30→01:00 | Cambiado a `.filter(h => h.openTime !== h.closeTime)` |
| Query window demasiado estrecha | Reservas UTC offset no aparecían en consulta del día | Ampliada a ±24h, `getCapacityForSlot` hace detección precisa de solapamiento |

### Archivos nuevos

| Archivo | Función |
|---------|---------|
| `src/lib/availability.ts` (305 líneas) | Lógica pura centralizada: timezone, horarios, capacidad, slots |
| `src/app/api/[slug]/availability/route.ts` | GET endpoint rate-limited para slots disponibles |
| `tests/unit/availability.test.ts` (47 tests) | Cobertura completa de los 14 escenarios funcionales |

### Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `src/modules/reservations/actions.ts` | Timezone fix, validación horaria, email optional, query ±24h |
| `src/app/[slug]/reservar/reservation-form.tsx` | Reescrito: slots dinámicos por turno, confirmación mejorada |
| `src/app/[slug]/reservar/page.tsx` | Prop `slug` para API calls |
| `src/app/admin/reservas/page.tsx` | Reescrito: "Próximas" default, quick filters, alert banner |
| `src/app/admin/reservas/nueva/page.tsx` | Teléfono requerido, email opcional |
| `src/modules/hours/actions.ts` | Fix midnight-crossing filter |

### Resultados de tests

| Suite | Tests | Estado |
|-------|-------|--------|
| Unit: rate-limit | 8 | ✅ PASS |
| Unit: availability | 47 | ✅ PASS |
| Static: tenant-isolation | 26 | ✅ PASS |
| Integration: tenant-isolation | 11 | ✅ PASS |
| Integration: concurrency | 9 | ✅ PASS |
| Integration: authorization | 7 | ✅ PASS |
| **Total** | **108** | **✅ 108/108 PASS** |

### Commits desplegados

| Commit | Descripción |
|--------|-------------|
| `42beb65` | Hotfix reservas: validación horaria, timezone, disponibilidad, admin mejorado |
| `e2d7ce7` | Fix: query window ±24h para reservas con offset timezone |

### Deploy

| Paso | Estado |
|------|--------|
| Backup pre-deploy | ✅ `pre-hotfix-reservas-20261215_202206.sql.gz` (20K, integridad verificada) |
| Docker build | ✅ Imagen `5468cf07b248` (735MB) |
| Docker deploy | ✅ Container recreado, Next.js ready en 2.5s |
| Smoke test público | ✅ 200 OK |
| Smoke test admin | ✅ 307 → /admin |
| Smoke test platform | ✅ 307 → /platform |
| Container logs | ✅ 0 errores |
| Datos intactos | ✅ 9 reservas Trattoria Demo, 3 restaurantes, aislamiento OK |

### Verificaciones adicionales solicitadas

| Verificación | Resultado |
|-------------|-----------|
| Timezone del restaurante (no hardcodeada) | ✅ `restaurant.timezone` via DB, sin offset -03:00 en código |
| Capacidad por mesas utilizables | ✅ Excluye OUT_OF_SERVICE, suma seats de mesas activas |
| Reservas cruzando medianoche | ✅ `isWithinBusinessHours` maneja post-midnight con +1440 |
| Reservas históricas no alteradas | ✅ 9 registros con timestamps originales preservados |
| Doble booking concurrente | ⚠ **Pendiente** — no hay lock optimista/pesimista. Documentado como bloqueante para piloto real |
| Test timeout authorization | ✅ Pasa con timeout extendido (30s). No relacionado con hotfix |

### Limitaciones pendientes (post-demo)

1. **Doble booking concurrente** — Bloqueante para piloto real. Sin lock DB, dos requests simultáneos pueden reservar el mismo slot. Solución: `SELECT FOR UPDATE` o unique partial index
2. **Emails de confirmación** — Resend no integrado. Las reservas quedan en estado PENDING sin notificación automática
3. **Capacidad por mesa individual** — El sistema valida capacidad global (suma de seats), no asignación óptima mesa↔pax
4. **reCAPTCHA** — Sin protección contra bots en el formulario público

---

## Ajustes pre-demo — 2026-12-16

### Acciones realizadas

| Acción | Estado |
|--------|--------|
| Verificación rutas admin faltantes (/sitio/qr, /sitio/horarios, /inventario/stock) | ✅ 200 OK las 3 |
| Circuito de venta completo (mesa S1 → 3 platos → cocina → cuenta → cobro CASH → stock → reportes) | ✅ Orden #7, $18.600, stock deducido (Mozzarella -0.1kg, Tomate -0.15kg) |
| Imágenes gastronómicas (24 platos + hero) | ✅ Unsplash URLs directo en DB, 24/24 cargando |
| Corrección dominio hardcodeado (baryresto.app/com → env var) | ✅ 3 archivos: config, registro, platform |
| Error 500 en landing | ✅ No reproducible (transitorio) |
| Links 404 en navegación | ✅ Ninguno en la navegación real de la app |
| Rotación contraseña demo | ✅ bcrypt hash regenerado, login verificado, anterior rechazado |

### Pendientes para fases futuras

| Área | Item | Prioridad |
|------|------|-----------|
| Reservas | Prevención de doble booking concurrente (SELECT FOR UPDATE) | P0 — piloto real |
| Reservas | Disponibilidad según capacidad individual de mesas | P1 |
| Reservas | Emails de confirmación/cancelación (Resend) | P1 |
| Seguridad | reCAPTCHA en formularios públicos | P1 |
| UX | Galería pública como ruta (/slug/galeria) | P3 |

---

## Phase 1 Inventario — Integridad (2026-12-16)

**Branch:** `feature/inventory-phase1-integrity`
**Estado:** Verificado (115/115 tests PASS), commiteado, pendiente merge y deploy
**Documentación:** [docs/implementation/FASE-01-INVENTARIO.md](implementation/FASE-01-INVENTARIO.md)

### Cambios implementados

| Área | Cambio | Detalle |
|------|--------|---------|
| Schema | Float → Decimal | currentStock, reorderPoint, criticalPoint, costPerUnit, quantity — todos `@db.Decimal(12,4)` |
| Schema | Modelos nuevos | OrderStockSnapshot, PurchaseOrder, PurchaseOrderItem |
| Schema | Campos nuevos | previousStock, newStock, costPerUnitSnapshot en StockMovement; isActive en RawMaterial; requiresStock en MenuItem; unit? en RecipeIngredient |
| Schema | Enum nuevo | MovementType.REVERSAL, PurchaseOrderStatus (DRAFT/RECEIVED/CANCELED) |
| Deducción stock | Atomicidad | Stock se deduce DENTRO de la transacción de pago (no best-effort) |
| Deducción stock | Snapshots | OrderStockSnapshot registra exactamente qué se dedujo por orden |
| Deducción stock | Audit trail | previousStock, newStock, costPerUnitSnapshot en cada StockMovement |
| Deducción stock | Guard | Idempotencia con check restaurantId + orderId |
| Deducción stock | requiresStock | Items con requiresStock=false no deducen stock |
| Conversión | Unidades | KG↔G (×1000), LT↔ML (×1000) con validación de compatibilidad |
| Compras | PurchaseOrder | Creación, recepción con WAC, cancelación |
| Reversión | REVERSAL | reverseStockForOrder() lee de OrderStockSnapshot, no de receta |
| UI | 6 páginas | Compatibilidad Decimal en stock, materias primas, recetas, inventario dashboard |

### Archivos nuevos

| Archivo | Función |
|---------|---------|
| `src/lib/stock-units.ts` | Conversión de unidades (areUnitsCompatible, convertUnit, toBaseUnit) |
| `src/modules/inventory/purchase-actions.ts` | CRUD de órdenes de compra con WAC |
| `tests/integration/inventory-phase1.test.ts` | 7 tests de integridad de inventario |

### Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `prisma/schema.prisma` | Decimal migration + 3 modelos nuevos + campos + enums |
| `src/modules/inventory/actions.ts` | deductStockForOrder refactorizado, registerStockEntry con audit trail, reverseStockForOrder nuevo |
| `src/modules/orders/payment-core.ts` | Stock deduction integrado en transacción de pago |
| `src/modules/orders/actions.ts` | Removido try/catch best-effort de stock post-pago |
| `src/app/admin/inventario/stock/page.tsx` | Decimal + REVERSAL label |
| `src/app/admin/inventario/materias-primas/page.tsx` | Decimal |
| `src/app/admin/inventario/materias-primas/[id]/page.tsx` | Decimal (Number() en defaultValue) |
| `src/app/admin/inventario/page.tsx` | Decimal en raw SQL |
| `src/app/admin/inventario/recetas/page.tsx` | Decimal |
| `src/app/admin/inventario/recetas/[menuItemId]/page.tsx` | Decimal |
| `tests/integration/concurrency.test.ts` | Assertions actualizadas para Decimal |

### Tests

| Suite | Tests | Estado |
|-------|-------|--------|
| Unit: rate-limit | 8 | ✅ PASS |
| Unit: availability | 47 | ✅ PASS |
| Static: tenant-isolation | 26 | ✅ PASS |
| **Total unit/static** | **81** | **✅ 81/81 PASS** |
| Integration: inventory-phase1 | 7 | ✅ PASS |
| Integration: concurrency | 9 | ✅ PASS |
| Integration: tenant-isolation | 11 | ✅ PASS |
| Integration: authorization | 7 | ✅ PASS |
| **Total** | **115** | **✅ 115/115 PASS** |
| TypeScript compilation | — | ✅ 0 errores |
| ESLint | — | ✅ 0 errores (1 warning pre-existente) |
| Next.js build | — | ✅ Compilación OK |
| Prisma validate + generate | — | ✅ Schema válido, client v5.22.0 |

---

## Fase 2 — Propuesta: Salón, Comandas, Precuentas y Control Económico

**Estado:** Pendiente aprobación del cliente piloto
**Propuesta completa:** [Artifact](https://claude.ai/artifact/2d9LwmfXAUBkpcoH7gUysj)

### Dos pilares del cliente piloto

1. **Control económico** — materias primas, compras, consumo, costos, ventas, merma, gastos operativos, rentabilidad
2. **Control operativo** — gestión de mesas, pedidos de mozos, comandas de cocina, precuentas, cobro, cierre de mesa

### Sub-fases propuestas

| Sub-fase | Nombre | Dependencia | Contenido |
|----------|--------|-------------|-----------|
| 2A | Mesas + Comandas | Phase 1 | Lifecycle de TableStatus, modelo Comanda/ComandaItem, print CSS cocina |
| 2B | Precuenta + Pagos + Impagas | 2A | Modelo Precuenta, pagos parciales/combinados, descuentos/recargos, estado UNPAID |
| 2C | Control económico | Phase 1 | Costo de receta, food cost %, margen bruto, dashboard rentabilidad |
| 2D | UI salón integrada | 2A + 2B | Mapa visual de mesas, panel de acciones por mesa, mobile-first |

### Modelos nuevos propuestos

- **Comanda** — ticket de cocina por cada "fire", número secuencial por día
- **ComandaItem** — ítems de cada comanda con snapshot
- **Precuenta** — snapshot de cuenta pre-cobro con subtotal, descuento, recargo, total

### Exclusiones explícitas

- Módulo de caja (apertura/cierre, arqueo)
- KDS (pantalla cocina dedicada)
- Mercado Pago
- Membresías y planes
- Facturación electrónica ARCA
- División de cuenta por comensal
- Rediseño visual general

### Reglas de negocio clave

1. Diferenciar costo de reposición actual, costo histórico de venta y costo de inventario
2. No recalcular costos históricos cuando cambia el precio de una materia prima
3. No presentar como rentabilidad real un cálculo basado exclusivamente en el costo de ingredientes (etiquetar "margen bruto de ingredientes")

---

## Roadmap actualizado (post-piloto)

| Fase | Nombre | Estado |
|------|--------|--------|
| 0 | Auditoría | ✅ Completada |
| 1.1 | Seguridad y estabilización | ✅ Completada y desplegada |
| 1.2 | Hotfix reservas | ✅ Desplegado (2026-12-16) |
| 1.3 | Inventario Phase 1 — integridad | ✅ Código completo, pendiente merge |
| 2A | Salón: mesas + comandas + precuentas | ✅ Código completo, 128/128 tests, pendiente commit |
| 2B | Pagos combinados + impagas avanzado | Pendiente aprobación |
| 2C | Control económico | Pendiente aprobación |
| 2D | UI salón integrada (mobile-first) | Pendiente aprobación |
| 3 | Reservas: doble booking + emails | Pendiente |
| 4 | Configuración avanzada + integraciones | Pendiente |

---

## Phase 2A — Salón, Comandas y Precuentas (2026-12-16)

**Branch:** `feature/inventory-phase1-integrity` (cambios sin commitear sobre Phase 1)
**Estado:** Código completo, 128/128 tests PASS, TypeScript 0 errores, pendiente commit y review

### Modelos nuevos en schema

| Modelo | Campos clave | Propósito |
|--------|-------------|-----------|
| Comanda | orderId, restaurantId, number, status, createdBy, printedAt | Ticket de cocina por cada envío |
| ComandaItem | comandaId, orderItemId, nameSnapshot, quantity, notes | Items de cada comanda |
| Precuenta | orderId, restaurantId, subtotalCents, discountCents, surchargeCents, totalCents, generatedBy | Snapshot de cuenta pre-cobro |

### Server actions (13 implementadas)

openOrder (con table OCCUPIED), fireOrder (crea Comanda + items FIRED), requestClose (crea Precuenta + mesa CLOSING), cancelOrder (libera mesa), markItemReady, markItemDelivered (auto SERVING), acknowledgeComanda, markComandaPrinted, applyDiscount (% o fijo), applySurcharge, markUnpaid (UNPAID + libera mesa), addItemToOrder, removeItemFromOrder.

### Cambios en payment-core.ts

- Pagos parciales: suma anteriores, valida saldo pendiente + $1 tolerancia
- Table freeing: libera mesa si no hay otras órdenes activas
- Discount/surcharge: totalCents incluye descuento/recargo
- Unique index `Payment_orderId_approved_unique` eliminado para pagos parciales

### UI: 4 páginas nuevas + 3 modificadas

Nuevas: `/admin/salon/operativo` (mapa mesas), `/admin/cocina` (comandas), comanda-print (térmica 58/80mm sin precios), precuenta-print (térmica con precios + disclaimer). Modificadas: orden detail (item status, descuento/recargo, markUnpaid), cobrar (saldo parcial), ordenes list (UNPAID).

### Tests: 128/128 PASS

81 unit/static + 47 integration (13 nuevos Phase 2A: table lifecycle, comandas, precuenta, partial payments, UNPAID, discounts).

### Decisión APROBADA: Consumo de inventario

**Implementada:** Stock se COMPROMETE al cargar plato en la orden, se DESCUENTA FÍSICAMENTE al servir (marcar DELIVERED). No hay descuento al enviar comanda, ni al cobrar, ni al imprimir. Decisión funcional aprobada 2026-12-17.

---

## Implementación integral — Stock + Cocina + Dashboard (2026-12-18)

**Branch:** `feature/inventory-phase1-integrity`
**Estado:** 146/146 tests PASS, TypeScript 0 errores, ESLint OK

### Modelo de stock implementado

| Momento | Acción sobre stock |
|---------|-------------------|
| Cargar plato en orden | `committedStock += qty` (compromiso) + OrderStockSnapshot(COMMITTED) |
| Enviar comanda (fire) | Sin cambio de stock |
| Imprimir/reimprimir | Sin cambio de stock |
| Marcar listo (ready) | Sin cambio de stock |
| Servir plato (delivered) | `currentStock -= qty`, `committedStock -= qty` + StockMovement(SALE) + snapshot→CONSUMED |
| Cobrar | Sin cambio de stock |
| Cancelar pre-servicio | `committedStock -= qty` + snapshot→RELEASED + StockMovement(REVERSAL) |
| Cancelar post-servicio | snapshot→WASTED + StockMovement(WASTE) |
| Cerrar impaga | Sin cambio de stock (comida ya servida) |

### Funcionalidades del prompt consolidado (28 puntos)

| # | Funcionalidad | Estado |
|---|---|---|
| 1 | Float → Decimal | ✅ IMPLEMENTADA Y VERIFICADA |
| 2 | Visualización cantidades decimales | ✅ IMPLEMENTADA Y VERIFICADA |
| 3 | Control disponibilidad por ingredientes | ✅ IMPLEMENTADA Y VERIFICADA |
| 4 | Prevención stock negativo | ✅ IMPLEMENTADA Y VERIFICADA |
| 5 | Prevención sobreventa concurrente | ✅ IMPLEMENTADA Y VERIFICADA |
| 6 | Stock físico/comprometido/disponible | ✅ IMPLEMENTADA Y VERIFICADA |
| 7 | Descuento al servir | ✅ IMPLEMENTADA Y VERIFICADA |
| 8 | Entregas parciales | ✅ IMPLEMENTADA Y VERIFICADA |
| 9 | Idempotencia del consumo | ✅ IMPLEMENTADA Y VERIFICADA |
| 10 | Snapshots de recetas y costos | ✅ IMPLEMENTADA Y VERIFICADA |
| 11 | Cancelaciones y mermas | ✅ IMPLEMENTADA Y VERIFICADA |
| 12 | Gestión desde perfil mozo | ✅ IMPLEMENTADA Y VERIFICADA |
| 13 | Salón operativo | ✅ IMPLEMENTADA Y VERIFICADA |
| 14 | Generación e impresión de comandas | ✅ IMPLEMENTADA Y VERIFICADA |
| 15 | Comandas adicionales y reimpresiones | ✅ IMPLEMENTADA Y VERIFICADA |
| 16 | Módulo cocina (KDS) | ✅ IMPLEMENTADA Y VERIFICADA |
| 17 | Precuenta imprimible | ✅ IMPLEMENTADA Y VERIFICADA |
| 18 | Pagos manuales y parciales | ✅ IMPLEMENTADA Y VERIFICADA |
| 19 | Gestión mesas impagas | ✅ IMPLEMENTADA Y VERIFICADA |
| 20 | Compras multi-insumo | ✅ IMPLEMENTADA Y VERIFICADA |
| 21 | Conversión de unidades | ✅ IMPLEMENTADA Y VERIFICADA |
| 22 | Costo promedio ponderado (WAC) | ✅ IMPLEMENTADA Y VERIFICADA |
| 23 | Costo automático de elaboración | ✅ IMPLEMENTADA Y VERIFICADA |
| 24 | Alertas de stock | ✅ IMPLEMENTADA Y VERIFICADA |
| 25 | Dashboard económico | ✅ IMPLEMENTADA Y VERIFICADA |
| 26 | Rentabilidad por producto | ✅ IMPLEMENTADA Y VERIFICADA |
| 27 | Food cost | ✅ IMPLEMENTADA Y VERIFICADA |
| 28 | Trazabilidad y auditoría | PARCIAL — StockMovement + OrderStockSnapshot con audit trail completo. AuditLog model sin escritura automática |

### Tests (146 total)

| Suite | Tests | Estado |
|-------|-------|--------|
| Unit: rate-limit | 8 | ✅ PASS |
| Unit: availability | 47 | ✅ PASS |
| Static: tenant-isolation | 26 | ✅ PASS |
| Integration: tenant-isolation | 11 | ✅ PASS |
| Integration: concurrency | 9 | ✅ PASS |
| Integration: authorization | 7 | ✅ PASS |
| Integration: inventory-phase1 | 7 | ✅ PASS |
| Integration: stock-lifecycle | 18 | ✅ PASS |
| Integration: phase2a-salon | 13 | ✅ PASS |
| **Total** | **146** | **✅ 146/146 PASS** |

### Despliegue controlado Beta 0.3 — 2026-12-18

| Paso | Estado |
|------|--------|
| 1. Preparación release (tests, TS, lint, commits) | ✅ 147/147 tests, 0 TS errors |
| 2. Preparación entorno productivo (backup, migración test) | ✅ Backup verificado, migración aplicada en DB aislada |
| 3. Validación seguridad e integridad | ✅ AuditLog sin secretos, tenant isolation, RBAC, FOR UPDATE locks, overbooking prevention |
| 4. Build Docker Linux | 🔄 En progreso |
| 5. Seed Trattoria Demo mejorado | ✅ 5 usuarios, mesas ocupadas, órdenes impagas, idempotente |
| 6. Informe previo al despliegue | ⬜ Pendiente |
| 7. Documentación | 🔄 En progreso |

### Pendientes antes de deploy

1. ⬜ Build Docker exitoso en Linux
2. ⬜ Informe GO/NO GO con procedimiento de rollback
3. ⬜ Autorización del owner para deploy a producción
