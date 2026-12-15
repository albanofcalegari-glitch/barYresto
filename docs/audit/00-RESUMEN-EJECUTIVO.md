# 00 — Resumen Ejecutivo

**Proyecto:** barYResto — SaaS multi-tenant para bares y restaurantes
**Fecha de auditoría:** 2026-12-14
**Auditor:** Claude Opus 4.6 (asistido)
**Alcance:** Código fuente + entorno de producción (VPS)

---

## Estado general

barYResto es un monolito Next.js 14 con arquitectura multi-tenant, desplegado en Docker sobre un VPS compartido detrás de Cloudflare. El proyecto tiene **20 commits** en 15 días (mayo 2026), sin actividad desde entonces (7 meses inactivo).

El código demuestra una base sólida con buen diseño de RBAC, aislamiento de tenant por restaurantId y un modelo de datos completo. Sin embargo, presenta **vulnerabilidades de seguridad críticas**, **integraciones incompletas** y **funcionalidades operativas faltantes** que impiden su uso comercial inmediato.

---

## Números clave

| Métrica | Valor |
|---|---|
| Modelos de datos | 28 tablas |
| Server actions | 42 |
| Páginas/rutas | 45+ |
| Funcionalidades auditadas | 88 |
| Implementadas en código | 42 (47.7%) |
| Parciales | 10 (11.4%) |
| Mock/placeholder | 1 (1.1%) |
| No implementadas | 35 (39.8%) |
| Pruebas E2E ejecutadas | 58 |
| PASS | 37 (63.8%) |
| FAIL | 15 (25.9%) |
| Vulnerabilidades de dependencias | 102 (9 críticas) |
| Vulnerabilidades de código | 19 hallazgos |
| Tests automatizados | **0** |

---

## Estado de producción

| Aspecto | Estado |
|---|---|
| Código sincronizado (local = VPS = GitHub) | ✅ |
| Containers Docker corriendo | ✅ (8+ semanas uptime) |
| 3 dominios accesibles | ✅ |
| BD operativa con datos | ✅ (2 restaurants, 3 users) |
| Backups | ❌ **No existen** |
| Cloudinary | ❌ No configurado (sin upload de fotos) |
| Emails | ❌ No integrado |
| Mercado Pago | ❌ No integrado |
| Sentry | ❌ No integrado |
| Rate limiting | ❌ No existe |

---

## Vulnerabilidades críticas

1. **Next.js 14.2.15 — Middleware Authorization Bypass** (CVE GHSA-f82v-jwr5-mffw): Permite acceder a /admin y /platform sin autenticación
2. **Auth.js beta.22 — Fail-open en config errors** (CVE GHSA-8fpg-xm3f-6cx3): Auth puede fallar abierto
3. **Credenciales de seed en producción**: admin@baryresto.app/admin123 potencialmente activa
4. **Sin backups de BD**: Pérdida de datos irrecuperable si falla el disco
5. **removeRecipeIngredient**: Cross-tenant deletion sin validación de restaurantId
6. **fireOrder/cancelOrder**: Cross-tenant modification de items de orden

---

## Bloqueantes para el primer cliente

| # | Bloqueante | Esfuerzo | Prioridad |
|---|---|---|---|
| 1 | Actualizar Next.js (CVE crítico) | 4-8h | P0 |
| 2 | Cambiar credenciales de seed | 1h | P0 |
| 3 | Configurar backup de BD | 4h | P0 |
| 4 | Rate limiting básico | 8h | P0 |
| 5 | Configurar Cloudinary | 1h | P0 |
| 6 | Fix vulnerabilidades multi-tenant (V-01, V-11, V-12) | 4h | P0 |
| 7 | Recuperación de contraseña + Resend | 16h | P1 |
| 8 | Agregar items a orden FIRED | 4h | P1 |
| 9 | Sync mesa ↔ orden | 6h | P1 |
| 10 | Validación de horarios en reservas | 8h | P1 |
| 11 | KDS básico (cocina necesita ver pedidos) | 16h | P1 |
| 12 | Corregir landing (eliminar claims falsos) | 2h | P1 |
| **Total P0** | | **~22h** | |
| **Total P0 + P1** | | **~74h** | |

---

## Qué podemos demostrar HOY

✅ Sitio público del restaurante (hero, galería, horarios, mapa)
✅ Carta digital accesible por QR
✅ Reserva online (crear + confirmar + completar ciclo)
✅ Crear y cobrar una orden (sin cocina)
✅ Dashboard con KPIs básicos
✅ Reportes de ventas
✅ Gestión de equipo con 6 roles
✅ Inventario con recetas y descuento automático
✅ Self-registration de restaurante

## Qué NO podemos demostrar

❌ Upload de fotos (Cloudinary no configurado)
❌ Cocina recibiendo pedidos (no hay KDS)
❌ Cobro con Mercado Pago
❌ Emails de confirmación de reserva
❌ Recuperación de contraseña
❌ Gestión de caja

---

## Productos comercializables

| Nivel | Nombre | Estado | Veredicto |
|---|---|---|---|
| 1 | Presencia digital (sitio + carta + QR) | 90% listo | **Comercializable** con fix de Cloudinary y landing |
| 2 | Reservas | 70% listo | **Comercializable** con validación de horarios y emails |
| 3 | Gestión gastronómica | 50% listo | **No comercializable** sin KDS, mesa↔orden, items post-fire |
| 4 | Gestión empresarial | 40% listo | **No comercializable** sin caja, devoluciones, reportes avanzados |

---

## Esfuerzo estimado por fase

| Fase | Objetivo | Horas | Semanas |
|---|---|---|---|
| Fase 0 | Seguridad + fixes críticos | 30h | 1 |
| Fase 1 | MVP primer cliente | 87h | 2.5 |
| Fase 2 | Operación completa | 154h | 4 |
| Fase 3 | Escala multi-cliente | 208h | 5 |
| Fase 4 | Diferenciadores | 500h | 12 |

**Para el primer cliente (Fase 0 + 1):** ~117 horas = 3.5 semanas

---

## Clasificación final

| Categoría | Veredicto | Justificación |
|---|---|---|
| **APTO PARA DEMOSTRACIÓN** | ✅ SI (con precauciones) | El flujo básico funciona end-to-end. Evitar mostrar: upload de fotos, cocina, MP, emails. Usar guión de demo preparado |
| **APTO PARA PILOTO DE PRESENCIA DIGITAL** | ⚠️ CONDICIONAL | Requiere: (1) fix CVEs críticos, (2) configurar Cloudinary, (3) backup de BD, (4) cambiar credenciales. Esfuerzo: ~1 semana |
| **APTO PARA PILOTO DE GESTIÓN GASTRONÓMICA** | ❌ NO | Faltan: KDS, mesa↔orden, items post-fire, caja. Esfuerzo: ~4 semanas adicionales |
| **APTO PARA PRODUCCIÓN COMERCIAL** | ❌ NO | Faltan: MP, facturación, emails, rate limiting, tests, CI/CD, monitoreo. Esfuerzo: ~12+ semanas |

---

## Recomendación

**Estrategia de go-to-market sugerida:**

1. **Semana 1:** Resolver P0 (seguridad, backups, Cloudinary, CVEs)
2. **Semanas 2-3:** Implementar Nivel 1 (presencia digital) completo
3. **Semana 3:** Ofrecer Nivel 1 al primer cliente como piloto gratuito/reducido
4. **Semanas 4-7:** Mientras el cliente usa Nivel 1, desarrollar Nivel 2+3
5. **Semana 8:** Upgrade del cliente a gestión gastronómica

Esta estrategia permite tener un cliente real en **3 semanas** con un producto limitado pero funcional, mientras se desarrolla el resto en paralelo.

---

## Documentos generados

| # | Documento | Contenido |
|---|---|---|
| 00 | RESUMEN-EJECUTIVO.md | Este documento |
| 01 | ARQUITECTURA-ACTUAL.md | Stack, infra, modelo de datos, deploy |
| 02 | INVENTARIO-FUNCIONAL.md | 42 actions, 45+ páginas, 12 módulos |
| 03 | MATRIZ-DE-FUNCIONALIDADES.md | 88 features con estado |
| 04 | VALIDACION-LANDING-COMERCIAL.md | 12 claims vs realidad |
| 05 | ONBOARDING-CLIENTE.md | 16 pasos de onboarding simulados |
| 06 | SEGURIDAD-Y-PRODUCCION.md | Autenticación, RBAC, secretos, backups |
| 07 | INTEGRACIONES.md | 12 integraciones evaluadas |
| 08 | ROADMAP-COMERCIAL.md | 5 fases con estimaciones |
| 09 | GUIA-DEMO-CLIENTE.md | Guiones de 15 y 30 minutos |
| 10 | PRUEBAS-END-TO-END.md | 58 pruebas en 5 escenarios |
| 11 | ESTADO-PRODUCCION.md | Inspección SSH del VPS |
| 12 | MATRIZ-DE-RIESGOS.md | 19 vulnerabilidades + 12 riesgos operacionales |
| — | PROJECT-STATUS.md | Documento central de continuidad |
