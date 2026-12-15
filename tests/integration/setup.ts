import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const TEST_DB_URL =
  "postgresql://testuser:testpass@127.0.0.1:5499/baryresto_test?schema=public";

export function getTestPrisma() {
  return new PrismaClient({ datasourceUrl: TEST_DB_URL });
}

export async function seedTwoRestaurants(prisma: PrismaClient) {
  const passwordHash = await bcrypt.hash("test1234", 10);

  // Global roles (templates)
  const ownerTemplate = await prisma.role.create({
    data: { code: "OWNER", name: "Propietario", restaurantId: null },
  });
  const waiterTemplate = await prisma.role.create({
    data: { code: "WAITER", name: "Mozo", restaurantId: null },
  });

  // Permissions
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
    const p = await prisma.permission.create({ data: { code, label: code } });
    permissions.push(p);
  }

  // ── Restaurant A ──
  const restoA = await prisma.restaurant.create({
    data: { slug: "resto-a", name: "Restaurante A", status: "ACTIVE", currency: "ARS" },
  });
  const roleOwnerA = await prisma.role.create({
    data: { code: "OWNER", name: "Propietario", restaurantId: restoA.id },
  });
  for (const p of permissions) {
    await prisma.rolePermission.create({ data: { roleId: roleOwnerA.id, permissionId: p.id } });
  }
  const roleWaiterA = await prisma.role.create({
    data: { code: "WAITER", name: "Mozo", restaurantId: restoA.id },
  });
  const waiterPerms = permissions.filter((p) =>
    ["order.create", "order.edit", "order.fire"].includes(p.code),
  );
  for (const p of waiterPerms) {
    await prisma.rolePermission.create({ data: { roleId: roleWaiterA.id, permissionId: p.id } });
  }

  const userOwnerA = await prisma.user.create({
    data: { email: "owner-a@test.com", name: "Owner A", passwordHash },
  });
  await prisma.userRestaurant.create({
    data: { userId: userOwnerA.id, restaurantId: restoA.id, roleId: roleOwnerA.id },
  });

  const zoneA = await prisma.zone.create({
    data: { restaurantId: restoA.id, name: "Salón A" },
  });
  const tableA1 = await prisma.table.create({
    data: { restaurantId: restoA.id, zoneId: zoneA.id, code: "A1", seats: 4 },
  });
  const tableA2 = await prisma.table.create({
    data: { restaurantId: restoA.id, zoneId: zoneA.id, code: "A2", seats: 2 },
  });

  const catA = await prisma.menuCategory.create({
    data: { restaurantId: restoA.id, name: "Platos A", orderIndex: 0 },
  });
  const itemA = await prisma.menuItem.create({
    data: {
      restaurantId: restoA.id, categoryId: catA.id, name: "Milanesa",
      priceCents: 500000, available: true, orderIndex: 0,
    },
  });

  const supplierA = await prisma.supplier.create({
    data: { restaurantId: restoA.id, name: "Proveedor A" },
  });

  // ── Restaurant B ──
  const restoB = await prisma.restaurant.create({
    data: { slug: "resto-b", name: "Restaurante B", status: "ACTIVE", currency: "ARS" },
  });
  const roleOwnerB = await prisma.role.create({
    data: { code: "OWNER", name: "Propietario", restaurantId: restoB.id },
  });
  for (const p of permissions) {
    await prisma.rolePermission.create({ data: { roleId: roleOwnerB.id, permissionId: p.id } });
  }

  const userOwnerB = await prisma.user.create({
    data: { email: "owner-b@test.com", name: "Owner B", passwordHash },
  });
  await prisma.userRestaurant.create({
    data: { userId: userOwnerB.id, restaurantId: restoB.id, roleId: roleOwnerB.id },
  });

  const zoneB = await prisma.zone.create({
    data: { restaurantId: restoB.id, name: "Salón B" },
  });
  const tableB1 = await prisma.table.create({
    data: { restaurantId: restoB.id, zoneId: zoneB.id, code: "B1", seats: 6 },
  });

  const catB = await prisma.menuCategory.create({
    data: { restaurantId: restoB.id, name: "Platos B", orderIndex: 0 },
  });
  const itemB = await prisma.menuItem.create({
    data: {
      restaurantId: restoB.id, categoryId: catB.id, name: "Pizza",
      priceCents: 400000, available: true, orderIndex: 0,
    },
  });

  const supplierB = await prisma.supplier.create({
    data: { restaurantId: restoB.id, name: "Proveedor B" },
  });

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
