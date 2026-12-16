"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/db/client";
import { assertPermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { toBaseUnit, areUnitsCompatible } from "@/lib/stock-units";
import type { StockUnit } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";

// =============================================================================
// SCHEMAS
// =============================================================================

const supplierSchema = z.object({
  name: z.string().min(2).max(100),
  phone: z.string().max(30).optional(),
  email: z.string().email().or(z.literal("")).optional(),
  notes: z.string().max(500).optional(),
});

const rawMaterialSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(300).optional(),
  unit: z.enum(["KG", "G", "LT", "ML", "UNIT"]),
  costPerUnit: z.coerce.number().min(0).default(0),
  reorderPoint: z.coerce.number().min(0).default(0),
  criticalPoint: z.coerce.number().min(0).default(0),
  supplierId: z.string().optional(),
});

const recipeIngredientSchema = z.object({
  menuItemId: z.string().min(1),
  rawMaterialId: z.string().min(1),
  quantity: z.coerce.number().positive(),
});

const stockEntrySchema = z.object({
  rawMaterialId: z.string().min(1),
  quantity: z.coerce.number().positive(),
  type: z.enum(["PURCHASE", "ADJUSTMENT", "WASTE"]),
  reason: z.string().max(200).optional(),
});

// =============================================================================
// SUPPLIERS
// =============================================================================

export async function createSupplier(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const parsed = supplierSchema.parse({
    name: String(formData.get("name") ?? ""),
    phone: formData.get("phone") ? String(formData.get("phone")) : undefined,
    email: formData.get("email") ? String(formData.get("email")) : undefined,
    notes: formData.get("notes") ? String(formData.get("notes")) : undefined,
  });

  await prisma.supplier.create({
    data: {
      restaurantId: restaurant.id,
      name: parsed.name,
      phone: parsed.phone || null,
      email: parsed.email || null,
      notes: parsed.notes || null,
    },
  });

  revalidatePath("/admin/inventario");
}

export async function updateSupplier(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  const parsed = supplierSchema.parse({
    name: String(formData.get("name") ?? ""),
    phone: formData.get("phone") ? String(formData.get("phone")) : undefined,
    email: formData.get("email") ? String(formData.get("email")) : undefined,
    notes: formData.get("notes") ? String(formData.get("notes")) : undefined,
  });

  await prisma.supplier.updateMany({
    where: { id, restaurantId: restaurant.id },
    data: {
      name: parsed.name,
      phone: parsed.phone || null,
      email: parsed.email || null,
      notes: parsed.notes || null,
    },
  });

  revalidatePath("/admin/inventario");
}

export async function deleteSupplier(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  await prisma.supplier.deleteMany({
    where: { id, restaurantId: restaurant.id },
  });

  revalidatePath("/admin/inventario");
}

// =============================================================================
// RAW MATERIALS
// =============================================================================

export async function createRawMaterial(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const parsed = rawMaterialSchema.parse({
    name: String(formData.get("name") ?? ""),
    description: formData.get("description") ? String(formData.get("description")) : undefined,
    unit: String(formData.get("unit") ?? "KG"),
    costPerUnit: formData.get("costPerUnit") ?? 0,
    reorderPoint: formData.get("reorderPoint") ?? 0,
    criticalPoint: formData.get("criticalPoint") ?? 0,
    supplierId: formData.get("supplierId") ? String(formData.get("supplierId")) : undefined,
  });

  if (parsed.supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: parsed.supplierId, restaurantId: restaurant.id },
    });
    if (!supplier) throw new Error("Proveedor no encontrado");
  }

  await prisma.rawMaterial.create({
    data: {
      restaurantId: restaurant.id,
      name: parsed.name,
      description: parsed.description || null,
      unit: parsed.unit as StockUnit,
      costPerUnit: parsed.costPerUnit,
      reorderPoint: parsed.reorderPoint,
      criticalPoint: parsed.criticalPoint,
      supplierId: parsed.supplierId || null,
    },
  });

  revalidatePath("/admin/inventario");
}

export async function updateRawMaterial(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  const parsed = rawMaterialSchema.parse({
    name: String(formData.get("name") ?? ""),
    description: formData.get("description") ? String(formData.get("description")) : undefined,
    unit: String(formData.get("unit") ?? "KG"),
    costPerUnit: formData.get("costPerUnit") ?? 0,
    reorderPoint: formData.get("reorderPoint") ?? 0,
    criticalPoint: formData.get("criticalPoint") ?? 0,
    supplierId: formData.get("supplierId") ? String(formData.get("supplierId")) : undefined,
  });

  if (parsed.supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: parsed.supplierId, restaurantId: restaurant.id },
    });
    if (!supplier) throw new Error("Proveedor no encontrado");
  }

  await prisma.rawMaterial.updateMany({
    where: { id, restaurantId: restaurant.id },
    data: {
      name: parsed.name,
      description: parsed.description || null,
      unit: parsed.unit as StockUnit,
      costPerUnit: parsed.costPerUnit,
      reorderPoint: parsed.reorderPoint,
      criticalPoint: parsed.criticalPoint,
      supplierId: parsed.supplierId || null,
    },
  });

  revalidatePath("/admin/inventario");
}

export async function deleteRawMaterial(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  await prisma.rawMaterial.deleteMany({
    where: { id, restaurantId: restaurant.id },
  });

  revalidatePath("/admin/inventario");
}

// =============================================================================
// RECIPE INGREDIENTS
// =============================================================================

export async function addRecipeIngredient(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const parsed = recipeIngredientSchema.parse({
    menuItemId: String(formData.get("menuItemId") ?? ""),
    rawMaterialId: String(formData.get("rawMaterialId") ?? ""),
    quantity: formData.get("quantity"),
  });

  const menuItem = await prisma.menuItem.findFirst({
    where: { id: parsed.menuItemId, restaurantId: restaurant.id },
  });
  if (!menuItem) throw new Error("Plato no encontrado");

  const rawMaterial = await prisma.rawMaterial.findFirst({
    where: { id: parsed.rawMaterialId, restaurantId: restaurant.id },
  });
  if (!rawMaterial) throw new Error("Materia prima no encontrada");

  await prisma.recipeIngredient.upsert({
    where: {
      menuItemId_rawMaterialId: {
        menuItemId: parsed.menuItemId,
        rawMaterialId: parsed.rawMaterialId,
      },
    },
    create: {
      menuItemId: parsed.menuItemId,
      rawMaterialId: parsed.rawMaterialId,
      quantity: parsed.quantity,
    },
    update: { quantity: parsed.quantity },
  });

  revalidatePath("/admin/inventario/recetas");
}

export async function removeRecipeIngredient(formData: FormData) {
  await assertPermission("inventory.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  const ingredient = await prisma.recipeIngredient.findFirst({
    where: { id },
    include: { menuItem: { select: { restaurantId: true } } },
  });
  if (!ingredient || ingredient.menuItem.restaurantId !== restaurant.id) {
    throw new Error("Ingrediente no encontrado");
  }

  await prisma.recipeIngredient.delete({ where: { id } });

  revalidatePath("/admin/inventario/recetas");
}

// =============================================================================
// STOCK MOVEMENTS
// =============================================================================

export async function registerStockEntry(formData: FormData) {
  await assertPermission("inventory.stock");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = stockEntrySchema.parse({
    rawMaterialId: String(formData.get("rawMaterialId") ?? ""),
    quantity: formData.get("quantity"),
    type: String(formData.get("type") ?? "PURCHASE"),
    reason: formData.get("reason") ? String(formData.get("reason")) : undefined,
  });

  const material = await prisma.rawMaterial.findFirst({
    where: { id: parsed.rawMaterialId, restaurantId: restaurant.id },
  });
  if (!material) throw new Error("Materia prima no encontrada");

  const qty = new Decimal(parsed.quantity);
  const previousStock = material.currentStock as unknown as Decimal;
  const delta = parsed.type === "WASTE" ? qty.negated() : qty;
  const newStock = previousStock.add(delta);

  await prisma.$transaction([
    prisma.stockMovement.create({
      data: {
        restaurantId: restaurant.id,
        rawMaterialId: parsed.rawMaterialId,
        type: parsed.type,
        quantity: qty,
        previousStock,
        newStock,
        costPerUnitSnapshot: material.costPerUnit,
        reason: parsed.reason || null,
        createdBy: session.user.id,
      },
    }),
    prisma.rawMaterial.update({
      where: { id: parsed.rawMaterialId },
      data: { currentStock: newStock },
    }),
  ]);

  revalidatePath("/admin/inventario");
}

// =============================================================================
// STOCK DEDUCTION (called atomically within payment transaction)
// =============================================================================

type DeductionEntry = {
  rawMaterialId: string;
  menuItemId: string;
  quantity: Decimal;
  unit: StockUnit;
  costPerUnit: Decimal;
  currentStock: Decimal;
};

export async function deductStockForOrder(
  orderId: string,
  restaurantId: string,
  userId?: string,
) {
  const existing = await prisma.stockMovement.findFirst({
    where: { orderId, restaurantId, type: "SALE" },
  });
  if (existing) return;

  const orderItems = await prisma.orderItem.findMany({
    where: { orderId, status: { not: "CANCELED" } },
    include: {
      item: {
        select: {
          id: true,
          requiresStock: true,
          recipe: {
            include: { rawMaterial: { select: { id: true, unit: true, currentStock: true, costPerUnit: true } } },
          },
        },
      },
    },
  });

  const deductions: DeductionEntry[] = [];

  for (const oi of orderItems) {
    if (!oi.item.requiresStock) continue;
    for (const ingredient of oi.item.recipe) {
      const recipeUnit = ingredient.unit ?? ingredient.rawMaterial.unit;
      const materialUnit = ingredient.rawMaterial.unit;
      const recipeQty = ingredient.quantity as unknown as Decimal;
      const totalQty = recipeQty.mul(oi.quantity);
      const qtyInMaterialUnit = areUnitsCompatible(recipeUnit, materialUnit)
        ? toBaseUnit(totalQty, recipeUnit, materialUnit)
        : totalQty;

      deductions.push({
        rawMaterialId: ingredient.rawMaterialId,
        menuItemId: oi.item.id,
        quantity: qtyInMaterialUnit,
        unit: materialUnit,
        costPerUnit: ingredient.rawMaterial.costPerUnit as unknown as Decimal,
        currentStock: ingredient.rawMaterial.currentStock as unknown as Decimal,
      });
    }
  }

  if (deductions.length === 0) return;

  await prisma.$transaction(async (tx) => {
    const guard = await tx.stockMovement.findFirst({
      where: { orderId, restaurantId, type: "SALE" },
    });
    if (guard) return;

    for (const d of deductions) {
      const material = await tx.rawMaterial.findUniqueOrThrow({
        where: { id: d.rawMaterialId },
        select: { currentStock: true, costPerUnit: true },
      });

      const prevStock = material.currentStock as unknown as Decimal;
      const newStockVal = prevStock.sub(d.quantity);

      await tx.stockMovement.create({
        data: {
          restaurantId,
          rawMaterialId: d.rawMaterialId,
          type: "SALE",
          quantity: d.quantity,
          previousStock: prevStock,
          newStock: newStockVal,
          costPerUnitSnapshot: material.costPerUnit,
          orderId,
          createdBy: userId ?? null,
        },
      });

      await tx.rawMaterial.update({
        where: { id: d.rawMaterialId },
        data: { currentStock: newStockVal },
      });

      await tx.orderStockSnapshot.create({
        data: {
          orderId,
          rawMaterialId: d.rawMaterialId,
          menuItemId: d.menuItemId,
          quantity: d.quantity,
          unit: d.unit,
          costPerUnitSnapshot: material.costPerUnit,
        },
      });
    }
  });
}

// =============================================================================
// STOCK REVERSAL (restore stock from snapshot after cancellation)
// =============================================================================

export async function reverseStockForOrder(
  orderId: string,
  restaurantId: string,
  userId: string,
  reason?: string,
) {
  const snapshots = await prisma.orderStockSnapshot.findMany({
    where: { orderId },
  });
  if (snapshots.length === 0) return;

  const existingReversal = await prisma.stockMovement.findFirst({
    where: { orderId, restaurantId, type: "REVERSAL" },
  });
  if (existingReversal) return;

  await prisma.$transaction(async (tx) => {
    const guard = await tx.stockMovement.findFirst({
      where: { orderId, restaurantId, type: "REVERSAL" },
    });
    if (guard) return;

    for (const snap of snapshots) {
      const material = await tx.rawMaterial.findUniqueOrThrow({
        where: { id: snap.rawMaterialId },
        select: { currentStock: true, costPerUnit: true },
      });

      const prevStock = material.currentStock as unknown as Decimal;
      const qty = snap.quantity as unknown as Decimal;
      const newStockVal = prevStock.add(qty);

      await tx.stockMovement.create({
        data: {
          restaurantId,
          rawMaterialId: snap.rawMaterialId,
          type: "REVERSAL",
          quantity: qty,
          previousStock: prevStock,
          newStock: newStockVal,
          costPerUnitSnapshot: snap.costPerUnitSnapshot,
          orderId,
          reason: reason ?? "Reversión por anulación",
          createdBy: userId,
        },
      });

      await tx.rawMaterial.update({
        where: { id: snap.rawMaterialId },
        data: { currentStock: newStockVal },
      });
    }
  });
}
