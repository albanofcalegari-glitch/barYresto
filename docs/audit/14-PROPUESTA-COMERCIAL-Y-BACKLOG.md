# 14 — Propuesta de Productos Comerciales y Backlog Priorizado

**Fecha:** 2026-12-14

---

## Parte A — Evaluación de niveles de producto

### Nivel 1 — Presencia digital

**Incluye:** Sitio web, carta digital, QR, info comercial, fotos, WhatsApp (link)

| Funcionalidad | Verificada? | Estado | Limitaciones |
|---|---|---|---|
| Sitio web propio | ✅ Verificada en prod | Funciona | Diseño fijo (no personalizable por colores) |
| Carta digital | ✅ Verificada en prod | Funciona | Items sin foto si no hay Cloudinary |
| Código QR | ✅ Código funcional | QR general | No hay QR por mesa |
| Info comercial | ✅ CMS funcional | Editable | Sin logo upload |
| Fotografías | ⚠️ Código OK, no verificada en prod | Cloudinary no configurado | **Bloqueante**: sin upload en prod |
| WhatsApp link | ✅ Verificado | wa.me link | No es notificación automática |

**Funcionalidades pendientes para ofrecer Nivel 1:**
1. Configurar Cloudinary en producción (~1h)
2. Fix CVEs críticos de seguridad (~4-8h)
3. Backup de BD (~4h)
4. Cambiar credenciales de seed (~1h)

**Esfuerzo total:** ~14h (2 días)

**Bloqueantes comerciales:** Ninguno después de los fixes técnicos

**¿Se puede ofrecer independientemente?** ✅ Si. Es un producto viable como "presencia digital para restaurantes"

**Limitaciones a comunicar al cliente:**
- Las fotos se suben desde el panel (no importación masiva)
- El diseño del sitio no es personalizable (colores, layout)
- El QR es general del restaurante (no por mesa)
- No hay dominio propio (el slug es dentro de baryresto.qngine.com.ar)

---

### Nivel 2 — Reservas

**Incluye:** Todo lo anterior + reservas online + admin reservas + clientes + asignación de mesas

| Funcionalidad | Verificada? | Estado | Limitaciones |
|---|---|---|---|
| Reserva web pública | ✅ Código verificado | Funciona | Sin validación de horario ni capacidad |
| Admin de reservas | ✅ Código verificado | Ciclo completo | 6 estados funcionales |
| Gestión de clientes | ✅ Código verificado | CRM básico | Sin historial de reservas en ficha |
| Asignación de mesas | ✅ Código verificado | Funciona | V-15: sin validación cross-tenant |
| Cancelación por token | ✅ Código verificado | Funciona | — |

**Funcionalidades pendientes para ofrecer Nivel 2:**
1. Todo lo de Nivel 1
2. Validación de horarios en reservas (~8h)
3. Validación de capacidad (~6h)
4. Email de confirmación de reserva (~4h, requiere Resend)
5. Integrar Resend (~8h)
6. reCAPTCHA en formulario público (~4h)

**Esfuerzo total:** ~44h (1.5 semanas, adicional a Nivel 1)

**Bloqueantes comerciales:** Sin email de confirmación, el restaurantero no se entera de nuevas reservas salvo que mire el panel

**¿Se puede ofrecer independientemente?** ✅ Si, combinado con Nivel 1

**Limitaciones a comunicar:**
- Las reservas no validan solapamiento de horario/mesa (el admin debe verificar manualmente)
- No hay reminder automático 24h antes
- No hay lista de espera

---

### Nivel 3 — Gestión gastronómica

**Incluye:** Todo lo anterior + salón + mozos + pedidos + cocina + caja + cobros

| Funcionalidad | Verificada? | Estado | Limitaciones |
|---|---|---|---|
| Gestión de salón | ✅ Código verificado | Zonas + mesas | Sin plano visual |
| Mozos | ⚠️ Parcial | Rol existe, sin vista dedicada | No hay filtro por mozo |
| Pedidos | ✅ Código verificado | Ciclo casi completo | No se pueden agregar items post-fire |
| Cocina | ❌ No existe | Sin KDS | **Bloqueante**: cocina no ve pedidos |
| Caja | ❌ No existe | Sin apertura/cierre | — |
| Cobros | ✅ Código verificado | 3 métodos manuales | MP no integrado |

**Funcionalidades pendientes para ofrecer Nivel 3:**
1. Todo lo de Nivel 2
2. KDS básico (~16h)
3. Estados automáticos de mesas (~6h)
4. Pedidos adicionales post-fire (~4h)
5. Fix items updateMany cross-tenant (~2h)
6. Validación de idempotencia en pagos (~4h)

**Esfuerzo total:** ~76h (2.5 semanas, adicional a Nivel 2)

**Bloqueantes comerciales:** Sin KDS, la operación de cocina es imposible de manera digital. El restaurante volvería a gritar pedidos o usar papel.

**¿Se puede ofrecer independientemente?** ❌ No sin los niveles anteriores. Nivel 3 es el producto "completo" para un restaurante.

**Limitaciones a comunicar:**
- No hay Mercado Pago (cobros son registro manual)
- No hay impresión de tickets/comandas
- No hay división de cuenta
- No hay caja con apertura/cierre de turno
- No hay facturación

---

### Nivel 4 — Gestión empresarial

**Incluye:** Todo lo anterior + inventario + proveedores + materias primas + recetas + costos + rentabilidad + reportes avanzados

| Funcionalidad | Verificada? | Estado | Limitaciones |
|---|---|---|---|
| Inventario | ✅ Código verificado | CRUD completo | Stock puede quedar negativo |
| Proveedores | ✅ Código verificado | Funciona | V-17: supplierId sin validación |
| Materias primas | ✅ Código verificado | Con alertas visual | Sin conversión de unidades |
| Recetas (BOM) | ✅ Código verificado | Funciona | V-01: removeRecipe cross-tenant |
| Costos | ⚠️ Datos existen | costPerUnit en BD | Sin cálculo de costo del plato |
| Rentabilidad | ❌ No existe | — | — |
| Reportes avanzados | ⚠️ Básicos | Ventas/reservas/top items | Sin ticket promedio, sin gráficos, sin export |

**Funcionalidades pendientes para ofrecer Nivel 4:**
1. Todo lo de Nivel 3
2. Fix removeRecipeIngredient cross-tenant (~1h)
3. Fix deductStock transaccional (~4h)
4. Validación stock >= 0 antes de descontar (~2h)
5. Reversión de stock en cancelación (~4h)
6. Cálculo de costos por plato (~8h)
7. Reportes de rentabilidad (~8h)
8. Exportación CSV/PDF (~12h)

**Esfuerzo total:** ~83h (2.5 semanas, adicional a Nivel 3)

**Bloqueantes comerciales:** Los bugs de inventario (cross-tenant, stock negativo) son riesgos de integridad de datos

**¿Se puede ofrecer independientemente?** ❌ No. Requiere todos los niveles anteriores.

---

## Resumen de esfuerzo acumulado por nivel

| Nivel | Esfuerzo propio | Acumulado | Semanas |
|---|---|---|---|
| P0 (seguridad) | 22h | 22h | 0.5 |
| Nivel 1 | 14h | 36h | 1 |
| Nivel 2 | 44h | 80h | 2.5 |
| Nivel 3 | 76h | 156h | 5 |
| Nivel 4 | 83h | 239h | 7.5 |

---

## Parte B — Backlog priorizado (P0-P4)

### P0 — Seguridad, integridad y bloqueantes críticos

| ID | Tarea | Archivos | Dependencias | Estimación | Criterios de aceptación |
|---|---|---|---|---|---|
| P0-001 | Actualizar Next.js ≥14.2.25 | package.json, posibles breaking changes | — | 8h | `pnpm audit` sin CVE de middleware bypass. Build OK. Smoke test |
| P0-002 | Actualizar next-auth ≥beta.32 | package.json, auth.ts si hay breaking changes | — | 4h | `pnpm audit` sin CVE de auth. Login funcional |
| P0-003 | Cambiar credenciales seed en prod | .env.production (VPS) | Acceso SSH | 1h | admin y owner con passwords nuevas, login OK |
| P0-004 | Cambiar password BD en prod | docker-compose.yml, .env.production (VPS) | Acceso SSH, downtime breve | 2h | BD accesible con nueva password |
| P0-005 | Configurar backup diario PostgreSQL | Nuevo: scripts/backup.sh, crontab | Acceso SSH | 4h | Backup ejecutándose diariamente, archivo visible, restauración probada |
| P0-006 | Fix removeRecipeIngredient | inventory/actions.ts:228-235 | — | 1h | Requiere restaurantId. Test: no puede eliminar recipe de otro tenant |
| P0-007 | Fix fireOrder orderItem.updateMany | orders/actions.ts (fireOrder) | — | 2h | orderItem.updateMany incluye restaurantId via join. Test cross-tenant |
| P0-008 | Fix cancelOrder orderItem.updateMany | orders/actions.ts (cancelOrder) | — | 1h | Mismo patrón que P0-007 |
| P0-009 | Configurar Cloudinary en prod | .env.production (VPS) | Cuenta Cloudinary | 1h | Upload de imagen funciona en prod |
| P0-010 | Rate limiting en login/registro/reservas | Nuevo: middleware o rate-limit.ts | — | 8h | 429 después de 10 intentos/min. No afecta uso normal |

**Total P0:** ~32h

---

### P1 — Incorporación del primer cliente

| ID | Tarea | Archivos | Dependencias | Estimación | Criterios de aceptación |
|---|---|---|---|---|---|
| P1-001 | Integrar Resend (email client) | Nuevo: src/lib/email.ts, package.json | Cuenta Resend + dominio verificado | 8h | Email de prueba se recibe correctamente |
| P1-002 | Recuperación de contraseña | Nuevo: pages forgot/reset, actions | P1-001 | 12h | Usuario olvida clave → email → reset → login OK |
| P1-003 | Email confirmación de reserva | reservations/actions.ts, nuevo template | P1-001 | 4h | Al crear reserva → email al cliente y al restaurante |
| P1-004 | Validación horarios en reservas | reservations/actions.ts | — | 8h | Reserva fuera de horario → error claro |
| P1-005 | Validación capacidad en reservas | reservations/actions.ts | — | 6h | Reserva cuando hay solapamiento → warning |
| P1-006 | Sync estado mesa ↔ orden | orders/actions.ts | — | 6h | Abrir orden → mesa OCCUPIED. Cerrar → FREE |
| P1-007 | Permitir items post-fire | orders/actions.ts (addItemToOrder) | — | 4h | Agregar items a orden FIRED → items quedan PENDING |
| P1-008 | KDS básico | Nuevo: src/app/admin/cocina/ | — | 16h | Cocina ve pedidos FIRED, marca READY |
| P1-009 | reCAPTCHA en formularios públicos | reservation-form.tsx, registro/page.tsx | Cuenta reCAPTCHA | 4h | Bot no puede spamear reservas |
| P1-010 | Corregir landing (claims falsos) | src/app/page.tsx | — | 2h | No dice "MP integrado" ni "control de cupo" |
| P1-011 | Fix prefijo URL en registro | src/app/registro/page.tsx | — | 0.5h | Muestra baryresto.qngine.com.ar/ |
| P1-012 | Términos y privacidad | Nuevo: src/app/terminos, src/app/privacidad | — | 4h | Páginas accesibles, link en footer |
| P1-013 | Botón logout visible | admin/layout.tsx | — | 1h | Logout visible en sidebar/header |
| P1-014 | Fix tableId validación (3 actions) | orders, reservations/actions.ts | — | 3h | tableId validado vs tenant en openOrder, createBackofficeRes, assignTable |
| P1-015 | Fix updateItem categoryId | menu/actions.ts | — | 1h | categoryId validado vs tenant (como en createItem) |
| P1-016 | Fix supplierId validación | inventory/actions.ts (create/updateRawMaterial) | — | 2h | supplierId validado vs tenant |
| P1-017 | Validar último OWNER en revokeUser | users/actions.ts | — | 1h | No permite revocar si es el único OWNER |
| P1-018 | Migrar a Prisma Migrate | prisma/ | Downtime breve | 4h | prisma/migrations/ creado, migrate deploy funciona |
| P1-019 | Integrar Sentry | Nuevo: sentry configs | Cuenta Sentry | 4h | Errores en prod visibles en Sentry dashboard |

**Total P1:** ~90h

---

### P2 — Operación gastronómica completa

| ID | Tarea | Dependencias | Estimación | Criterios de aceptación |
|---|---|---|---|---|
| P2-001 | Integración Mercado Pago | P0 done, credentials MP prod | 40h | Checkout real → webhook → pago verificado |
| P2-002 | QR por mesa | — | 8h | QR individual con tableId, descargable |
| P2-003 | Apertura/cierre de caja | — | 24h | Apertura con monto, cierre con conteo, diferencia calculada |
| P2-004 | Pagos combinados (N métodos) | — | 12h | Efectivo + tarjeta en misma orden |
| P2-005 | Vista de mozo (filtro waiterId) | — | 8h | Mozo ve solo sus mesas/órdenes |
| P2-006 | Deduct stock transaccional | — | 4h | Pago + stock en misma transacción |
| P2-007 | Idempotencia registerPayment | — | 4h | Doble-click no crea 2 pagos |
| P2-008 | Reversión stock en cancelación | — | 6h | Cancelar orden → stock revertido |
| P2-009 | Validación stock >= 0 | — | 2h | No permite stock negativo |
| P2-010 | Mejoras reportes (gráficos, desglose) | — | 16h | Ticket promedio, desglose por método, charts |
| P2-011 | Email reminder reserva 24h | P1-001, cron | 6h | Email automático 24h antes |
| P2-012 | Paginación en listados | — | 8h | Reservas, órdenes, clientes paginados |

**Total P2:** ~138h

---

### P3 — Mejoras comerciales y escalabilidad

| ID | Tarea | Dependencias | Estimación |
|---|---|---|---|
| P3-001 | Feature gating por plan | — | 24h |
| P3-002 | Suscripciones MP | P2-001 | 32h |
| P3-003 | Onboarding wizard | — | 20h |
| P3-004 | Multi-restaurant switcher | — | 12h |
| P3-005 | Importación CSV menú | — | 12h |
| P3-006 | Exportación CSV/PDF reportes | — | 12h |
| P3-007 | Costos y rentabilidad por plato | — | 10h |
| P3-008 | División de cuentas | — | 24h |
| P3-009 | Cambio/unión de mesas | — | 12h |
| P3-010 | Test suite (unit + integration) | — | 40h |
| P3-011 | CI/CD (GitHub Actions) | P3-010 | 8h |
| P3-012 | Dominio personalizado | Cloudflare API | 16h |
| P3-013 | Colores personalizables | — | 12h |
| P3-014 | Logo upload | Cloudinary | 4h |

**Total P3:** ~238h

---

### P4 — Funcionalidades diferenciales

| ID | Tarea | Dependencias | Estimación |
|---|---|---|---|
| P4-001 | Facturación ARCA | Certificado AFIP | 80h |
| P4-002 | Impresión térmica | Hardware | 40h |
| P4-003 | WhatsApp Cloud API | Meta Business Account | 40h |
| P4-004 | KDS avanzado (real-time) | P1-008 | 32h |
| P4-005 | Editor visual de salón | — | 24h |
| P4-006 | Programa de fidelidad | — | 24h |
| P4-007 | PWA offline | — | 60h |
| P4-008 | Multi-sucursal | P3-004 | 32h |
| P4-009 | Integración delivery | Acuerdos comerciales | 60h |

**Total P4:** ~392h

---

## Separación: bloqueantes universales vs específicos del cliente

### Universales (necesarios para CUALQUIER cliente)

- P0 completo (seguridad, backups, CVEs)
- P1-002 (recuperación de contraseña)
- P1-010/011 (corregir landing)
- P1-012 (legales)
- P1-013 (logout)
- P1-018 (Prisma Migrate)
- P1-019 (Sentry)

### Dependen del nivel contratado

- **Si Nivel 1:** P0 + universales (suficiente)
- **Si Nivel 2:** + P1-001, P1-003, P1-004, P1-005, P1-009
- **Si Nivel 3:** + P1-006, P1-007, P1-008, P1-014 a P1-017
- **Si Nivel 4:** + P2-006 a P2-009

### Dependen del cliente específico

- Mercado Pago → solo si el cliente lo necesita
- Caja → solo si quiere control de efectivo
- Importación CSV → solo si tiene menú grande
- Multi-sucursal → solo si tiene más de un local
