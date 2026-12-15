# 08 — Roadmap Comercial

**Fecha de auditoría:** 2026-12-14

---

## Fases de desarrollo

### Fase 0 — Seguridad y correcciones críticas (Pre-requisito)

**Duración estimada:** 3-5 días
**Objetivo:** Eliminar riesgos de seguridad y corregir claims falsos en la landing

| ID | Tarea | Archivos | Esfuerzo | Prioridad |
|---|---|---|---|---|
| F0-01 | Cambiar credenciales de seed en producción | seed.ts, .env.production | 1h | CRITICO |
| F0-02 | Cambiar password de BD en producción | docker-compose.yml, .env.production | 1h | CRITICO |
| F0-03 | Configurar backup automático diario de PostgreSQL | Nuevo: scripts/backup.sh, cron | 4h | CRITICO |
| F0-04 | Implementar rate limiting en login, registro y reservas | middleware.ts o nuevo: rate-limit.ts | 8h | CRITICO |
| F0-05 | Corregir landing: eliminar "MP integrado" y "control de cupo" | src/app/page.tsx | 2h | ALTO |
| F0-06 | Corregir prefijo URL en formulario de registro | src/app/registro/page.tsx | 0.5h | ALTO |
| F0-07 | Integrar Sentry | Nuevo: sentry configs, package | 4h | ALTO |
| F0-08 | Agregar bloque nginx para platform subdomain | deploy/nginx-baryresto.conf | 1h | ALTO |
| F0-09 | Migrar de `db push` a Prisma Migrate | prisma/migrations/ | 4h | ALTO |
| F0-10 | Agregar página de términos y privacidad | Nuevo: src/app/terminos, src/app/privacidad | 4h | ALTO |

**Total Fase 0:** ~30 horas

---

### Fase 1 — Primer cliente (MVP comercial)

**Duración estimada:** 2-3 semanas
**Objetivo:** Poder ofrecer el sistema a un restaurante real con las funciones básicas funcionando correctamente

| ID | Tarea | Archivos afectados | Esfuerzo | Dependencias |
|---|---|---|---|---|
| F1-01 | Recuperación de contraseña (email) | auth.ts, Nuevo: forgot-password, reset-password pages | 12h | Resend integrado |
| F1-02 | Integrar Resend para emails transaccionales | Nuevo: src/lib/email.ts, templates | 8h | — |
| F1-03 | Email de confirmación de reserva | reservations/actions.ts, templates | 4h | F1-02 |
| F1-04 | Validación de horarios en reservas | reservations/actions.ts, BusinessHours query | 8h | — |
| F1-05 | Validación de capacidad en reservas | reservations/actions.ts, Table query | 6h | — |
| F1-06 | Sync estado de mesa ↔ orden | orders/actions.ts, Table.status | 6h | — |
| F1-07 | Kitchen Display System (KDS) básico | Nuevo: src/app/admin/cocina/ | 16h | — |
| F1-08 | Integrar reCAPTCHA en reservas y registro | reservation-form.tsx, registro/page.tsx | 4h | — |
| F1-09 | Botón de logout visible | admin/layout.tsx | 1h | — |
| F1-10 | Paginación en listados críticos | reservas, órdenes, clientes, inventario | 8h | — |
| F1-11 | Invitación de equipo por email | users/actions.ts, email template | 4h | F1-02 |
| F1-12 | Validar removeRecipeIngredient con restaurantId | inventory/actions.ts | 1h | — |
| F1-13 | Validar que owner no pueda revocar su propia membresía | users/actions.ts | 1h | — |
| F1-14 | Audit log en operaciones críticas | Todas las actions | 8h | — |

**Total Fase 1:** ~87 horas (~2.5 semanas a 7h/día)

---

### Fase 2 — Operación gastronómica completa

**Duración estimada:** 3-4 semanas
**Objetivo:** Cubrir el ciclo completo de un restaurante en operación diaria

| ID | Tarea | Esfuerzo | Dependencias |
|---|---|---|---|
| F2-01 | Integración real con Mercado Pago | 40h | Credentials MP prod |
| F2-02 | QR por mesa | 8h | — |
| F2-03 | División de cuenta (split payment) | 16h | — |
| F2-04 | Apertura y cierre de caja | 20h | — |
| F2-05 | Pedidos adicionales sobre mesa abierta (ya funciona, mejorar UX) | 4h | — |
| F2-06 | Vista específica de mozo (filtro por waiterId) | 8h | — |
| F2-07 | Mejoras de reportes (ticket promedio, desglose por método, gráficos) | 16h | — |
| F2-08 | Exportación CSV/PDF de reportes | 12h | — |
| F2-09 | Importación masiva de productos (CSV/Excel) | 12h | — |
| F2-10 | Email reminder de reserva (24h antes) | 6h | F1-02, cron |
| F2-11 | Costos y rentabilidad por plato | 12h | — |

**Total Fase 2:** ~154 horas (~4 semanas)

---

### Fase 3 — Escala y automatización

**Duración estimada:** 4-6 semanas
**Objetivo:** Automatizar la operación de la plataforma para múltiples clientes

| ID | Tarea | Esfuerzo | Dependencias |
|---|---|---|---|
| F3-01 | Gestión de planes y feature gating | 24h | — |
| F3-02 | Suscripciones con Mercado Pago (plan mensual) | 32h | F2-01 |
| F3-03 | Onboarding wizard (paso a paso guiado) | 20h | — |
| F3-04 | WhatsApp Cloud API (notificaciones) | 40h | Meta Business Account |
| F3-05 | Multi-restaurant switcher | 12h | — |
| F3-06 | Dominio personalizado por restaurante | 16h | Cloudflare API |
| F3-07 | Colores personalizables por restaurante | 12h | — |
| F3-08 | Logo upload | 4h | Cloudinary |
| F3-09 | Test suite (unit + integration) | 40h | — |
| F3-10 | CI/CD pipeline (GitHub Actions) | 8h | — |

**Total Fase 3:** ~208 horas (~5 semanas)

---

### Fase 4 — Diferenciadores

**Duración estimada:** 6-8 semanas
**Objetivo:** Funcionalidades que distinguen la plataforma en el mercado

| ID | Tarea | Esfuerzo | Dependencias |
|---|---|---|---|
| F4-01 | Facturación electrónica AFIP/ARCA | 80h | Certificado AFIP |
| F4-02 | Impresión térmica (ESC/POS) | 40h | Hardware |
| F4-03 | Editor visual de distribución del salón | 24h | — |
| F4-04 | Programa de fidelidad / puntos | 24h | — |
| F4-05 | PWA con modo offline | 40h | Service Worker |
| F4-06 | Integración con delivery (PedidosYa, Rappi) | 60h | Acuerdos comerciales |
| F4-07 | Analytics avanzados (AI insights) | 40h | — |
| F4-08 | Gestión de múltiples sucursales | 32h | — |
| F4-09 | App nativa (React Native) | 160h | — |

**Total Fase 4:** ~500 horas (~12 semanas)

---

## Resumen de esfuerzo total

| Fase | Horas | Semanas | Acumulado |
|---|---|---|---|
| Fase 0 | 30h | 1 semana | 1 semana |
| Fase 1 | 87h | 2.5 semanas | 3.5 semanas |
| Fase 2 | 154h | 4 semanas | 7.5 semanas |
| Fase 3 | 208h | 5 semanas | 12.5 semanas |
| Fase 4 | 500h | 12 semanas | 24.5 semanas |

**Para el primer cliente:** Fase 0 + Fase 1 = ~117 horas = **~3.5 semanas**

---

## Timeline tentativo

```
Semana 1       → Fase 0 (seguridad + correcciones)
Semanas 2-4    → Fase 1 (MVP primer cliente)
Semanas 5-8    → Fase 2 (operación completa) + onboarding del primer cliente
Semanas 9-13   → Fase 3 (escala)
Semanas 14-25  → Fase 4 (diferenciadores, según demanda)
```

## Dependencias externas

| Dependencia | Fase | Responsable | Tiempo de gestión |
|---|---|---|---|
| Cuenta Resend + dominio verificado | F1 | Dev | 1-2 días |
| Credentials MP producción | F2 | Comercial + MP | 1-2 semanas |
| Meta Business Account | F3 | Comercial + Meta | 2-4 semanas |
| Certificado AFIP | F4 | Contador + AFIP | 2-4 semanas |
| Impresora térmica de prueba | F4 | Comercial | 1 semana |
