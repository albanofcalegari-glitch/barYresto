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

describe("Payment does NOT deduct stock (new model)", () => {
  it("payment closes order but stock unchanged", async () => {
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
    expect(movements).toHaveLength(0);

    const updatedMat = await prisma.rawMaterial.findUnique({ where: { id: rawMaterialId } });
    expect(Number(updatedMat!.currentStock)).toBeCloseTo(startStock, 4);
  }, 15_000);

  it("failed payment rolls back cleanly, no stock changes", async () => {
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
        amountCents: 450200,
        tipCents: 0,
        createdBy: waiterId,
      }),
    ).rejects.toThrow("El monto excede el saldo pendiente");

    const updatedMat = await prisma.rawMaterial.findUnique({ where: { id: rawMaterialId } });
    expect(Number(updatedMat!.currentStock)).toBeCloseTo(startStock, 4);
  }, 15_000);
});

describe("Stock movement audit trail (new model — movements at serve time)", () => {
  it("committedStock field exists and starts at 0", async () => {
    const mat = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: `Audit Trail ${codeSeq++}`, unit: "G",
        currentStock: 500, costPerUnit: 10, reorderPoint: 50, criticalPoint: 10,
      },
    });
    expect(Number(mat.committedStock)).toBe(0);
  });
});

describe("OrderStockSnapshot (new model — created at commit, not payment)", () => {
  it("SnapshotStatus enum works correctly", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "OPEN",
        subtotalCents: 0, totalCents: 0,
      },
    });
    const snap = await prisma.orderStockSnapshot.create({
      data: {
        orderId: order.id, rawMaterialId: rawMaterialId, menuItemId,
        quantity: 0.3, unit: "KG", costPerUnitSnapshot: 5000, status: "COMMITTED",
        createdBy: waiterId,
      },
    });
    expect(snap.status).toBe("COMMITTED");
    expect(snap.consumedAt).toBeNull();

    const updated = await prisma.orderStockSnapshot.update({
      where: { id: snap.id },
      data: { status: "CONSUMED", consumedAt: new Date() },
    });
    expect(updated.status).toBe("CONSUMED");
    expect(updated.consumedAt).not.toBeNull();
  }, 15_000);
});

describe("Stock movements scoped by restaurantId", () => {
  it("all stock movements carry the correct restaurantId", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "OPEN",
        subtotalCents: 0, totalCents: 0,
      },
    });

    const mov = await prisma.stockMovement.create({
      data: {
        restaurantId, rawMaterialId, type: "ADJUSTMENT",
        quantity: 1, costPerUnitSnapshot: 5000,
        createdBy: waiterId, orderId: order.id,
      },
    });
    expect(mov.restaurantId).toBe(restaurantId);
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
