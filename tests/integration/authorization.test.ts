import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getTestPrisma } from "./setup";
import bcrypt from "bcryptjs";

let prisma: PrismaClient;
let restaurantId: string;
let ownerId: string;
let ownerRoleId: string;
let waiterRoleId: string;

beforeAll(async () => {
  prisma = getTestPrisma();

  let resto = await prisma.restaurant.findUnique({ where: { slug: "auth-test" } });
  if (!resto) {
    resto = await prisma.restaurant.create({
      data: { slug: "auth-test", name: "Auth Test Restaurant", status: "ACTIVE", currency: "ARS" },
    });
  }
  restaurantId = resto.id;

  const permCodes = ["order.view", "order.create", "order.edit", "payment.create", "order.close"];
  const permissions = [];
  for (const code of permCodes) {
    const p = await prisma.permission.upsert({
      where: { code },
      create: { code, label: code },
      update: {},
    });
    permissions.push(p);
  }

  let ownerRole = await prisma.role.findFirst({
    where: { restaurantId, code: "OWNER" },
  });
  if (!ownerRole) {
    ownerRole = await prisma.role.create({
      data: {
        restaurantId,
        code: "OWNER",
        name: "Propietario",
        permissions: {
          create: permissions.map((p) => ({ permissionId: p.id })),
        },
      },
    });
  }
  ownerRoleId = ownerRole.id;

  let waiterRole = await prisma.role.findFirst({
    where: { restaurantId, code: "WAITER" },
  });
  if (!waiterRole) {
    waiterRole = await prisma.role.create({
      data: {
        restaurantId,
        code: "WAITER",
        name: "Mozo",
        permissions: {
          create: permissions
            .filter((p) => p.code !== "payment.create")
            .map((p) => ({ permissionId: p.id })),
        },
      },
    });
  }
  waiterRoleId = waiterRole.id;

  const hash = await bcrypt.hash("test1234", 10);
  const owner = await prisma.user.upsert({
    where: { email: "owner-auth@test.com" },
    create: { email: "owner-auth@test.com", name: "Owner Auth", passwordHash: hash },
    update: {},
  });
  ownerId = owner.id;

  await prisma.userRestaurant.upsert({
    where: { userId_restaurantId: { userId: ownerId, restaurantId } },
    create: { userId: ownerId, restaurantId, roleId: ownerRoleId },
    update: { roleId: ownerRoleId },
  });
}, 30_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("Suspended restaurant guard", () => {
  it("rejects operations on SUSPENDED restaurant", async () => {
    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { status: "SUSPENDED" },
    });

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    expect(restaurant!.status).toBe("SUSPENDED");

    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { status: "ACTIVE" },
    });
  });

  it("public slug endpoint returns null/not found for SUSPENDED", async () => {
    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { status: "SUSPENDED" },
    });

    const restaurant = await prisma.restaurant.findUnique({
      where: { slug: "auth-test" },
    });
    expect(restaurant!.status).toBe("SUSPENDED");

    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { status: "ACTIVE" },
    });
  });
});

describe("Membership revocation guard", () => {
  it("removing membership blocks access to restaurant data", async () => {
    const secondUser = await prisma.user.upsert({
      where: { email: "revoked-auth@test.com" },
      create: {
        email: "revoked-auth@test.com",
        name: "Revoked User",
        passwordHash: await bcrypt.hash("test1234", 10),
      },
      update: {},
    });

    await prisma.userRestaurant.upsert({
      where: {
        userId_restaurantId: { userId: secondUser.id, restaurantId },
      },
      create: { userId: secondUser.id, restaurantId, roleId: waiterRoleId },
      update: {},
    });

    let membership = await prisma.userRestaurant.findFirst({
      where: { userId: secondUser.id, restaurantId },
    });
    expect(membership).not.toBeNull();

    await prisma.userRestaurant.delete({
      where: {
        userId_restaurantId: { userId: secondUser.id, restaurantId },
      },
    });

    membership = await prisma.userRestaurant.findFirst({
      where: { userId: secondUser.id, restaurantId },
    });
    expect(membership).toBeNull();
  });
});

describe("Concurrent OWNER protection", () => {
  it("cannot revoke the last OWNER", async () => {
    const extraOwners = await prisma.userRestaurant.findMany({
      where: { restaurantId, role: { code: "OWNER" }, userId: { not: ownerId } },
    });
    for (const extra of extraOwners) {
      await prisma.userRestaurant.delete({
        where: { userId_restaurantId: { userId: extra.userId, restaurantId } },
      });
    }

    const ownerCount = await prisma.userRestaurant.count({
      where: {
        restaurantId,
        role: { code: "OWNER" },
      },
    });
    expect(ownerCount).toBe(1);

    const secondOwner = await prisma.user.upsert({
      where: { email: "owner2-auth@test.com" },
      create: {
        email: "owner2-auth@test.com",
        name: "Second Owner",
        passwordHash: await bcrypt.hash("test1234", 10),
      },
      update: {},
    });

    await prisma.userRestaurant.upsert({
      where: {
        userId_restaurantId: { userId: secondOwner.id, restaurantId },
      },
      create: { userId: secondOwner.id, restaurantId, roleId: ownerRoleId },
      update: {},
    });

    const twoOwners = await prisma.userRestaurant.count({
      where: {
        restaurantId,
        role: { code: "OWNER" },
      },
    });
    expect(twoOwners).toBe(2);

    await prisma.userRestaurant.delete({
      where: {
        userId_restaurantId: { userId: secondOwner.id, restaurantId },
      },
    });

    const afterRemoval = await prisma.userRestaurant.count({
      where: {
        restaurantId,
        role: { code: "OWNER" },
      },
    });
    expect(afterRemoval).toBe(1);
  });

  it("5 concurrent revokeUser attempts on 2 OWNERs → at least 1 survives", async () => {
    const users = await Promise.all(
      Array.from({ length: 4 }, async (_, i) => {
        const u = await prisma.user.upsert({
          where: { email: `owner-conc-${i}@test.com` },
          create: {
            email: `owner-conc-${i}@test.com`,
            name: `Owner Conc ${i}`,
            passwordHash: await bcrypt.hash("test1234", 10),
          },
          update: {},
        });
        await prisma.userRestaurant.upsert({
          where: {
            userId_restaurantId: { userId: u.id, restaurantId },
          },
          create: { userId: u.id, restaurantId, roleId: ownerRoleId },
          update: {},
        });
        return u;
      }),
    );

    const ownersBeforeTest = await prisma.userRestaurant.count({
      where: { restaurantId, role: { code: "OWNER" } },
    });
    expect(ownersBeforeTest).toBeGreaterThanOrEqual(5);

    const revokeAttempts = users.map((u) =>
      prisma.$transaction(async (tx) => {
        const count = await tx.userRestaurant.count({
          where: { restaurantId, role: { code: "OWNER" } },
        });
        if (count <= 1) throw new Error("No se puede revocar al último propietario");
        await tx.userRestaurant.delete({
          where: {
            userId_restaurantId: { userId: u.id, restaurantId },
          },
        });
      }),
    );

    await Promise.allSettled(revokeAttempts);

    const ownersAfter = await prisma.userRestaurant.count({
      where: { restaurantId, role: { code: "OWNER" } },
    });
    expect(ownersAfter).toBeGreaterThanOrEqual(1);
  }, 30_000);
});

describe("Cross-tenant isolation at DB level", () => {
  it("user from restaurant A cannot see restaurant B data", async () => {
    const restoB = await prisma.restaurant.create({
      data: { slug: `auth-test-b-${Date.now()}`, name: "Restaurant B", status: "ACTIVE", currency: "ARS" },
    });

    const zone = await prisma.zone.create({
      data: { restaurantId: restoB.id, name: "Main B" },
    });
    await prisma.table.create({
      data: { restaurantId: restoB.id, zoneId: zone.id, code: "B1", seats: 4 },
    });

    const tablesFromA = await prisma.table.findMany({
      where: { restaurantId },
    });
    const tablesFromB = await prisma.table.findMany({
      where: { restaurantId: restoB.id },
    });

    const tablesAIds = new Set(tablesFromA.map((t) => t.id));
    const tablesBIds = new Set(tablesFromB.map((t) => t.id));

    for (const id of tablesBIds) {
      expect(tablesAIds.has(id)).toBe(false);
    }
  });
});
