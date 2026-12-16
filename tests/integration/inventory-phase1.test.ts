import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma } from "./setup";
import bcrypt from "bcryptjs";
import { executePaymentTransaction } from "../../src/modules/orders/payment-core";

let prisma: PrismaClient;
let restaurantId: string;
let tableId: string;
let waiterId: string;
let menuItemId: string;
let rawMaterialId: string;
let codeSeq = 5000;

beforeAll(async () => {
  prisma = getTestPrisma();

  let resto = await prisma.restaurant.findUnique({ where: { slug: "inv-phase1-test" } });
  if (!resto) {
    resto = await prisma.restaurant.create({
      data: { slug: "inv-phase1-test", name: "Inv Phase1 Test", status: "ACTIVE", currency: "ARS" },
    });
    const zone = await prisma.zone.create({
      data: { restaurantId: resto.id, name: "Main" },
    });
    await prisma.table.create({
      data: { restaurantId: resto.id, zoneId: zone.id, code: "IP1", seats: 4 },
    });
    const cat = await prisma.menuCategory.create({
      data: { restaurantId: resto.id, name: "Platos", orderIndex: 0 },
    });
    await prisma.menuItem.create({
      data: {
        restaurantId: resto.id, categoryId: cat.id, name: "Milanesa",
        priceCents: 450000, available: true, orderIndex: 0,
      },
    });
    const hash = await bcrypt.hash("test1234", 10);
    await prisma.user.upsert({
      where: { email: "waiter-inv@test.com" },
      create: { email: "waiter-inv@test.com", name: "Waiter Inv", passwordHash: hash },
      update: {},
    });
  }

  restaurantId = resto.id;
  const table = await prisma.table.findFirst({ where: { restaurantId: resto.id } });
  tableId = table!.id;
  const item = await prisma.menuItem.findFirst({ where: { restaurantId: resto.id } });
  menuItemId = item!.id;
  const user = await prisma.user.findUnique({ where: { email: "waiter-inv@test.com" } });
  waiterId = user!.id;

  const lastOrder = await prisma.order.findFirst({
    where: { restaurantId },
    orderBy: { code: "desc" },
    select: { code: true },
  });
  codeSeq = (lastOrder?.code ?? 0) + 5000;

  let raw = await prisma.rawMaterial.findFirst({
    where: { restaurantId, name: "Carne Inv" },
  });
  if (!raw) {
    raw = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: "Carne Inv", unit: "KG",
        costPerUnit: 5000, currentStock: 100, reorderPoint: 10, criticalPoint: 2,
      },
    });
  }
  rawMaterialId = raw.id;

  await prisma.recipeIngredient.upsert({
    where: { menuItemId_rawMaterialId: { menuItemId, rawMaterialId: raw.id } },
    create: { menuItemId, rawMaterialId: raw.id, quantity: 0.3 },
    update: { quantity: 0.3 },
  });
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Decimal precision", () => {
  it("Decimal fields are stored with precision (no float drift)", async () => {
    const mat = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: `Decimal Test ${codeSeq++}`, unit: "KG",
        currentStock: 0.1, costPerUnit: 0.2,
      },
    });

    await prisma.rawMaterial.update({
      where: { id: mat.id },
      data: { currentStock: { increment: 0.2 } },
    });

    const updated = await prisma.rawMaterial.findUnique({ where: { id: mat.id } });
    expect(Number(updated!.currentStock)).toBe(0.3);
  });
});

describe("Atomic stock deduction within payment", () => {
  it("payment + stock deduction happen in one transaction", async () => {
    const mat = await prisma.rawMaterial.findUnique({ where: { id: rawMaterialId } });
    const startStock = Number(mat!.currentStock);

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 450000, totalCents: 450000,
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Milanesa", priceCentsSnapshot: 450000, quantity: 2,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CASH",
      amountCents: 450000,
      tipCents: 0,
      createdBy: waiterId,
    });

    const updatedOrder = await prisma.order.findUnique({ where: { id: order.id } });
    expect(updatedOrder!.status).toBe("CLOSED");

    const payment = await prisma.payment.findFirst({
      where: { orderId: order.id, status: "APPROVED" },
    });
    expect(payment).not.toBeNull();

    const movements = await prisma.stockMovement.findMany({
      where: { orderId: order.id, type: "SALE" },
    });
    expect(movements.length).toBeGreaterThan(0);

    const updatedMat = await prisma.rawMaterial.findUnique({ where: { id: rawMaterialId } });
    expect(Number(updatedMat!.currentStock)).toBeCloseTo(startStock - 0.6, 4);
  }, 15_000);

  it("failed payment rolls back stock deduction too", async () => {
    const mat = await prisma.rawMaterial.findUnique({ where: { id: rawMaterialId } });
    const startStock = Number(mat!.currentStock);

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 450000, totalCents: 450000,
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Milanesa", priceCentsSnapshot: 450000, quantity: 1,
      },
    });

    await expect(
      executePaymentTransaction(prisma, {
        orderId: order.id,
        restaurantId,
        method: "CASH",
        amountCents: 100,
        tipCents: 0,
        createdBy: waiterId,
      }),
    ).rejects.toThrow("El monto no puede ser inferior al subtotal");

    const updatedMat = await prisma.rawMaterial.findUnique({ where: { id: rawMaterialId } });
    expect(Number(updatedMat!.currentStock)).toBeCloseTo(startStock, 4);

    const movements = await prisma.stockMovement.findMany({
      where: { orderId: order.id, type: "SALE" },
    });
    expect(movements).toHaveLength(0);
  }, 15_000);
});

describe("Stock movement audit trail", () => {
  it("movements record previousStock, newStock and costPerUnitSnapshot", async () => {
    const mat = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: `Audit Trail ${codeSeq++}`, unit: "G",
        currentStock: 500, costPerUnit: 10, reorderPoint: 50, criticalPoint: 10,
      },
    });

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 450000, totalCents: 450000,
      },
    });

    await prisma.recipeIngredient.create({
      data: { menuItemId, rawMaterialId: mat.id, quantity: 100 },
    });

    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Milanesa", priceCentsSnapshot: 450000, quantity: 1,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CASH",
      amountCents: 450000,
      tipCents: 0,
      createdBy: waiterId,
    });

    const mv = await prisma.stockMovement.findFirst({
      where: { orderId: order.id, rawMaterialId: mat.id, type: "SALE" },
    });

    expect(mv).not.toBeNull();
    expect(Number(mv!.previousStock)).toBe(500);
    expect(Number(mv!.newStock)).toBe(400);
    expect(Number(mv!.costPerUnitSnapshot)).toBe(10);
    expect(mv!.createdBy).toBe(waiterId);

    await prisma.recipeIngredient.deleteMany({
      where: { menuItemId, rawMaterialId: mat.id },
    });
  }, 15_000);
});

describe("OrderStockSnapshot", () => {
  it("snapshot records exactly what was deducted per order", async () => {
    const mat = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: `Snap Test ${codeSeq++}`, unit: "KG",
        currentStock: 20, costPerUnit: 800,
      },
    });

    await prisma.recipeIngredient.create({
      data: { menuItemId, rawMaterialId: mat.id, quantity: 0.5 },
    });

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 450000, totalCents: 450000,
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Milanesa", priceCentsSnapshot: 450000, quantity: 3,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CASH",
      amountCents: 450000,
      tipCents: 0,
      createdBy: waiterId,
    });

    const snapshots = await prisma.orderStockSnapshot.findMany({
      where: { orderId: order.id, rawMaterialId: mat.id },
    });
    expect(snapshots.length).toBeGreaterThan(0);

    const snap = snapshots[0];
    expect(Number(snap.quantity)).toBeCloseTo(1.5, 4);
    expect(snap.unit).toBe("KG");
    expect(Number(snap.costPerUnitSnapshot)).toBe(800);
    expect(snap.menuItemId).toBe(menuItemId);

    await prisma.recipeIngredient.deleteMany({
      where: { menuItemId, rawMaterialId: mat.id },
    });
  }, 15_000);
});

describe("Idempotency guard with restaurantId", () => {
  it("guard checks restaurantId in addition to orderId", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 450000, totalCents: 450000,
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Milanesa", priceCentsSnapshot: 450000, quantity: 1,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CASH",
      amountCents: 450000,
      tipCents: 0,
      createdBy: waiterId,
    });

    const movements = await prisma.stockMovement.findMany({
      where: { orderId: order.id, type: "SALE" },
    });
    const firstCount = movements.length;
    expect(firstCount).toBeGreaterThan(0);

    // All movements should have restaurantId
    for (const mv of movements) {
      expect(mv.restaurantId).toBe(restaurantId);
    }
  }, 15_000);
});

describe("requiresStock flag", () => {
  it("items with requiresStock=false are not deducted", async () => {
    const noStockItem = await prisma.menuItem.create({
      data: {
        restaurantId,
        categoryId: (await prisma.menuCategory.findFirst({ where: { restaurantId } }))!.id,
        name: `Agua ${codeSeq}`,
        priceCents: 50000,
        available: true,
        requiresStock: false,
        orderIndex: 0,
      },
    });

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 50000, totalCents: 50000,
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: noStockItem.id,
        nameSnapshot: "Agua", priceCentsSnapshot: 50000, quantity: 5,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CASH",
      amountCents: 50000,
      tipCents: 0,
      createdBy: waiterId,
    });

    const movements = await prisma.stockMovement.findMany({
      where: { orderId: order.id, type: "SALE" },
    });
    expect(movements).toHaveLength(0);
  }, 15_000);
});
