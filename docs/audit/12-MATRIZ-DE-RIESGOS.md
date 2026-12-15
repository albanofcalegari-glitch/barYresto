# 12 — Matriz de Riesgos

**Fecha de auditoría:** 2026-12-14

---

## Vulnerabilidades de dependencias (pnpm audit)

**Total:** 102 vulnerabilidades (9 críticas, 49 altas, 37 moderadas, 7 bajas)

### Críticas

| Package | Vulnerabilidad | CVE/Advisory | Versión actual | Fix | Impacto |
|---|---|---|---|---|---|
| next | Authorization Bypass en Middleware | GHSA-f82v-jwr5-mffw | 14.2.15 | ≥14.2.25 | **Un atacante puede bypasear el middleware de autenticación** |
| next | RCE en Windows (servidores Windows) | GHSA-p293-qw3h-jr36 | 14.2.15 | ≥15.5.24 | RCE (solo aplica si dev server corre en Windows) |
| next | RCE en Image Optimization (AVIF) | GHSA-qpjv-v59x-3qc4 | 14.2.15 | ≥15.5.24 | RCE via imagen AVIF maliciosa |
| next-auth | Config errors causan fail-open en auth | GHSA-8fpg-xm3f-6cx3 | 5.0.0-beta.22 | ≥beta.32 | **Auth puede fallar abierto** |
| next-auth | Homoglyph @ bypass en email | GHSA-7rqj-j65f-68wh | 5.0.0-beta.22 | ≥beta.32 | Bypass de normalización de email |
| @auth/core | Homoglyph @ bypass (mismo CVE) | GHSA-7rqj-j65f-68wh | <0.41.3 | ≥0.41.3 | Mismo que anterior |

**⚠️ GHSA-f82v-jwr5-mffw es especialmente grave:** permite bypasear completamente el middleware que protege las rutas /admin y /platform. Esto significa que un atacante podría acceder al panel de administración sin autenticarse.

### Altas (selección)

| Package | Vulnerabilidad | Impacto |
|---|---|---|
| next (múltiples) | SSRF, cache poisoning, prototype pollution | Varios vectores de ataque |
| @auth/core | Múltiples vulnerabilidades pre-0.41.3 | Autenticación comprometida |

---

## Vulnerabilidades de código (hallazgos propios)

| ID | Archivo | Línea | Severidad | Descripción | Vector de ataque | Impacto | Resolución |
|---|---|---|---|---|---|---|---|
| V-01 | inventory/actions.ts | 230-232 | **CRITICA** | `removeRecipeIngredient` elimina por ID sin `requireCurrentRestaurant()` ni validación de `restaurantId` | Un usuario autenticado en restaurante A puede enviar el ID de un RecipeIngredient de restaurante B y eliminarlo. No necesita conocer el restaurantId destino, solo el ID del ingredient | Cross-tenant data deletion | Agregar `requireCurrentRestaurant()` y validar pertenencia al tenant via JOIN |
| V-02 | orders/actions.ts | 31-42 | **MEDIA** | Race condition en generación de código de orden | Dos requests simultáneas de openOrder pueden obtener el mismo `lastOrder.code` y crear códigos duplicados | Códigos de orden duplicados | Usar secuencia de DB o `$transaction` con lock |
| V-03 | orders/actions.ts | 210-234 | **ALTA** | `deductStockForOrder` fuera de la transacción de pago | Si deductStock falla (error DB, timeout), el pago queda registrado y la orden cerrada, pero el stock no se descuenta. No hay mecanismo de retry ni compensación | Inconsistencia pago/stock | Integrar en una sola transacción o implementar saga con compensación |
| V-04 | orders/actions.ts | 289-313 | **MEDIA** | `deductStockForOrder` ejecuta N queries en loop sin transacción global | Cada ingrediente se descuenta en su propia transacción. Si una falla a mitad, algunos ingredientes se descuentan y otros no | Inconsistencia parcial de stock | Agrupar todas las operaciones en una sola transacción |
| V-05 | orders/actions.ts | 205-232 | **MEDIA** | No hay validación de idempotencia en `registerPayment` | Si el usuario hace doble-click o retry, se pueden crear dos pagos para la misma orden. El segundo falla en el update (status ya es CLOSED) pero el Payment se crea | Pago duplicado registrado | Verificar que no existe Payment previo para la orden |
| V-06 | hours/actions.ts | — | **BAJA** | `upsertBusinessHours` usa delete-all + create-many | Momento breve donde el restaurante no tiene horarios cargados. Impacto mínimo (solo visible en requests concurrentes) | Horarios temporalmente vacíos | Usar transacción atómica |
| V-07 | users/actions.ts | — | **MEDIA** | `revokeUser` no valida si es el último OWNER | Si el owner se revoca a sí mismo (o el último owner es revocado), el restaurante queda sin administrador | Restaurante huérfano | Verificar que quede al menos un OWNER |
| V-08 | platform/actions.ts | — | **ALTA** | `deleteRestaurant` hace hard delete con CASCADE completo | Elimina permanentemente TODOS los datos: órdenes, pagos, reservas, clientes, menú, inventario, users (UserRestaurant), audit logs. Sin soft-delete, sin exportación previa, sin confirmación tipada | Pérdida irreversible total de datos del cliente | Implementar soft-delete o confirmación con nombre del restaurante |
| V-09 | — | — | **CRITICA** | Credenciales de seed potencialmente activas en producción | admin@baryresto.app/admin123 y owner@parrilla-bary.test/owner123 fueron creadas por el seed y podrían seguir con esas passwords en producción | Acceso no autorizado al super-admin | Cambiar passwords en producción |
| V-10 | — | — | **CRITICA** | Middleware bypass (CVE GHSA-f82v-jwr5-mffw) | Next.js 14.2.15 tiene una vulnerabilidad que permite bypasear el middleware. Toda la protección de rutas admin/platform depende del middleware | Acceso total sin autenticación | Actualizar Next.js a ≥14.2.25 |
| V-11 | orders/actions.ts | fireOrder | **ALTA** | `orderItem.updateMany` en fireOrder no filtra por `restaurantId` | Si `order.updateMany` no matchea (orden de otro restaurant), updateMany de items igual se ejecuta, cambiando status a FIRED en items de otro tenant | Cross-tenant item status modification | Agregar restaurantId filter al updateMany de items, o verificar orden primero |
| V-12 | orders/actions.ts | cancelOrder | **ALTA** | Mismo patrón que V-11 en cancelOrder | `orderItem.updateMany` sin filtro de restaurantId puede cancelar items de otro tenant | Cross-tenant item cancellation | Mismo fix que V-11 |
| V-13 | orders/actions.ts | openOrder | **MEDIA** | `tableId` no validado contra restaurantId | Orden puede crearse referenciando mesa de otro restaurante | Cross-tenant table reference | Validar table pertenece al tenant |
| V-14 | reservations/actions.ts | createBackofficeReservation | **MEDIA** | `tableId` no validado contra restaurantId | Reserva backoffice puede asignarse a mesa de otro restaurante | Cross-tenant table reference | Validar table pertenece al tenant |
| V-15 | reservations/actions.ts | assignTable | **MEDIA** | `tableId` no validado contra restaurantId en asignación | Puede reasignar reserva a mesa de otro restaurante | Cross-tenant table reference | Validar table pertenece al tenant |
| V-16 | menu/actions.ts | updateItem | **MEDIA** | `categoryId` no validado contra restaurantId (a diferencia de `createItem` que sí valida) | Item puede moverse a categoría de otro restaurante | Cross-tenant category reference | Agregar validación como en createItem |
| V-17 | inventory/actions.ts | createRawMaterial | **MEDIA** | `supplierId` no validado contra restaurantId | Materia prima puede asociarse a proveedor de otro restaurante | Cross-tenant supplier reference | Validar supplier pertenece al tenant |
| V-18 | inventory/actions.ts | updateRawMaterial | **MEDIA** | `supplierId` no validado (mismo que V-17) | Mismo que V-17 | Cross-tenant supplier reference | Mismo fix |
| V-19 | api/upload/route.ts | POST | **BAJA** | Sin verificación de permiso RBAC — cualquier miembro autenticado puede subir imágenes (incluso rol KITCHEN) | Rol de cocina podría subir imágenes no autorizadas | Acceso no autorizado a upload | Agregar requirePermission('site.edit') o similar |

---

## Riesgos operacionales

| ID | Categoría | Riesgo | Probabilidad | Impacto | Severidad | Mitigación |
|---|---|---|---|---|---|---|
| R-01 | Backups | No hay backup de BD | ALTA (es certeza) | CRITICO | **P0** | Configurar pg_dump diario + retención 30 días |
| R-02 | Dependencias | 9 CVE críticos sin parchear | ALTA | CRITICO | **P0** | Actualizar next + next-auth |
| R-03 | Credenciales | Passwords de seed en producción | MEDIA | CRITICO | **P0** | Cambiar todas las passwords |
| R-04 | Rate limiting | Sin protección anti-abuse | ALTA | ALTO | **P0** | Implementar rate limiting en endpoints públicos |
| R-05 | Monitoreo | Sin error tracking | ALTA | MEDIO | **P1** | Integrar Sentry |
| R-06 | Recovery | Sin plan de recuperación | MEDIA | CRITICO | **P1** | Documentar y probar proceso de DR |
| R-07 | Schema | db push sin migraciones | MEDIA | ALTO | **P1** | Migrar a Prisma Migrate |
| R-08 | Legal | Sin política de privacidad ni ToS | ALTA | ALTO | **P1** | Crear páginas legales |
| R-09 | SSL | Cert local (no Let's Encrypt) | BAJA | BAJO | **P2** | Cloudflare maneja SSL; riesgo mitigado |
| R-10 | Disponibilidad | Sin uptime monitoring | ALTA | MEDIO | **P2** | Configurar UptimeRobot o similar |
| R-11 | Swap | Sin swap configurado | BAJA | MEDIO | **P3** | Configurar 2GB swap |
| R-12 | PostgreSQL host | Puerto 5432 en 0.0.0.0 | MEDIA | ALTO | **P1** | Verificar firewall, bindear solo localhost |

---

## Riesgos de negocio

| ID | Riesgo | Impacto comercial | Mitigación |
|---|---|---|---|
| B-01 | Landing anuncia MP integrado pero no lo está | Cliente compra esperando MP, se frustra al no encontrarlo | Corregir landing antes de ofrecer a clientes |
| B-02 | No hay recuperación de contraseña | Cliente bloqueado si olvida clave, necesita intervención manual | Implementar antes de primer cliente |
| B-03 | No hay emails de reserva | El restaurante no sabe si tiene reservas nuevas salvo que mire el panel | Implementar notificaciones |
| B-04 | No hay pantalla de cocina | Cocina no puede ver pedidos, necesitan gritar o imprimir | Implementar KDS básico |
| B-05 | No hay backup | Pérdida de datos = pérdida de confianza del cliente | Configurar backup inmediatamente |
| B-06 | Cloudinary no configurado | No se pueden subir fotos de platos ni galería | Configurar antes de primer cliente |

---

## Priorización de resolución

### P0 — Resolver antes de cualquier actividad comercial (bloqueante)
1. **V-10 / R-02:** Actualizar Next.js (middleware bypass CVE)
2. **V-09 / R-03:** Cambiar credenciales de seed en producción
3. **R-01:** Configurar backup automático de PostgreSQL
4. **R-04:** Rate limiting en login, registro, reservas

### P1 — Resolver antes del primer cliente
5. **V-01:** Fix removeRecipeIngredient (cross-tenant)
6. **V-03:** Fix deductStockForOrder transaccional
7. **V-08:** Implementar soft-delete o protección en deleteRestaurant
8. **R-06:** Plan de recuperación documentado
9. **R-07:** Migrar a Prisma Migrate
10. **R-08:** Páginas legales (privacidad + ToS)
11. **R-12:** Verificar/cerrar PostgreSQL 5432 en firewall
12. **B-02:** Recuperación de contraseña
13. **B-06:** Configurar Cloudinary

### P2 — Resolver para operación con clientes
14. **V-02:** Fix race condition en código de orden
15. **V-04:** Fix deductStock transacción global
16. **V-05:** Idempotencia en registerPayment
17. **V-07:** Protección último OWNER
18. **B-01:** Corregir landing
19. **B-03:** Emails de reserva
20. **B-04:** KDS básico

### P3 — Mejoras futuras
21. **V-06:** Horarios upsert atómico
22. **R-05:** Integrar Sentry
23. **R-10:** Uptime monitoring
24. **R-11:** Configurar swap
