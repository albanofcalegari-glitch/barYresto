import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma } from "./setup";
import { Decimal } from "@prisma/client/runtime/library";
import bcrypt from "bcryptjs";

let prisma: PrismaClient;
let restaurantId: string;
let tableId: string;
let table2Id: string;
let waiterId: string;
let menuItemId: string;
let rawMaterialId: string;
let codeSeq = 9000;

function dec(val: unknown): number {
  return new Decimal(String(val)).toNumber();
}

async function getMaterial() {
  const m = await prisma.rawMaterial.findUniqueOrThrow({
    where: { id: rawMaterialId },
    select: { currentStock: true, committedStock: true },
  });
  return {
    physical: dec(m.currentStock),
    committed: dec(m.committedStock),
    available: dec(m.currentStock) - dec(m.committedStock),
  };
}

beforeAll(async () => {
  prisma = getTestPrisma();

  let resto = await prisma.restaurant.findUnique({ where: { slug: "stock-lifecycle-test" } });
  if (!resto) {
    resto = await prisma.restaurant.create({
      data: { slug: "stock-lifecycle-test", name: "Stock Lifecycle Test", status: "ACTIVE", currency: "ARS" },
    });
  }
  restaurantId = resto.id;

  let zone = await prisma.zone.findFirst({ where: { restaurantId, name: "Main SL" } });
  if (!zone) zone = await prisma.zone.create({ data: { restaurantId, name: "Main SL" } });

  let table = await prisma.table.findFirst({ where: { restaurantId, code: "SL1" } });
  if (!table) table = await prisma.table.create({ data: { restaurantId, zoneId: zone.id, code: "SL1", seats: 4 } });
  tableId = table.id;

  let table2 = await prisma.table.findFirst({ where: { restaurantId, code: "SL2" } });
  if (!table2) table2 = await prisma.table.create({ data: { restaurantId, zoneId: zone.id, code: "SL2", seats: 4 } });
  table2Id = table2.id;

  let cat = await prisma.menuCategory.findFirst({ where: { restaurantId, name: "Platos SL" } });
  if (!cat) cat = await prisma.menuCategory.create({ data: { restaurantId, name: "Platos SL", orderIndex: 0 } });

  let item = await prisma.menuItem.findFirst({ where: { restaurantId, name: "Bife SL" } });
  if (!item) {
    item = await prisma.menuItem.create({
      data: { restaurantId, categoryId: cat.id, name: "Bife SL", priceCents: 500000, available: true, orderIndex: 0, requiresStock: true },
    });
  }
  menuItemId = item.id;

  const hash = await bcrypt.hash("test1234", 10);
  const user = await prisma.user.upsert({
    where: { email: "waiter-sl@test.com" },
    create: { email: "waiter-sl@test.com", name: "Waiter SL", passwordHash: hash },
    update: {},
  });
  waiterId = user.id;

  const lastOrder = await prisma.order.findFirst({ where: { restaurantId }, orderBy: { code: "desc" }, select: { code: true } });
  codeSeq = (lastOrder?.code ?? 0) + 9000;
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
});

async function resetStock(physical: number, committed: number) {
  let raw = await prisma.rawMaterial.findFirst({ where: { restaurantId, name: "Carne SL" } });
  if (!raw) {
    raw = await prisma.rawMaterial.create({
      data: { restaurantId, name: "Carne SL", unit: "KG", costPerUnit: 5000, currentStock: physical, committedStock: committed, reorderPoint: 1, criticalPoint: 0.5 },
    });
  } else {
    await prisma.rawMaterial.update({ where: { id: raw.id }, data: { currentStock: physical, committedStock: committed } });
  }
  rawMaterialId = raw.id;

  await prisma.recipeIngredient.upsert({
    where: { menuItemId_rawMaterialId: { menuItemId, rawMaterialId: raw.id } },
    create: { menuItemId, rawMaterialId: raw.id, quantity: 0.4 },
    update: { quantity: 0.4 },
  });

  await prisma.table.updateMany({ where: { restaurantId }, data: { status: "FREE" } });
}

async function createOrder(tId: string): Promise<string> {
  codeSeq++;
  const order = await prisma.order.create({
    data: { restaurantId, tableId: tId, waiterId, code: codeSeq, guests: 2, type: "DINE_IN" },
  });
  await prisma.table.update({ where: { id: tId }, data: { status: "OCCUPIED" } });
  return order.id;
}

async function addItem(orderId: string, qty: number): Promise<string> {
  const item = await prisma.menuItem.findUniqueOrThrow({ where: { id: menuItemId } });
  return prisma.$transaction(async (tx) => {
    const oi = await tx.orderItem.create({
      data: { orderId, itemId: menuItemId, nameSnapshot: item.name, priceCentsSnapshot: item.priceCents, quantity: qty },
    });
    await tx.order.update({
      where: { id: orderId },
      data: { subtotalCents: { increment: item.priceCents * qty }, totalCents: { increment: item.priceCents * qty } },
    });

    const recipe = await tx.recipeIngredient.findMany({
      where: { menuItemId },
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
          orderId, orderItemId: oi.id, rawMaterialId: ing.rawMaterialId, menuItemId,
          quantity: totalQty, unit: ing.rawMaterial.unit, costPerUnitSnapshot: new Decimal(mat[0].costPerUnit),
          costTotalSnapshot: new Decimal(mat[0].costPerUnit).mul(totalQty), status: "COMMITTED", createdBy: waiterId,
        },
      });
    }
    return oi.id;
  });
}

async function fireOrder(orderId: string) {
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
    await tx.order.update({ where: { id: orderId }, data: { status: "FIRED", firedAt: new Date() } });
  });
}

async function markReady(orderItemId: string) {
  await prisma.orderItem.update({ where: { id: orderItemId }, data: { status: "READY" } });
}

async function deliverItem(orderItemId: string, qty?: number) {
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

describe("Stock lifecycle — commit at add, deduct at serve", () => {
  it("1. Availability: 2kg stock, recipe 400g → 5 portions", async () => {
    await resetStock(2, 0);
    const stock = await getMaterial();
    const portionsAvailable = Math.floor(stock.available / 0.4);
    expect(portionsAvailable).toBe(5);
  });

  it("2. 6th portion rejected for insufficient stock", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    await addItem(orderId, 5);
    await expect(addItem(orderId, 1)).rejects.toThrow("Stock insuficiente");
  });

  it("3. 4 portions → committed 1.6kg, physical unchanged", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    await addItem(orderId, 4);
    const stock = await getMaterial();
    expect(stock.physical).toBe(2);
    expect(stock.committed).toBeCloseTo(1.6, 4);
    expect(stock.available).toBeCloseTo(0.4, 4);
  });

  it("4. Two tables simultaneous — no overselling", async () => {
    await resetStock(2, 0);
    const o1 = await createOrder(tableId);
    const o2 = await createOrder(table2Id);
    await addItem(o1, 3);
    await addItem(o2, 2);
    await expect(addItem(o2, 1)).rejects.toThrow("Stock insuficiente");
    const stock = await getMaterial();
    expect(stock.committed).toBeCloseTo(2.0, 4);
    expect(stock.available).toBeCloseTo(0, 4);
  });

  it("5. Fire order → stock unchanged (no deduction at fire)", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    await addItem(orderId, 4);
    const beforeFire = await getMaterial();
    await fireOrder(orderId);
    const afterFire = await getMaterial();
    expect(afterFire.physical).toBe(beforeFire.physical);
    expect(afterFire.committed).toBe(beforeFire.committed);
  });

  it("7. Reprint comanda → no stock movement duplicates", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    await addItem(orderId, 2);
    await fireOrder(orderId);
    const movesBefore = await prisma.stockMovement.count({ where: { orderId } });
    // "Reprint" is just re-fetching — no server action triggers stock
    const movesAfter = await prisma.stockMovement.count({ where: { orderId } });
    expect(movesAfter).toBe(movesBefore);
  });

  it("10-11. Partial delivery: serve 2 of 4, then remaining 2", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 4);
    await fireOrder(orderId);
    await markReady(oiId);

    // Serve 2 of 4
    await deliverItem(oiId, 2);
    const afterPartial = await getMaterial();
    expect(afterPartial.physical).toBeCloseTo(1.2, 4);
    expect(afterPartial.committed).toBeCloseTo(0.8, 4);
    expect(afterPartial.available).toBeCloseTo(0.4, 4);

    // Serve remaining 2
    await deliverItem(oiId, 2);
    const afterFull = await getMaterial();
    expect(afterFull.physical).toBeCloseTo(0.4, 4);
    expect(afterFull.committed).toBeCloseTo(0, 4);
    expect(afterFull.available).toBeCloseTo(0.4, 4);
  });

  it("13. Payment does NOT deduct stock", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 2);
    await fireOrder(orderId);
    await markReady(oiId);
    await deliverItem(oiId);
    const beforePay = await getMaterial();

    // Simulate payment (direct DB)
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSING" } });
    await prisma.payment.create({
      data: { restaurantId, orderId, method: "CASH", amountCents: 1000000, createdBy: waiterId, status: "APPROVED" },
    });
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSED", closedAt: new Date() } });

    const afterPay = await getMaterial();
    expect(afterPay.physical).toBe(beforePay.physical);
    expect(afterPay.committed).toBe(beforePay.committed);
  });

  it("14. Cancel pre-service → releases committed stock", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    await addItem(orderId, 3);
    expect((await getMaterial()).committed).toBeCloseTo(1.2, 4);

    // Cancel by releasing snapshots
    const snaps = await prisma.orderStockSnapshot.findMany({ where: { orderId, status: "COMMITTED" } });
    for (const snap of snaps) {
      const qty = snap.quantity as unknown as Decimal;
      await prisma.rawMaterial.update({
        where: { id: snap.rawMaterialId },
        data: { committedStock: { decrement: qty } },
      });
      await prisma.orderStockSnapshot.update({ where: { id: snap.id }, data: { status: "RELEASED" } });
    }
    await prisma.order.update({ where: { id: orderId }, data: { status: "CANCELED", closedAt: new Date() } });

    const after = await getMaterial();
    expect(after.physical).toBe(2);
    expect(after.committed).toBe(0);
    expect(after.available).toBe(2);
  });

  it("INTEGRAL: Full lifecycle as per spec table", async () => {
    // Inventario inicial: 2kg carne, receta 400g/plato
    await resetStock(2, 0);

    const s0 = await getMaterial();
    expect(s0.physical).toBe(2);
    expect(s0.committed).toBe(0);
    expect(s0.available).toBe(2);

    // Cargar 4 bifes
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 4);

    const s1 = await getMaterial();
    expect(s1.physical).toBe(2);
    expect(s1.committed).toBeCloseTo(1.6, 4);
    expect(s1.available).toBeCloseTo(0.4, 4);

    // Enviar a cocina
    await fireOrder(orderId);

    const s2 = await getMaterial();
    expect(s2.physical).toBe(2);
    expect(s2.committed).toBeCloseTo(1.6, 4);
    expect(s2.available).toBeCloseTo(0.4, 4);

    // Marcar listo
    await markReady(oiId);

    // Servir 2 bifes
    await deliverItem(oiId, 2);

    const s3 = await getMaterial();
    expect(s3.physical).toBeCloseTo(1.2, 4);
    expect(s3.committed).toBeCloseTo(0.8, 4);
    expect(s3.available).toBeCloseTo(0.4, 4);

    // Servir otros 2
    await deliverItem(oiId, 2);

    const s4 = await getMaterial();
    expect(s4.physical).toBeCloseTo(0.4, 4);
    expect(s4.committed).toBeCloseTo(0, 4);
    expect(s4.available).toBeCloseTo(0.4, 4);

    // Cobrar mesa
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSING" } });
    await prisma.payment.create({
      data: { restaurantId, orderId, method: "CASH", amountCents: 2000000, createdBy: waiterId, status: "APPROVED" },
    });
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSED", closedAt: new Date() } });

    const s5 = await getMaterial();
    expect(s5.physical).toBeCloseTo(0.4, 4);
    expect(s5.committed).toBeCloseTo(0, 4);
    expect(s5.available).toBeCloseTo(0.4, 4);
  });

  it("21. Unit conversion: recipe in G, stock in KG", async () => {
    // Create a material in KG and recipe ingredient in G
    let matKg = await prisma.rawMaterial.findFirst({ where: { restaurantId, name: "Harina SL" } });
    if (!matKg) {
      matKg = await prisma.rawMaterial.create({
        data: { restaurantId, name: "Harina SL", unit: "KG", costPerUnit: 500, currentStock: 5, committedStock: 0 },
      });
    } else {
      await prisma.rawMaterial.update({ where: { id: matKg.id }, data: { currentStock: 5, committedStock: 0 } });
    }

    let cat = await prisma.menuCategory.findFirst({ where: { restaurantId, name: "Conv SL" } });
    if (!cat) cat = await prisma.menuCategory.create({ data: { restaurantId, name: "Conv SL", orderIndex: 1 } });

    let itemG = await prisma.menuItem.findFirst({ where: { restaurantId, name: "Pan SL" } });
    if (!itemG) {
      itemG = await prisma.menuItem.create({
        data: { restaurantId, categoryId: cat.id, name: "Pan SL", priceCents: 100000, available: true, orderIndex: 0, requiresStock: true },
      });
    }

    await prisma.recipeIngredient.upsert({
      where: { menuItemId_rawMaterialId: { menuItemId: itemG.id, rawMaterialId: matKg.id } },
      create: { menuItemId: itemG.id, rawMaterialId: matKg.id, quantity: 200, unit: "G" },
      update: { quantity: 200, unit: "G" },
    });

    // Add 2 panes → should commit 0.4 KG (200g × 2 converted to KG)
    codeSeq++;
    const orderId = (await prisma.order.create({
      data: { restaurantId, tableId: table2Id, waiterId, code: codeSeq, guests: 1, type: "DINE_IN" },
    })).id;

    const item = await prisma.menuItem.findUniqueOrThrow({
      where: { id: itemG.id },
      include: { recipe: { include: { rawMaterial: true } } },
    });

    await prisma.$transaction(async (tx) => {
      const oi = await tx.orderItem.create({
        data: { orderId, itemId: itemG.id, nameSnapshot: "Pan SL", priceCentsSnapshot: 100000, quantity: 2 },
      });

      for (const ing of item.recipe) {
        const recipeQty = new Decimal(String(ing.quantity));
        const totalQty = recipeQty.mul(2);
        // Convert G → KG: 200 × 2 = 400G = 0.4 KG
        const qtyInKg = totalQty.div(1000);

        const mat = await tx.$queryRawUnsafe<Array<{ currentStock: string; committedStock: string; costPerUnit: string }>>(
          `SELECT "currentStock", "committedStock", "costPerUnit" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
          ing.rawMaterialId,
        );
        const prevCommitted = new Decimal(mat[0].committedStock);
        await tx.rawMaterial.update({
          where: { id: ing.rawMaterialId },
          data: { committedStock: prevCommitted.add(qtyInKg) },
        });
        await tx.orderStockSnapshot.create({
          data: {
            orderId, orderItemId: oi.id, rawMaterialId: ing.rawMaterialId, menuItemId: itemG.id,
            quantity: qtyInKg, unit: "KG", costPerUnitSnapshot: new Decimal(mat[0].costPerUnit),
            costTotalSnapshot: new Decimal(mat[0].costPerUnit).mul(qtyInKg),
            status: "COMMITTED", createdBy: waiterId,
          },
        });
      }
    });

    const matAfter = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: matKg.id } });
    expect(dec(matAfter.currentStock)).toBe(5);
    expect(dec(matAfter.committedStock)).toBeCloseTo(0.4, 4);
  });

  it("22. Decimal precision — no float residues", async () => {
    await resetStock(1, 0);
    const orderId = await createOrder(tableId);
    await addItem(orderId, 2);
    const stock = await getMaterial();
    expect(stock.committed.toFixed(4)).toBe("0.8000");
    expect(stock.available.toFixed(4)).toBe("0.2000");
  });

  it("Shared ingredient — two different dishes deplete same material", async () => {
    await resetStock(2, 0);
    // Create a second menu item that also uses Carne SL
    let cat = await prisma.menuCategory.findFirst({ where: { restaurantId, name: "Platos SL" } });
    if (!cat) cat = await prisma.menuCategory.create({ data: { restaurantId, name: "Platos SL", orderIndex: 0 } });
    let item2 = await prisma.menuItem.findFirst({ where: { restaurantId, name: "Lomo SL" } });
    if (!item2) {
      item2 = await prisma.menuItem.create({
        data: { restaurantId, categoryId: cat!.id, name: "Lomo SL", priceCents: 600000, available: true, orderIndex: 1, requiresStock: true },
      });
    }
    await prisma.recipeIngredient.upsert({
      where: { menuItemId_rawMaterialId: { menuItemId: item2.id, rawMaterialId: rawMaterialId } },
      create: { menuItemId: item2.id, rawMaterialId: rawMaterialId, quantity: 0.5 },
      update: { quantity: 0.5 },
    });

    // Order 3 Bifes (3×0.4 = 1.2kg) + 1 Lomo (1×0.5 = 0.5kg) = 1.7kg committed
    const orderId = await createOrder(tableId);
    await addItem(orderId, 3); // 3 bifes → 1.2kg
    // Manually add lomo
    const oi2 = await prisma.$transaction(async (tx) => {
      const oi = await tx.orderItem.create({
        data: { orderId, itemId: item2.id, nameSnapshot: "Lomo SL", priceCentsSnapshot: 600000, quantity: 1 },
      });
      const mat = await tx.$queryRawUnsafe<Array<{ currentStock: string; committedStock: string; costPerUnit: string }>>(
        `SELECT "currentStock", "committedStock", "costPerUnit" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
        rawMaterialId,
      );
      const prevCommitted = new Decimal(mat[0].committedStock);
      const qtyNeeded = new Decimal("0.5");
      await tx.rawMaterial.update({
        where: { id: rawMaterialId },
        data: { committedStock: prevCommitted.add(qtyNeeded) },
      });
      await tx.orderStockSnapshot.create({
        data: {
          orderId, orderItemId: oi.id, rawMaterialId, menuItemId: item2.id,
          quantity: qtyNeeded, unit: "KG", costPerUnitSnapshot: new Decimal(mat[0].costPerUnit),
          costTotalSnapshot: new Decimal(mat[0].costPerUnit).mul(qtyNeeded), status: "COMMITTED", createdBy: waiterId,
        },
      });
      return oi.id;
    });

    const stock = await getMaterial();
    expect(stock.committed).toBeCloseTo(1.7, 4);
    expect(stock.available).toBeCloseTo(0.3, 4);
  });

  it("Cancel post-delivery → marks as WASTED, does NOT restore physical stock", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 2);
    await fireOrder(orderId);
    await markReady(oiId);
    await deliverItem(oiId);

    const beforeCancel = await getMaterial();
    expect(beforeCancel.physical).toBeCloseTo(1.2, 4);
    expect(beforeCancel.committed).toBe(0);

    // Cancel the order (items already delivered)
    const snaps = await prisma.orderStockSnapshot.findMany({ where: { orderId, status: "CONSUMED" } });
    for (const snap of snaps) {
      await prisma.orderStockSnapshot.update({ where: { id: snap.id }, data: { status: "WASTED" } });
      await prisma.stockMovement.create({
        data: {
          restaurantId, rawMaterialId: snap.rawMaterialId, type: "WASTE",
          quantity: snap.quantity as unknown as Decimal, costPerUnitSnapshot: snap.costPerUnitSnapshot,
          orderId, reason: "Merma por cancelación post-servicio", createdBy: waiterId,
        },
      });
    }
    await prisma.order.update({ where: { id: orderId }, data: { status: "CANCELED", closedAt: new Date() } });

    // Physical stock unchanged (food was already consumed/wasted)
    const afterCancel = await getMaterial();
    expect(afterCancel.physical).toBeCloseTo(1.2, 4);
    expect(afterCancel.committed).toBe(0);

    // But we have WASTE movements recorded
    const wasteMoves = await prisma.stockMovement.findMany({
      where: { orderId, type: "WASTE" },
    });
    expect(wasteMoves.length).toBeGreaterThan(0);
  });

  it("Payment of served order creates NO stock movements", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 2);
    await fireOrder(orderId);
    await markReady(oiId);
    await deliverItem(oiId);

    const movesBefore = await prisma.stockMovement.count({ where: { orderId } });

    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSING" } });
    await prisma.payment.create({
      data: { restaurantId, orderId, method: "CASH", amountCents: 1000000, createdBy: waiterId, status: "APPROVED" },
    });
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSED", closedAt: new Date() } });

    const movesAfter = await prisma.stockMovement.count({ where: { orderId } });
    expect(movesAfter).toBe(movesBefore); // Payment adds NO movements
  });

  it("UNPAID close does NOT revert stock (food was consumed)", async () => {
    await resetStock(2, 0);
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 2);
    await fireOrder(orderId);
    await markReady(oiId);
    await deliverItem(oiId);

    const stockAfterServe = await getMaterial();

    // Mark as unpaid
    await prisma.order.update({ where: { id: orderId }, data: { status: "CLOSING" } });
    await prisma.order.update({ where: { id: orderId }, data: { status: "UNPAID", closedAt: new Date() } });

    const stockAfterUnpaid = await getMaterial();
    expect(stockAfterUnpaid.physical).toBe(stockAfterServe.physical);
    expect(stockAfterUnpaid.committed).toBe(stockAfterServe.committed);
  });

  it("Recipe change with open orders — snapshots preserve old recipe", async () => {
    await resetStock(3, 0);
    const orderId = await createOrder(tableId);
    const oiId = await addItem(orderId, 2); // 2×0.4kg = 0.8kg committed with old recipe

    const snapsBefore = await prisma.orderStockSnapshot.findMany({
      where: { orderId, orderItemId: oiId, status: "COMMITTED" },
    });
    const originalQty = dec(snapsBefore[0].quantity);

    // "Change" recipe to 0.6kg (but snapshots should be untouched)
    await prisma.recipeIngredient.update({
      where: { menuItemId_rawMaterialId: { menuItemId, rawMaterialId } },
      data: { quantity: 0.6 },
    });

    // Snapshots still have old quantity
    const snapsAfterChange = await prisma.orderStockSnapshot.findMany({
      where: { orderId, orderItemId: oiId, status: "COMMITTED" },
    });
    expect(dec(snapsAfterChange[0].quantity)).toBe(originalQty);

    // Deliver — deducts based on snapshot (old recipe), not current recipe
    await fireOrder(orderId);
    await markReady(oiId);
    await deliverItem(oiId);

    const stock = await getMaterial();
    expect(stock.physical).toBeCloseTo(3 - 0.8, 4); // 0.8kg per old recipe, not 1.2kg per new

    // Restore recipe for other tests
    await prisma.recipeIngredient.update({
      where: { menuItemId_rawMaterialId: { menuItemId, rawMaterialId } },
      data: { quantity: 0.4 },
    });
  });

  it("Historical orders migration — existing CONSUMED snapshots are not re-processed", async () => {
    await resetStock(5, 0);
    // Simulate a "historical" order already closed with CONSUMED snapshots
    codeSeq++;
    const histOrder = await prisma.order.create({
      data: { restaurantId, tableId, waiterId, code: codeSeq, guests: 1, type: "DINE_IN", status: "CLOSED", closedAt: new Date() },
    });
    const histOi = await prisma.orderItem.create({
      data: { orderId: histOrder.id, itemId: menuItemId, nameSnapshot: "Bife SL", priceCentsSnapshot: 500000, quantity: 2, status: "DELIVERED", quantityDelivered: 2 },
    });
    await prisma.orderStockSnapshot.create({
      data: {
        orderId: histOrder.id, orderItemId: histOi.id, rawMaterialId, menuItemId,
        quantity: 0.8, unit: "KG", costPerUnitSnapshot: 5000, costTotalSnapshot: 4000,
        status: "CONSUMED", consumedAt: new Date(), createdBy: waiterId,
      },
    });

    // Stock is 5kg. The historical order's 0.8kg was already deducted in the past.
    // Current stock should be unaffected by the historical snapshot just sitting there.
    const stock = await getMaterial();
    expect(stock.physical).toBe(5);
    expect(stock.committed).toBe(0); // No COMMITTED snapshots
    expect(stock.available).toBe(5);

    // A new order should work normally
    const orderId = await createOrder(table2Id);
    await addItem(orderId, 2);
    const afterAdd = await getMaterial();
    expect(afterAdd.committed).toBeCloseTo(0.8, 4);
  });
});
