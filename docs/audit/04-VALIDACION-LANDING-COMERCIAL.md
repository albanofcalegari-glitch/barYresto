# 04 — Validación de la Landing Comercial

**Fecha de auditoría:** 2026-12-14
**URL auditada:** https://baryresto.qngine.com.ar/

---

## Funcionalidades anunciadas vs estado real

| # | Funcionalidad anunciada | Texto en landing | Estado real | Evidencia | Podemos ofrecerla hoy? | Observaciones |
|---|---|---|---|---|---|---|
| 1 | Plataforma unificada | "Restaurantes & Bares. Una sola plataforma." | 🔵 Existe como monolito | Proyecto funcional con 3 subdominios | Si | Claim correcto |
| 2 | Sitio web por restaurante | "Sitio web" (en scope) | 🔵 Implementado | `src/app/[slug]/page.tsx` — sitio público completo con hero, galería, horarios, mapa | Si | Funcional pero con diseño fijo (no personalizable por colores) |
| 3 | Carta QR | "Carta QR — online y por QR, siempre actualizada. Sin apps que instalar." | 🔵 Implementado | `src/app/[slug]/menu` + `src/app/admin/sitio/qr` — QR genera link a carta | Si | QR general del restaurante, NO por mesa |
| 4 | Reservas 24/7 | "24/7 Reservas" + "Reservas: web y WhatsApp, con control de cupo y confirmación automática" | 🟡 Parcial | Reservas web: OK. WhatsApp: solo link wa.me. Control de cupo: NO existe. Confirmación automática: NO (quedan PENDING) | Parcial | **CLAIM ENGAÑOSO**: No hay control de cupo ni confirmación automática. Las reservas quedan pendientes hasta confirmación manual |
| 5 | Salón y mozos | "Salón y mozos: Abrí mesas y cargá pedidos desde el celular" | 🔵 Implementado | `src/app/admin/ordenes` — CRUD de órdenes funcional, responsive | Si | Funciona en móvil (responsive) pero NO es PWA. No hay vista específica de mozo |
| 6 | Cobros | "Cobros: Efectivo, tarjeta, transferencia y Mercado Pago integrado" | 🟡 Parcial | Efectivo/tarjeta/transferencia: registro manual. MP: **NO INTEGRADO** (FEATURE_MP_ENABLED=false, solo registro manual) | Parcial | **CLAIM ENGAÑOSO**: MP no está integrado. Se registra el pago manualmente pero no hay checkout real ni QR de MP |
| 7 | 0 Comisiones | "0 Comisiones" | ⚪ Indefinido | No hay modelo de pricing implementado | No verificable | **RIESGO**: Si se integra MP, MP cobra comisión. El claim podría referirse a la plataforma (nosotros no cobramos comisión) pero es ambiguo |
| 8 | 100% Digital | "100% Digital" | 🔵 Correcto | Todo es web-based | Si | — |
| 9 | Reportes | "Reportes: Ventas, productos más pedidos y reservas. Todo en tiempo real." | 🔵 Implementado | `src/app/admin/reportes` — ventas día/semana/mes, reservas por estado, top 10 productos, clientes | Si | "Tiempo real" es una exageración (SSR, no WebSocket), pero los datos son actuales |
| 10 | Multi-tenant | "Cada restaurante su sitio, carta y configuración" | 🔵 Implementado | Arquitectura multi-tenant por restaurantId, slug propio, sitio independiente | Si | — |
| 11 | Self-registration | "Registrate, configurá tu restaurante y empezá a recibir reservas en minutos" | 🔵 Implementado | `/registro` — crea restaurante + owner + roles en transacción | Si | Funcional pero "en minutos" requiere cargar menú, configurar horarios, etc. |
| 12 | LATAM | "Pensado para Argentina y LATAM" | 🔵 Implementado | Moneda: 8 monedas LATAM. Formato argentino. UI en español | Si | — |

## Resumen de la validación

### Claims que podemos mantener
1. Plataforma unificada (web + carta + reservas + operaciones)
2. Sitio web por restaurante
3. Carta QR (general)
4. Salón y mozos desde el celular
5. Efectivo, tarjeta, transferencia (registro manual)
6. 100% digital
7. Reportes básicos
8. Multi-tenant
9. Self-registration
10. Argentina y LATAM (multi-moneda)

### Claims que debemos corregir o eliminar

| Claim actual | Problema | Acción recomendada |
|---|---|---|
| "Mercado Pago integrado" | MP no está integrado. Solo se registra el cobro manualmente | Cambiar a "Registrá cobros en efectivo, tarjeta y transferencia" o integrar MP antes de publicar |
| "Control de cupo y confirmación automática" | No existe validación de capacidad ni autoconfirmación | Eliminar claim o implementar antes de ofrecer |
| "24/7 Reservas" | Las reservas quedan pendientes. No hay validación de horario ni capacidad | Cambiar a "Recibí reservas online las 24 horas" |
| "0 Comisiones" | Ambiguo. Si es sobre la plataforma, falta aclarar. Si es sobre MP, es falso | Aclarar: "Sin comisión de plataforma" o eliminar |

### Funcionalidades que faltan en la landing pero existen
- Inventario / stock (módulo completo implementado)
- Gestión de usuarios y roles (RBAC)
- Clientes / CRM básico
- Horarios y feriados
- Multi-moneda y tipo de cambio
- Galería de fotos
- Cancelación pública de reservas

### Elementos faltantes en la landing
- **Pricing / planes**: No hay página de precios. Planes BASIC/PRO existen en BD pero no se muestran
- **Términos y privacidad**: No hay links legales en el footer
- **FAQ**: No existe
- **Demo/testimonios**: No existen
- **Contacto**: No hay forma de contacto de la plataforma

### Error en formulario de registro
El prefijo de URL en el formulario de registro dice `baryresto.com/` pero el dominio real es `baryresto.qngine.com.ar/`. Esto debe corregirse para no confundir al cliente.

---

## Recomendación

**Antes de ofrecer la landing a un cliente real**, corregir:

1. **Eliminar o corregir** "Mercado Pago integrado" (es el más riesgoso comercialmente)
2. **Eliminar o corregir** "control de cupo y confirmación automática"
3. **Corregir** el prefijo de URL en el formulario de registro
4. **Agregar** página de términos y privacidad (mínimo legal)
5. **Agregar** información de precios o "contactanos para planes"
6. **Considerar** agregar las funcionalidades que sí tenemos y no mostramos (inventario, roles, multi-moneda)
