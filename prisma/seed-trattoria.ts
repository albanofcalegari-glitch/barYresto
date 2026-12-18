/**
 * Seed Trattoria Demo — datos para testing manual del piloto.
 * NO elimina datos existentes. Crea restaurante + usuarios + stock variado + historial.
 *
 * Correr con:  npx tsx prisma/seed-trattoria.ts
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🍝 Creando Trattoria Demo...");

  // --- Restaurante ---
  const resto = await prisma.restaurant.upsert({
    where: { slug: "trattoria-demo" },
    create: {
      slug: "trattoria-demo",
      name: "La Trattoria Demo",
      phone: "+54 11 4000-9999",
      address: "Av. Rivadavia 5678, CABA",
      status: "ACTIVE",
      plan: { connect: { code: "PRO" } },
      siteContent: {
        create: {
          heroTitle: "La Trattoria Demo",
          heroSubtitle: "Cocina italiana de barrio, hecha con amor.",
          openingInfo: "Martes a domingo\n12:00 - 15:00 | 20:00 - 00:00",
        },
      },
    },
    update: {},
  });
  const rid = resto.id;

  // --- Clonar roles globales ---
  const globalRoles = await prisma.role.findMany({
    where: { restaurantId: null, code: { in: ["OWNER", "MANAGER", "WAITER", "CASHIER", "KITCHEN"] } },
    include: { permissions: true },
  });
  for (const tmpl of globalRoles) {
    const r = await prisma.role.upsert({
      where: { code_restaurantId: { code: tmpl.code, restaurantId: rid } },
      create: { code: tmpl.code, name: tmpl.name, restaurantId: rid },
      update: {},
    });
    await prisma.rolePermission.deleteMany({ where: { roleId: r.id } });
    await prisma.rolePermission.createMany({
      data: tmpl.permissions.map(p => ({ roleId: r.id, permissionId: p.permissionId })),
      skipDuplicates: true,
    });
  }

  // --- Usuarios ---
  const hash = await bcrypt.hash("demo123", 10);
  const ownerRole = await prisma.role.findFirstOrThrow({ where: { restaurantId: rid, code: "OWNER" } });
  const managerRole = await prisma.role.findFirstOrThrow({ where: { restaurantId: rid, code: "MANAGER" } });
  const waiterRole = await prisma.role.findFirstOrThrow({ where: { restaurantId: rid, code: "WAITER" } });
  const kitchenRole = await prisma.role.findFirstOrThrow({ where: { restaurantId: rid, code: "KITCHEN" } });

  const users = [
    { email: "owner@trattoria.test", name: "Marco Rossi", role: ownerRole },
    { email: "encargado@trattoria.test", name: "Lucía Fernández", role: managerRole },
    { email: "mozo1@trattoria.test", name: "Juan López", role: waiterRole },
    { email: "mozo2@trattoria.test", name: "María Pérez", role: waiterRole },
    { email: "cocina@trattoria.test", name: "Chef Gustavo", role: kitchenRole },
  ];

  const userMap: Record<string, string> = {};
  for (const u of users) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      create: { email: u.email, name: u.name, passwordHash: hash },
      update: {},
    });
    await prisma.userRestaurant.upsert({
      where: { userId_restaurantId: { userId: user.id, restaurantId: rid } },
      create: { userId: user.id, restaurantId: rid, roleId: u.role.id },
      update: { roleId: u.role.id },
    });
    userMap[u.email] = user.id;
  }

  // --- Zonas + Mesas ---
  const salon = await prisma.zone.upsert({
    where: { id: `${rid}-salon` },
    create: { id: `${rid}-salon`, restaurantId: rid, name: "Salón", orderIndex: 0 },
    update: {},
  });
  const barra = await prisma.zone.upsert({
    where: { id: `${rid}-barra` },
    create: { id: `${rid}-barra`, restaurantId: rid, name: "Barra", orderIndex: 1 },
    update: {},
  });

  const tableSpecs = [
    { code: "S1", seats: 2, zone: salon },
    { code: "S2", seats: 2, zone: salon },
    { code: "S3", seats: 4, zone: salon },
    { code: "S4", seats: 4, zone: salon },
    { code: "S5", seats: 6, zone: salon },
    { code: "S6", seats: 6, zone: salon },
    { code: "S7", seats: 8, zone: salon },
    { code: "B1", seats: 2, zone: barra },
    { code: "B2", seats: 2, zone: barra },
    { code: "B3", seats: 2, zone: barra },
  ];
  const tableIds: Record<string, string> = {};
  for (const t of tableSpecs) {
    const table = await prisma.table.upsert({
      where: { restaurantId_code: { restaurantId: rid, code: t.code } },
      create: { restaurantId: rid, zoneId: t.zone.id, code: t.code, seats: t.seats },
      update: {},
    });
    tableIds[t.code] = table.id;
  }

  // --- Proveedores ---
  const provCarne = await prisma.supplier.upsert({
    where: { restaurantId_name: { restaurantId: rid, name: "Carnes del Sur" } },
    create: { restaurantId: rid, name: "Carnes del Sur", phone: "+54 11 5000-0001", notes: "Entrega L-Mi-Vi. Pago 15 días." },
    update: {},
  });
  const provGeneral = await prisma.supplier.upsert({
    where: { restaurantId_name: { restaurantId: rid, name: "Distribuidora Don Luigi" } },
    create: { restaurantId: rid, name: "Distribuidora Don Luigi", phone: "+54 11 5000-0002", notes: "Secos, lácteos, bebidas. Entrega Ma-Ju." },
    update: {},
  });
  const provFresco = await prisma.supplier.upsert({
    where: { restaurantId_name: { restaurantId: rid, name: "Verdulería El Huerto" } },
    create: { restaurantId: rid, name: "Verdulería El Huerto", phone: "+54 11 5000-0003", notes: "Verduras y frutas. Entrega diaria 7am." },
    update: {},
  });

  // --- Materias Primas (stock variado: suficiente, crítico, agotado) ---
  const mats = [
    // SUFICIENTE
    { name: "Carne vacuna", unit: "KG" as const, cost: 5500, stock: 40, reorder: 20, critical: 5, supplier: provCarne.id },
    { name: "Harina 000", unit: "KG" as const, cost: 800, stock: 50, reorder: 25, critical: 5, supplier: provGeneral.id },
    { name: "Huevos", unit: "UNIT" as const, cost: 120, stock: 120, reorder: 60, critical: 12, supplier: provGeneral.id },
    { name: "Aceite oliva", unit: "LT" as const, cost: 4500, stock: 10, reorder: 5, critical: 1, supplier: provGeneral.id },
    { name: "Tomate perita (lata)", unit: "UNIT" as const, cost: 600, stock: 30, reorder: 15, critical: 5, supplier: provGeneral.id },
    // CRÍTICO (stock < reorderPoint)
    { name: "Mozzarella", unit: "KG" as const, cost: 7000, stock: 3, reorder: 8, critical: 2, supplier: provGeneral.id },
    { name: "Albahaca", unit: "UNIT" as const, cost: 300, stock: 2, reorder: 5, critical: 1, supplier: provFresco.id },
    { name: "Vino tinto (caja 6)", unit: "UNIT" as const, cost: 28000, stock: 1, reorder: 3, critical: 1, supplier: provGeneral.id },
    // AGOTADO
    { name: "Panceta ahumada", unit: "KG" as const, cost: 8000, stock: 0, reorder: 5, critical: 1, supplier: provCarne.id },
    { name: "Mascarpone", unit: "KG" as const, cost: 9500, stock: 0, reorder: 2, critical: 0.5, supplier: provGeneral.id },
    // Otros suficientes
    { name: "Papa", unit: "KG" as const, cost: 600, stock: 25, reorder: 15, critical: 3, supplier: provFresco.id },
    { name: "Parmesano rallado", unit: "KG" as const, cost: 12000, stock: 5, reorder: 2, critical: 0.5, supplier: provGeneral.id },
    { name: "Manteca", unit: "KG" as const, cost: 4000, stock: 8, reorder: 3, critical: 1, supplier: provGeneral.id },
    { name: "Crema de leche", unit: "LT" as const, cost: 3500, stock: 6, reorder: 3, critical: 1, supplier: provGeneral.id },
    { name: "Limón", unit: "KG" as const, cost: 900, stock: 4, reorder: 3, critical: 1, supplier: provFresco.id },
    { name: "Agua mineral 500ml", unit: "UNIT" as const, cost: 350, stock: 48, reorder: 24, critical: 6, supplier: provGeneral.id },
    { name: "Gaseosa línea Coca", unit: "UNIT" as const, cost: 1200, stock: 36, reorder: 24, critical: 6, supplier: provGeneral.id },
  ];

  const matMap: Record<string, string> = {};
  for (const m of mats) {
    const rm = await prisma.rawMaterial.upsert({
      where: { restaurantId_name: { restaurantId: rid, name: m.name } },
      create: {
        restaurantId: rid, name: m.name, unit: m.unit, costPerUnit: m.cost,
        currentStock: m.stock, reorderPoint: m.reorder, criticalPoint: m.critical, supplierId: m.supplier,
      },
      update: { currentStock: m.stock, costPerUnit: m.cost },
    });
    matMap[m.name] = rm.id;
  }

  // --- Categorías + Platos ---
  const catDefs = [
    { name: "Antipasti", idx: 0 },
    { name: "Primi Piatti", idx: 1 },
    { name: "Secondi", idx: 2 },
    { name: "Pizze", idx: 3 },
    { name: "Dolci", idx: 4 },
    { name: "Bevande", idx: 5 },
  ];
  const catMap: Record<string, string> = {};
  for (const c of catDefs) {
    const cat = await prisma.menuCategory.upsert({
      where: { id: `${rid}-cat-${c.idx}` },
      create: { id: `${rid}-cat-${c.idx}`, restaurantId: rid, name: c.name, orderIndex: c.idx },
      update: { name: c.name },
    });
    catMap[c.name] = cat.id;
  }

  const dishes = [
    { cat: "Antipasti", name: "Bruschetta al pomodoro", price: 3200, dest: "COCINA", recipe: [{ mat: "Harina 000", qty: 0.05 }, { mat: "Tomate perita (lata)", qty: 1 }, { mat: "Albahaca", qty: 1 }] },
    { cat: "Antipasti", name: "Tabla de quesos y fiambres", price: 5500, dest: "COCINA", recipe: [{ mat: "Mozzarella", qty: 0.15 }, { mat: "Parmesano rallado", qty: 0.05 }] },
    { cat: "Primi Piatti", name: "Spaghetti al pomodoro", price: 6500, dest: "COCINA", recipe: [{ mat: "Harina 000", qty: 0.15 }, { mat: "Tomate perita (lata)", qty: 2 }, { mat: "Aceite oliva", qty: 0.03 }, { mat: "Albahaca", qty: 1 }] },
    { cat: "Primi Piatti", name: "Fettuccine Alfredo", price: 7200, dest: "COCINA", recipe: [{ mat: "Harina 000", qty: 0.15 }, { mat: "Huevos", qty: 2 }, { mat: "Manteca", qty: 0.05 }, { mat: "Crema de leche", qty: 0.1 }, { mat: "Parmesano rallado", qty: 0.05 }] },
    { cat: "Primi Piatti", name: "Ravioles de ricotta y espinaca", price: 7800, dest: "COCINA", recipe: [{ mat: "Harina 000", qty: 0.2 }, { mat: "Huevos", qty: 3 }] },
    { cat: "Secondi", name: "Milanesa napolitana", price: 9800, dest: "COCINA", featured: true, recipe: [{ mat: "Carne vacuna", qty: 0.35 }, { mat: "Harina 000", qty: 0.05 }, { mat: "Huevos", qty: 2 }, { mat: "Mozzarella", qty: 0.1 }, { mat: "Tomate perita (lata)", qty: 1 }] },
    { cat: "Secondi", name: "Bife a la pimienta", price: 12500, dest: "COCINA", featured: true, recipe: [{ mat: "Carne vacuna", qty: 0.4 }, { mat: "Crema de leche", qty: 0.05 }, { mat: "Manteca", qty: 0.02 }] },
    { cat: "Secondi", name: "Papas fritas", price: 3500, dest: "COCINA", recipe: [{ mat: "Papa", qty: 0.5 }, { mat: "Aceite oliva", qty: 0.1 }] },
    { cat: "Pizze", name: "Pizza Margherita", price: 7500, dest: "COCINA", featured: true, recipe: [{ mat: "Harina 000", qty: 0.3 }, { mat: "Mozzarella", qty: 0.2 }, { mat: "Tomate perita (lata)", qty: 2 }, { mat: "Albahaca", qty: 1 }] },
    { cat: "Pizze", name: "Pizza Quattro Formaggi", price: 8500, dest: "COCINA", recipe: [{ mat: "Harina 000", qty: 0.3 }, { mat: "Mozzarella", qty: 0.25 }, { mat: "Parmesano rallado", qty: 0.05 }] },
    { cat: "Dolci", name: "Tiramisú", price: 4200, dest: "COCINA", recipe: [{ mat: "Mascarpone", qty: 0.15 }, { mat: "Huevos", qty: 2 }] },
    { cat: "Dolci", name: "Panna Cotta", price: 3800, dest: "COCINA", recipe: [{ mat: "Crema de leche", qty: 0.15 }, { mat: "Manteca", qty: 0.02 }] },
    { cat: "Bevande", name: "Agua mineral 500ml", price: 1200, dest: "BARRA", recipe: [{ mat: "Agua mineral 500ml", qty: 1 }] },
    { cat: "Bevande", name: "Gaseosa línea Coca", price: 1800, dest: "BARRA", recipe: [{ mat: "Gaseosa línea Coca", qty: 1 }] },
    { cat: "Bevande", name: "Vino tinto copa", price: 2800, dest: "BARRA", recipe: [] },
    { cat: "Bevande", name: "Limonada casera", price: 2500, dest: "BARRA", recipe: [{ mat: "Limón", qty: 0.15 }] },
  ];

  for (const [idx, d] of dishes.entries()) {
    const mi = await prisma.menuItem.upsert({
      where: { id: `${rid}-item-${idx}` },
      create: {
        id: `${rid}-item-${idx}`, restaurantId: rid, categoryId: catMap[d.cat],
        name: d.name, priceCents: d.price * 100, available: true, orderIndex: idx,
        featured: !!(d as any).featured, preparationDestination: d.dest,
        requiresStock: d.recipe.length > 0,
      },
      update: { name: d.name, priceCents: d.price * 100, preparationDestination: d.dest },
    });

    for (const ing of d.recipe) {
      const rmId = matMap[ing.mat];
      if (!rmId) continue;
      await prisma.recipeIngredient.upsert({
        where: { menuItemId_rawMaterialId: { menuItemId: mi.id, rawMaterialId: rmId } },
        create: { menuItemId: mi.id, rawMaterialId: rmId, quantity: ing.qty },
        update: { quantity: ing.qty },
      });
    }
  }

  // --- Historial: compras recientes ---
  const ownerId = userMap["owner@trattoria.test"];
  const po1 = await prisma.purchaseOrder.create({
    data: {
      restaurantId: rid, supplierId: provCarne.id, status: "RECEIVED", receivedAt: daysAgo(3),
      createdBy: ownerId, totalCents: 220000 + 128000,
      items: {
        create: [
          { rawMaterialId: matMap["Carne vacuna"], quantity: 40, unit: "KG", unitCostCents: 550000 },
        ],
      },
    },
  });
  await prisma.stockMovement.create({
    data: {
      restaurantId: rid, rawMaterialId: matMap["Carne vacuna"], type: "PURCHASE",
      quantity: 40, previousStock: 0, newStock: 40, costPerUnitSnapshot: 5500,
      purchaseOrderId: po1.id, createdBy: ownerId,
    },
  });

  const po2 = await prisma.purchaseOrder.create({
    data: {
      restaurantId: rid, supplierId: provGeneral.id, status: "RECEIVED", receivedAt: daysAgo(2),
      createdBy: ownerId, totalCents: 100000,
      items: {
        create: [
          { rawMaterialId: matMap["Mozzarella"], quantity: 5, unit: "KG", unitCostCents: 700000 },
          { rawMaterialId: matMap["Harina 000"], quantity: 50, unit: "KG", unitCostCents: 80000 },
        ],
      },
    },
  });
  for (const { mat, qty, prev, cost } of [
    { mat: "Mozzarella", qty: 5, prev: 0, cost: 7000 },
    { mat: "Harina 000", qty: 50, prev: 0, cost: 800 },
  ]) {
    await prisma.stockMovement.create({
      data: {
        restaurantId: rid, rawMaterialId: matMap[mat], type: "PURCHASE",
        quantity: qty, previousStock: prev, newStock: prev + qty, costPerUnitSnapshot: cost,
        purchaseOrderId: po2.id, createdBy: ownerId,
      },
    });
  }

  // --- Historial: órdenes de los últimos 7 días (idempotent: skip if orders already exist) ---
  const waiter1 = userMap["mozo1@trattoria.test"];
  const waiter2 = userMap["mozo2@trattoria.test"];
  const existingOrders = await prisma.order.count({ where: { restaurantId: rid } });

  if (existingOrders === 0) {
    let orderCode = 1;

    for (let dayOffset = 7; dayOffset >= 1; dayOffset--) {
      const ordersPerDay = dayOffset <= 2 ? 8 : 5;
      for (let o = 0; o < ordersPerDay; o++) {
        const tableCode = tableSpecs[o % tableSpecs.length].code;
        const guests = 1 + Math.floor(Math.random() * 4);
        const orderDate = daysAgo(dayOffset);
        const waiter = o % 2 === 0 ? waiter1 : waiter2;

        const hasDiscount = o % 7 === 0;
        const hasSurcharge = o % 11 === 0;

        const order = await prisma.order.create({
          data: {
            restaurantId: rid, tableId: tableIds[tableCode], waiterId: waiter,
            code: orderCode++, guests, type: "DINE_IN", status: "CLOSED",
            closedAt: orderDate, openedAt: orderDate,
            subtotalCents: 0, totalCents: 0,
            ...(hasDiscount ? { discountType: "PERCENTAGE" as const, discountValue: 10, discountReason: "Día de la pasta" } : {}),
            ...(hasSurcharge ? { surchargeCents: 50000, surchargeReason: "Servicio de mesa" } : {}),
          },
        });

        const itemCount = 2 + Math.floor(Math.random() * 3);
        let subtotal = 0;
        for (let i = 0; i < itemCount; i++) {
          const dishIdx = Math.floor(Math.random() * dishes.length);
          const dish = dishes[dishIdx];
          const qty = 1 + Math.floor(Math.random() * 2);
          const amount = dish.price * 100 * qty;
          subtotal += amount;
          await prisma.orderItem.create({
            data: {
              orderId: order.id, itemId: `${rid}-item-${dishIdx}`,
              nameSnapshot: dish.name, priceCentsSnapshot: dish.price * 100, quantity: qty,
              status: "DELIVERED", quantityDelivered: qty,
            },
          });
        }

        const discountCents = hasDiscount ? Math.round(subtotal * 0.1) : 0;
        const surchargeCents = hasSurcharge ? 50000 : 0;
        const totalCents = subtotal - discountCents + surchargeCents;

        await prisma.order.update({
          where: { id: order.id },
          data: { subtotalCents: subtotal, totalCents, discountCents },
        });

        await prisma.payment.create({
          data: {
            restaurantId: rid, orderId: order.id,
            method: ["CASH", "CARD_MANUAL", "TRANSFER"][o % 3] as any,
            amountCents: totalCents, status: "APPROVED", paidAt: orderDate, createdBy: waiter,
          },
        });
      }
    }

    // --- 2 órdenes UNPAID (deuda pendiente) ---
    for (let u = 0; u < 2; u++) {
      const tableCode = u === 0 ? "S3" : "B2";
      const unpaidOrder = await prisma.order.create({
        data: {
          restaurantId: rid, tableId: tableIds[tableCode], waiterId: waiter1,
          code: orderCode++, guests: 2 + u, type: "DINE_IN", status: "UNPAID",
          openedAt: daysAgo(u + 1),
          debtNotes: u === 0 ? "Empresa va a enviar la transferencia mañana" : "Cliente habitual, paga el viernes",
          subtotalCents: 0, totalCents: 0,
        },
      });
      let subtotal = 0;
      for (let i = 0; i < 3; i++) {
        const dishIdx = [5, 7, 12][i]; // milanesa, papas, agua
        const dish = dishes[dishIdx];
        subtotal += dish.price * 100;
        await prisma.orderItem.create({
          data: {
            orderId: unpaidOrder.id, itemId: `${rid}-item-${dishIdx}`,
            nameSnapshot: dish.name, priceCentsSnapshot: dish.price * 100, quantity: 1,
            status: "DELIVERED", quantityDelivered: 1,
          },
        });
      }
      await prisma.order.update({
        where: { id: unpaidOrder.id },
        data: { subtotalCents: subtotal, totalCents: subtotal },
      });
    }

    // --- 3 órdenes activas HOY: mesas OCCUPIED ---
    const activeOrders = [
      { table: "S1", guests: 2, waiter: waiter1, status: "OPEN" as const, items: [0, 12] }, // bruschetta + agua, recién sentados
      { table: "S5", guests: 4, waiter: waiter2, status: "FIRED" as const, items: [2, 5, 6, 13], firedAt: new Date() }, // spaghetti + milanesa + bife + gaseosa, en cocina
      { table: "B1", guests: 1, waiter: waiter1, status: "SERVING" as const, items: [9, 14], firedAt: new Date() }, // pizza 4 quesos + vino, sirviendo
    ];

    for (const ao of activeOrders) {
      const order = await prisma.order.create({
        data: {
          restaurantId: rid, tableId: tableIds[ao.table], waiterId: ao.waiter,
          code: orderCode++, guests: ao.guests, type: "DINE_IN", status: ao.status,
          openedAt: new Date(), firedAt: ao.firedAt || null,
          subtotalCents: 0, totalCents: 0,
        },
      });

      let subtotal = 0;
      for (const dishIdx of ao.items) {
        const dish = dishes[dishIdx];
        const itemStatus = ao.status === "OPEN" ? "PENDING" : ao.status === "FIRED" ? "FIRED" : "DELIVERED";
        subtotal += dish.price * 100;
        await prisma.orderItem.create({
          data: {
            orderId: order.id, itemId: `${rid}-item-${dishIdx}`,
            nameSnapshot: dish.name, priceCentsSnapshot: dish.price * 100, quantity: 1,
            status: itemStatus,
            quantityDelivered: itemStatus === "DELIVERED" ? 1 : 0,
          },
        });
      }

      await prisma.order.update({
        where: { id: order.id },
        data: { subtotalCents: subtotal, totalCents: subtotal },
      });

      // Mark tables as OCCUPIED
      await prisma.table.update({
        where: { restaurantId_code: { restaurantId: rid, code: ao.table } },
        data: { status: "OCCUPIED" },
      });
    }

    // --- Merma registrada ---
    await prisma.stockMovement.create({
      data: {
        restaurantId: rid, rawMaterialId: matMap["Mozzarella"], type: "WASTE",
        quantity: 2, previousStock: 5, newStock: 3, costPerUnitSnapshot: 7000,
        reason: "Se venció en heladera", createdBy: ownerId,
      },
    });

    console.log("   historial : ~41 cerradas + 2 impagas + 3 activas, 3 compras, 1 merma");
  } else {
    console.log("   historial : ya existente (skipped — idempotente)");
  }

  console.log("✅ Trattoria Demo creada");
  console.log("   slug      : trattoria-demo");
  console.log("   owner     : owner@trattoria.test / demo123");
  console.log("   encargado : encargado@trattoria.test / demo123");
  console.log("   mozo 1    : mozo1@trattoria.test / demo123");
  console.log("   mozo 2    : mozo2@trattoria.test / demo123");
  console.log("   cocina    : cocina@trattoria.test / demo123");
  console.log("   mesas     : 10 (7 salón + 3 barra), 3 ocupadas");
  console.log("   platos    : 16 | materias primas: 17 | proveedores: 3");
  console.log("   stock     : 5 suficiente, 3 crítico, 2 agotado");
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
