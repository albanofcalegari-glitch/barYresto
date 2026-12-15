import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const TEST_DB_URL =
  "postgresql://testuser:testpass@127.0.0.1:5499/baryresto_test?schema=public";

export function getTestPrisma() {
  return new PrismaClient({ datasourceUrl: TEST_DB_URL });
}

export async function seedTwoRestaurants(prisma: PrismaClient) {
  const passwordHash = await bcrypt.hash("test1234", 10);

  let ownerTemplate = await prisma.role.findFirst({
    where: { code: "OWNER", restaurantId: null },
  });
  if (!ownerTemplate) {
    ownerTemplate = await prisma.role.create({
      data: { code: "OWNER", name: "Propietario", restaurantId: null },
    });
  }
  let waiterTemplate = await prisma.role.findFirst({
    where: { code: "WAITER", restaurantId: null },
  });
  if (!waiterTemplate) {
    waiterTemplate = await prisma.role.create({
      data: { code: "WAITER", name: "Mozo", restaurantId: null },
    });
  }

  const permCodes = [
    "order.create", "order.edit", "order.fire", "order.close",
    "order.cancel", "payment.create", "reservation.create",
    "reservation.edit", "reservation.cancel", "reservation.checkin",
    "menu.edit", "menu.availability", "inventory.edit", "inventory.stock",
    "user.invite", "user.edit", "user.revoke", "report.view",
    "config.edit", "cms.edit",
  ];
  const permissions = [];
  for (const code of permCodes) {
    const p = await prisma.permission.upsert({
      where: { code },
      create: { code, label: code },
      update: {},
    });
    permissions.push(p);
  }

  // ── Restaurant A ──
  let restoA = await prisma.restaurant.findUnique({ where: { slug: "resto-a" } });
  if (!restoA) {
    restoA = await prisma.restaurant.create({
      data: { slug: "resto-a", name: "Restaurante A", status: "ACTIVE", currency: "ARS" },
    });
  }

  let roleOwnerA = await prisma.role.findFirst({
    where: { code: "OWNER", restaurantId: restoA.id },
  });
  if (!roleOwnerA) {
    roleOwnerA = await prisma.role.create({
      data: { code: "OWNER", name: "Propietario", restaurantId: restoA.id },
    });
    for (const p of permissions) {
      await prisma.rolePermission.create({
        data: { roleId: roleOwnerA.id, permissionId: p.id },
      }).catch(() => {});
    }
  }

  let roleWaiterA = await prisma.role.findFirst({
    where: { code: "WAITER", restaurantId: restoA.id },
  });
  if (!roleWaiterA) {
    roleWaiterA = await prisma.role.create({
      data: { code: "WAITER", name: "Mozo", restaurantId: restoA.id },
    });
    const waiterPerms = permissions.filter((p) =>
      ["order.create", "order.edit", "order.fire"].includes(p.code),
    );
    for (const p of waiterPerms) {
      await prisma.rolePermission.create({
        data: { roleId: roleWaiterA.id, permissionId: p.id },
      }).catch(() => {});
    }
  }

  const userOwnerA = await prisma.user.upsert({
    where: { email: "owner-a@test.com" },
    create: { email: "owner-a@test.com", name: "Owner A", passwordHash },
    update: {},
  });
  await prisma.userRestaurant.upsert({
    where: { userId_restaurantId: { userId: userOwnerA.id, restaurantId: restoA.id } },
    create: { userId: userOwnerA.id, restaurantId: restoA.id, roleId: roleOwnerA.id },
    update: {},
  });

  let zoneA = await prisma.zone.findFirst({
    where: { restaurantId: restoA.id, name: "Salón A" },
  });
  if (!zoneA) {
    zoneA = await prisma.zone.create({
      data: { restaurantId: restoA.id, name: "Salón A" },
    });
  }

  let tableA1 = await prisma.table.findFirst({
    where: { restaurantId: restoA.id, code: "A1" },
  });
  if (!tableA1) {
    tableA1 = await prisma.table.create({
      data: { restaurantId: restoA.id, zoneId: zoneA.id, code: "A1", seats: 4 },
    });
  }
  let tableA2 = await prisma.table.findFirst({
    where: { restaurantId: restoA.id, code: "A2" },
  });
  if (!tableA2) {
    tableA2 = await prisma.table.create({
      data: { restaurantId: restoA.id, zoneId: zoneA.id, code: "A2", seats: 2 },
    });
  }

  let catA = await prisma.menuCategory.findFirst({
    where: { restaurantId: restoA.id, name: "Platos A" },
  });
  if (!catA) {
    catA = await prisma.menuCategory.create({
      data: { restaurantId: restoA.id, name: "Platos A", orderIndex: 0 },
    });
  }
  let itemA = await prisma.menuItem.findFirst({
    where: { restaurantId: restoA.id, name: "Milanesa" },
  });
  if (!itemA) {
    itemA = await prisma.menuItem.create({
      data: {
        restaurantId: restoA.id, categoryId: catA.id, name: "Milanesa",
        priceCents: 500000, available: true, orderIndex: 0,
      },
    });
  }

  let supplierA = await prisma.supplier.findFirst({
    where: { restaurantId: restoA.id, name: "Proveedor A" },
  });
  if (!supplierA) {
    supplierA = await prisma.supplier.create({
      data: { restaurantId: restoA.id, name: "Proveedor A" },
    });
  }

  // ── Restaurant B ──
  let restoB = await prisma.restaurant.findUnique({ where: { slug: "resto-b" } });
  if (!restoB) {
    restoB = await prisma.restaurant.create({
      data: { slug: "resto-b", name: "Restaurante B", status: "ACTIVE", currency: "ARS" },
    });
  }

  let roleOwnerB = await prisma.role.findFirst({
    where: { code: "OWNER", restaurantId: restoB.id },
  });
  if (!roleOwnerB) {
    roleOwnerB = await prisma.role.create({
      data: { code: "OWNER", name: "Propietario", restaurantId: restoB.id },
    });
    for (const p of permissions) {
      await prisma.rolePermission.create({
        data: { roleId: roleOwnerB.id, permissionId: p.id },
      }).catch(() => {});
    }
  }

  const userOwnerB = await prisma.user.upsert({
    where: { email: "owner-b@test.com" },
    create: { email: "owner-b@test.com", name: "Owner B", passwordHash },
    update: {},
  });
  await prisma.userRestaurant.upsert({
    where: { userId_restaurantId: { userId: userOwnerB.id, restaurantId: restoB.id } },
    create: { userId: userOwnerB.id, restaurantId: restoB.id, roleId: roleOwnerB.id },
    update: {},
  });

  let zoneB = await prisma.zone.findFirst({
    where: { restaurantId: restoB.id, name: "Salón B" },
  });
  if (!zoneB) {
    zoneB = await prisma.zone.create({
      data: { restaurantId: restoB.id, name: "Salón B" },
    });
  }

  let tableB1 = await prisma.table.findFirst({
    where: { restaurantId: restoB.id, code: "B1" },
  });
  if (!tableB1) {
    tableB1 = await prisma.table.create({
      data: { restaurantId: restoB.id, zoneId: zoneB.id, code: "B1", seats: 6 },
    });
  }

  let catB = await prisma.menuCategory.findFirst({
    where: { restaurantId: restoB.id, name: "Platos B" },
  });
  if (!catB) {
    catB = await prisma.menuCategory.create({
      data: { restaurantId: restoB.id, name: "Platos B", orderIndex: 0 },
    });
  }
  let itemB = await prisma.menuItem.findFirst({
    where: { restaurantId: restoB.id, name: "Pizza" },
  });
  if (!itemB) {
    itemB = await prisma.menuItem.create({
      data: {
        restaurantId: restoB.id, categoryId: catB.id, name: "Pizza",
        priceCents: 400000, available: true, orderIndex: 0,
      },
    });
  }

  let supplierB = await prisma.supplier.findFirst({
    where: { restaurantId: restoB.id, name: "Proveedor B" },
  });
  if (!supplierB) {
    supplierB = await prisma.supplier.create({
      data: { restaurantId: restoB.id, name: "Proveedor B" },
    });
  }

  return {
    restoA, restoB, userOwnerA, userOwnerB,
    roleOwnerA, roleOwnerB, roleWaiterA,
    tableA1, tableA2, tableB1,
    catA, catB, itemA, itemB,
    supplierA, supplierB, zoneA, zoneB,
    permissions,
  };
}

export type SeedData = Awaited<ReturnType<typeof seedTwoRestaurants>>;
