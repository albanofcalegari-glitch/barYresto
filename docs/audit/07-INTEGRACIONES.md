# 07 — Integraciones Externas

**Fecha de auditoría:** 2026-12-14

---

## Resumen de integraciones

| Integración | Estado | Código existe? | Env vars? | Funcional? |
|---|---|---|---|---|
| Cloudinary | 🟢 Activa | Si | Si (3 vars) | Si (condicional) |
| Google Maps | 🟢 Activa | Si (iframe) | No requiere | Si |
| Google Fonts | 🟢 Activa | Si (layout) | No requiere | Si |
| Unsplash | 🟡 Hotlink | Si (seed/landing) | No requiere | Si (pero no son assets propios) |
| Mercado Pago | 🔴 Solo env vars | No | Si (3 vars + flag) | No |
| Resend (email) | 🔴 Solo env var | No | Si (1 var) | No |
| WhatsApp Cloud API | 🔴 Solo env vars | No | Si (3 vars + flag) | No |
| Sentry | 🔴 Solo env var | No | Si (1 var) | No |
| reCAPTCHA | 🔴 Solo env vars | No | Si (2 vars) | No |
| AFIP / facturación | 🔴 No existe | No | No | No |
| Impresión térmica | 🔴 No existe | No | No | No |
| Delivery (PedidosYa, Rappi) | 🔴 No existe | No | No | No |

---

## Detalle por integración

### 1. Cloudinary (almacenamiento de imágenes)

**Estado:** 🟢 Implementada y funcional

**Archivo:** `src/lib/cloudinary.ts` (49 líneas)

**Configuración:**
- Variables: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- Inicialización condicional: solo si las 3 variables están presentes
- Si no están configuradas, el endpoint de upload devuelve HTTP 501

**Funcionalidades:**
- `uploadImage()`: Sube imagen con límite 1600px ancho, calidad auto, formato auto
- `deleteImage()`: Elimina por `publicId`
- Usado en: galería del sitio, fotos de platos del menú

**Endpoint:** `POST /api/upload` — Valida tipo (JPEG/PNG/WebP/AVIF) y tamaño (5MB)

**Evaluación:**
- Degradación elegante cuando no está configurado
- Falta: validación de dimensiones mínimas, thumbnails automáticos, CDN headers
- Riesgo: sin rate limiting en uploads

---

### 2. Google Maps

**Estado:** 🟢 Implementada

**Uso:** Iframe embebido en la página pública del restaurante (`/{slug}`). La URL del mapa se almacena en `SiteContent.addressMapUrl` y es configurable desde `/admin/sitio`.

**Evaluación:**
- Funcional sin API key (usa iframe embed que no requiere key)
- No hay geocoding ni autocompletado de dirección
- Riesgo: ninguno

---

### 3. Google Fonts

**Estado:** 🟢 Implementada

**Fuentes:** Syne (headings), DM Sans (body), Playfair Display (público gastronómico)

**Evaluación:**
- Carga via `next/font/google` (optimizado por Next.js)
- Sin riesgos

---

### 4. Unsplash

**Estado:** 🟡 Hotlink (no es integración real)

**Uso:** 
- Imágenes de seed (`prisma/seed.ts`) usan URLs directas de Unsplash
- Landing page usa imágenes de Unsplash
- Configurado en `next.config.mjs` como `remotePattern`

**Evaluación:**
- **Riesgo:** Hotlinking viola los términos de servicio de Unsplash
- **Riesgo:** Si Unsplash cambia URLs o bloquea hotlinking, las imágenes desaparecen
- **Recomendación:** Descargar las imágenes y subirlas a Cloudinary, o usar la API oficial de Unsplash con attribution

---

### 5. Mercado Pago

**Estado:** 🔴 No integrado (solo configuración preparada)

**Variables de entorno definidas:**
- `MP_ACCESS_TOKEN`
- `MP_PUBLIC_KEY`
- `FEATURE_MP_ENABLED` (default: `false`)

**Código existente:**
- Enums en Prisma: `MERCADOPAGO_LINK`, `MERCADOPAGO_QR` como métodos de pago
- Formulario de cobro permite seleccionar MP como método
- `registerPayment()` marca el pago como APPROVED inmediatamente sin verificación real

**Lo que falta para integrar:**
1. SDK de Mercado Pago (`mercadopago` npm package)
2. Creación de preferencia de pago (checkout link)
3. Generación de QR dinámico
4. Webhook handler (`POST /api/webhooks/mp`) para recibir notificaciones de pago
5. Verificación de estado real del pago antes de cerrar orden
6. Manejo de reembolsos
7. Credentials de producción (Access Token productivo)
8. Certificado de integración con MP

**Esfuerzo estimado:** 3-5 días de desarrollo

**Prioridad:** ALTA — es el claim más visible en la landing y el diferenciador principal para restaurantes argentinos

---

### 6. Resend (email transaccional)

**Estado:** 🔴 No integrado

**Variables de entorno definidas:**
- `RESEND_API_KEY`

**Código existente:** Ninguno. No hay imports de Resend ni código de envío de emails en ningún archivo del proyecto.

**Lo que falta:**
1. Package `resend` en dependencies
2. Cliente Resend configurado
3. Templates de email (HTML):
   - Confirmación de reserva
   - Recordatorio de reserva (24h antes)
   - Cancelación de reserva
   - Bienvenida al registrarse
   - Recuperación de contraseña
   - Invitación de equipo
4. Trigger de envío en las actions correspondientes
5. Dominio verificado en Resend (para evitar spam)

**Esfuerzo estimado:** 2-3 días de desarrollo

**Prioridad:** ALTA — la recuperación de contraseña es un bloqueante, y los emails de reserva son esenciales para la experiencia del cliente

---

### 7. WhatsApp Cloud API

**Estado:** 🔴 No integrado

**Variables de entorno definidas:**
- `WA_PHONE_NUMBER_ID`
- `WA_API_TOKEN`
- `WA_VERIFY_TOKEN`
- `FEATURE_WA_CLOUD_API` (default: `false`)

**Código existente:**
- Link `wa.me/{phone}` en la página de reserva (solo abre WhatsApp, no envía mensaje automático)
- Ningún código de integración con la API de WhatsApp

**Lo que falta:**
1. Meta Business Account configurado
2. WhatsApp Business API app aprobada
3. Número de teléfono verificado
4. Templates de mensaje aprobados por Meta
5. Webhook handler para mensajes entrantes
6. Envío de notificaciones de reserva por WhatsApp
7. Bot de reservas por WhatsApp (opcional)

**Esfuerzo estimado:** 5-8 días (incluye aprobación de Meta que puede demorar semanas)

**Prioridad:** MEDIA — el link wa.me funciona como mínimo viable. La integración real agrega valor pero no es bloqueante

---

### 8. Sentry (monitoreo de errores)

**Estado:** 🔴 No integrado

**Variables de entorno definidas:**
- `SENTRY_DSN`

**Código existente:** Ninguno. No hay SDK de Sentry ni instrumentación.

**Lo que falta:**
1. Package `@sentry/nextjs`
2. `sentry.client.config.ts` y `sentry.server.config.ts`
3. `sentry.edge.config.ts` (para middleware)
4. `instrumentation.ts` (para App Router)
5. Source maps upload en build
6. Proyecto creado en Sentry dashboard

**Esfuerzo estimado:** 0.5 día

**Prioridad:** ALTA — sin Sentry, los errores en producción pasan completamente desapercibidos

---

### 9. reCAPTCHA

**Estado:** 🔴 No integrado

**Variables de entorno definidas:**
- `RECAPTCHA_SITE_KEY`
- `RECAPTCHA_SECRET_KEY`

**Código existente:** Ninguno.

**Lo que falta:**
1. Package `react-google-recaptcha` o reCAPTCHA v3
2. Componente de captcha en formularios públicos (registro, reserva)
3. Verificación server-side del token

**Esfuerzo estimado:** 0.5 día

**Prioridad:** MEDIA — necesario antes de exponer formularios públicos a internet (anti-spam)

---

### 10. AFIP / Facturación electrónica

**Estado:** 🔴 No existe

**Lo que se necesitaría:**
1. Certificado digital AFIP (persona jurídica del restaurante)
2. SDK AFIP (`afip.js` o `@afipsdk/afip.js`)
3. Tipos de comprobante (Factura A, B, C, ticket)
4. Punto de venta habilitado
5. Generación de CAE/CAEA
6. PDF de factura
7. Libro IVA digital

**Esfuerzo estimado:** 10-15 días (alta complejidad regulatoria)

**Prioridad:** BAJA para MVP, ALTA para producción comercial en Argentina

---

### 11. Impresión térmica (tickets/comandas)

**Estado:** 🔴 No existe

**Lo que se necesitaría:**
1. Protocolo ESC/POS o Star Micronics
2. Servidor de impresión local (bridge JS→USB/red)
3. Templates de ticket (comanda cocina, cuenta cliente)
4. Configuración de impresora por zona (ej: cocina tiene su propia impresora)

**Esfuerzo estimado:** 5-8 días

**Prioridad:** MEDIA — muchos restaurantes usan impresora térmica para comandas. Alternativa: KDS (Kitchen Display System) en tablet

---

### 12. Delivery (PedidosYa, Rappi)

**Estado:** 🔴 No existe

**Evaluación:** Estas integraciones requieren acuerdos comerciales con cada plataforma y APIs propietarias. No es prioritario para un MVP de gestión interna.

**Prioridad:** BAJA

---

## Mapa de dependencias externas

```
barYResto
├── ACTIVAS
│   ├── Cloudinary → Imágenes (menú, galería)
│   ├── Google Maps → Mapa embebido
│   └── Google Fonts → Tipografías
│
├── PREPARADAS (env vars sin código)
│   ├── Mercado Pago → Pagos digitales
│   ├── Resend → Emails transaccionales
│   ├── WhatsApp Cloud API → Notificaciones
│   ├── Sentry → Error tracking
│   └── reCAPTCHA → Anti-spam
│
└── NO PLANIFICADAS
    ├── AFIP → Facturación electrónica
    ├── Impresión térmica → Tickets/comandas
    └── Delivery → PedidosYa/Rappi
```

## Recomendación de orden de integración

| Orden | Integración | Justificación |
|---|---|---|
| 1 | Sentry | 0.5 día, impacto inmediato en operabilidad |
| 2 | Resend (email) | Desbloquea recuperación de contraseña + notificaciones de reserva |
| 3 | reCAPTCHA | 0.5 día, protege formularios públicos |
| 4 | Mercado Pago | Diferenciador comercial, claim en landing |
| 5 | WhatsApp Cloud API | Valor agregado significativo para restaurantes |
| 6 | Impresión térmica | Necesario para operación real de muchos restaurantes |
| 7 | AFIP | Requerido legalmente para facturar en Argentina |
| 8 | Delivery | Solo si el mercado lo demanda |
