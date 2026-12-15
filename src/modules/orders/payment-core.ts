import type { PrismaClient, PaymentMethod } from "@prisma/client";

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
  });
}
