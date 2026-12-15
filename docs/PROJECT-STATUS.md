# barYResto — Estado del Proyecto

**Última actualización:** 2026-12-15
**Último commit:** 413a95c (2026-12-15) — `fix: close residual security and payment concurrency risks`
**Branch activo:** `feature/pilot-phase-1-security` (pendiente merge a main)
**Repo:** https://github.com/albanofcalegari-glitch/barYresto.git

---

## Resumen ejecutivo

barYResto es un SaaS multi-tenant para bares y restaurantes. Monolito Next.js 15 (backport 15.5.29) con 3 subdominios (público, admin, platform), PostgreSQL, Auth.js v5, desplegado en Docker + nginx + Cloudflare.

**Estado actual:** Fase 1 completada y verificada (1.1 validación + 1.2 cierre seguridad). 61 tests pasando (re-runnable), 14/14 smoke test Docker OK, dependencias actualizadas (0 CVEs críticos prod excepto Zod aceptado), Next.js 15 params/searchParams migrados, idempotencia de pagos a nivel DB, rate limiting reforzado. Pendiente deploy.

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
| VPS | 31.97.167.30, 8GB RAM, 96GB disco (51% usado) |
| Containers | baryresto-app + baryresto-db — Up 8+ semanas |
| Dominios | 3/3 accesibles via Cloudflare |
| BD | 28 tablas, 2 restaurants, 3 users |
| Código | Sincronizado: local = VPS = GitHub |
| Backups | ✅ Scripts creados y verificados (ciclo backup/restore OK) |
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

### Pendientes para deploy
- ⚠ Credenciales de seed en producción (admin123) → rotar en deploy
- ⚠ Configurar cron de backup en VPS
- ⚠ PostgreSQL escuchando en 0.0.0.0:5432 → restringir a Docker network

→ Detalle completo: [docs/audit/12-MATRIZ-DE-RIESGOS.md](audit/12-MATRIZ-DE-RIESGOS.md)

---

## Funcionalidades implementadas vs pendientes

| Área | Implementadas | Parciales | Pendientes |
|---|---|---|---|
| Auth/RBAC | 8 | 2 | 3 |
| Reservas | 9 | 1 | 4 |
| Órdenes | 7 | 1 | 4 |
| Menú | 7 | 0 | 2 |
| Salón | 4 | 0 | 2 |
| Clientes | 4 | 0 | 2 |
| CMS/Sitio | 8 | 0 | 2 |
| Inventario | 8 | 0 | 3 |
| Platform | 4 | 0 | 3 |
| Reportes | 5 | 0 | 4 |
| Integraciones | 3 | 0 | 9 |
| **Total** | **67** | **4** | **38** |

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
| 1 | Seguridad y estabilización | ✅ Completada (1.1 + 1.2), pendiente deploy |
| 2 | Configuración del restaurante y carta digital | Pendiente |
| 3 | Reservas y turnos | Pendiente |
| 4 | Salón, mesas, pedidos y cocina | Pendiente |
| 5 | Caja y registro manual de cobros | Pendiente |
| 6 | Compras, inventario, materias primas y recetas | Pendiente |
| 7 | Dashboard y reportes | Pendiente |
| 8 | Pruebas integrales, despliegue y piloto | Pendiente |

→ Detalle completo: [docs/ROADMAP-PILOTO.md](ROADMAP-PILOTO.md)

---

## Niveles de producto comercializable

| Nivel | Nombre | Estado | Listo para venta? |
|---|---|---|---|
| 1 | Presencia digital | 90% | Condicional (fix P0 + Cloudinary) |
| 2 | Reservas | 70% | No sin validaciones + emails |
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

## Pendientes inmediatos

1. **Merge + push** de branch `feature/pilot-phase-1-security` a main
2. **Deploy** a VPS con rotación de credenciales
3. **Configurar cron** de backup en VPS: `scripts/backup.sh`
4. **Baseline migration**: `prisma migrate resolve --applied 0_baseline`
5. **Configurar Cloudinary** en producción (habilita upload de fotos)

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
