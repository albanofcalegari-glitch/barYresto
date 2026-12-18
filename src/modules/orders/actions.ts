"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/db/client";
import { assertPermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { writeAuditLog } from "@/lib/audit";
import type { PaymentMethod, PrismaClient, StockUnit } from "@prisma/client";
import { Decimal } from "@prisma/client/runtime/library";
import type { ITXClientDenyList } from "@prisma/client/runtime/library";
import { executePaymentTransaction } from "./payment-core";
import { toBaseUnit, areUnitsCompatible } from "@/lib/stock-units";

const ALLOWED_MANUAL_METHODS = ["CASH", "CARD_MANUAL", "TRANSFER"] as const;
const ACTIVE_ORDER_STATUSES = ["OPEN", "FIRED", "SERVING", "CLOSING"] as const;

type Tx = Omit<PrismaClient, ITXClientDenyList>;

async function freeTableIfNoActiveOrders(tx: Tx, tableId: string, restaurantId: string, excludeOrderId?: string) {
  const otherActive = await tx.order.findFirst({
    where: {
      tableId,
      restaurantId,
      status: { in: [...ACTIVE_ORDER_STATUSES] },
      ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
    },
    select: { id: true },
  });
  if (!otherActive) {
    await tx.table.update({ where: { id: tableId }, data: { status: "FREE" } });
  }
}

// =============================================================================
// OPEN ORDER — atomic code generation, validate tableId, set table OCCUPIED
// =============================================================================

const openOrderSchema = z.object({
  tableId: z.string().min(1),
  guests: z.coerce.number().int().min(1).max(50).optional(),
  type: z.enum(["DINE_IN", "TAKEAWAY"]).default("DINE_IN"),
});

export async function openOrder(formData: FormData) {
  await assertPermission("order.create");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = openOrderSchema.parse({
    tableId: String(formData.get("tableId") ?? ""),
    guests: formData.get("guests") || undefined,
    type: formData.get("type") ?? "DINE_IN",
  });

  const table = await prisma.table.findFirst({
    where: { id: parsed.tableId, restaurantId: restaurant.id },
  });
  if (!table) throw new Error("Mesa no encontrada");

  await prisma.$transaction(async (tx) => {
    const lastOrder = await tx.order.findFirst({
      where: { restaurantId: restaurant.id },
      orderBy: { code: "desc" },
      select: { code: true },
    });

    await tx.order.create({
      data: {
        restaurantId: restaurant.id,
        tableId: table.id,
        waiterId: session.user.id,
        code: (lastOrder?.code ?? 0) + 1,
        guests: parsed.guests,
        type: parsed.type,
      },
    });

    await tx.table.update({
      where: { id: table.id },
      data: { status: "OCCUPIED" },
    });
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/salon");
}

// =============================================================================
// ADD ITEMS TO ORDER — validates availability, commits stock atomically
// =============================================================================

const addItemSchema = z.object({
  orderId: z.string().min(1),
  itemId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(50).default(1),
  notes: z.string().max(200).optional(),
});

export async function addItemToOrder(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = addItemSchema.parse({
    orderId: String(formData.get("orderId") ?? ""),
    itemId: String(formData.get("itemId") ?? ""),
    quantity: formData.get("quantity") ?? 1,
    notes: formData.get("notes") ? String(formData.get("notes")) : undefined,
  });

  const order = await prisma.order.findFirst({
    where: { id: parsed.orderId, restaurantId: restaurant.id, status: { in: ["OPEN", "FIRED", "SERVING"] } },
  });
  if (!order) throw new Error("Orden no encontrada o cerrada");

  const menuItem = await prisma.menuItem.findFirst({
    where: { id: parsed.itemId, restaurantId: restaurant.id, available: true },
    include: {
      recipe: {
        include: { rawMaterial: { select: { id: true, name: true, unit: true } } },
      },
    },
  });
  if (!menuItem) throw new Error("Producto no disponible");

  await prisma.$transaction(async (tx) => {
    const orderItem = await tx.orderItem.create({
      data: {
        orderId: order.id,
        itemId: menuItem.id,
        nameSnapshot: menuItem.name,
        priceCentsSnapshot: menuItem.priceCents,
        quantity: parsed.quantity,
        notes: parsed.notes ?? null,
      },
    });

    await tx.order.update({
      where: { id: order.id },
      data: {
        subtotalCents: { increment: menuItem.priceCents * parsed.quantity },
        totalCents: { increment: menuItem.priceCents * parsed.quantity },
      },
    });

    if (menuItem.requiresStock && menuItem.recipe.length > 0) {
      for (const ingredient of menuItem.recipe) {
        const recipeUnit: StockUnit = ingredient.unit ?? ingredient.rawMaterial.unit;
        const materialUnit = ingredient.rawMaterial.unit;
        const recipeQty = ingredient.quantity as unknown as Decimal;
        const totalQty = recipeQty.mul(parsed.quantity);
        const qtyInMaterialUnit = areUnitsCompatible(recipeUnit, materialUnit)
          ? toBaseUnit(totalQty, recipeUnit, materialUnit)
          : totalQty;

        const material = await tx.$queryRawUnsafe<Array<{ currentStock: string; committedStock: string; costPerUnit: string }>>(
          `SELECT "currentStock", "committedStock", "costPerUnit" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
          ingredient.rawMaterialId,
        );
        if (!material[0]) throw new Error(`Materia prima ${ingredient.rawMaterial.name} no encontrada`);

        const currentStock = new Decimal(material[0].currentStock);
        const committedStock = new Decimal(material[0].committedStock);
        const available = currentStock.sub(committedStock);

        if (available.lt(qtyInMaterialUnit)) {
          const maxPortions = recipeQty.gt(0) ? available.div(recipeQty).floor().toNumber() : 0;
          throw new Error(
            `Stock insuficiente de ${ingredient.rawMaterial.name}: disponible ${available.toFixed(4)} ${materialUnit}, ` +
            `necesario ${qtyInMaterialUnit.toFixed(4)} ${materialUnit}. Máximo ${maxPortions} porción(es).`,
          );
        }

        await tx.rawMaterial.update({
          where: { id: ingredient.rawMaterialId },
          data: { committedStock: committedStock.add(qtyInMaterialUnit) },
        });

        const costPerUnit = new Decimal(material[0].costPerUnit);
        await tx.orderStockSnapshot.create({
          data: {
            orderId: order.id,
            orderItemId: orderItem.id,
            rawMaterialId: ingredient.rawMaterialId,
            menuItemId: menuItem.id,
            quantity: qtyInMaterialUnit,
            unit: materialUnit,
            costPerUnitSnapshot: costPerUnit,
            costTotalSnapshot: costPerUnit.mul(qtyInMaterialUnit),
            status: "COMMITTED",
            createdBy: session.user.id,
          },
        });
      }
    }
  });

  revalidatePath("/admin/ordenes");
}

// =============================================================================
// REMOVE ITEM FROM ORDER
// =============================================================================

export async function removeItemFromOrder(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const orderItemId = String(formData.get("orderItemId") ?? "");

  const oi = await prisma.orderItem.findUnique({
    where: { id: orderItemId },
    include: { order: { select: { id: true, restaurantId: true, status: true } } },
  });
  if (!oi || oi.order.restaurantId !== restaurant.id) throw new Error("No encontrado");
  if (!["OPEN", "FIRED", "SERVING"].includes(oi.order.status)) throw new Error("Orden cerrada");
  if (oi.status !== "PENDING") throw new Error("No se puede eliminar un ítem ya enviado a cocina");

  const amount = oi.priceCentsSnapshot * oi.quantity;

  await prisma.$transaction(async (tx) => {
    const snapshots = await tx.orderStockSnapshot.findMany({
      where: { orderItemId, status: "COMMITTED" },
    });

    for (const snap of snapshots) {
      const qty = snap.quantity as unknown as Decimal;
      await tx.rawMaterial.update({
        where: { id: snap.rawMaterialId },
        data: { committedStock: { decrement: qty } },
      });
      await tx.orderStockSnapshot.update({
        where: { id: snap.id },
        data: { status: "RELEASED" },
      });
    }

    await tx.orderItem.delete({ where: { id: orderItemId } });
    await tx.order.update({
      where: { id: oi.orderId },
      data: {
        subtotalCents: { decrement: amount },
        totalCents: { decrement: amount },
      },
    });
  });

  revalidatePath("/admin/ordenes");
}

// =============================================================================
// FIRE ORDER — creates Comanda with PENDING items, supports multiple fires
// =============================================================================

export async function fireOrder(formData: FormData) {
  await assertPermission("order.fire");
  const { restaurant, session } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  const order = await prisma.order.findFirst({
    where: { id, restaurantId: restaurant.id, status: { in: ["OPEN", "FIRED", "SERVING"] } },
    include: {
      items: { where: { status: "PENDING" } },
    },
  });
  if (!order) throw new Error("Orden no encontrada");
  if (order.items.length === 0) throw new Error("No hay ítems pendientes para enviar a cocina");

  await prisma.$transaction(async (tx) => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const lastComanda = await tx.comanda.findFirst({
      where: {
        restaurantId: restaurant.id,
        createdAt: { gte: todayStart },
      },
      orderBy: { number: "desc" },
      select: { number: true },
    });

    await tx.comanda.create({
      data: {
        orderId: order.id,
        restaurantId: restaurant.id,
        number: (lastComanda?.number ?? 0) + 1,
        createdBy: session.user.id,
        items: {
          create: order.items.map((oi) => ({
            orderItemId: oi.id,
            nameSnapshot: oi.nameSnapshot,
            quantity: oi.quantity,
            notes: oi.notes,
          })),
        },
      },
    });

    await tx.orderItem.updateMany({
      where: { orderId: order.id, status: "PENDING" },
      data: { status: "FIRED" },
    });

    if (order.status === "OPEN") {
      await tx.order.update({
        where: { id: order.id },
        data: { status: "FIRED", firedAt: new Date() },
      });
    }
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/salon");
  revalidatePath("/admin/ordenes/comandas");
}

// =============================================================================
// CLOSE ORDER (request payment) — generates Precuenta, table → CLOSING
// =============================================================================

export async function requestClose(formData: FormData) {
  await assertPermission("order.close");
  const { restaurant, session } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  const order = await prisma.order.findFirst({
    where: { id, restaurantId: restaurant.id, status: { in: ["FIRED", "SERVING"] } },
    include: { items: { where: { status: "PENDING" }, select: { id: true } } },
  });
  if (!order) throw new Error("Orden no encontrada o no está en estado para cerrar");
  if (order.items.length > 0) throw new Error("No se puede cerrar: hay ítems pendientes sin enviar a cocina");

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "CLOSING" },
    });

    await tx.precuenta.create({
      data: {
        orderId: order.id,
        restaurantId: restaurant.id,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
        surchargeCents: order.surchargeCents,
        totalCents: order.totalCents,
        generatedBy: session.user.id,
      },
    });

    if (order.tableId) {
      await tx.table.update({
        where: { id: order.tableId },
        data: { status: "CLOSING" },
      });
    }
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/salon");
}

// =============================================================================
// REGISTER PAYMENT — V-05 fix: idempotency + V-03 fix: deductStock in same flow
// MP methods blocked for pilot (manual-only)
// =============================================================================

const paymentSchema = z.object({
  orderId: z.string().min(1),
  method: z.enum(["CASH", "CARD_MANUAL", "TRANSFER", "MERCADOPAGO_LINK", "MERCADOPAGO_QR"]),
  amountCents: z.coerce.number().int().min(1),
  tipCents: z.coerce.number().int().min(0).default(0),
});

function parsePriceCents(raw: FormDataEntryValue | null): number {
  const cleaned = String(raw ?? "").replace(/\./g, "").replace(",", ".");
  const n = Number(cleaned);
  if (Number.isNaN(n)) throw new Error("Monto inválido");
  return Math.round(n * 100);
}

export async function registerPayment(formData: FormData) {
  await assertPermission("payment.create");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = paymentSchema.parse({
    orderId: String(formData.get("orderId") ?? ""),
    method: String(formData.get("method") ?? "CASH"),
    amountCents: parsePriceCents(formData.get("amount")),
    tipCents: formData.get("tip") ? parsePriceCents(formData.get("tip")) : 0,
  });

  if (!ALLOWED_MANUAL_METHODS.includes(parsed.method as typeof ALLOWED_MANUAL_METHODS[number])) {
    throw new Error("Método de pago no disponible en esta versión");
  }

  await executePaymentTransaction(prisma, {
    orderId: parsed.orderId,
    restaurantId: restaurant.id,
    method: parsed.method as PaymentMethod,
    amountCents: parsed.amountCents,
    tipCents: parsed.tipCents,
    createdBy: session.user.id,
  });

  await writeAuditLog({
    action: "payment.create",
    entity: "Payment",
    entityId: parsed.orderId,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { method: parsed.method, amountCents: parsed.amountCents, tipCents: parsed.tipCents },
  });

  revalidatePath("/admin/ordenes");
}

// =============================================================================
// CANCEL ORDER — verify tenant, free table if no other active orders
// =============================================================================

export async function cancelOrder(formData: FormData) {
  await assertPermission("order.cancel");
  const { restaurant, session } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");
  const wasteReason = formData.get("wasteReason") ? String(formData.get("wasteReason")) : null;

  const order = await prisma.order.findFirst({
    where: {
      id,
      restaurantId: restaurant.id,
      status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] },
    },
    include: { items: { where: { status: { not: "CANCELED" } }, select: { id: true, status: true } } },
  });
  if (!order) throw new Error("Orden no encontrada");

  await prisma.$transaction(async (tx) => {
    const snapshots = await tx.orderStockSnapshot.findMany({
      where: { orderId: order.id, status: { in: ["COMMITTED", "CONSUMED"] } },
    });

    for (const snap of snapshots) {
      const qty = snap.quantity as unknown as Decimal;
      const itemStatus = snap.orderItemId
        ? order.items.find((oi) => oi.id === snap.orderItemId)?.status
        : null;

      if (snap.status === "COMMITTED") {
        const material = await tx.$queryRawUnsafe<Array<{ committedStock: string }>>(
          `SELECT "committedStock" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
          snap.rawMaterialId,
        );
        if (!material[0]) continue;
        const prevCommitted = new Decimal(material[0].committedStock);

        await tx.rawMaterial.update({
          where: { id: snap.rawMaterialId },
          data: { committedStock: prevCommitted.sub(qty).lt(0) ? new Decimal(0) : prevCommitted.sub(qty) },
        });
        await tx.orderStockSnapshot.update({
          where: { id: snap.id },
          data: { status: "RELEASED" },
        });
        await tx.stockMovement.create({
          data: {
            restaurantId: restaurant.id,
            rawMaterialId: snap.rawMaterialId,
            type: "REVERSAL",
            quantity: qty,
            costPerUnitSnapshot: snap.costPerUnitSnapshot,
            orderId: order.id,
            comandaId: snap.comandaId,
            reason: "Reversión por cancelación pre-servicio",
            createdBy: session.user.id,
          },
        });
      } else {
        const isPostPrep = itemStatus === "READY" || itemStatus === "DELIVERED";
        await tx.orderStockSnapshot.update({
          where: { id: snap.id },
          data: { status: "WASTED" },
        });
        await tx.stockMovement.create({
          data: {
            restaurantId: restaurant.id,
            rawMaterialId: snap.rawMaterialId,
            type: "WASTE",
            quantity: qty,
            costPerUnitSnapshot: snap.costPerUnitSnapshot,
            orderId: order.id,
            comandaId: snap.comandaId,
            reason: isPostPrep
              ? (wasteReason ?? "Merma por cancelación post-producción")
              : "Merma por cancelación post-servicio",
            wasteReason: wasteReason,
            createdBy: session.user.id,
          },
        });
      }
    }

    await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELED", closedAt: new Date() },
    });
    await tx.orderItem.updateMany({
      where: { orderId: order.id, status: { not: "CANCELED" } },
      data: { status: "CANCELED" },
    });
    if (order.tableId) {
      await freeTableIfNoActiveOrders(tx, order.tableId, restaurant.id, order.id);
    }
  });

  await writeAuditLog({
    action: "order.cancel",
    entity: "Order",
    entityId: order.id,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { wasteReason, itemCount: order.items.length },
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/salon");
}

// =============================================================================
// CANCEL INDIVIDUAL ORDER ITEM
// =============================================================================

export async function cancelOrderItem(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant, session } = await requireCurrentRestaurant();
  const orderItemId = String(formData.get("orderItemId") ?? "");
  const wasteReason = formData.get("wasteReason") ? String(formData.get("wasteReason")) : null;

  const oi = await prisma.orderItem.findUnique({
    where: { id: orderItemId },
    include: { order: { select: { id: true, restaurantId: true, status: true, tableId: true } } },
  });
  if (!oi || oi.order.restaurantId !== restaurant.id) throw new Error("No encontrado");
  if (oi.status === "CANCELED") throw new Error("El ítem ya está cancelado");
  if (oi.status === "DELIVERED" && oi.quantityDelivered >= oi.quantity) {
    throw new Error("No se puede cancelar un ítem completamente servido");
  }

  await prisma.$transaction(async (tx) => {
    const snapshots = await tx.orderStockSnapshot.findMany({
      where: { orderItemId, status: { in: ["COMMITTED", "CONSUMED"] } },
    });

    for (const snap of snapshots) {
      const qty = snap.quantity as unknown as Decimal;

      if (snap.status === "COMMITTED") {
        const material = await tx.$queryRawUnsafe<Array<{ committedStock: string }>>(
          `SELECT "committedStock" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
          snap.rawMaterialId,
        );
        if (!material[0]) continue;
        const prevCommitted = new Decimal(material[0].committedStock);

        await tx.rawMaterial.update({
          where: { id: snap.rawMaterialId },
          data: { committedStock: prevCommitted.sub(qty).lt(0) ? new Decimal(0) : prevCommitted.sub(qty) },
        });
        await tx.orderStockSnapshot.update({
          where: { id: snap.id },
          data: { status: "RELEASED" },
        });
        await tx.stockMovement.create({
          data: {
            restaurantId: restaurant.id,
            rawMaterialId: snap.rawMaterialId,
            type: "REVERSAL",
            quantity: qty,
            costPerUnitSnapshot: snap.costPerUnitSnapshot,
            orderId: oi.orderId,
            reason: "Reversión por cancelación de ítem",
            createdBy: session.user.id,
          },
        });
      } else {
        await tx.orderStockSnapshot.update({
          where: { id: snap.id },
          data: { status: "WASTED" },
        });
        await tx.stockMovement.create({
          data: {
            restaurantId: restaurant.id,
            rawMaterialId: snap.rawMaterialId,
            type: "WASTE",
            quantity: qty,
            costPerUnitSnapshot: snap.costPerUnitSnapshot,
            orderId: oi.orderId,
            reason: wasteReason ?? "Merma por cancelación de ítem post-servicio",
            wasteReason: wasteReason,
            createdBy: session.user.id,
          },
        });
      }
    }

    const amount = oi.priceCentsSnapshot * oi.quantity;
    await tx.orderItem.update({
      where: { id: orderItemId },
      data: { status: "CANCELED" },
    });
    await tx.order.update({
      where: { id: oi.orderId },
      data: {
        subtotalCents: { decrement: amount },
        totalCents: { decrement: amount },
      },
    });
  });

  await writeAuditLog({
    action: "orderItem.cancel",
    entity: "OrderItem",
    entityId: orderItemId,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { orderId: oi.orderId, itemName: oi.nameSnapshot, quantity: oi.quantity, wasteReason },
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/salon");
}

// =============================================================================
// MARK ITEM READY — kitchen marks an order item as prepared
// =============================================================================

export async function markItemReady(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const orderItemId = String(formData.get("orderItemId") ?? "");

  const oi = await prisma.orderItem.findUnique({
    where: { id: orderItemId },
    include: { order: { select: { id: true, restaurantId: true, status: true } } },
  });
  if (!oi || oi.order.restaurantId !== restaurant.id) throw new Error("No encontrado");
  if (oi.status !== "FIRED") throw new Error("El ítem no está en estado FIRED");

  await prisma.orderItem.update({
    where: { id: orderItemId },
    data: { status: "READY" },
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/ordenes/comandas");
}

// =============================================================================
// MARK ITEM DELIVERED — waiter confirms item was served to table
// =============================================================================

export async function markItemDelivered(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant, session } = await requireCurrentRestaurant();
  const orderItemId = String(formData.get("orderItemId") ?? "");
  const qtyToDeliver = formData.get("quantityToDeliver")
    ? Number(formData.get("quantityToDeliver"))
    : undefined;

  const oi = await prisma.orderItem.findUnique({
    where: { id: orderItemId },
    include: { order: { select: { id: true, restaurantId: true, status: true, tableId: true } } },
  });
  if (!oi || oi.order.restaurantId !== restaurant.id) throw new Error("No encontrado");
  if (!["FIRED", "READY"].includes(oi.status)) throw new Error("El ítem no está listo para entregar");

  const remaining = oi.quantity - oi.quantityDelivered;
  if (remaining <= 0) throw new Error("Todas las unidades ya fueron servidas");

  const delivering = qtyToDeliver && qtyToDeliver > 0 ? Math.min(qtyToDeliver, remaining) : remaining;

  await prisma.$transaction(async (tx) => {
    const newDelivered = oi.quantityDelivered + delivering;
    const fullyDelivered = newDelivered >= oi.quantity;

    await tx.orderItem.update({
      where: { id: orderItemId },
      data: {
        quantityDelivered: newDelivered,
        status: fullyDelivered ? "DELIVERED" : oi.status,
      },
    });

    const snapshots = await tx.orderStockSnapshot.findMany({
      where: { orderItemId, status: "COMMITTED" },
    });

    if (snapshots.length > 0) {
      const deliverFraction = new Decimal(delivering).div(oi.quantity);

      for (const snap of snapshots) {
        const snapQty = snap.quantity as unknown as Decimal;
        const qtyToConsume = fullyDelivered
          ? snapQty
          : snapQty.mul(deliverFraction).toDecimalPlaces(4);

        const material = await tx.$queryRawUnsafe<Array<{ currentStock: string; committedStock: string }>>(
          `SELECT "currentStock", "committedStock" FROM "RawMaterial" WHERE "id" = $1 FOR UPDATE`,
          snap.rawMaterialId,
        );
        if (!material[0]) continue;

        const prevStock = new Decimal(material[0].currentStock);
        const prevCommitted = new Decimal(material[0].committedStock);
        const newStock = prevStock.sub(qtyToConsume);

        await tx.rawMaterial.update({
          where: { id: snap.rawMaterialId },
          data: {
            currentStock: newStock.lt(0) ? new Decimal(0) : newStock,
            committedStock: prevCommitted.sub(qtyToConsume).lt(0) ? new Decimal(0) : prevCommitted.sub(qtyToConsume),
          },
        });

        await tx.stockMovement.create({
          data: {
            restaurantId: restaurant.id,
            rawMaterialId: snap.rawMaterialId,
            type: "SALE",
            quantity: qtyToConsume,
            previousStock: prevStock,
            newStock: newStock.lt(0) ? new Decimal(0) : newStock,
            costPerUnitSnapshot: snap.costPerUnitSnapshot,
            orderId: oi.orderId,
            createdBy: session.user.id,
          },
        });

        if (fullyDelivered) {
          await tx.orderStockSnapshot.update({
            where: { id: snap.id },
            data: { status: "CONSUMED", consumedAt: new Date() },
          });
        } else {
          const remainingQty = snapQty.sub(qtyToConsume);
          await tx.orderStockSnapshot.update({
            where: { id: snap.id },
            data: { quantity: remainingQty },
          });
          await tx.orderStockSnapshot.create({
            data: {
              orderId: snap.orderId,
              comandaId: snap.comandaId,
              orderItemId: snap.orderItemId,
              rawMaterialId: snap.rawMaterialId,
              menuItemId: snap.menuItemId,
              quantity: qtyToConsume,
              unit: snap.unit,
              costPerUnitSnapshot: snap.costPerUnitSnapshot,
              costTotalSnapshot: (snap.costPerUnitSnapshot as unknown as Decimal).mul(qtyToConsume),
              status: "CONSUMED",
              consumedAt: new Date(),
              createdBy: session.user.id,
            },
          });
        }
      }
    }

    if (fullyDelivered) {
      const pendingItems = await tx.orderItem.findFirst({
        where: { orderId: oi.orderId, id: { not: orderItemId }, status: { notIn: ["DELIVERED", "CANCELED"] } },
      });
      if (!pendingItems && ["FIRED", "SERVING"].includes(oi.order.status)) {
        await tx.order.update({
          where: { id: oi.orderId },
          data: { status: "SERVING" },
        });
      }
    }
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/ordenes/comandas");
}

// =============================================================================
// ACKNOWLEDGE COMANDA — kitchen confirms receipt of comanda
// =============================================================================

export async function acknowledgeComanda(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const comandaId = String(formData.get("comandaId") ?? "");

  const comanda = await prisma.comanda.findFirst({
    where: { id: comandaId, restaurantId: restaurant.id },
  });
  if (!comanda) throw new Error("Comanda no encontrada");
  if (comanda.status !== "PENDING" && comanda.status !== "PRINTED") {
    throw new Error("Comanda ya fue procesada");
  }

  await prisma.comanda.update({
    where: { id: comandaId },
    data: { status: "ACKNOWLEDGED" },
  });

  revalidatePath("/admin/ordenes/comandas");
}

// =============================================================================
// MARK COMANDA PRINTED
// =============================================================================

export async function markComandaPrinted(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const comandaId = String(formData.get("comandaId") ?? "");

  const comanda = await prisma.comanda.findFirst({
    where: { id: comandaId, restaurantId: restaurant.id, status: "PENDING" },
  });
  if (!comanda) throw new Error("Comanda no encontrada o ya impresa");

  await prisma.comanda.update({
    where: { id: comandaId },
    data: { status: "PRINTED", printedAt: new Date() },
  });

  revalidatePath("/admin/ordenes/comandas");
}

// =============================================================================
// APPLY DISCOUNT
// =============================================================================

const discountSchema = z.object({
  orderId: z.string().min(1),
  type: z.enum(["PERCENTAGE", "FIXED"]),
  value: z.coerce.number().int().min(0),
  reason: z.string().max(200).optional(),
});

export async function applyDiscount(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = discountSchema.parse({
    orderId: String(formData.get("orderId") ?? ""),
    type: String(formData.get("type") ?? "PERCENTAGE"),
    value: formData.get("value") ?? 0,
    reason: formData.get("reason") ? String(formData.get("reason")) : undefined,
  });

  const order = await prisma.order.findFirst({
    where: { id: parsed.orderId, restaurantId: restaurant.id, status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] } },
  });
  if (!order) throw new Error("Orden no encontrada");

  let discountCents: number;
  if (parsed.type === "PERCENTAGE") {
    discountCents = Math.round(order.subtotalCents * parsed.value / 10000);
  } else {
    discountCents = parsed.value;
  }
  if (discountCents > order.subtotalCents) {
    throw new Error("El descuento no puede exceder el subtotal");
  }

  const totalCents = order.subtotalCents - discountCents + order.surchargeCents + order.tipCents;

  await prisma.order.update({
    where: { id: order.id },
    data: {
      discountType: parsed.type,
      discountValue: parsed.value,
      discountCents,
      discountReason: parsed.reason ?? null,
      totalCents,
    },
  });

  await writeAuditLog({
    action: "order.discount",
    entity: "Order",
    entityId: order.id,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { type: parsed.type, value: parsed.value, discountCents, reason: parsed.reason },
  });

  revalidatePath("/admin/ordenes");
}

// =============================================================================
// APPLY SURCHARGE
// =============================================================================

export async function applySurcharge(formData: FormData) {
  await assertPermission("order.edit");
  const { restaurant, session } = await requireCurrentRestaurant();

  const orderId = String(formData.get("orderId") ?? "");
  const surchargeCents = Math.round(Number(String(formData.get("amount") ?? "0").replace(/\./g, "").replace(",", ".")) * 100);
  const reason = formData.get("reason") ? String(formData.get("reason")) : null;

  if (surchargeCents < 0) throw new Error("El recargo no puede ser negativo");

  const order = await prisma.order.findFirst({
    where: { id: orderId, restaurantId: restaurant.id, status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] } },
  });
  if (!order) throw new Error("Orden no encontrada");

  const totalCents = order.subtotalCents - order.discountCents + surchargeCents + order.tipCents;

  await prisma.order.update({
    where: { id: order.id },
    data: { surchargeCents, surchargeReason: reason, totalCents },
  });

  await writeAuditLog({
    action: "order.surcharge",
    entity: "Order",
    entityId: order.id,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { surchargeCents, reason },
  });

  revalidatePath("/admin/ordenes");
}

// =============================================================================
// MARK UNPAID — customer left without paying, free table, no stock deduction
// =============================================================================

export async function markUnpaid(formData: FormData) {
  await assertPermission("order.close");
  const { restaurant, session } = await requireCurrentRestaurant();
  const orderId = String(formData.get("orderId") ?? "");
  const notes = formData.get("notes") ? String(formData.get("notes")) : null;

  const order = await prisma.order.findFirst({
    where: { id: orderId, restaurantId: restaurant.id, status: "CLOSING" },
  });
  if (!order) throw new Error("Orden no encontrada o no en estado CLOSING");

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "UNPAID", debtNotes: notes, closedAt: new Date() },
    });
    if (order.tableId) {
      await freeTableIfNoActiveOrders(tx, order.tableId, restaurant.id, order.id);
    }
  });

  await writeAuditLog({
    action: "order.unpaid",
    entity: "Order",
    entityId: order.id,
    restaurantId: restaurant.id,
    userId: session.user.id,
    diff: { totalCents: order.totalCents, notes },
  });

  revalidatePath("/admin/ordenes");
  revalidatePath("/admin/salon");
}
