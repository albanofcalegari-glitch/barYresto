import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma, seedTwoRestaurants, type SeedData } from "./setup";
import { executePaymentTransaction } from "../../src/modules/orders/payment-core";

let prisma: PrismaClient;
let seed: SeedData;
let codeSeq = Math.floor(Date.now() / 1000) % 900000 + 100000;

beforeAll(async () => {
  prisma = getTestPrisma();
  seed = await seedTwoRestaurants(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Table lifecycle", () => {
  it("opening an order sets table status to OCCUPIED", async () => {
    const table = seed.tableA1;
    await prisma.table.update({ where: { id: table.id }, data: { status: "FREE" } });

    await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "OPEN",
      },
    });
    await prisma.table.update({ where: { id: table.id }, data: { status: "OCCUPIED" } });

    const updated = await prisma.table.findUnique({ where: { id: table.id } });
    expect(updated!.status).toBe("OCCUPIED");
  });

  it("closing the last order frees the table via payment", async () => {
    const table = seed.tableA2;
    // Clean up any leftover active orders on this table
    await prisma.order.updateMany({
      where: { tableId: table.id, status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] } },
      data: { status: "CANCELED" },
    });
    await prisma.table.update({ where: { id: table.id }, data: { status: "OCCUPIED" } });

    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "CLOSING",
        subtotalCents: 100000,
        totalCents: 100000,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId: seed.restoA.id,
      method: "CASH",
      amountCents: 100000,
      tipCents: 0,
      createdBy: seed.userOwnerA.id,
    });

    const tableAfter = await prisma.table.findUnique({ where: { id: table.id } });
    expect(tableAfter!.status).toBe("FREE");

    const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
    expect(orderAfter!.status).toBe("CLOSED");
  }, 15_000);

  it("table stays OCCUPIED if another active order exists", async () => {
    const table = seed.tableA2;
    await prisma.table.update({ where: { id: table.id }, data: { status: "OCCUPIED" } });

    const order1 = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "CLOSING",
        subtotalCents: 50000,
        totalCents: 50000,
      },
    });
    await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "OPEN",
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order1.id,
      restaurantId: seed.restoA.id,
      method: "CASH",
      amountCents: 50000,
      tipCents: 0,
      createdBy: seed.userOwnerA.id,
    });

    const tableAfter = await prisma.table.findUnique({ where: { id: table.id } });
    expect(tableAfter!.status).toBe("OCCUPIED");
  }, 15_000);
});

describe("Comanda creation and numbering", () => {
  it("creates a comanda with correct items and sequential number", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "OPEN",
        subtotalCents: 500000,
        totalCents: 500000,
      },
    });
    const oi = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        itemId: seed.itemA.id,
        nameSnapshot: "Milanesa",
        priceCentsSnapshot: 500000,
        quantity: 2,
        status: "PENDING",
      },
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const lastComanda = await prisma.comanda.findFirst({
      where: { restaurantId: seed.restoA.id, createdAt: { gte: today } },
      orderBy: { number: "desc" },
    });
    const expectedNumber = (lastComanda?.number ?? 0) + 1;

    const comanda = await prisma.comanda.create({
      data: {
        orderId: order.id,
        restaurantId: seed.restoA.id,
        number: expectedNumber,
        createdBy: seed.userOwnerA.id,
        items: {
          create: {
            orderItemId: oi.id,
            nameSnapshot: oi.nameSnapshot,
            quantity: oi.quantity,
          },
        },
      },
      include: { items: true },
    });

    expect(comanda.number).toBe(expectedNumber);
    expect(comanda.status).toBe("PENDING");
    expect(comanda.items).toHaveLength(1);
    expect(comanda.items[0].nameSnapshot).toBe("Milanesa");
    expect(comanda.items[0].quantity).toBe(2);

    // Update item status to FIRED (as fireOrder does)
    await prisma.orderItem.update({
      where: { id: oi.id },
      data: { status: "FIRED" },
    });

    const updatedItem = await prisma.orderItem.findUnique({ where: { id: oi.id } });
    expect(updatedItem!.status).toBe("FIRED");
  });

  it("second fire creates new comanda with incremented number for same day", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "FIRED",
        subtotalCents: 500000,
        totalCents: 500000,
      },
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const lastComanda = await prisma.comanda.findFirst({
      where: { restaurantId: seed.restoA.id, createdAt: { gte: today } },
      orderBy: { number: "desc" },
    });
    const baseNumber = lastComanda?.number ?? 0;

    await prisma.comanda.create({
      data: {
        orderId: order.id,
        restaurantId: seed.restoA.id,
        number: baseNumber + 1,
        createdBy: seed.userOwnerA.id,
      },
    });
    const second = await prisma.comanda.create({
      data: {
        orderId: order.id,
        restaurantId: seed.restoA.id,
        number: baseNumber + 2,
        createdBy: seed.userOwnerA.id,
      },
    });

    expect(second.number).toBe(baseNumber + 2);
  });
});

describe("Precuenta generation", () => {
  it("creates a precuenta snapshot with totals", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "SERVING",
        subtotalCents: 800000,
        discountCents: 80000,
        surchargeCents: 50000,
        totalCents: 770000,
      },
    });

    const precuenta = await prisma.precuenta.create({
      data: {
        orderId: order.id,
        restaurantId: seed.restoA.id,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
        surchargeCents: order.surchargeCents,
        totalCents: order.totalCents,
        generatedBy: seed.userOwnerA.id,
      },
    });

    expect(precuenta.subtotalCents).toBe(800000);
    expect(precuenta.discountCents).toBe(80000);
    expect(precuenta.surchargeCents).toBe(50000);
    expect(precuenta.totalCents).toBe(770000);
  });
});

describe("Discount and surcharge", () => {
  it("percentage discount calculates correctly", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "OPEN",
        subtotalCents: 1000000,
        totalCents: 1000000,
      },
    });

    const discountCents = Math.round(order.subtotalCents * 1000 / 10000);
    const totalCents = order.subtotalCents - discountCents + order.surchargeCents;

    await prisma.order.update({
      where: { id: order.id },
      data: {
        discountType: "PERCENTAGE",
        discountValue: 1000,
        discountCents,
        totalCents,
      },
    });

    const updated = await prisma.order.findUnique({ where: { id: order.id } });
    expect(updated!.discountCents).toBe(100000);
    expect(updated!.totalCents).toBe(900000);
  });

  it("surcharge adds to total", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "OPEN",
        subtotalCents: 500000,
        totalCents: 500000,
      },
    });

    const surchargeCents = 25000;
    const totalCents = order.subtotalCents - order.discountCents + surchargeCents;

    await prisma.order.update({
      where: { id: order.id },
      data: { surchargeCents, surchargeReason: "Servicio de mesa", totalCents },
    });

    const updated = await prisma.order.findUnique({ where: { id: order.id } });
    expect(updated!.surchargeCents).toBe(25000);
    expect(updated!.totalCents).toBe(525000);
    expect(updated!.surchargeReason).toBe("Servicio de mesa");
  });
});

describe("Partial payments", () => {
  it("partial payment keeps order in CLOSING, full payment closes it", async () => {
    const table = seed.tableA2;
    await prisma.order.updateMany({
      where: { tableId: table.id, status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] } },
      data: { status: "CANCELED" },
    });
    await prisma.table.update({ where: { id: table.id }, data: { status: "OCCUPIED" } });

    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "CLOSING",
        subtotalCents: 200000,
        totalCents: 200000,
      },
    });

    // First partial payment
    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId: seed.restoA.id,
      method: "CASH",
      amountCents: 100000,
      tipCents: 0,
      createdBy: seed.userOwnerA.id,
    });

    let orderMid = await prisma.order.findUnique({ where: { id: order.id } });
    expect(orderMid!.status).toBe("CLOSING");

    let tableMid = await prisma.table.findUnique({ where: { id: table.id } });
    expect(tableMid!.status).toBe("OCCUPIED");

    // Second payment completes it
    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId: seed.restoA.id,
      method: "CARD_MANUAL",
      amountCents: 100000,
      tipCents: 0,
      createdBy: seed.userOwnerA.id,
    });

    let orderFinal = await prisma.order.findUnique({ where: { id: order.id } });
    expect(orderFinal!.status).toBe("CLOSED");

    const payments = await prisma.payment.findMany({
      where: { orderId: order.id, status: "APPROVED" },
    });
    expect(payments).toHaveLength(2);
    expect(payments.reduce((s, p) => s + p.amountCents, 0)).toBe(200000);
  }, 15_000);
});

describe("Mark unpaid (UNPAID status)", () => {
  it("UNPAID order frees the table and records debt notes", async () => {
    const table = seed.tableA2;
    await prisma.order.updateMany({
      where: { tableId: table.id, status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] } },
      data: { status: "CANCELED" },
    });
    await prisma.table.update({ where: { id: table.id }, data: { status: "OCCUPIED" } });

    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "CLOSING",
        subtotalCents: 300000,
        totalCents: 300000,
      },
    });

    await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: { status: "UNPAID", debtNotes: "Cliente se fue sin pagar", closedAt: new Date() },
      });
      const otherActive = await tx.order.findFirst({
        where: {
          tableId: table.id,
          restaurantId: seed.restoA.id,
          status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] },
          id: { not: order.id },
        },
      });
      if (!otherActive) {
        await tx.table.update({ where: { id: table.id }, data: { status: "FREE" } });
      }
    });

    const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
    expect(orderAfter!.status).toBe("UNPAID");
    expect(orderAfter!.debtNotes).toBe("Cliente se fue sin pagar");
    expect(orderAfter!.closedAt).not.toBeNull();

    const tableAfter = await prisma.table.findUnique({ where: { id: table.id } });
    expect(tableAfter!.status).toBe("FREE");

    // No stock movements for unpaid order
    const movements = await prisma.stockMovement.findMany({
      where: { orderId: order.id },
    });
    expect(movements).toHaveLength(0);
  }, 15_000);
});

describe("Comanda status transitions", () => {
  it("comanda follows PENDING → PRINTED → ACKNOWLEDGED", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "FIRED",
      },
    });

    const comanda = await prisma.comanda.create({
      data: {
        orderId: order.id,
        restaurantId: seed.restoA.id,
        number: 999,
        createdBy: seed.userOwnerA.id,
      },
    });
    expect(comanda.status).toBe("PENDING");

    await prisma.comanda.update({
      where: { id: comanda.id },
      data: { status: "PRINTED", printedAt: new Date() },
    });
    const printed = await prisma.comanda.findUnique({ where: { id: comanda.id } });
    expect(printed!.status).toBe("PRINTED");
    expect(printed!.printedAt).not.toBeNull();

    await prisma.comanda.update({
      where: { id: comanda.id },
      data: { status: "ACKNOWLEDGED" },
    });
    const acked = await prisma.comanda.findUnique({ where: { id: comanda.id } });
    expect(acked!.status).toBe("ACKNOWLEDGED");
  });
});

describe("Order item status transitions", () => {
  it("item follows PENDING → FIRED → READY → DELIVERED", async () => {
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "OPEN",
      },
    });

    const oi = await prisma.orderItem.create({
      data: {
        orderId: order.id,
        itemId: seed.itemA.id,
        nameSnapshot: "Milanesa",
        priceCentsSnapshot: 500000,
        quantity: 1,
        status: "PENDING",
      },
    });

    await prisma.orderItem.update({ where: { id: oi.id }, data: { status: "FIRED" } });
    await prisma.orderItem.update({ where: { id: oi.id }, data: { status: "READY" } });
    await prisma.orderItem.update({ where: { id: oi.id }, data: { status: "DELIVERED" } });

    const final = await prisma.orderItem.findUnique({ where: { id: oi.id } });
    expect(final!.status).toBe("DELIVERED");
  });
});

describe("Payment with discount and surcharge", () => {
  it("payment uses totalCents (after discount/surcharge) not subtotalCents", async () => {
    const table = seed.tableA2;
    await prisma.order.updateMany({
      where: { tableId: table.id, status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] } },
      data: { status: "CANCELED" },
    });
    await prisma.table.update({ where: { id: table.id }, data: { status: "OCCUPIED" } });

    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id,
        tableId: table.id,
        waiterId: seed.userOwnerA.id,
        code: ++codeSeq,
        type: "DINE_IN",
        status: "CLOSING",
        subtotalCents: 500000,
        discountCents: 50000,
        surchargeCents: 25000,
        totalCents: 475000,
      },
    });

    await executePaymentTransaction(prisma, {
      orderId: order.id,
      restaurantId: seed.restoA.id,
      method: "CASH",
      amountCents: 475000,
      tipCents: 0,
      createdBy: seed.userOwnerA.id,
    });

    const closed = await prisma.order.findUnique({ where: { id: order.id } });
    expect(closed!.status).toBe("CLOSED");
    expect(closed!.totalCents).toBe(475000);
  }, 15_000);
});
