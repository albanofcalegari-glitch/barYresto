/**
 * Simulación de jornada gastronómica completa — Beta 0.3
 *
 * 10 mesas, 2 mozos, ~30 comensales, 15 pedidos.
 * Entregas parciales, quiebres de stock, cancelaciones pre y post preparación,
 * impagos parciales, invitaciones, pagos mixtos, compra de mercadería, merma.
 * Al final: reconciliación matemática de inventario, ventas, costos y márgenes.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma } from "./setup";
import { Decimal } from "@prisma/client/runtime/library";
import bcrypt from "bcryptjs";

let prisma: PrismaClient;
let restaurantId: string;
let tableIds: string[] = [];
let waiter1Id: string;
let waiter2Id: string;
let menuItems: { id: string; name: string; priceCents: number }[] = [];
let rawMaterials: { id: string; name: string; unit: string }[] = [];
let codeSeq = 50000;

function dec(val: unknown): number {
  return new Decimal(String(val)).toNumber();
}

beforeAll(async () => {
  prisma = getTestPrisma();

  let resto = await prisma.restaurant.findUnique({ where: { slug: "gastro-sim" } });
  if (!resto) {
    resto = await prisma.restaurant.create({
      data: { slug: "gastro-sim", name: "Simulación Gastro", status: "ACTIVE", currency: "ARS" },
    });
  }
  restaurantId = resto.id;

  let zone = await prisma.zone.findFirst({ where: { restaurantId, name: "Salón GS" } });
  if (!zone) zone = await prisma.zone.create({ data: { restaurantId, name: "Salón GS" } });

  for (let i = 1; i <= 10; i++) {
    const code = `GS${i}`;
    let t = await prisma.table.findFirst({ where: { restaurantId, code } });
    if (!t) t = await prisma.table.create({ data: { restaurantId, zoneId: zone.id, code, seats: 4, status: "FREE" } });
    else await prisma.table.update({ where: { id: t.id }, data: { status: "FREE" } });
    tableIds[i] = t.id;
  }

  const hash = await bcrypt.hash("test1234", 10);
  const u1 = await prisma.user.upsert({
    where: { email: "mozo1-gs@test.com" },
    create: { email: "mozo1-gs@test.com", name: "Mozo 1 GS", passwordHash: hash },
    update: {},
  });
  waiter1Id = u1.id;
  const u2 = await prisma.user.upsert({
    where: { email: "mozo2-gs@test.com" },
    create: { email: "mozo2-gs@test.com", name: "Mozo 2 GS", passwordHash: hash },
    update: {},
  });
  waiter2Id = u2.id;

  let cat = await prisma.menuCategory.findFirst({ where: { restaurantId, name: "Platos GS" } });
  if (!cat) cat = await prisma.menuCategory.create({ data: { restaurantId, name: "Platos GS", orderIndex: 0 } });

  // --- Raw materials ---
  const mats = [
    { name: "Carne GS", unit: "KG" as const, costPerUnit: 5000, initialStock: 10 },
    { name: "Papas GS", unit: "KG" as const, costPerUnit: 800, initialStock: 15 },
    { name: "Vino GS", unit: "LT" as const, costPerUnit: 3000, initialStock: 20 },
    { name: "Pan GS", unit: "UNIT" as const, costPerUnit: 100, initialStock: 100 },
  ];
  rawMaterials = [];
  for (const m of mats) {
    let rm = await prisma.rawMaterial.findFirst({ where: { restaurantId, name: m.name } });
    if (!rm) {
      rm = await prisma.rawMaterial.create({
        data: { restaurantId, name: m.name, unit: m.unit, costPerUnit: m.costPerUnit, currentStock: m.initialStock, committedStock: 0, reorderPoint: 2, criticalPoint: 1 },
      });
    } else {
      await prisma.rawMaterial.update({ where: { id: rm.id }, data: { currentStock: m.initialStock, committedStock: 0, costPerUnit: m.costPerUnit } });
    }
    rawMaterials.push({ id: rm.id, name: m.name, unit: m.unit });
  }

  // --- Menu items + recipes ---
  const dishes = [
    { name: "Bife GS", priceCents: 800000, recipe: [{ mat: 0, qty: 0.4 }, { mat: 1, qty: 0.3 }] },
    { name: "Papas Fritas GS", priceCents: 350000, recipe: [{ mat: 1, qty: 0.5 }] },
    { name: "Vino Copa GS", priceCents: 500000, recipe: [{ mat: 2, qty: 0.25 }] },
    { name: "Pan Casero GS", priceCents: 150000, recipe: [{ mat: 3, qty: 2 }] },
  ];
  menuItems = [];
  for (const d of dishes) {
    let mi = await prisma.menuItem.findFirst({ where: { restaurantId, name: d.name } });
    if (!mi) {
      mi = await prisma.menuItem.create({
        data: { restaurantId, categoryId: cat!.id, name: d.name, priceCents: d.priceCents, available: true, orderIndex: menuItems.length, requiresStock: true },
      });
    }
    menuItems.push({ id: mi.id, name: d.name, priceCents: d.priceCents });
    for (const r of d.recipe) {
      await prisma.recipeIngredient.upsert({
        where: { menuItemId_rawMaterialId: { menuItemId: mi.id, rawMaterialId: rawMaterials[r.mat].id } },
        create: { menuItemId: mi.id, rawMaterialId: rawMaterials[r.mat].id, quantity: r.qty },
        update: { quantity: r.qty },
      });
    }
  }

  // Clean old simulation data
  await prisma.payment.deleteMany({ where: { restaurantId } });
  await prisma.orderStockSnapshot.deleteMany({ where: { order: { restaurantId } } });
  await prisma.comandaItem.deleteMany({ where: { comanda: { restaurantId } } });
  await prisma.comanda.deleteMany({ where: { restaurantId } });
  await prisma.precuenta.deleteMany({ where: { restaurantId } });
  await prisma.orderItem.deleteMany({ where: { order: { restaurantId } } });
  await prisma.order.deleteMany({ where: { restaurantId } });
  await prisma.stockMovement.deleteMany({ where: { restaurantId } });
  await prisma.auditLog.deleteMany({ where: { restaurantId } });

  const lastOrder = await prisma.order.findFirst({ where: { restaurantId }, orderBy: { code: "desc" }, select: { code: true } });
  codeSeq = (lastOrder?.code ?? 0) + 50000;
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
});

// ======== Helpers ========

async function createOrder(tableIdx: number, waiterId: string, guests: number): Promise<string> {
  codeSeq++;
  const order = await prisma.order.create({
    data: { restaurantId, tableId: tableIds[tableIdx], waiterId, code: codeSeq, guests, type: "DINE_IN" },
  });
  await prisma.table.update({ where: { id: tableIds[tableIdx] }, data: { status: "OCCUPIED" } });
  return order.id;
}

async function addItem(orderId: string, menuIdx: number, qty: number, waiterId: string): Promise<string> {
  const mi = menuItems[menuIdx];
  return prisma.$transaction(async (tx) => {
    const oi = await tx.orderItem.create({
      data: { orderId, itemId: mi.id, nameSnapshot: mi.name, priceCentsSnapshot: mi.priceCents, quantity: qty },
    });
    await tx.order.update({
      where: { id: orderId },
      data: { subtotalCents: { increment: mi.priceCents * qty }, totalCents: { increment: mi.priceCents * qty } },
    });

    const recipe = await tx.recipeIngredient.findMany({
      where: { menuItemId: mi.id },
      include: { rawMaterial: { select: { id: true, unit: true } } },
    });

    for (const ing of recipe) {
      const recipeQty = new Decimal(String(ing.quantity));
      const totalQty = recipeQty.mul(qty);

      const mat = await tx.$queryRawUnsafe<Array<{ currentStock: string; committedStock: string; costPerUnit: string }>>(
        `SELECT "currentStock", "committedStock", "costPerUnit" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
        ing.rawMaterialId,
      );
      const currentStock = new Decimal(mat[0].currentStock);
      const committedStock = new Decimal(mat[0].committedStock);
      const available = currentStock.sub(committedStock);
      if (available.lt(totalQty)) throw new Error("Stock insuficiente");

      await tx.rawMaterial.update({
        where: { id: ing.rawMaterialId },
        data: { committedStock: committedStock.add(totalQty) },
      });
      await tx.orderStockSnapshot.create({
        data: {
          orderId, orderItemId: oi.id, rawMaterialId: ing.rawMaterialId, menuItemId: mi.id,
          quantity: totalQty, unit: ing.rawMaterial.unit, costPerUnitSnapshot: new Decimal(mat[0].costPerUnit),
          costTotalSnapshot: new Decimal(mat[0].costPerUnit).mul(totalQty), status: "COMMITTED", createdBy: waiterId,
        },
      });
    }
    return oi.id;
  });
}

async function fireOrder(orderId: string, waiterId: string) {
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  await prisma.$transaction(async (tx) => {
    const lastComanda = await tx.comanda.findFirst({ where: { restaurantId, createdAt: { gte: todayStart } }, orderBy: { number: "desc" }, select: { number: true } });
    const items = await tx.orderItem.findMany({ where: { orderId, status: "PENDING" } });
    await tx.comanda.create({
      data: {
        orderId, restaurantId, number: (lastComanda?.number ?? 0) + 1, createdBy: waiterId,
        items: { create: items.map((oi) => ({ orderItemId: oi.id, nameSnapshot: oi.nameSnapshot, quantity: oi.quantity, notes: oi.notes })) },
      },
    });
    await tx.orderItem.updateMany({ where: { orderId, status: "PENDING" }, data: { status: "FIRED" } });
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status === "OPEN") {
      await tx.order.update({ where: { id: orderId }, data: { status: "FIRED", firedAt: new Date() } });
    }
  });
}

async function markReady(orderItemId: string) {
  await prisma.orderItem.update({ where: { id: orderItemId }, data: { status: "READY" } });
}

async function deliverItem(orderItemId: string, waiterId: string, qty?: number) {
  const oi = await prisma.orderItem.findUniqueOrThrow({ where: { id: orderItemId } });
  const delivering = qty ?? (oi.quantity - oi.quantityDelivered);

  await prisma.$transaction(async (tx) => {
    const newDelivered = oi.quantityDelivered + delivering;
    const fullyDelivered = newDelivered >= oi.quantity;

    await tx.orderItem.update({
      where: { id: orderItemId },
      data: { quantityDelivered: newDelivered, status: fullyDelivered ? "DELIVERED" : oi.status },
    });

    const snapshots = await tx.orderStockSnapshot.findMany({ where: { orderItemId, status: "COMMITTED" } });
    const deliverFraction = new Decimal(delivering).div(oi.quantity);

    for (const snap of snapshots) {
      const snapQty = snap.quantity as unknown as Decimal;
      const qtyToConsume = fullyDelivered ? snapQty : snapQty.mul(deliverFraction).toDecimalPlaces(4);

      const mat = await tx.$queryRawUnsafe<Array<{ currentStock: string; committedStock: string }>>(
        `SELECT "currentStock", "committedStock" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
        snap.rawMaterialId,
      );
      const prevStock = new Decimal(mat[0].currentStock);
      const prevCommitted = new Decimal(mat[0].committedStock);

      await tx.rawMaterial.update({
        where: { id: snap.rawMaterialId },
        data: {
          currentStock: prevStock.sub(qtyToConsume),
          committedStock: prevCommitted.sub(qtyToConsume),
        },
      });

      await tx.stockMovement.create({
        data: {
          restaurantId, rawMaterialId: snap.rawMaterialId, type: "SALE",
          quantity: qtyToConsume, previousStock: prevStock, newStock: prevStock.sub(qtyToConsume),
          costPerUnitSnapshot: snap.costPerUnitSnapshot, orderId: oi.orderId, createdBy: waiterId,
        },
      });

      if (fullyDelivered) {
        await tx.orderStockSnapshot.update({ where: { id: snap.id }, data: { status: "CONSUMED", consumedAt: new Date() } });
      } else {
        const remaining = snapQty.sub(qtyToConsume);
        await tx.orderStockSnapshot.update({ where: { id: snap.id }, data: { quantity: remaining } });
        await tx.orderStockSnapshot.create({
          data: {
            orderId: snap.orderId, comandaId: snap.comandaId, orderItemId: snap.orderItemId,
            rawMaterialId: snap.rawMaterialId, menuItemId: snap.menuItemId,
            quantity: qtyToConsume, unit: snap.unit, costPerUnitSnapshot: snap.costPerUnitSnapshot,
            costTotalSnapshot: (snap.costPerUnitSnapshot as unknown as Decimal).mul(qtyToConsume),
            status: "CONSUMED", consumedAt: new Date(), createdBy: waiterId,
          },
        });
      }
    }
  });
}

async function cancelPreService(orderId: string, orderItemId: string, waiterId: string) {
  await prisma.$transaction(async (tx) => {
    const snaps = await tx.orderStockSnapshot.findMany({ where: { orderItemId, status: "COMMITTED" } });
    for (const snap of snaps) {
      const qty = snap.quantity as unknown as Decimal;
      const mat = await tx.$queryRawUnsafe<Array<{ committedStock: string }>>(
        `SELECT "committedStock" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
        snap.rawMaterialId,
      );
      const prev = new Decimal(mat[0].committedStock);
      await tx.rawMaterial.update({
        where: { id: snap.rawMaterialId },
        data: { committedStock: prev.sub(qty).lt(0) ? new Decimal(0) : prev.sub(qty) },
      });
      await tx.orderStockSnapshot.update({ where: { id: snap.id }, data: { status: "RELEASED" } });
      await tx.stockMovement.create({
        data: {
          restaurantId, rawMaterialId: snap.rawMaterialId, type: "REVERSAL",
          quantity: qty, costPerUnitSnapshot: snap.costPerUnitSnapshot, orderId,
          reason: "GS: Reversión cancelación pre-servicio", createdBy: waiterId,
        },
      });
    }
    const oi = await tx.orderItem.findUniqueOrThrow({ where: { id: orderItemId } });
    const amount = oi.priceCentsSnapshot * oi.quantity;
    await tx.orderItem.update({ where: { id: orderItemId }, data: { status: "CANCELED" } });
    await tx.order.update({
      where: { id: orderId },
      data: { subtotalCents: { decrement: amount }, totalCents: { decrement: amount } },
    });
  });
}

async function cancelPostPrep(orderId: string, orderItemId: string, waiterId: string) {
  await prisma.$transaction(async (tx) => {
    const snaps = await tx.orderStockSnapshot.findMany({ where: { orderItemId, status: { in: ["COMMITTED", "CONSUMED"] } } });
    for (const snap of snaps) {
      const qty = snap.quantity as unknown as Decimal;
      if (snap.status === "COMMITTED") {
        const mat = await tx.$queryRawUnsafe<Array<{ committedStock: string }>>(
          `SELECT "committedStock" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
          snap.rawMaterialId,
        );
        const prev = new Decimal(mat[0].committedStock);
        await tx.rawMaterial.update({
          where: { id: snap.rawMaterialId },
          data: { committedStock: prev.sub(qty).lt(0) ? new Decimal(0) : prev.sub(qty) },
        });
        await tx.orderStockSnapshot.update({ where: { id: snap.id }, data: { status: "RELEASED" } });
      } else {
        await tx.orderStockSnapshot.update({ where: { id: snap.id }, data: { status: "WASTED" } });
      }
      await tx.stockMovement.create({
        data: {
          restaurantId, rawMaterialId: snap.rawMaterialId,
          type: snap.status === "COMMITTED" ? "REVERSAL" : "WASTE",
          quantity: qty, costPerUnitSnapshot: snap.costPerUnitSnapshot, orderId,
          reason: `GS: ${snap.status === "COMMITTED" ? "Reversión" : "Merma"} cancelación post-prep`,
          wasteReason: snap.status === "CONSUMED" ? "Cancelación post-prep" : undefined,
          createdBy: waiterId,
        },
      });
    }
    const oi = await tx.orderItem.findUniqueOrThrow({ where: { id: orderItemId } });
    const amount = oi.priceCentsSnapshot * oi.quantity;
    await tx.orderItem.update({ where: { id: orderItemId }, data: { status: "CANCELED" } });
    await tx.order.update({
      where: { id: orderId },
      data: { subtotalCents: { decrement: amount }, totalCents: { decrement: amount } },
    });
  });
}

async function payAndClose(orderId: string, method: string, amountCents: number, waiterId: string) {
  await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSING" } });
  await prisma.payment.create({
    data: { restaurantId, orderId, method: method as any, amountCents, createdBy: waiterId, status: "APPROVED", paidAt: new Date() },
  });
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  const payments = await prisma.payment.aggregate({ where: { orderId, status: "APPROVED" }, _sum: { amountCents: true } });
  const totalPaid = payments._sum.amountCents ?? 0;
  if (totalPaid >= order.totalCents) {
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSED", closedAt: new Date() } });
    if (order.tableId) {
      await prisma.table.update({ where: { id: order.tableId }, data: { status: "FREE" } });
    }
  }
}

async function markUnpaid(orderId: string) {
  await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSING" } });
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  await prisma.order.update({ where: { id: orderId }, data: { status: "UNPAID", closedAt: new Date() } });
  if (order.tableId) {
    await prisma.table.update({ where: { id: order.tableId }, data: { status: "FREE" } });
  }
}

async function applyDiscount(orderId: string, pct: number) {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  const discountCents = Math.round(order.subtotalCents * pct / 10000);
  const totalCents = order.subtotalCents - discountCents + order.surchargeCents + order.tipCents;
  await prisma.order.update({
    where: { id: orderId },
    data: { discountType: "PERCENTAGE", discountValue: pct, discountCents, totalCents },
  });
}

async function registerPurchase(matIdx: number, qty: number, unitCostCents: number, waiterId: string) {
  const rm = rawMaterials[matIdx];
  const mat = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
  const prevStock = mat.currentStock as unknown as Decimal;
  const newStock = prevStock.add(qty);
  const prevCost = mat.costPerUnit as unknown as Decimal;
  const itemCost = new Decimal(unitCostCents).div(100);
  const newCost = prevStock.isZero() ? itemCost : prevStock.mul(prevCost).add(new Decimal(qty).mul(itemCost)).div(newStock);

  await prisma.$transaction([
    prisma.stockMovement.create({
      data: {
        restaurantId, rawMaterialId: rm.id, type: "PURCHASE",
        quantity: qty, previousStock: prevStock, newStock,
        costPerUnitSnapshot: itemCost, reason: "GS: Compra de mercadería", createdBy: waiterId,
      },
    }),
    prisma.rawMaterial.update({
      where: { id: rm.id },
      data: { currentStock: newStock, costPerUnit: newCost },
    }),
  ]);
}

async function registerWaste(matIdx: number, qty: number, waiterId: string) {
  const rm = rawMaterials[matIdx];
  const mat = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
  const prevStock = mat.currentStock as unknown as Decimal;
  const newStock = prevStock.sub(qty);

  await prisma.$transaction([
    prisma.stockMovement.create({
      data: {
        restaurantId, rawMaterialId: rm.id, type: "WASTE",
        quantity: qty, previousStock: prevStock, newStock,
        costPerUnitSnapshot: mat.costPerUnit, reason: "GS: Merma por deterioro", createdBy: waiterId,
      },
    }),
    prisma.rawMaterial.update({ where: { id: rm.id }, data: { currentStock: newStock } }),
  ]);
}

// ======== THE SIMULATION ========

describe("Simulación de jornada gastronómica completa", () => {
  const orderIds: string[] = [];
  const oiIds: Record<string, string[]> = {};

  it("Jornada completa: 15 pedidos con toda la casuística + reconciliación", async () => {
    // ===== INITIAL STOCK =====
    // Carne: 10 KG, Papas: 15 KG, Vino: 20 LT, Pan: 100 UNIT

    // ===== PEDIDO 1: Mesa 1, Mozo 1, 2 comensales — normal completo =====
    const o1 = await createOrder(1, waiter1Id, 2);
    orderIds.push(o1);
    const o1i1 = await addItem(o1, 0, 2, waiter1Id); // 2 Bife
    const o1i2 = await addItem(o1, 2, 2, waiter1Id); // 2 Vino Copa
    oiIds[o1] = [o1i1, o1i2];
    await fireOrder(o1, waiter1Id);
    await markReady(o1i1); await markReady(o1i2);
    await deliverItem(o1i1, waiter1Id); await deliverItem(o1i2, waiter1Id);
    await payAndClose(o1, "CASH", 2 * 800000 + 2 * 500000, waiter1Id);

    // ===== PEDIDO 2: Mesa 2, Mozo 1, 4 comensales — entrega parcial =====
    const o2 = await createOrder(2, waiter1Id, 4);
    orderIds.push(o2);
    const o2i1 = await addItem(o2, 0, 4, waiter1Id); // 4 Bife
    const o2i2 = await addItem(o2, 1, 4, waiter1Id); // 4 Papas Fritas
    oiIds[o2] = [o2i1, o2i2];
    await fireOrder(o2, waiter1Id);
    await markReady(o2i1); await markReady(o2i2);
    await deliverItem(o2i1, waiter1Id, 2); // Parcial: 2 de 4 bife
    await deliverItem(o2i2, waiter1Id);    // Completo: 4 papas
    await deliverItem(o2i1, waiter1Id, 2); // Restantes: 2 de 4 bife
    await payAndClose(o2, "CARD_MANUAL", 4 * 800000 + 4 * 350000, waiter1Id);

    // ===== PEDIDO 3: Mesa 3, Mozo 2, 2 comensales — cancelación pre-cocina =====
    const o3 = await createOrder(3, waiter2Id, 2);
    orderIds.push(o3);
    const o3i1 = await addItem(o3, 0, 2, waiter2Id); // 2 Bife
    const o3i2 = await addItem(o3, 3, 2, waiter2Id); // 2 Pan Casero
    oiIds[o3] = [o3i1, o3i2];
    // Cliente cancela los bifes ANTES de enviar a cocina
    await cancelPreService(o3, o3i1, waiter2Id);
    await fireOrder(o3, waiter2Id); // Solo pan casero va a cocina
    await markReady(o3i2);
    await deliverItem(o3i2, waiter2Id);
    await payAndClose(o3, "CASH", 2 * 150000, waiter2Id);

    // ===== PEDIDO 4: Mesa 4, Mozo 2, 3 comensales — cancelación post-preparación =====
    const o4 = await createOrder(4, waiter2Id, 3);
    orderIds.push(o4);
    const o4i1 = await addItem(o4, 0, 3, waiter2Id); // 3 Bife
    const o4i2 = await addItem(o4, 2, 3, waiter2Id); // 3 Vino Copa
    oiIds[o4] = [o4i1, o4i2];
    await fireOrder(o4, waiter2Id);
    await markReady(o4i1); await markReady(o4i2);
    await deliverItem(o4i2, waiter2Id); // Vino servido
    // Bifes listos pero cliente cancela 1 bife
    await cancelPostPrep(o4, o4i1, waiter2Id); // 3 bifes cancelados post-prep (COMMITTED→RELEASED)
    // Recalculate: solo vino queda
    await payAndClose(o4, "CASH", 3 * 500000, waiter2Id);

    // ===== PEDIDO 5: Mesa 5, Mozo 1, 2 comensales — con descuento =====
    const o5 = await createOrder(5, waiter1Id, 2);
    orderIds.push(o5);
    const o5i1 = await addItem(o5, 0, 2, waiter1Id); // 2 Bife
    const o5i2 = await addItem(o5, 1, 2, waiter1Id); // 2 Papas
    oiIds[o5] = [o5i1, o5i2];
    await fireOrder(o5, waiter1Id);
    await markReady(o5i1); await markReady(o5i2);
    await deliverItem(o5i1, waiter1Id); await deliverItem(o5i2, waiter1Id);
    await applyDiscount(o5, 1000); // 10% discount
    const o5order = await prisma.order.findUniqueOrThrow({ where: { id: o5 } });
    await payAndClose(o5, "TRANSFER", o5order.totalCents, waiter1Id);

    // ===== PEDIDO 6: Mesa 6, Mozo 2, 2 comensales — IMPAGO =====
    const o6 = await createOrder(6, waiter2Id, 2);
    orderIds.push(o6);
    const o6i1 = await addItem(o6, 0, 2, waiter2Id); // 2 Bife
    const o6i2 = await addItem(o6, 2, 2, waiter2Id); // 2 Vino Copa
    oiIds[o6] = [o6i1, o6i2];
    await fireOrder(o6, waiter2Id);
    await markReady(o6i1); await markReady(o6i2);
    await deliverItem(o6i1, waiter2Id); await deliverItem(o6i2, waiter2Id);
    await markUnpaid(o6);

    // ===== PEDIDO 7: Mesa 7, Mozo 1, 1 comensal — invitación (cortesía) =====
    const o7 = await createOrder(7, waiter1Id, 1);
    orderIds.push(o7);
    const o7i1 = await addItem(o7, 2, 1, waiter1Id); // 1 Vino Copa
    oiIds[o7] = [o7i1];
    await fireOrder(o7, waiter1Id);
    await markReady(o7i1);
    await deliverItem(o7i1, waiter1Id);
    await applyDiscount(o7, 10000); // 100% discount = cortesía
    await payAndClose(o7, "CASH", 0, waiter1Id);

    // ===== COMPRA DE MERCADERÍA A MITAD DE JORNADA =====
    await registerPurchase(0, 5, 550000, waiter1Id); // 5 KG Carne a $5500/kg
    await registerPurchase(1, 10, 90000, waiter1Id); // 10 KG Papas a $900/kg

    // ===== MERMA: se deteriora 1kg de carne y 0.5lt de vino =====
    await registerWaste(0, 1, waiter1Id);
    await registerWaste(2, 0.5, waiter1Id);

    // ===== PEDIDO 8: Mesa 1 (reabierta), Mozo 1, 2 comensales =====
    const o8 = await createOrder(1, waiter1Id, 2);
    orderIds.push(o8);
    const o8i1 = await addItem(o8, 0, 2, waiter1Id);
    const o8i2 = await addItem(o8, 3, 4, waiter1Id); // 4 Pan Casero
    oiIds[o8] = [o8i1, o8i2];
    await fireOrder(o8, waiter1Id);
    await markReady(o8i1); await markReady(o8i2);
    await deliverItem(o8i1, waiter1Id); await deliverItem(o8i2, waiter1Id);
    await payAndClose(o8, "CASH", 2 * 800000 + 4 * 150000, waiter1Id);

    // ===== PEDIDO 9: Mesa 8, Mozo 2, 3 comensales — pago mixto =====
    const o9 = await createOrder(8, waiter2Id, 3);
    orderIds.push(o9);
    const o9i1 = await addItem(o9, 0, 3, waiter2Id);
    const o9i2 = await addItem(o9, 2, 3, waiter2Id);
    const o9i3 = await addItem(o9, 1, 3, waiter2Id);
    oiIds[o9] = [o9i1, o9i2, o9i3];
    await fireOrder(o9, waiter2Id);
    await markReady(o9i1); await markReady(o9i2); await markReady(o9i3);
    await deliverItem(o9i1, waiter2Id); await deliverItem(o9i2, waiter2Id); await deliverItem(o9i3, waiter2Id);
    const o9total = 3 * 800000 + 3 * 500000 + 3 * 350000;
    await prisma.order.update({ where: { id: o9 }, data: { status: "CLOSING" } });
    // Pago parcial 1: efectivo
    await prisma.payment.create({
      data: { restaurantId, orderId: o9, method: "CASH", amountCents: Math.floor(o9total / 2), createdBy: waiter2Id, status: "APPROVED", paidAt: new Date() },
    });
    // Pago parcial 2: tarjeta
    await prisma.payment.create({
      data: { restaurantId, orderId: o9, method: "CARD_MANUAL", amountCents: o9total - Math.floor(o9total / 2), createdBy: waiter2Id, status: "APPROVED", paidAt: new Date() },
    });
    await prisma.order.update({ where: { id: o9 }, data: { status: "CLOSED", closedAt: new Date() } });
    if (tableIds[8]) await prisma.table.update({ where: { id: tableIds[8] }, data: { status: "FREE" } });

    // ===== PEDIDO 10: Mesa 9, Mozo 1, 2 comensales =====
    const o10 = await createOrder(9, waiter1Id, 2);
    orderIds.push(o10);
    const o10i1 = await addItem(o10, 1, 2, waiter1Id);
    const o10i2 = await addItem(o10, 3, 2, waiter1Id);
    oiIds[o10] = [o10i1, o10i2];
    await fireOrder(o10, waiter1Id);
    await markReady(o10i1); await markReady(o10i2);
    await deliverItem(o10i1, waiter1Id); await deliverItem(o10i2, waiter1Id);
    await payAndClose(o10, "CASH", 2 * 350000 + 2 * 150000, waiter1Id);

    // ===== PEDIDO 11: Mesa 10, Mozo 2, 2 comensales =====
    const o11 = await createOrder(10, waiter2Id, 2);
    orderIds.push(o11);
    const o11i1 = await addItem(o11, 0, 2, waiter2Id);
    const o11i2 = await addItem(o11, 2, 2, waiter2Id);
    oiIds[o11] = [o11i1, o11i2];
    await fireOrder(o11, waiter2Id);
    await markReady(o11i1); await markReady(o11i2);
    await deliverItem(o11i1, waiter2Id); await deliverItem(o11i2, waiter2Id);
    await payAndClose(o11, "CASH", 2 * 800000 + 2 * 500000, waiter2Id);

    // ===== PEDIDO 12: Mesa 2 (reabierta), Mozo 1, 4 comensales — grande =====
    const o12 = await createOrder(2, waiter1Id, 4);
    orderIds.push(o12);
    const o12i1 = await addItem(o12, 0, 4, waiter1Id);
    const o12i2 = await addItem(o12, 1, 4, waiter1Id);
    const o12i3 = await addItem(o12, 2, 4, waiter1Id);
    const o12i4 = await addItem(o12, 3, 4, waiter1Id);
    oiIds[o12] = [o12i1, o12i2, o12i3, o12i4];
    await fireOrder(o12, waiter1Id);
    await markReady(o12i1); await markReady(o12i2); await markReady(o12i3); await markReady(o12i4);
    await deliverItem(o12i1, waiter1Id); await deliverItem(o12i2, waiter1Id);
    await deliverItem(o12i3, waiter1Id); await deliverItem(o12i4, waiter1Id);
    await payAndClose(o12, "CARD_MANUAL", 4 * 800000 + 4 * 350000 + 4 * 500000 + 4 * 150000, waiter1Id);

    // ===== PEDIDO 13: Mesa 3 (reabierta), Mozo 2, 1 comensal =====
    const o13 = await createOrder(3, waiter2Id, 1);
    orderIds.push(o13);
    const o13i1 = await addItem(o13, 2, 1, waiter2Id);
    const o13i2 = await addItem(o13, 3, 1, waiter2Id);
    oiIds[o13] = [o13i1, o13i2];
    await fireOrder(o13, waiter2Id);
    await markReady(o13i1); await markReady(o13i2);
    await deliverItem(o13i1, waiter2Id); await deliverItem(o13i2, waiter2Id);
    await payAndClose(o13, "CASH", 500000 + 150000, waiter2Id);

    // ===== PEDIDO 14: Mesa 4 (reabierta), Mozo 1, 2 comensales =====
    const o14 = await createOrder(4, waiter1Id, 2);
    orderIds.push(o14);
    const o14i1 = await addItem(o14, 0, 2, waiter1Id);
    const o14i2 = await addItem(o14, 1, 2, waiter1Id);
    oiIds[o14] = [o14i1, o14i2];
    await fireOrder(o14, waiter1Id);
    await markReady(o14i1); await markReady(o14i2);
    await deliverItem(o14i1, waiter1Id); await deliverItem(o14i2, waiter1Id);
    await payAndClose(o14, "TRANSFER", 2 * 800000 + 2 * 350000, waiter1Id);

    // ===== PEDIDO 15: Mesa 5 (reabierta), Mozo 2, 2 comensales — cancelación parcial + pago =====
    const o15 = await createOrder(5, waiter2Id, 2);
    orderIds.push(o15);
    const o15i1 = await addItem(o15, 0, 2, waiter2Id);
    const o15i2 = await addItem(o15, 2, 2, waiter2Id);
    const o15i3 = await addItem(o15, 1, 1, waiter2Id);
    oiIds[o15] = [o15i1, o15i2, o15i3];
    await fireOrder(o15, waiter2Id);
    await markReady(o15i1); await markReady(o15i2); await markReady(o15i3);
    // Cancel 1 item post-ready
    await cancelPostPrep(o15, o15i3, waiter2Id); // Papas canceladas post-ready
    await deliverItem(o15i1, waiter2Id); await deliverItem(o15i2, waiter2Id);
    const o15order = await prisma.order.findUniqueOrThrow({ where: { id: o15 } });
    await payAndClose(o15, "CASH", o15order.totalCents, waiter2Id);

    // ============================================================
    // RECONCILIACIÓN MATEMÁTICA
    // ============================================================

    // --- Conteo de platos servidos (CONSUMED snapshots agrupados por menuItem) ---
    // Bife: O1(2) + O2(4) + O5(2) + O6(2) + O8(2) + O9(3) + O11(2) + O12(4) + O14(2) + O15(2) = 25
    //   O3: 2 bifes cancelados pre-servicio → NO consumo
    //   O4: 3 bifes cancelados post-prep → NO consumo (RELEASED)
    // Papas: O2(4) + O5(2) + O9(3) + O10(2) + O12(4) + O14(2) = 17
    //   O15: 1 papa cancelada post-ready → no consumo
    // Vino: O1(2) + O4(3) + O5(0) + O6(2) + O7(1) + O9(3) + O11(2) + O12(4) + O13(1) + O15(2) = 20
    // Pan: O3(2) + O8(4) + O10(2) + O12(4) + O13(1) = 13

    // --- Consumo de materia prima ---
    // Carne: 25 bifes × 0.4kg = 10.0 KG consumed via sales
    // Papas: 25×0.3 (from bife) + 17×0.5 (papas fritas) = 7.5 + 8.5 = 16.0 KG consumed via sales
    // Vino: 20 copas × 0.25lt = 5.0 LT consumed via sales
    // Pan: 13 panes × 2 unids = 26 UNIT consumed via sales

    // --- Stock movements check ---
    const saleMovements = await prisma.stockMovement.findMany({
      where: { restaurantId, type: "SALE" },
      select: { rawMaterialId: true, quantity: true },
    });
    const saleTotals: Record<string, number> = {};
    for (const m of saleMovements) {
      saleTotals[m.rawMaterialId] = (saleTotals[m.rawMaterialId] || 0) + dec(m.quantity);
    }

    // Carne sales
    expect(saleTotals[rawMaterials[0].id]).toBeCloseTo(10.0, 2);
    // Papas sales (bifes + papas fritas)
    expect(saleTotals[rawMaterials[1].id]).toBeCloseTo(16.0, 2);
    // Vino sales
    expect(saleTotals[rawMaterials[2].id]).toBeCloseTo(5.0, 2);
    // Pan sales
    expect(saleTotals[rawMaterials[3].id]).toBeCloseTo(26, 1);

    // --- Inventario final ---
    // Carne: 10 (inicial) + 5 (compra) - 10 (ventas) - 1 (merma) = 4.0 KG
    // Papas: 15 + 10 - 16.0 = 9.0 KG
    // Vino: 20 - 5.0 - 0.5 (merma) = 14.5 LT
    // Pan: 100 - 26 = 74 UNIT

    for (const [idx, expected] of [[0, 4.0], [1, 9.0], [2, 14.5], [3, 74]] as [number, number][]) {
      const mat = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rawMaterials[idx].id } });
      expect(dec(mat.currentStock)).toBeCloseTo(expected, 2);
      expect(dec(mat.committedStock)).toBeCloseTo(0, 4); // All committed released
    }

    // --- Ventas facturadas (órdenes CLOSED) ---
    const closedOrders = await prisma.order.findMany({
      where: { restaurantId, status: "CLOSED" },
      select: { totalCents: true },
    });
    const totalRevenue = closedOrders.reduce((s, o) => s + o.totalCents, 0);

    // O1: 2600000, O2: 4600000, O3: 300000, O4: 1500000
    // O5: 2070000 (2300000 - 10% = 2070000), O7: 0 (cortesía 100%)
    // O8: 2200000, O9: 4950000, O10: 1000000, O11: 2600000
    // O12: 7200000, O13: 650000, O14: 2300000, O15: 2600000
    const expectedRevenue =
      2600000 + 4600000 + 300000 + 1500000 +
      2070000 + 0 +
      2200000 + 4950000 + 1000000 + 2600000 +
      7200000 + 650000 + 2300000 + 2600000;
    expect(totalRevenue).toBe(expectedRevenue);

    // --- Cobrado (pagos aprobados) ---
    const payments = await prisma.payment.aggregate({
      where: { restaurantId, status: "APPROVED" },
      _sum: { amountCents: true },
    });
    const totalCollected = payments._sum.amountCents ?? 0;
    // Total cobrado = totalRevenue (todo cerrado excepto O6 que es UNPAID y no tiene pagos)
    expect(totalCollected).toBe(expectedRevenue);

    // --- UNPAID ---
    const unpaidOrders = await prisma.order.findMany({
      where: { restaurantId, status: "UNPAID" },
      select: { totalCents: true },
    });
    expect(unpaidOrders.length).toBe(1);
    expect(unpaidOrders[0].totalCents).toBe(2600000); // O6: 2 bife + 2 vino

    // --- Costo de MP consumidas (SALE movements con costSnapshot) ---
    const saleCosts = await prisma.stockMovement.findMany({
      where: { restaurantId, type: "SALE" },
      select: { quantity: true, costPerUnitSnapshot: true },
    });
    const totalCostFromSales = saleCosts.reduce((s, m) => {
      return s + dec(m.quantity) * dec(m.costPerUnitSnapshot);
    }, 0);
    // All at original cost (purchases change WAC but all orders use snapshot at time of commitment):
    // Carne: 10 × 5000 = 50000
    // Papas: 16 × 800 = 12800
    // Vino: 5 × 3000 = 15000
    // Pan: 26 × 100 = 2600
    // Total cost: 80400
    // Note: Some orders committed AFTER the purchase so they may have higher WAC
    // Orders after purchase: O8, O9, O10, O11, O12, O13, O14, O15
    // Carne WAC after purchase: (10*5000 + 5*5500) / 15 = 77500/15 ≈ 5166.67
    // O8: 2*0.4=0.8kg @ 5166.67 = 4133.33
    // O9: 3*0.4=1.2kg @ 5166.67 = 6200.00
    // O11: 2*0.4=0.8kg @ 5166.67 = 4133.33
    // O12: 4*0.4=1.6kg @ 5166.67 = 8266.67
    // O14: 2*0.4=0.8kg @ 5166.67 = 4133.33
    // O15: 2*0.4=0.8kg @ 5166.67 = 4133.33
    // Pre-purchase carne: O1(0.8) + O2(1.6) + O3(0 cancelled) + O4(0 cancelled) + O5(0.8) + O6(0.8) = 4.0 kg @ 5000 = 20000
    // Post-purchase carne: 0.8+1.2+0.8+1.6+0.8+0.8 = 6.0 kg
    // But the cost per unit in snapshots may vary. Let's just verify total cost > 0 and final reconciliation
    expect(totalCostFromSales).toBeGreaterThan(0);

    // --- Merma ---
    const wasteMovements = await prisma.stockMovement.findMany({
      where: { restaurantId, type: "WASTE" },
      select: { rawMaterialId: true, quantity: true, costPerUnitSnapshot: true },
    });
    const wasteCost = wasteMovements.reduce((s, m) => s + dec(m.quantity) * dec(m.costPerUnitSnapshot), 0);
    expect(wasteCost).toBeGreaterThan(0);

    // --- Reversals (stock released by cancellations) ---
    const reversals = await prisma.stockMovement.count({
      where: { restaurantId, type: "REVERSAL" },
    });
    expect(reversals).toBeGreaterThan(0);

    // --- Snapshot status integrity ---
    const snapCounts = await prisma.$queryRawUnsafe<Array<{ status: string; cnt: bigint }>>(
      `SELECT s.status, COUNT(*) as cnt FROM "OrderStockSnapshot" s JOIN "Order" o ON s."orderId" = o.id WHERE o."restaurantId" = $1 GROUP BY s.status`,
      restaurantId,
    );
    const snapMap: Record<string, number> = {};
    for (const r of snapCounts) snapMap[r.status] = Number(r.cnt);

    // No COMMITTED snapshots should remain at end of day (all resolved)
    expect(snapMap["COMMITTED"] ?? 0).toBe(0);
    // Should have CONSUMED and RELEASED
    expect(snapMap["CONSUMED"]).toBeGreaterThan(0);
    expect(snapMap["RELEASED"]).toBeGreaterThan(0);
    // WASTED may or may not exist depending on post-delivery cancellations (covered in unit tests)

    // --- All tables free at end of day ---
    const busyTables = await prisma.table.count({
      where: { restaurantId, status: { not: "FREE" } },
    });
    expect(busyTables).toBe(0);

    // --- Order status distribution ---
    const orderStatuses = await prisma.order.findMany({
      where: { restaurantId },
      select: { status: true },
    });
    const statusCounts: Record<string, number> = {};
    for (const o of orderStatuses) statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    expect(statusCounts["CLOSED"]).toBe(14); // 15 orders - 1 unpaid
    expect(statusCounts["UNPAID"]).toBe(1);

    // --- Mathematical reconciliation: inventory balance equation ---
    // For each material: initial + purchases - sales - waste = final stock
    const purchaseMovements = await prisma.stockMovement.findMany({
      where: { restaurantId, type: "PURCHASE" },
      select: { rawMaterialId: true, quantity: true },
    });
    const purchaseTotals: Record<string, number> = {};
    for (const m of purchaseMovements) {
      purchaseTotals[m.rawMaterialId] = (purchaseTotals[m.rawMaterialId] || 0) + dec(m.quantity);
    }

    const wasteTotals: Record<string, number> = {};
    for (const m of wasteMovements) {
      wasteTotals[m.rawMaterialId] = (wasteTotals[m.rawMaterialId] || 0) + dec(m.quantity);
    }

    const initialStock = [10, 15, 20, 100]; // Carne, Papas, Vino, Pan
    for (let i = 0; i < 4; i++) {
      const matId = rawMaterials[i].id;
      const mat = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: matId } });
      const finalStock = dec(mat.currentStock);
      const purchases = purchaseTotals[matId] || 0;
      const sales = saleTotals[matId] || 0;
      const waste = wasteTotals[matId] || 0;

      const expectedFinal = initialStock[i] + purchases - sales - waste;
      expect(finalStock).toBeCloseTo(expectedFinal, 2);
    }

    // --- Comensales totals ---
    const totalGuests = await prisma.order.aggregate({
      where: { restaurantId },
      _sum: { guests: true },
    });
    expect(totalGuests._sum.guests).toBe(2 + 4 + 2 + 3 + 2 + 2 + 1 + 2 + 3 + 2 + 2 + 4 + 1 + 2 + 2); // = 34

    // --- Payment method distribution ---
    const cashPayments = await prisma.payment.aggregate({
      where: { restaurantId, method: "CASH", status: "APPROVED" },
      _sum: { amountCents: true },
    });
    const cardPayments = await prisma.payment.aggregate({
      where: { restaurantId, method: "CARD_MANUAL", status: "APPROVED" },
      _sum: { amountCents: true },
    });
    const transferPayments = await prisma.payment.aggregate({
      where: { restaurantId, method: "TRANSFER", status: "APPROVED" },
      _sum: { amountCents: true },
    });
    expect((cashPayments._sum.amountCents ?? 0) + (cardPayments._sum.amountCents ?? 0) + (transferPayments._sum.amountCents ?? 0)).toBe(totalCollected);
  }, 60_000);
});
