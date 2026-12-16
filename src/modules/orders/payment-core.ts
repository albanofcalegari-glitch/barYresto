import type { PrismaClient, PaymentMethod, StockUnit } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import { toBaseUnit, areUnitsCompatible } from "@/lib/stock-units";

export type PaymentParams = {
  orderId: string;
  restaurantId: string;
  method: PaymentMethod;
  amountCents: number;
  tipCents: number;
  createdBy: string;
};

export async function executePaymentTransaction(
  db: PrismaClient,
  params: PaymentParams,
) {
  await db.$transaction(async (tx) => {
    const [order] = await tx.$queryRawUnsafe<Array<{
      id: string;
      subtotalCents: number;
    }>>(
      `SELECT id, "subtotalCents"
       FROM "Order"
       WHERE id = $1 AND "restaurantId" = $2 AND status = 'CLOSING'
       FOR UPDATE`,
      params.orderId,
      params.restaurantId
    );
    if (!order) throw new Error("Orden no en estado de cierre");

    if (params.amountCents < order.subtotalCents) {
      throw new Error("El monto no puede ser inferior al subtotal de la orden");
    }

    await tx.payment.create({
      data: {
        restaurantId: params.restaurantId,
        orderId: order.id,
        method: params.method,
        amountCents: params.amountCents,
        tipCents: params.tipCents,
        status: "APPROVED",
        paidAt: new Date(),
        createdBy: params.createdBy,
      },
    });

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        tipCents: params.tipCents,
        totalCents: order.subtotalCents + params.tipCents,
      },
    });

    // Atomic stock deduction within the same transaction
    const existingSale = await tx.stockMovement.findFirst({
      where: { orderId: params.orderId, restaurantId: params.restaurantId, type: "SALE" },
    });
    if (existingSale) return;

    const orderItems = await tx.orderItem.findMany({
      where: { orderId: params.orderId, status: { not: "CANCELED" } },
      include: {
        item: {
          select: {
            id: true,
            requiresStock: true,
            recipe: {
              include: {
                rawMaterial: {
                  select: { id: true, unit: true, currentStock: true, costPerUnit: true },
                },
              },
            },
          },
        },
      },
    });

    for (const oi of orderItems) {
      if (!oi.item.requiresStock) continue;
      for (const ingredient of oi.item.recipe) {
        const recipeUnit: StockUnit = ingredient.unit ?? ingredient.rawMaterial.unit;
        const materialUnit = ingredient.rawMaterial.unit;
        const recipeQty = ingredient.quantity as unknown as Decimal;
        const totalQty = recipeQty.mul(oi.quantity);
        const qtyInMaterialUnit = areUnitsCompatible(recipeUnit, materialUnit)
          ? toBaseUnit(totalQty, recipeUnit, materialUnit)
          : totalQty;

        const material = await tx.rawMaterial.findUniqueOrThrow({
          where: { id: ingredient.rawMaterialId },
          select: { currentStock: true, costPerUnit: true },
        });

        const prevStock = material.currentStock as unknown as Decimal;
        const newStockVal = prevStock.sub(qtyInMaterialUnit);

        await tx.stockMovement.create({
          data: {
            restaurantId: params.restaurantId,
            rawMaterialId: ingredient.rawMaterialId,
            type: "SALE",
            quantity: qtyInMaterialUnit,
            previousStock: prevStock,
            newStock: newStockVal,
            costPerUnitSnapshot: material.costPerUnit,
            orderId: params.orderId,
            createdBy: params.createdBy,
          },
        });

        await tx.rawMaterial.update({
          where: { id: ingredient.rawMaterialId },
          data: { currentStock: newStockVal },
        });

        await tx.orderStockSnapshot.create({
          data: {
            orderId: params.orderId,
            rawMaterialId: ingredient.rawMaterialId,
            menuItemId: oi.item.id,
            quantity: qtyInMaterialUnit,
            unit: materialUnit,
            costPerUnitSnapshot: material.costPerUnit,
          },
        });
      }
    }
  });
}
