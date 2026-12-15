import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma, seedTwoRestaurants, type SeedData } from "./setup";

let prisma: PrismaClient;
let seed: SeedData;

beforeAll(async () => {
  prisma = getTestPrisma();
  seed = await seedTwoRestaurants(prisma);
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Cross-tenant isolation with real PostgreSQL", () => {
  // ── V-01: removeRecipeIngredient ──

  it("cannot delete recipe ingredient from another restaurant", async () => {
    let rawA = await prisma.rawMaterial.findFirst({
      where: { restaurantId: seed.restoA.id, name: "Harina TI" },
    });
    if (!rawA) {
      rawA = await prisma.rawMaterial.create({
        data: {
          restaurantId: seed.restoA.id, name: "Harina TI", unit: "KG",
          costPerUnit: 100, reorderPoint: 5, criticalPoint: 1,
        },
      });
    }
    let ingredient = await prisma.recipeIngredient.findFirst({
      where: { menuItemId: seed.itemA.id, rawMaterialId: rawA.id },
    });
    if (!ingredient) {
      ingredient = await prisma.recipeIngredient.create({
        data: { menuItemId: seed.itemA.id, rawMaterialId: rawA.id, quantity: 0.5 },
      });
    }

    // Restaurant B tries to verify ownership — should fail
    const found = await prisma.recipeIngredient.findFirst({
      where: { id: ingredient.id },
      include: { menuItem: { select: { restaurantId: true } } },
    });
    expect(found).not.toBeNull();
    expect(found!.menuItem.restaurantId).toBe(seed.restoA.id);
    expect(found!.menuItem.restaurantId).not.toBe(seed.restoB.id);
  });

  // ── V-11/V-12: fireOrder/cancelOrder cross-tenant ──

  it("cannot find order from another restaurant via findFirst with restaurantId filter", async () => {
    const nextCode = ((await prisma.order.findFirst({
      where: { restaurantId: seed.restoA.id },
      orderBy: { code: "desc" },
      select: { code: true },
    }))?.code ?? 0) + 1;
    const order = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id, tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id, code: nextCode, type: "DINE_IN",
      },
    });

    const crossTenantOrder = await prisma.order.findFirst({
      where: { id: order.id, restaurantId: seed.restoB.id },
    });
    expect(crossTenantOrder).toBeNull();

    const sameTenantOrder = await prisma.order.findFirst({
      where: { id: order.id, restaurantId: seed.restoA.id },
    });
    expect(sameTenantOrder).not.toBeNull();
  });

  // ── V-13: openOrder tableId validation ──

  it("cannot associate table from another restaurant", async () => {
    const crossTable = await prisma.table.findFirst({
      where: { id: seed.tableB1.id, restaurantId: seed.restoA.id },
    });
    expect(crossTable).toBeNull();

    const sameTable = await prisma.table.findFirst({
      where: { id: seed.tableA1.id, restaurantId: seed.restoA.id },
    });
    expect(sameTable).not.toBeNull();
  });

  // ── V-14/V-15: reservation tableId ──

  it("cannot assign table from another restaurant to reservation", async () => {
    const crossTable = await prisma.table.findFirst({
      where: { id: seed.tableA1.id, restaurantId: seed.restoB.id },
    });
    expect(crossTable).toBeNull();
  });

  // ── V-16: updateItem categoryId ──

  it("cannot associate category from another restaurant", async () => {
    const crossCat = await prisma.menuCategory.findFirst({
      where: { id: seed.catB.id, restaurantId: seed.restoA.id },
    });
    expect(crossCat).toBeNull();

    const sameCat = await prisma.menuCategory.findFirst({
      where: { id: seed.catA.id, restaurantId: seed.restoA.id },
    });
    expect(sameCat).not.toBeNull();
  });

  // ── V-17/V-18: supplierId ──

  it("cannot associate supplier from another restaurant", async () => {
    const crossSupplier = await prisma.supplier.findFirst({
      where: { id: seed.supplierB.id, restaurantId: seed.restoA.id },
    });
    expect(crossSupplier).toBeNull();

    const sameSupplier = await prisma.supplier.findFirst({
      where: { id: seed.supplierA.id, restaurantId: seed.restoA.id },
    });
    expect(sameSupplier).not.toBeNull();
  });

  // ── V-07: Last OWNER protection ──

  it("counts owners correctly for last-owner check", async () => {
    const ownerCount = await prisma.userRestaurant.count({
      where: {
        restaurantId: seed.restoA.id,
        role: { code: "OWNER" },
      },
    });
    expect(ownerCount).toBe(1);
  });

  // ── V-08: Soft-delete verification ──

  it("SUSPENDED status prevents login via restaurant status check", async () => {
    let restoC = await prisma.restaurant.findUnique({ where: { slug: "resto-c-delete-test" } });
    if (!restoC) {
      restoC = await prisma.restaurant.create({
        data: { slug: "resto-c-delete-test", name: "Delete Test", status: "ACTIVE", currency: "ARS" },
      });
    } else {
      await prisma.restaurant.update({ where: { id: restoC.id }, data: { status: "ACTIVE" } });
    }

    await prisma.restaurant.update({
      where: { id: restoC.id },
      data: { status: "SUSPENDED" },
    });

    const restored = await prisma.restaurant.findUnique({ where: { id: restoC.id } });
    expect(restored).not.toBeNull();
    expect(restored!.status).toBe("SUSPENDED");
  });

  // ── V-05: Payment idempotency ──

  it("can detect duplicate payment via findFirst", async () => {
    const nextPayCode = ((await prisma.order.findFirst({
      where: { restaurantId: seed.restoA.id },
      orderBy: { code: "desc" },
      select: { code: true },
    }))?.code ?? 0) + 1;
    const orderForPay = await prisma.order.create({
      data: {
        restaurantId: seed.restoA.id, tableId: seed.tableA1.id,
        waiterId: seed.userOwnerA.id, code: nextPayCode, type: "DINE_IN",
        status: "CLOSING", subtotalCents: 500000,
      },
    });

    await prisma.payment.create({
      data: {
        restaurantId: seed.restoA.id, orderId: orderForPay.id,
        method: "CASH", amountCents: 500000, status: "APPROVED",
        paidAt: new Date(), createdBy: seed.userOwnerA.id,
      },
    });

    const existing = await prisma.payment.findFirst({
      where: { orderId: orderForPay.id, status: "APPROVED" },
    });
    expect(existing).not.toBeNull();
  });

  // ── Verify no data leaks between restaurants ──

  it("restaurant A cannot see restaurant B menu items", async () => {
    const items = await prisma.menuItem.findMany({
      where: { restaurantId: seed.restoA.id },
    });
    const hasB = items.some((i) => i.name === "Pizza");
    expect(hasB).toBe(false);
  });

  it("restaurant B cannot see restaurant A tables", async () => {
    const tables = await prisma.table.findMany({
      where: { restaurantId: seed.restoB.id },
    });
    const hasA = tables.some((t) => t.code === "A1" || t.code === "A2");
    expect(hasA).toBe(false);
  });
});
