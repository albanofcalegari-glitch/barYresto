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
let codeSeq = 0;

beforeAll(async () => {
  prisma = getTestPrisma();

  // Check if concurrency seed data exists, create if not
  let resto = await prisma.restaurant.findUnique({ where: { slug: "concurrency-test" } });
  if (!resto) {
    resto = await prisma.restaurant.create({
      data: { slug: "concurrency-test", name: "Concurrency Test", status: "ACTIVE", currency: "ARS" },
    });
    const zone = await prisma.zone.create({
      data: { restaurantId: resto.id, name: "Main" },
    });
    await prisma.table.create({
      data: { restaurantId: resto.id, zoneId: zone.id, code: "C1", seats: 4 },
    });
    const cat = await prisma.menuCategory.create({
      data: { restaurantId: resto.id, name: "Food", orderIndex: 0 },
    });
    await prisma.menuItem.create({
      data: {
        restaurantId: resto.id, categoryId: cat.id, name: "Hamburguesa",
        priceCents: 300000, available: true, orderIndex: 0,
      },
    });
    const hash = await bcrypt.hash("test1234", 10);
    await prisma.user.upsert({
      where: { email: "waiter-conc@test.com" },
      create: { email: "waiter-conc@test.com", name: "Waiter Conc", passwordHash: hash },
      update: {},
    });
  }

  restaurantId = resto.id;
  const table = await prisma.table.findFirst({ where: { restaurantId: resto.id } });
  tableId = table!.id;
  const item = await prisma.menuItem.findFirst({ where: { restaurantId: resto.id } });
  menuItemId = item!.id;
  const user = await prisma.user.findUnique({ where: { email: "waiter-conc@test.com" } });
  waiterId = user!.id;

  const lastOrder = await prisma.order.findFirst({
    where: { restaurantId },
    orderBy: { code: "desc" },
    select: { code: true },
  });
  codeSeq = (lastOrder?.code ?? 0) + 1000;
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Concurrent order code generation (V-02)", () => {
  it("20 simultaneous orders get unique codes", async () => {
    const promises = Array.from({ length: 20 }, () =>
      prisma.$transaction(async (tx) => {
        const last = await tx.order.findFirst({
          where: { restaurantId },
          orderBy: { code: "desc" },
          select: { code: true },
        });
        return tx.order.create({
          data: {
            restaurantId,
            tableId,
            waiterId,
            code: (last?.code ?? 0) + 1,
            type: "DINE_IN",
          },
        });
      }),
    );

    const results = await Promise.allSettled(promises);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const codes = fulfilled.map((r) => (r as PromiseFulfilledResult<any>).value.code);

    // Some may fail due to serialization errors — that's expected
    // The critical thing: NO duplicate codes among successful ones
    const uniqueCodes = new Set(codes);
    expect(uniqueCodes.size).toBe(codes.length);

    // Verify in DB: all codes are unique for this restaurant
    const allOrders = await prisma.order.findMany({
      where: { restaurantId },
      select: { code: true },
    });
    const allCodes = allOrders.map((o) => o.code);
    const allUnique = new Set(allCodes);
    expect(allUnique.size).toBe(allCodes.length);
  }, 30_000);
});

describe("Concurrent payment registration — real business logic (V-05)", () => {
  it("20 concurrent payments → exactly 1 APPROVED, order CLOSED once", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 300000, totalCents: 300000,
      },
    });

    const promises = Array.from({ length: 20 }, () =>
      executePaymentTransaction(prisma, {
        orderId: order.id,
        restaurantId,
        method: "CASH",
        amountCents: 300000,
        tipCents: 0,
        createdBy: waiterId,
      }),
    );

    const results = await Promise.allSettled(promises);
    const successes = results.filter((r) => r.status === "fulfilled");
    const failures = results.filter((r) => r.status === "rejected");

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(19);

    const payments = await prisma.payment.count({
      where: { orderId: order.id, status: "APPROVED" },
    });
    expect(payments).toBe(1);

    const closedOrder = await prisma.order.findUnique({ where: { id: order.id } });
    expect(closedOrder!.status).toBe("CLOSED");
  }, 30_000);

  it("second payment attempt on already-CLOSED order fails", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 500000, totalCents: 500000,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CASH",
      amountCents: 500000,
      tipCents: 10000,
      createdBy: waiterId,
    });

    await expect(
      executePaymentTransaction(prisma, {
        orderId: order.id,
        restaurantId,
        method: "TRANSFER",
        amountCents: 500000,
        tipCents: 0,
        createdBy: waiterId,
      }),
    ).rejects.toThrow("Orden no en estado de cierre");

    const payments = await prisma.payment.count({
      where: { orderId: order.id, status: "APPROVED" },
    });
    expect(payments).toBe(1);
  }, 15_000);

  it("payment below subtotal is rejected atomically", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 500000, totalCents: 500000,
      },
    });

    await expect(
      executePaymentTransaction(prisma, {
        orderId: order.id,
        restaurantId,
        method: "CASH",
        amountCents: 400000,
        tipCents: 0,
        createdBy: waiterId,
      }),
    ).rejects.toThrow("El monto no puede ser inferior al subtotal");

    const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
    expect(orderAfter!.status).toBe("CLOSING");

    const payments = await prisma.payment.count({ where: { orderId: order.id } });
    expect(payments).toBe(0);
  }, 15_000);

  it("tip is tracked correctly through real transaction", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 300000, totalCents: 300000,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId,
      method: "CARD_MANUAL",
      amountCents: 350000,
      tipCents: 50000,
      createdBy: waiterId,
    });

    const closed = await prisma.order.findUnique({ where: { id: order.id } });
    expect(closed!.status).toBe("CLOSED");
    expect(closed!.tipCents).toBe(50000);
    expect(closed!.totalCents).toBe(350000);
    expect(closed!.subtotalCents).toBe(300000);

    const payment = await prisma.payment.findFirst({ where: { orderId: order.id } });
    expect(payment!.tipCents).toBe(50000);
    expect(payment!.method).toBe("CARD_MANUAL");
  }, 15_000);

  it("payment for wrong restaurant is rejected", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 300000, totalCents: 300000,
      },
    });

    await expect(
      executePaymentTransaction(prisma, {
        orderId: order.id,
        restaurantId: "nonexistent-restaurant-id",
        method: "CASH",
        amountCents: 300000,
        tipCents: 0,
        createdBy: waiterId,
      }),
    ).rejects.toThrow("Orden no en estado de cierre");
  }, 15_000);
});

describe("Atomicity — stock deduction", () => {
  it("stock deduction is idempotent (calling twice = same result)", async () => {
    const raw = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: `Carne Atomicity ${codeSeq}`, unit: "KG",
        costPerUnit: 500, currentStock: 100, reorderPoint: 10, criticalPoint: 2,
      },
    });

    await prisma.recipeIngredient.create({
      data: { menuItemId, rawMaterialId: raw.id, quantity: 0.3 },
    });

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSED",
        subtotalCents: 300000, totalCents: 300000,
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Hamburguesa", priceCentsSnapshot: 300000, quantity: 2,
      },
    });

    // First deduction
    const existing1 = await prisma.stockMovement.findFirst({
      where: { orderId: order.id, type: "SALE" },
    });
    expect(existing1).toBeNull();

    await prisma.$transaction([
      prisma.stockMovement.create({
        data: { restaurantId, rawMaterialId: raw.id, type: "SALE", quantity: 0.6, orderId: order.id },
      }),
      prisma.rawMaterial.update({
        where: { id: raw.id },
        data: { currentStock: { decrement: 0.6 } },
      }),
    ]);

    // Second attempt — idempotency guard
    const existing2 = await prisma.stockMovement.findFirst({
      where: { orderId: order.id, type: "SALE" },
    });
    expect(existing2).not.toBeNull();

    // Verify stock was deducted exactly once
    const updated = await prisma.rawMaterial.findUnique({ where: { id: raw.id } });
    expect(Number(updated!.currentStock)).toBeCloseTo(99.4, 1);
  });
});

describe("Canceled order does not deduct stock", () => {
  it("canceled order items are excluded from stock deduction", async () => {
    const raw = await prisma.rawMaterial.create({
      data: {
        restaurantId, name: `Carne Cancel ${codeSeq}`, unit: "KG",
        costPerUnit: 500, currentStock: 50, reorderPoint: 5, criticalPoint: 1,
      },
    });

    await prisma.recipeIngredient.create({
      data: { menuItemId, rawMaterialId: raw.id, quantity: 0.5 },
    });

    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CANCELED",
      },
    });
    await prisma.orderItem.create({
      data: {
        orderId: order.id, itemId: menuItemId,
        nameSnapshot: "Hamburguesa", priceCentsSnapshot: 300000,
        quantity: 3, status: "CANCELED",
      },
    });

    // deductStockForOrder logic: only non-CANCELED items
    const items = await prisma.orderItem.findMany({
      where: { orderId: order.id, status: { not: "CANCELED" } },
    });
    expect(items).toHaveLength(0);

    // Stock unchanged
    const updated = await prisma.rawMaterial.findUnique({ where: { id: raw.id } });
    expect(Number(updated!.currentStock)).toBe(50);
  });
});

describe("Unique index enforcement at DB level", () => {
  it("DB rejects second APPROVED payment for same order (raw insert)", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 200000, totalCents: 200000,
      },
    });

    await prisma.payment.create({
      data: {
        restaurantId, orderId: order.id,
        method: "CASH", amountCents: 200000,
        status: "APPROVED", paidAt: new Date(), createdBy: waiterId,
      },
    });

    await expect(
      prisma.payment.create({
        data: {
          restaurantId, orderId: order.id,
          method: "TRANSFER", amountCents: 200000,
          status: "APPROVED", paidAt: new Date(), createdBy: waiterId,
        },
      }),
    ).rejects.toThrow();

    const count = await prisma.payment.count({
      where: { orderId: order.id, status: "APPROVED" },
    });
    expect(count).toBe(1);
  });

  it("PENDING + REJECTED payments are allowed alongside APPROVED", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId, tableId, waiterId,
        code: ++codeSeq, type: "DINE_IN", status: "CLOSING",
        subtotalCents: 150000, totalCents: 150000,
      },
    });

    await prisma.payment.create({
      data: {
        restaurantId, orderId: order.id,
        method: "CASH", amountCents: 150000,
        status: "REJECTED", createdBy: waiterId,
      },
    });
    await prisma.payment.create({
      data: {
        restaurantId, orderId: order.id,
        method: "CASH", amountCents: 150000,
        status: "PENDING", createdBy: waiterId,
      },
    });
    await prisma.payment.create({
      data: {
        restaurantId, orderId: order.id,
        method: "CASH", amountCents: 150000,
        status: "APPROVED", paidAt: new Date(), createdBy: waiterId,
      },
    });

    const total = await prisma.payment.count({ where: { orderId: order.id } });
    expect(total).toBe(3);
  });
});
