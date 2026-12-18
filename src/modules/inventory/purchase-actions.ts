"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/db/client";
import { assertPermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { writeAuditLog } from "@/lib/audit";
import { Decimal } from "@prisma/client/runtime/library";

const purchaseOrderSchema = z.object({
  supplierId: z.string().optional(),
  date: z.coerce.date().optional(),
  invoiceNumber: z.string().max(50).optional(),
  notes: z.string().max(500).optional(),
  items: z
    .array(
      z.object({
        rawMaterialId: z.string().min(1),
        quantity: z.coerce.number().positive(),
        unit: z.enum(["KG", "G", "LT", "ML", "UNIT"]),
        unitCostCents: z.coerce.number().int().min(0),
      }),
    )
    .min(1),
});

export async function createPurchaseOrder(data: z.infer<typeof purchaseOrderSchema>) {
  await assertPermission("inventory.stock");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = purchaseOrderSchema.parse(data);

  if (parsed.supplierId) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: parsed.supplierId, restaurantId: restaurant.id },
    });
    if (!supplier) throw new Error("Proveedor no encontrado");
  }

  const materialIds = parsed.items.map((i) => i.rawMaterialId);
  const materials = await prisma.rawMaterial.findMany({
    where: { id: { in: materialIds }, restaurantId: restaurant.id },
  });
  if (materials.length !== new Set(materialIds).size) {
    throw new Error("Materia prima no encontrada");
  }

  const totalCents = parsed.items.reduce(
    (sum, item) => sum + Math.round(item.unitCostCents * item.quantity),
    0,
  );

  const po = await prisma.purchaseOrder.create({
    data: {
      restaurantId: restaurant.id,
      supplierId: parsed.supplierId || null,
      date: parsed.date ?? new Date(),
      invoiceNumber: parsed.invoiceNumber || null,
      notes: parsed.notes || null,
      totalCents,
      createdBy: session.user.id,
      items: {
        create: parsed.items.map((item) => ({
          rawMaterialId: item.rawMaterialId,
          quantity: item.quantity,
          unit: item.unit,
          unitCostCents: item.unitCostCents,
        })),
      },
    },
  });

  revalidatePath("/admin/inventario");
  return po.id;
}

export async function receivePurchaseOrder(purchaseOrderId: string) {
  await assertPermission("inventory.stock");
  const { restaurant, session } = await requireCurrentRestaurant();

  const po = await prisma.purchaseOrder.findFirst({
    where: { id: purchaseOrderId, restaurantId: restaurant.id, status: "DRAFT" },
    include: { items: true },
  });
  if (!po) throw new Error("Orden de compra no encontrada o ya procesada");

  await prisma.$transaction(async (tx) => {
    await tx.purchaseOrder.update({
      where: { id: po.id },
      data: { status: "RECEIVED", receivedAt: new Date() },
    });

    for (const item of po.items) {
      const material = await tx.rawMaterial.findUniqueOrThrow({
        where: { id: item.rawMaterialId },
        select: { currentStock: true, costPerUnit: true, unit: true },
      });

      const prevStock = material.currentStock as unknown as Decimal;
      const itemQty = item.quantity as unknown as Decimal;
      const newStockVal = prevStock.add(itemQty);

      // Weighted average cost (WAC)
      const prevCost = material.costPerUnit as unknown as Decimal;
      const itemUnitCost = new Decimal(item.unitCostCents).div(100);
      let newCost: Decimal;
      if (prevStock.isZero()) {
        newCost = itemUnitCost;
      } else {
        newCost = prevStock
          .mul(prevCost)
          .add(itemQty.mul(itemUnitCost))
          .div(newStockVal);
      }

      await tx.stockMovement.create({
        data: {
          restaurantId: restaurant.id,
          rawMaterialId: item.rawMaterialId,
          type: "PURCHASE",
          quantity: itemQty,
          previousStock: prevStock,
          newStock: newStockVal,
          costPerUnitSnapshot: itemUnitCost,
          purchaseOrderId: po.id,
          createdBy: session.user.id,
        },
      });

      await tx.rawMaterial.update({
        where: { id: item.rawMaterialId },
        data: {
          currentStock: newStockVal,
          costPerUnit: newCost,
        },
      });
    }
  });

  await writeAuditLog({
    action: "purchase.receive",
    entity: "PurchaseOrder",
    entityId: po.id,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { itemCount: po.items.length, totalItems: po.items.map(i => ({ rawMaterialId: i.rawMaterialId, quantity: String(i.quantity) })) },
  });

  revalidatePath("/admin/inventario");
}

export async function cancelPurchaseOrder(purchaseOrderId: string) {
  await assertPermission("inventory.stock");
  const { restaurant, session } = await requireCurrentRestaurant();

  await prisma.purchaseOrder.updateMany({
    where: { id: purchaseOrderId, restaurantId: restaurant.id, status: "DRAFT" },
    data: { status: "CANCELED" },
  });

  await writeAuditLog({
    action: "purchase.cancel",
    entity: "PurchaseOrder",
    entityId: purchaseOrderId,
    restaurantId: restaurant.id,
    userId: session.user.id,
  });

  revalidatePath("/admin/inventario");
}
