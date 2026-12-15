# barYResto — Roadmap Piloto

**Actualizado:** 2026-12-14

---

## Fases del proyecto

| Fase | Nombre | Objetivo | Estado |
|------|--------|----------|--------|
| 0 | Auditoría | Relevar estado real del código, infraestructura y seguridad | ✅ Completada |
| 1 | Seguridad y estabilización | Corregir vulnerabilidades, preparar para primer cliente | 🔄 En curso |
| 2 | Configuración del restaurante y carta digital | Onboarding completo + carta QR funcional | Pendiente |
| 3 | Reservas y turnos | Sistema de reservas completo con confirmación y recordatorios | Pendiente |
| 4 | Salón, mesas, pedidos y cocina | Operación gastronómica en tiempo real | Pendiente |
| 5 | Caja y ventas | Cierre de caja, pagos, reportes de ventas | Pendiente |
| 6 | Compras, inventario, materias primas y recetas | Gestión de stock completa | Pendiente |
| 7 | Dashboard y reportes | Analytics y métricas para el dueño | Pendiente |
| 8 | Pruebas integrales, despliegue y piloto | Testing E2E, deploy, primer cliente real | Pendiente |

---

## Fase 1 — Seguridad y estabilización (actual)

### Objetivos
1. Actualizar dependencias con CVEs conocidos
2. Corregir todas las vulnerabilidades multi-tenant (V-01 a V-19)
3. Corregir problemas de integridad transaccional (V-02 a V-07)
4. Implementar rate limiting en endpoints públicos
5. Deshabilitar métodos de pago Mercado Pago (no integrado)
6. Corregir landing page (eliminar afirmaciones falsas)
7. Migrar de `db push` a Prisma Migrate
8. Crear estrategia de backup
9. Escribir tests automatizados
10. Documentación operativa

### Restricciones
- No push a remoto sin autorización
- No deploy a producción
- No modificar base de datos productiva
- No reiniciar servicios productivos

### Postergado explícitamente
- **Mercado Pago — POSTERGADO INDEFINIDAMENTE** (no forma parte de ninguna fase)
- **Cobros mediante QR — POSTERGADO** (requiere MP o integración alternativa)
- **Membresías, planes y suscripciones — POSTERGADO**
- Facturación ARCA
- WhatsApp Cloud API
- Delivery
- Programa de fidelidad
- Multi-sucursal

---

## Fase 2 — Configuración del restaurante y carta digital

### Objetivos
- Formulario completo de configuración del restaurante
- Upload de logo y fotos (Cloudinary)
- Carta digital completa con categorías, fotos, precios
- Generador de QR para mesas
- SEO básico del sitio público
- Horarios de atención configurables

---

## Fase 3 — Reservas y turnos

### Objetivos
- Confirmación por email (Resend)
- Recordatorio automático 24h antes
- Cancelación por link (ya existe el token)
- Control de capacidad por franja horaria
- Vista calendario para backoffice
- Integración opcional con Google Calendar

---

## Fase 4 — Salón, mesas, pedidos y cocina

### Objetivos
- Mapa visual de mesas
- Pedidos desde el celular del mozo
- KDS (Kitchen Display System)
- Estados de pedido en tiempo real
- Asignación mesa ↔ orden automática

---

## Fase 5 — Caja y registro manual de cobros

### Objetivos
- Cierre de caja diario
- Registro manual de medios de cobro: efectivo, débito, crédito, transferencia, otros
- Propinas configurables
- Descuentos y cortesías
- Ticket de venta imprimible

> **Nota:** Mercado Pago, QR de pago, membresías y suscripciones quedan postergados
> indefinidamente. La Fase 5 incluye exclusivamente caja y registro manual.

---

## Fase 6 — Compras, inventario, materias primas y recetas

### Objetivos
- Órdenes de compra a proveedores
- Recepción de mercadería
- Alertas de stock bajo
- Costeo de recetas (food cost)
- Merma y ajustes de inventario

---

## Fase 7 — Dashboard y reportes

### Objetivos
- Dashboard para el dueño con métricas clave
- Reportes de ventas (diario, semanal, mensual)
- Top productos y categorías
- Ocupación de mesas y reservas
- Exportación a Excel/PDF

---

## Fase 8 — Pruebas integrales, despliegue y piloto

### Objetivos
- Suite de tests E2E completa
- Load testing básico
- Deploy a producción con CI/CD
- Onboarding del primer restaurante real
- Soporte durante primer mes de operación
- Recolección de feedback para iteración
