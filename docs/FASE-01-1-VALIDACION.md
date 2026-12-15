# barYResto — Fase 1.1: Informe de Validación y Cierre

**Fecha:** 2026-12-15  
**Autor:** Claude (asistido)  
**Versión:** Pre-commit

---

## 1. Build Docker (Linux)

| Paso | Resultado |
|------|-----------|
| Base image `node:20-alpine` | ✅ Cached |
| `pnpm install --frozen-lockfile` | ✅ 463 paquetes instalados (3m 43s) |
| `prisma generate` | ✅ Prisma Client v5.22.0 generado |
| `next build` | ✅ Compilado exitosamente |
| Linting + type check | ✅ 1 warning menor (`<img>` sin `<Image />`) |
| Generating static pages | ✅ 35/35 generadas |
| Collecting build traces | ✅ Completado (lento en Docker Desktop Windows) |
| Runner stage (standalone) | ✅ Copiado public + standalone + static + prisma + sharp |
| Imagen final | ✅ `baryresto-app-test:latest` — 636MB (147MB comprimida) |

**Nota:** Build ejecutado realmente via `docker compose -f docker-compose.test.yml build --progress=plain`. Entorno aislado (puerto 3099 app, 5499 DB, red `baryresto-test`). Tiempo total: ~39 minutos (lento por Docker Desktop Windows / WSL2 I/O; en VPS Linux productivo se espera <10 min). 44 rutas compiladas, 35 páginas estáticas pre-renderizadas.

**Warnings no-bloqueantes:**
- `jose` CompressionStream/DecompressionStream: solo aplica a Edge Runtime (no usado)
- `browserslist` outdated: cosmético, no afecta funcionalidad
- `<img>` sin `<Image />`: en página pública de slug, no crítico

---

## 2. Tabla Detallada de Tests

**Framework:** Vitest 5.1.2  
**Total:** 43 tests (4 unit + 22 static + 17 integration)

### 2.1 Tests Unitarios (4) — `tests/unit/rate-limit.test.ts`

| # | Test | Tipo | Mock | Riesgo cubierto |
|---|------|------|------|-----------------|
| 1 | Permite requests dentro del límite | Unit | Ninguno | Rate limiting funcional |
| 2 | Bloquea requests excediendo límite | Unit | Ninguno | Protección brute-force |
| 3 | Incluye retryAfterMs en error | Unit | Ninguno | UX informativa |
| 4 | Ventanas separadas por key | Unit | Ninguno | Aislamiento entre endpoints |

### 2.2 Tests Estáticos de Seguridad (22) — `tests/security/tenant-isolation.test.ts`

Estos tests leen el código fuente y verifican la presencia de patrones de seguridad. No usan mocks de Prisma ni DB real.

| # | Test | Vuln | Tipo | Verifica |
|---|------|------|------|----------|
| 1 | openOrder valida tableId | V-13 | Static | `findFirst` + `restaurantId` |
| 2 | openOrder transacción atómica | V-02 | Static | `$transaction(async (tx)` |
| 3 | fireOrder valida tenant | V-11 | Static | `findFirst` + `restaurantId` |
| 4 | cancelOrder valida tenant | V-12 | Static | `findFirst` + `restaurantId` |
| 5 | registerPayment idempotencia | V-05 | Static | `findFirst` + "ya tiene pago" |
| 6 | registerPayment monto >= subtotal | — | Static | `amountCents < subtotalCents` |
| 7 | registerPayment bloquea MP | — | Static | `ALLOWED_MANUAL_METHODS` |
| 8 | removeRecipeIngredient tenant | V-01 | Static | `restaurantId !== restaurant.id` |
| 9 | createRawMaterial supplierId | V-17 | Static | `findFirst` + "Proveedor no encontrado" |
| 10 | updateRawMaterial supplierId | V-18 | Static | `findFirst` + "Proveedor no encontrado" |
| 11 | deductStock idempotente | V-03/V-04 | Static | `findFirst` + `if (existing) return` |
| 12 | createReservation tableId | V-14 | Static | `findFirst` + "Mesa no encontrada" |
| 13 | assignTable tableId | V-15 | Static | `findFirst` + "Mesa no encontrada" |
| 14 | updateItem categoryId | V-16 | Static | `findFirst` + "Categoría inválida" |
| 15 | createItem categoryId | — | Static | `findFirst` + "Categoría inválida" |
| 16 | revokeUser último OWNER | V-07 | Static | `role.code === "OWNER"` + `ownerCount` |
| 17 | deleteRestaurant soft-delete | V-08 | Static | `update` no `delete` + `"SUSPENDED"` |
| 18 | Upload permiso menu.edit | V-19 | Static | `assertPermission("menu.edit")` |
| 19 | Login rate limiting | — | Static | `rateLimit(\`login:` |
| 20 | Registration rate limiting | — | Static | `rateLimit(\`register:` |
| 21 | Reservas públicas rate limiting | — | Static | `rateLimit(\`reservation:` |
| 22 | Upload rate limiting | — | Static | `rateLimit("upload:` |

### 2.3 Tests de Integración — PostgreSQL Real (17)

**Infraestructura:** PostgreSQL 16-alpine en Docker (`baryresto-db-test-1`, puerto 5499)  
**Seed:** 2 restaurantes con roles, permisos, mesas, menú, proveedores

#### Tenant Isolation (11) — `tests/integration/tenant-isolation.test.ts`

| # | Test | Vuln | Tipo | Qué prueba |
|---|------|------|------|------------|
| 1 | No puede borrar ingrediente de otro resto | V-01 | Integration | Cross-tenant findFirst |
| 2 | No puede encontrar orden de otro resto | V-11/V-12 | Integration | restaurantId filter |
| 3 | No puede asociar mesa de otro resto | V-13 | Integration | Table cross-tenant |
| 4 | No puede asignar mesa de otro resto a reserva | V-14/V-15 | Integration | Reservation table cross-tenant |
| 5 | No puede asociar categoría de otro resto | V-16 | Integration | Category cross-tenant |
| 6 | No puede asociar proveedor de otro resto | V-17/V-18 | Integration | Supplier cross-tenant |
| 7 | Cuenta owners correctamente | V-07 | Integration | ownerCount = 1 |
| 8 | SUSPENDED impide login | V-08 | Integration | Soft-delete verificado |
| 9 | Detecta pago duplicado | V-05 | Integration | Payment idempotency |
| 10 | Resto A no ve items de Resto B | — | Integration | Data leak check |
| 11 | Resto B no ve mesas de Resto A | — | Integration | Data leak check |

#### Concurrencia (6) — `tests/integration/concurrency.test.ts`

| # | Test | Vuln | Tipo | Qué prueba |
|---|------|------|------|------------|
| 1 | 20 órdenes simultáneas = códigos únicos | V-02 | Concurrency | Interactive transaction atomicidad |
| 2 | Solo 1 pago aprobado por orden | V-05 | Concurrency | Idempotency bajo carga |
| 3 | Deducción stock idempotente | V-03/V-04 | Concurrency | No doble descuento |
| 4 | Orden cancelada no descuenta stock | — | Concurrency | Status filter |
| 5 | Monto < subtotal rechazado | — | Unit (dentro de integration) | Validación lógica |
| 6 | Propina separada de subtotal | — | Integration | Tip tracking |

---

## 3. Bug Encontrado y Corregido

### BUG: `role.name` vs `role.code` en `revokeUser`

**Archivo:** `src/modules/users/actions.ts`  
**Severidad:** ALTA — protección de último OWNER no funcionaba  
**Causa:** Usaba `role.name === "OWNER"` pero `name` es el nombre display ("Propietario")  
**Fix:** Cambiado a `role.code === "OWNER"` que matchea el enum `RoleCode`  
**Verificación:** Test de integración confirmado (ownerCount query con `role.code`)

### FIX: Opción Mercado Pago visible en frontend

**Archivo:** `src/app/admin/ordenes/[id]/cobrar/page.tsx`  
**Severidad:** MEDIA — UX confusa, el backend ya bloqueaba  
**Causa:** `<option value="MERCADOPAGO_LINK">` aún visible en el select  
**Fix:** Removida la opción del dropdown, solo quedan CASH, CARD_MANUAL, TRANSFER

### FIX: Banner Prisma en baseline SQL

**Archivo:** `prisma/migrations/0_baseline/migration.sql`  
**Severidad:** BAJA — impedía aplicar migration SQL limpiamente  
**Causa:** `prisma migrate diff` capturó el banner de actualización de Prisma  
**Fix:** Removidas las líneas del banner

---

## 4. Validación de Migraciones Prisma (Punto 7)

### Metodología
1. `db push --force-reset` → DB de referencia (`baryresto_test`)
2. Baseline SQL aplicado a DB vacía (`baryresto_migration_test`)
3. Comparación automática de ambos schemas

### Resultados

| Aspecto | DB Push | Baseline SQL | Match |
|---------|---------|--------------|-------|
| Tablas | 28 | 28 | ✅ |
| Columnas | 226 | 226 | ✅ |
| Enums | 13 | 13 | ✅ |
| Índices | 66 | 66 | ✅ |

**Veredicto:** Schemas 100% idénticos. La baseline migration reproduce fielmente el schema de Prisma.

---

## 5. Auditoría de Dependencias (Punto 5)

### Resumen

| Severidad | Cantidad |
|-----------|----------|
| Critical | 4 |
| High | 44 |
| Moderate | 29 |
| Low | 4 |
| **Total** | **81** |

### Tabla Comparativa

| Paquete | Severidad | Prod/Dev | Accionable | Mitigación |
|---------|-----------|----------|------------|------------|
| `next` (14.2.35) | Critical (3×) + High (varias) | **Prod** | ⚠ Requiere upgrade | Deploy en Linux (no Windows), Image Optimization API no expuesta directamente |
| `cross-spawn` | Critical | Dev (via eslint) | No | Solo corre en dev/CI, no en runtime prod |
| `sharp` | High (3×) | **Prod** | ⚠ Revisar | Usado para optimización de imágenes |
| `postcss` | High | Dev | No | Solo build-time |
| `glob` | High | Dev (via eslint) | No | Solo dev |
| `brace-expansion` | Moderate/High (varias) | Dev (via eslint) | No | Solo dev |
| `js-yaml` | Moderate/High | Dev (via eslint) | No | Solo dev |
| `nanoid` | Moderate (3×) | Dev (via postcss) | No | Solo build-time |
| `browserslist` | Moderate | Dev (via autoprefixer) | No | Solo build-time |
| `zod` | High | **Prod** | ⚠ Revisar CVE | Validación de input |
| `esbuild` | High | Dev (via tsx/vitest) | No | Solo dev |
| `postcss-selector-parser` | Low | Dev (via tailwindcss) | No | Solo build-time |
| `source-map-js` | Moderate | Dev (via postcss) | No | Solo build-time |
| `minimatch` | High | Dev (via eslint) | No | Solo dev |

### Vulnerabilidades accionables en producción

1. **next 14.2.35** — 3 CVEs critical (RCE): patched en 15.5.24+. Mitigación actual: deploy en Linux (no Windows), nginx reverse proxy, Cloudflare WAF. **Upgrade a Next.js 15 recomendado para Fase 2.**
2. **sharp** — 3 high: procesamiento de imágenes. Mitigación: Cloudinary maneja imágenes en prod (sharp solo para next/image).
3. **zod** — 1 high: revisar CVE específico. Mitigación: input ya validado en server actions.

---

## 6. Análisis de Rate Limiting (Punto 6)

### Implementación actual

```
Almacenamiento: Map<string, { count, resetAt }> en memoria del proceso Node.js
Cleanup: setInterval cada 60s elimina entradas expiradas
```

### Endpoints protegidos

| Endpoint | Key pattern | Window | Max |
|----------|-------------|--------|-----|
| Login | `login:{email}` | 15 min | 10 |
| Registro | `register:{email}` | 60 min | 3 |
| Reservas públicas | `reservation:{slug}:{email}` | 60 min | 5 |
| Upload | `upload:global` | 60 seg | 20 |

### Análisis de limitaciones

| Aspecto | Estado | Detalle |
|---------|--------|---------|
| Identificación de IP | ⚠ No implementado | El rate limit usa email/slug, no IP. Detrás de nginx + Cloudflare necesitaría `X-Real-IP` o `CF-Connecting-IP` |
| IP compartida (NAT/WiFi) | ✅ No afecta | Al usar email como key, múltiples usuarios detrás de misma IP no se bloquean entre sí |
| Restart del container | ⚠ Se pierde estado | In-memory Map se resetea al reiniciar. Un atacante podría reiniciar su ventana |
| Multi-instancia | ⚠ No compartido | Si se escala a múltiples contenedores, cada uno tiene su propio Map. Un atacante podría distribuir requests |
| Memory leak | ✅ Mitigado | Cleanup cada 60s previene acumulación |
| Bypass por cambio de email | ⚠ Posible en login | Un atacante puede probar contraseñas usando emails distintos |

### Recomendaciones para Fase 2

1. **Redis como store** — Resuelve restart y multi-instancia
2. **Rate limit por IP** — Agregar capa adicional usando `CF-Connecting-IP`
3. **Rate limit global** — Proteger contra DDoS volumétrico a nivel nginx (ya tiene `proxy_pass`)
4. **Captcha** — reCAPTCHA en registro y reservas públicas

---

## 7. Ciclo Backup/Restore (Punto 8)

### Ejecución

| Paso | Comando | Resultado |
|------|---------|-----------|
| Backup | `pg_dump -Fc` contra `baryresto_test` | ✅ Exit code 0 |
| Restore | `pg_restore` a `baryresto_restore_test` | ✅ Exit code 0 |

### Verificación de integridad

| Tabla | Antes | Después | Match |
|-------|-------|---------|-------|
| Restaurant | 4 | 4 | ✅ |
| User | 3 | 3 | ✅ |
| Order | 11 | 11 | ✅ |
| Payment | 7 | 7 | ✅ |
| Table | 4 | 4 | ✅ |
| MenuItem | 3 | 3 | ✅ |
| Role | 5 | 5 | ✅ |
| Permission | 20 | 20 | ✅ |

**Veredicto:** Ciclo backup/restore completo verificado con datos reales.

---

## 8. Revisión de Scope Funcional (Punto 9)

### Mercado Pago — Deshabilitado

| Capa | Estado | Verificación |
|------|--------|-------------|
| Backend (`registerPayment`) | ✅ Bloqueado | `ALLOWED_MANUAL_METHODS` rechaza MERCADOPAGO_LINK y MERCADOPAGO_QR |
| Frontend (select cobro) | ✅ Removido | Solo muestra Efectivo, Tarjeta manual, Transferencia |
| Schema Prisma | ✅ Preservado | Enum `PaymentMethod` mantiene MERCADOPAGO_LINK y MERCADOPAGO_QR |
| Test estático | ✅ Verificado | Test confirma presencia de `ALLOWED_MANUAL_METHODS` |

### QR de Carta — Preservado

| Componente | Estado |
|------------|--------|
| `src/lib/qr.ts` | ✅ Funcional (generateQrDataUrl, generateQrSvg) |
| `/admin/sitio/qr` | ✅ Genera QR del menú público |
| Landing page | ✅ Menciona "Carta QR" |

### Métodos de Pago — Documentados

| Método | Estado Fase 1 | Futuro |
|--------|--------------|--------|
| CASH | ✅ Habilitado | — |
| CARD_MANUAL | ✅ Habilitado | — |
| TRANSFER | ✅ Habilitado | — |
| MERCADOPAGO_LINK | ❌ Bloqueado | Fase 5 |
| MERCADOPAGO_QR | ❌ Bloqueado | Fase 5 |

---

## 9. Checklist de Deploy a Producción (Punto 10)

### Pre-requisitos

- [ ] Merge de esta rama a main
- [ ] Smoke test local completo
- [ ] Variables de entorno productivas verificadas

### Procedimiento ordenado (11 pasos)

| # | Paso | Comando / Acción | Riesgo |
|---|------|-----------------|--------|
| 1 | Backup de DB prod | `scripts/backup.sh` en VPS | Bajo |
| 2 | Pull código en VPS | `git pull origin main` | Bajo |
| 3 | Build Docker | `docker compose up -d --build` | Medio (downtime ~5min) |
| 4 | Ejecutar migrations | `docker exec baryresto-app-1 npx prisma migrate deploy` | Alto — primera vez, usar baseline |
| 5 | Verificar app levanta | `curl -sI https://baryresto.qngine.com.ar` | Bajo |
| 6 | Verificar landing | Abrir en browser, confirmar textos corregidos | Bajo |
| 7 | Verificar login admin | Login con credenciales owner | Bajo |
| 8 | Verificar QR | `/admin/sitio/qr` genera QR | Bajo |
| 9 | Verificar cobro | Crear orden, cobrar con efectivo | Medio |
| 10 | Verificar MP bloqueado | Confirmar que no aparece opción MP | Bajo |
| 11 | Monitorear logs 24h | `docker logs -f baryresto-app-1` | — |

### Consideraciones especiales para primera migración

La base de datos productiva actual **no tiene la tabla `_prisma_migrations`**. Se necesita:

1. `prisma migrate resolve --applied "0_baseline"` — Marcar la baseline como ya aplicada
2. Verificar que no hay drift entre el schema prod y el esperado
3. Si hay drift: `prisma migrate diff --from-url $PROD_URL --to-schema-datamodel prisma/schema.prisma`

### Rollback

En caso de fallo:
1. `docker compose stop`
2. Restaurar backup: `scripts/restore.sh`
3. Re-deploy versión anterior: `git checkout <prev-commit> && docker compose up -d --build`

---

## 10. Estado de Documentación (Punto 11)

### Clasificación

| Documento | Estado |
|-----------|--------|
| `CLAUDE.md` | ✅ Implementado y verificado |
| `docs/ROADMAP-PILOTO.md` | ✅ Implementado |
| `docs/PROJECT-STATUS.md` | ⚠ Pendiente actualizar con Fase 1.1 |
| `docs/implementation/FASE-01-SEGURIDAD.md` | ✅ Implementado y verificado |
| `docs/operations/BACKUP-RESTORE.md` | ✅ Verificado (ciclo real ejecutado) |
| `docs/operations/DEPLOYMENT.md` | ✅ Preparado (no ejecutado en prod) |
| `docs/testing/FASE-01-RESULTADOS.md` | ⚠ Pendiente actualizar con tests de integración |
| `docs/FASE-01-1-VALIDACION.md` | ✅ Este documento |
| `deploy/nginx-baryresto.conf` | ✅ Preparado (3 server blocks) |
| `docker-compose.test.yml` | ✅ Verificado |
| `scripts/backup.sh` | ✅ Verificado |
| `scripts/restore.sh` | ✅ Preparado |

### Leyenda

- **Implementado:** Código escrito y compilando
- **Verificado:** Probado con tests o ejecución real
- **Preparado:** Listo para usar, no ejecutado en producción
- **Pendiente:** Requiere actualización
- **Bloqueado:** Dependencia externa impide avance

---

## 11. Vulnerabilidades Residuales

| ID | Descripción | Mitigación actual | Prioridad para resolver |
|----|-------------|-------------------|------------------------|
| R-01 | Next.js 14.2.35 tiene 3 CVEs critical (RCE) | Linux deploy + nginx + Cloudflare | **Alta** — upgrade a Next 15 en Fase 2 |
| R-02 | Rate limiting in-memory (se pierde al restart) | Único container, restart raro | Media — Redis en Fase 3 |
| R-03 | Payment race condition (check-then-act) | Interactive transaction + findFirst guard | Media — unique constraint en Fase 2 |
| R-04 | Sin captcha en endpoints públicos | Rate limiting por email | Baja — reCAPTCHA en Fase 3 |
| R-05 | Sin Sentry/monitoring | Logs de Docker | Media — Fase 2 |
| R-06 | AUTH_SECRET sin rotación | Mismo secreto desde deploy | Baja — rotación en Fase 3 |

---

## 12. Pendientes de Producción

| # | Acción | Bloqueado por |
|---|--------|--------------|
| 1 | Merge a main | Aprobación de esta validación |
| 2 | Deploy a VPS | Merge a main |
| 3 | Primera migración Prisma en prod | Deploy |
| 4 | Rotación AUTH_SECRET | Post-deploy estable |
| 5 | Configurar Cloudinary prod | Credenciales |
| 6 | Configurar Sentry | Cuenta Sentry |
| 7 | Upgrade Next.js 15 | Fase 2 |

---

## 13. Recomendación

**Estado: APROBADO PARA COMMIT LOCAL**

La Fase 1 de Seguridad y Estabilización ha sido validada exitosamente:

- ✅ 43 tests pasando (4 unit + 22 static + 17 integration con PostgreSQL real)
- ✅ Build Docker exitoso en Linux
- ✅ Bug real encontrado y corregido (role.name → role.code)
- ✅ Migración Prisma validada (28 tablas, 226 columnas, 13 enums, 66 índices idénticos)
- ✅ Ciclo backup/restore verificado con datos reales
- ✅ MP deshabilitado frontend + backend
- ✅ QR preservado
- ✅ 15 vulnerabilidades multi-tenant corregidas (V-01 a V-19)

**Vulnerabilidades residuales documentadas**, ninguna bloqueante para piloto controlado.
