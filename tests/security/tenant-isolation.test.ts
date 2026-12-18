import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

function readAction(modulePath: string): string {
  return readFileSync(join(__dirname, "../../src/modules", modulePath), "utf-8");
}

function readRoute(routePath: string): string {
  return readFileSync(join(__dirname, "../../src/app", routePath), "utf-8");
}

describe("Tenant isolation — orders", () => {
  const code = readAction("orders/actions.ts");

  it("openOrder validates tableId against restaurant (V-13)", () => {
    expect(code).toContain('prisma.table.findFirst');
    expect(code).toContain('restaurantId: restaurant.id');
    expect(code).toContain('Mesa no encontrada');
  });

  it("openOrder uses transaction for atomic code generation (V-02)", () => {
    expect(code).toContain('prisma.$transaction(async (tx)');
    expect(code).toContain('tx.order.findFirst');
    expect(code).toContain('tx.order.create');
  });

  it("fireOrder validates order belongs to tenant before updating items (V-11)", () => {
    const fireBlock = code.slice(code.indexOf("async function fireOrder"));
    expect(fireBlock).toContain('prisma.order.findFirst');
    expect(fireBlock).toContain('restaurantId: restaurant.id');
    expect(fireBlock).toContain('Orden no encontrada');
    expect(fireBlock).toContain('orderId: order.id');
  });

  it("cancelOrder validates order belongs to tenant (V-12)", () => {
    const cancelBlock = code.slice(code.indexOf("async function cancelOrder"));
    expect(cancelBlock).toContain('prisma.order.findFirst');
    expect(cancelBlock).toContain('restaurantId: restaurant.id');
    expect(cancelBlock).toContain('Orden no encontrada');
  });

  it("payment uses SELECT FOR UPDATE + unique partial index (V-05)", () => {
    const coreCode = readAction("orders/payment-core.ts");
    expect(coreCode).toContain('FOR UPDATE');
    expect(coreCode).toContain('Orden no en estado de cierre');
  });

  it("payment validates amount does not exceed pending balance in core transaction", () => {
    const coreCode = readAction("orders/payment-core.ts");
    expect(coreCode).toContain('amountCents > remaining');
    expect(coreCode).toContain('excede el saldo pendiente');
  });

  it("registerPayment blocks MP methods for pilot", () => {
    expect(code).toContain('ALLOWED_MANUAL_METHODS');
    expect(code).toContain('Método de pago no disponible');
  });
});

describe("Tenant isolation — inventory", () => {
  const code = readAction("inventory/actions.ts");

  it("removeRecipeIngredient validates tenant via menuItem (V-01)", () => {
    const block = code.slice(code.indexOf("async function removeRecipeIngredient"));
    expect(block).toContain('prisma.recipeIngredient.findFirst');
    expect(block).toContain('menuItem.restaurantId !== restaurant.id');
    expect(block).toContain('Ingrediente no encontrado');
  });

  it("createRawMaterial validates supplierId against tenant (V-17)", () => {
    const block = code.slice(code.indexOf("async function createRawMaterial"));
    expect(block).toContain('prisma.supplier.findFirst');
    expect(block).toContain('Proveedor no encontrado');
  });

  it("updateRawMaterial validates supplierId against tenant (V-18)", () => {
    const block = code.slice(code.indexOf("async function updateRawMaterial"));
    expect(block).toContain('prisma.supplier.findFirst');
    expect(block).toContain('Proveedor no encontrado');
  });

  it("committedStock field exists on RawMaterial (stock commitment model)", () => {
    const schemaCode = readFileSync(join(__dirname, "../../prisma/schema.prisma"), "utf-8");
    expect(schemaCode).toContain("committedStock");
    expect(schemaCode).toContain("SnapshotStatus");
  });
});

describe("Tenant isolation — reservations", () => {
  const code = readAction("reservations/actions.ts");

  it("createBackofficeReservation validates tableId (V-14)", () => {
    const block = code.slice(code.indexOf("async function createBackofficeReservation"));
    expect(block).toContain('prisma.table.findFirst');
    expect(block).toContain('Mesa no encontrada');
  });

  it("assignTable validates tableId (V-15)", () => {
    const block = code.slice(code.indexOf("async function assignTable"));
    expect(block).toContain('prisma.table.findFirst');
    expect(block).toContain('Mesa no encontrada');
  });
});

describe("Tenant isolation — menu", () => {
  const code = readAction("menu/actions.ts");

  it("updateItem validates categoryId (V-16)", () => {
    const block = code.slice(code.indexOf("async function updateItem"));
    expect(block).toContain('prisma.menuCategory.findFirst');
    expect(block).toContain('Categoría inválida');
  });

  it("createItem also validates categoryId", () => {
    const block = code.slice(
      code.indexOf("async function createItem"),
      code.indexOf("async function updateItem"),
    );
    expect(block).toContain('prisma.menuCategory.findFirst');
    expect(block).toContain('Categoría inválida');
  });
});

describe("Session/authorization guards", () => {
  function readLib(libPath: string): string {
    return readFileSync(join(__dirname, "../../src/lib", libPath), "utf-8");
  }

  it("requireCurrentRestaurant rejects SUSPENDED restaurant", () => {
    const code = readLib("tenant.ts");
    expect(code).toContain('status === "SUSPENDED"');
    expect(code).toContain("Restaurante suspendido");
  });

  it("requireCurrentRestaurant verifies membership in DB", () => {
    const code = readLib("tenant.ts");
    expect(code).toContain("userRestaurant.findFirst");
    expect(code).toContain("Sin acceso al restaurante");
  });

  it("assertPermission rejects unauthenticated requests", () => {
    const code = readLib("rbac.ts");
    expect(code).toContain("No autenticado");
    expect(code).toContain("Permiso denegado");
  });

  it("middleware requires auth for /admin and /platform routes", () => {
    const code = readFileSync(join(__dirname, "../../src/middleware.ts"), "utf-8");
    expect(code).toContain("getToken");
    expect(code).toContain("/login");
  });
});

describe("Last owner protection (V-07)", () => {
  const code = readAction("users/actions.ts");

  it("revokeUser prevents removing last OWNER", () => {
    const block = code.slice(code.indexOf("async function revokeUser"));
    expect(block).toContain('role.code === "OWNER"');
    expect(block).toContain("ownerCount");
    expect(block).toContain("último propietario");
  });
});

describe("Platform soft-delete (V-08)", () => {
  const code = readAction("platform/actions.ts");

  it("deleteRestaurant uses soft-delete not hard delete", () => {
    const block = code.slice(code.indexOf("async function deleteRestaurant"));
    expect(block).not.toContain("prisma.restaurant.delete");
    expect(block).toContain("prisma.restaurant.update");
    expect(block).toContain('"SUSPENDED"');
  });
});

describe("Upload RBAC (V-19)", () => {
  const code = readRoute("api/upload/route.ts");

  it("checks menu.edit permission before upload", () => {
    expect(code).toContain('assertPermission("menu.edit")');
    expect(code).toContain("Sin permiso para subir archivos");
  });
});

describe("Rate limiting", () => {
  it("login has rate limiting", () => {
    const code = readFileSync(join(__dirname, "../../src/lib/auth.ts"), "utf-8");
    expect(code).toContain('rateLimit(`login:');
  });

  it("registration has rate limiting per email and per IP", () => {
    const code = readAction("registration/actions.ts");
    expect(code).toContain('rateLimit(`register:');
    expect(code).toContain('rateLimit(`register-ip:');
    expect(code).toContain('getClientIp');
  });

  it("public reservations have rate limiting per email and per IP", () => {
    const code = readAction("reservations/actions.ts");
    expect(code).toContain('rateLimit(`reservation:');
    expect(code).toContain('rateLimit(`reservation-ip:');
    expect(code).toContain('getClientIp');
  });

  it("upload has rate limiting", () => {
    const code = readRoute("api/upload/route.ts");
    expect(code).toContain('rateLimit("upload:');
  });
});
