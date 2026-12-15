# 09 — Guía de Demostración para Cliente

**Fecha de auditoría:** 2026-12-14

---

## Estado del restaurante demo

| Aspecto | Detalle |
|---|---|
| **Nombre** | La Parrilla del Bary |
| **Slug** | `parrilla-bary` |
| **URL pública** | `https://baryresto.qngine.com.ar/parrilla-bary` |
| **Datos precargados** | 2 zonas, 8 mesas, 6 categorías, 18 platos, 6 imágenes, horarios, feriados, 3 proveedores, 18 materias primas, 13 recetas |
| **Plan** | BASIC ($9.900/mes) |
| **Status** | TRIAL |

## Qué podemos demostrar (sin errores esperados)

### Circuito 1 — Sitio web público (3 min)
1. Abrir `/{slug}` → Sitio con hero, galería, horarios, mapa
2. Navegar a la carta digital → Categorías, platos con fotos/precios
3. Formulario de reserva → Completar y enviar
4. QR del menú → Escanearlo con el celular

### Circuito 2 — Panel de administración (5 min)
1. Login como owner → Dashboard con KPIs del día
2. Ver reservas → Confirmar, asignar mesa
3. Abrir orden nueva → Seleccionar mesa, agregar items
4. Enviar a cocina → Status cambia a FIRED
5. Cobrar → Registrar pago en efectivo
6. Ver reportes → Ventas, top productos

### Circuito 3 — Gestión del menú (3 min)
1. Crear categoría nueva
2. Crear plato con foto, precio, tags
3. Marcar como no disponible
4. Ver en la carta pública → Desaparece

### Circuito 4 — Gestión de equipo (2 min)
1. Invitar un mozo (mostrar formulario)
2. Mostrar los 6 roles y sus permisos
3. Cambiar rol de un usuario

### Circuito 5 — Inventario (3 min)
1. Mostrar materias primas con niveles de stock
2. Registrar ingreso de mercadería
3. Mostrar receta de un plato
4. Explicar descuento automático al cobrar

---

## Qué NO mostrar en la demo

| Pantalla / Función | Motivo |
|---|---|
| `/platform` (super-admin) | Expone gestión interna de la plataforma |
| Mercado Pago como método de pago | No está integrado, se marca APPROVED sin verificación |
| Formulario de registro (`/registro`) | El prefijo de URL es incorrecto |
| Creación de restaurante desde platform | La action no existe (solo self-registration) |
| WhatsApp Cloud API | No integrado |
| Emails de confirmación | No hay envío de emails |
| Validación de horario en reservas | No existe, se puede reservar en horario cerrado |
| Estado de la mesa tras cerrar orden | No se libera automáticamente |

---

## Demo de 15 minutos — Guión

| Min | Sección | Qué hacer | Qué decir |
|---|---|---|---|
| 0-1 | Intro | Abrir la landing | "barYResto es una plataforma todo-en-uno para bares y restaurantes. Cada cliente recibe su propio sitio web, carta digital y panel de gestión." |
| 1-3 | Sitio público | Navegar por el sitio demo | "Este es el sitio que recibe tu cliente. Tiene hero, galería, horarios, mapa. Todo editable desde el panel." |
| 3-4 | Carta QR | Mostrar carta + QR | "La carta está siempre actualizada. Generás un QR, lo ponés en cada mesa, y el comensal la abre sin instalar nada." |
| 4-5 | Reserva | Completar una reserva | "El cliente reserva desde el sitio. Te llega al panel para confirmar o rechazar." |
| 5-7 | Panel admin | Dashboard → Reservas → Confirmar | "En tu panel ves todo: reservas del día, mesas abiertas, ventas. Confirmás reservas con un click." |
| 7-9 | Orden | Abrir mesa → Agregar items → Cocina | "Abrís una mesa, cargás el pedido del menú, y lo mandás a cocina. Todo desde el celular o la tablet." |
| 9-10 | Cobro | Pedir cuenta → Registrar pago | "Cuando el cliente pide la cuenta, registrás el cobro. Efectivo, tarjeta o transferencia." |
| 10-12 | Equipo | Mostrar usuarios y roles | "Invitás a tu equipo con roles: mozo, cajero, cocina, gerente. Cada uno ve solo lo que necesita." |
| 12-13 | Inventario | Mostrar stock y recetas | "Cargás tus materias primas y armás las recetas. Al cobrar una venta, el stock se descuenta automáticamente." |
| 13-14 | Reportes | Mostrar ventas y top platos | "Al final del día tenés tus números: ventas, reservas, productos más pedidos." |
| 14-15 | Cierre | Volver a la landing | "Todo esto con tu marca, tu dominio, sin comisiones de plataforma. ¿Alguna pregunta?" |

---

## Demo de 30 minutos — Guión extendido

Los primeros 15 minutos son iguales al guión anterior. Los minutos adicionales:

| Min | Sección | Qué hacer | Qué decir |
|---|---|---|---|
| 15-18 | CMS profundo | Editar hero, about, galería | "Todo el contenido del sitio es editable. Subís tus fotos, cambiás los textos, configurás horarios y feriados." |
| 18-20 | Menú avanzado | Crear categoría + item completo | "Armás tu carta por categorías. Cada plato tiene foto, precio, etiquetas, disponibilidad." |
| 20-22 | Reservas profundo | Crear desde backoffice + cancelar | "También podés cargar reservas que te llegan por teléfono o WhatsApp. El cliente puede cancelar online con su token." |
| 22-24 | Inventario profundo | Crear proveedor + materia prima + receta | "Vinculás cada plato con sus ingredientes. Cuando vendés una milanesa, se descuentan 300g de carne, 100g de pan rallado..." |
| 24-26 | Multi-usuario | Cambiar roles, mostrar permisos | "El mozo solo ve mesas y pedidos. El cajero solo cobra. El gerente ve todo menos la configuración técnica." |
| 26-28 | Configuración | Cambiar nombre, moneda, slug | "Configurás nombre, teléfono, moneda, dirección. El slug define tu URL personalizada." |
| 28-30 | Q&A | Preguntas del cliente | Tener preparadas respuestas para: precio, implementación, soporte, facturación |

---

## Preparación previa a la demo

### Checklist del día anterior

- [ ] Verificar que el VPS esté corriendo (`curl -I https://baryresto.qngine.com.ar`)
- [ ] Verificar que el restaurante demo tenga datos (login como owner)
- [ ] Limpiar órdenes/reservas viejas que ensucien los reportes
- [ ] Verificar que las imágenes de Unsplash carguen (no estén bloqueadas)
- [ ] Preparar navegador con las URLs en tabs:
  - Tab 1: Landing `baryresto.qngine.com.ar`
  - Tab 2: Sitio público `baryresto.qngine.com.ar/parrilla-bary`
  - Tab 3: Carta `baryresto.qngine.com.ar/parrilla-bary/menu`
  - Tab 4: Admin `baryresto-admin.qngine.com.ar` (ya logueado)
- [ ] Tener el celular listo para escanear QR
- [ ] Preparar WiFi de respaldo (el sistema no funciona offline)

### Datos para la demo

- **Login owner:** Usar credenciales del restaurante demo
- **Reserva de prueba:** Nombre "Juan Pérez", 4 comensales, fecha mañana
- **Orden de prueba:** Mesa M1, 2x Bife de chorizo + 1x Ensalada César + 2x Agua mineral

### Preguntas frecuentes esperadas

| Pregunta | Respuesta sugerida |
|---|---|
| "¿Cuánto sale?" | "Tenemos planes desde [precio] mensuales. Te lo detallamos después de ver qué necesitás." |
| "¿Puedo usar mi dominio?" | "Sí, podemos configurar tu propio dominio (ej: mirestaurante.com)." [nota: requiere F3-06] |
| "¿Funciona con Mercado Pago?" | "Estamos integrándolo. Por ahora podés registrar cobros manuales de todos los métodos." |
| "¿Puedo imprimir tickets?" | "Es una funcionalidad en desarrollo. Por ahora la gestión es 100% digital." |
| "¿Y si se corta internet?" | "El sistema es 100% web. Recomendamos tener un plan de contingencia (libreta) para casos excepcionales." |
| "¿Puedo tener más de un local?" | "Sí, cada local tiene su propia cuenta y configuración independiente." |
| "¿Quién carga los datos?" | "Vos mismo, o te ayudamos con la carga inicial como parte de la implementación." |

---

## Entorno de prueba para el cliente

### Opción recomendada: Crear restaurante demo dedicado

1. El cliente se registra en `/registro` con sus datos
2. Se le asigna status TRIAL
3. Carga sus propios datos (menú, mesas, etc.)
4. Explora sin afectar otros restaurantes (aislamiento multi-tenant)
5. Desde platform se puede cambiar a ACTIVE cuando concrete

### Qué debe prepararse previamente

- Verificar que self-registration funcione correctamente en producción
- Tener un slug reservado para el cliente (ej: `demo-clientename`)
- Enviar credenciales por canal seguro (no hay invitación por email aún)

### Limitaciones del trial

- No hay límite de tiempo implementado (TRIAL no expira automáticamente)
- No hay feature gating por plan (BASIC y PRO son iguales funcionalmente)
- No hay billing automático
- El cliente puede ver y operar todas las funciones
