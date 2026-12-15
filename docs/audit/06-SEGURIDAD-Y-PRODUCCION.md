# 06 — Seguridad y Preparación para Producción

**Fecha de auditoría:** 2026-12-14

---

## Autenticación

| Aspecto | Estado | Evidencia | Riesgo |
|---|---|---|---|
| Login con email/password | 🟢 Implementado | Auth.js v5 Credentials, bcrypt(10) | Bajo |
| Validación de input en login | 🟢 Zod (email + min 6 chars) | `auth.ts:22-25` | Bajo |
| JWT con secreto | 🟢 AUTH_SECRET (min 16 chars validado) | `env.ts:7` | Bajo si el secreto es fuerte |
| Secure cookies en HTTPS | 🟢 Detecta IS_PROD por AUTH_URL | `middleware.ts:6` | Bajo |
| Recuperación de contraseña | 🔴 No existe | No hay endpoint ni UI | **ALTO**: Cliente bloqueado si olvida clave |
| Bloqueo por intentos fallidos | 🔴 No existe | No hay rate limiting en login | **ALTO**: Vulnerable a brute force |
| Email verification | 🔴 No existe | Campo `emailVerified` en User pero no se usa | Medio |
| Logout | 🟡 Parcial | No se ve botón de logout en las páginas auditadas | Medio |
| Session timeout | 🟡 Por defecto JWT | Auth.js default JWT expiry | Bajo |
| Auth.js versión beta | ⚠️ Riesgo | v5.0.0-beta.22 — API puede cambiar | Medio: actualizar a stable cuando exista |

## Autorización

| Aspecto | Estado | Evidencia | Riesgo |
|---|---|---|---|
| RBAC en server actions | 🟢 Implementado | `assertPermission()` en cada action | Bajo |
| RBAC en páginas | 🟢 Implementado | `requirePermission()` en cada page | Bajo |
| Middleware de host routing | 🟢 Implementado | `middleware.ts` — bloquea rutas por host | Bajo |
| Platform admin protection | 🟢 isPlatformAdmin check | Middleware + `requirePlatformAdmin()` | Bajo |
| Super-admin bypass | 🟢 Implementado | `isPlatformAdmin` skip permission checks | Diseñado así |
| Verificación de tenant en mutations | 🟢 Implementado | `requireCurrentRestaurant()` + `restaurantId` filter | Bajo |
| Owner no puede eliminar su propia membresía | 🔴 No validado | `revokeUser` no verifica si es el último owner | **MEDIO**: Restaurante puede quedar sin owner |

## Aislamiento multi-tenant

| Aspecto | Estado | Evidencia | Riesgo |
|---|---|---|---|
| Todas las queries filtran por restaurantId | 🟢 Manual | Cada query incluye `where: { restaurantId }` | Bajo (pero frágil) |
| No hay Prisma extension automática | ⚠️ Riesgo | El spec sugería Prisma extension para forzar filtro. No se implementó | **MEDIO**: Un dev puede olvidar el filtro en una query nueva |
| Server actions validan tenant | 🟢 Implementado | `requireCurrentRestaurant()` → `restaurant.id` | Bajo |
| Public routes validan por slug | 🟢 Implementado | `getPublicRestaurantBySlug()` con check de SUSPENDED | Bajo |
| Restaurante suspendido bloqueado en público | 🟢 Implementado | `notFound()` si status === SUSPENDED | Bajo |
| Cross-tenant test suite | 🔴 No existe | No hay tests de aislamiento | **ALTO**: No hay verificación automática |

## Validación de entradas

| Aspecto | Estado | Evidencia | Riesgo |
|---|---|---|---|
| Server actions con Zod | 🟢 Implementado | Todos los schemas usan Zod | Bajo |
| `createSafeAction` wrapper | 🟢 Implementado | SafeForm maneja errores | Bajo |
| SQL injection | 🟢 Protegido | Prisma parameteriza queries | Bajo |
| XSS en inputs | 🟡 Parcial | React escapa por defecto. No hay sanitización explícita de HTML | Bajo (React + no dangerouslySetInnerHTML) |
| File upload validation | 🟡 Parcial | `src/app/api/upload/route.ts` usa Cloudinary. Validación de tipo/tamaño por verificar | Medio |
| CSRF | 🟢 Protegido | Server Actions de Next.js tienen protección CSRF built-in | Bajo |

## Manejo de secretos

| Aspecto | Estado | Evidencia | Riesgo |
|---|---|---|---|
| Env vars en archivo | 🟢 `.env` en `.gitignore` | `.gitignore` incluye `.env` | Bajo |
| Secretos en Docker | 🟡 | `.env.production` como env_file en docker-compose | Medio: archivo en servidor |
| DB password por defecto | ⚠️ Riesgo | `DB_PASSWORD:-baryresto_secret` en docker-compose | **ALTO**: Password por defecto en prod |
| AUTH_SECRET | 🟡 | Validado min 16 chars pero valor no verificable | Verificar que sea aleatorio en prod |
| Credenciales de seed en CLAUDE.md | ⚠️ Riesgo | admin@baryresto.app/admin123, owner@parrilla-bary.test/owner123 | **CRITICO si están en prod**: Cambiar inmediatamente |

## Rate limiting

| Aspecto | Estado | Riesgo |
|---|---|---|
| Login | 🔴 Sin rate limit | **ALTO**: Brute force posible |
| Registro | 🔴 Sin rate limit | **ALTO**: Spam de restaurantes |
| Reservas públicas | 🔴 Sin rate limit | **ALTO**: Flood de reservas falsas |
| API upload | 🔴 Sin rate limit | **MEDIO**: Abuso de storage |
| RECAPTCHA_* vars en .env | Configurado pero no integrado | — |

## Logging y auditoría

| Aspecto | Estado | Evidencia | Riesgo |
|---|---|---|---|
| AuditLog model | 🟢 Existe | Tabla AuditLog con action, entity, diff, ip | — |
| Uso de AuditLog | 🟡 Parcial | Solo se usa en `updateSiteContent` y `updateRestaurantInfo` | **MEDIO**: La mayoría de acciones no se auditan |
| Logs de aplicación | 🟡 Básico | Console.log/error. No hay structured logging | Medio |
| Sentry | 🔴 Configurado pero no integrado | `SENTRY_DSN` en env pero no hay código Sentry | **MEDIO**: Errores en prod pasan desapercibidos |

## Backups y recuperación

| Aspecto | Estado | Riesgo |
|---|---|---|
| Backup de BD | 🔴 No configurado | **CRITICO**: Sin backups, pérdida de datos irrecuperable |
| Volumen Docker persistente | 🟢 `pgdata` volume | Bajo (sobrevive restart del container) |
| Backup de archivos/imágenes | 🔴 No aplica | Imágenes en Cloudinary (externo) o Unsplash (hotlink) | — |
| Plan de recuperación | 🔴 No existe | No hay procedimiento documentado | **ALTO** |
| Migraciones Prisma | 🔴 No usa | Se usa `db push` que es destructivo | **ALTO**: No hay rollback posible |

## Monitoreo y disponibilidad

| Aspecto | Estado | Riesgo |
|---|---|---|
| Health check | 🟡 Docker healthcheck para DB | Solo verifica que PostgreSQL responda | Medio |
| Uptime monitoring | 🔴 No configurado | No hay ping externo | **MEDIO** |
| Error tracking | 🔴 Sentry no integrado | — | **MEDIO** |
| Performance monitoring | 🔴 No existe | — | Bajo para MVP |
| Auto-restart | 🟢 `restart: unless-stopped` en Docker | — | Bajo |

## Funcionamiento offline

| Aspecto | Estado |
|---|---|
| PWA / Service Worker | 🔴 No implementado |
| Offline fallback | 🔴 No existe |
| Cache de datos | 🔴 No existe |

**Impacto**: Si se cae internet durante el servicio, el restaurante pierde acceso completo al sistema. No hay mecanismo de recuperación ni modo offline. Para un restaurante real, esto es un riesgo operativo significativo.

## Protección de datos personales

| Aspecto | Estado | Riesgo |
|---|---|---|
| Datos de clientes | 🟡 | Nombre, teléfono, email almacenados sin encriptación (solo hash de passwords) | Medio |
| Política de privacidad | 🔴 No existe | No hay link ni página de privacy policy | **ALTO**: Requerido legalmente |
| Términos de servicio | 🔴 No existe | No hay ToS | **ALTO**: Requerido para operar comercialmente |
| Derecho al olvido | 🔴 No implementado | No hay forma de borrar datos de un cliente | Medio |
| Consentimiento | 🟡 | Texto "Al enviar, aceptás que te contactemos" en reservas | Mínimo |

---

## Clasificación de riesgos

### Críticos (resolver antes de producción comercial)
1. **Credenciales de seed en producción** — Cambiar admin@baryresto.app/admin123 y owner passwords
2. **Sin backups de BD** — Configurar backup automático diario
3. **Password de BD por defecto** — Cambiar `baryresto_secret`
4. **Sin rate limiting** — Al menos en login, registro y reservas públicas
5. **Sin recuperación de contraseña** — Bloquea al cliente

### Altos (resolver para prueba piloto)
1. Sin política de privacidad ni términos de servicio
2. Sin Sentry ni error tracking
3. Sin tests de aislamiento multi-tenant
4. `db push` sin migraciones (riesgo de pérdida de datos al actualizar schema)
5. Audit log incompleto

### Medios (resolver para escala)
1. Auth.js en versión beta
2. Sin Prisma extension automática para multi-tenant
3. Sin structured logging
4. Sin monitoreo de uptime
5. Owner puede revocar su propia membresía

### Bajos (mejoras futuras)
1. PWA / modo offline
2. Email verification
3. Encriptación de datos personales en reposo
