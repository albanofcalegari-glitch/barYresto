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
      discountCents: number;
      surchargeCents: number;
      tipCents: number;
      totalCents: number;
      tableId: string | null;
    }>>(
      `SELECT id, "subtotalCents", "discountCents", "surchargeCents", "tipCents", "totalCents", "tableId"
       FROM "Order"
       WHERE id = $1 AND "restaurantId" = $2 AND status = 'CLOSING'
       FOR UPDATE`,
      params.orderId,
      params.restaurantId
    );
    if (!order) throw new Error("Orden no en estado de cierre");

    const previousPayments = await tx.payment.aggregate({
      where: { orderId: params.orderId, status: "APPROVED" },
      _sum: { amountCents: true },
    });
    const previouslyPaid = previousPayments._sum.amountCents ?? 0;
    const orderTotal = order.totalCents || (order.subtotalCents - order.discountCents + order.surchargeCents + order.tipCents);
    const remaining = orderTotal - previouslyPaid;

    if (params.amountCents > remaining + 100) {
      throw new Error("El monto excede el saldo pendiente");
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

    const totalPaidNow = previouslyPaid + params.amountCents;
    const isFullyPaid = totalPaidNow >= orderTotal;

    if (isFullyPaid) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "CLOSED",
          closedAt: new Date(),
          tipCents: order.tipCents + params.tipCents,
          totalCents: orderTotal,
        },
      });

      if (order.tableId) {
        const otherActive = await tx.order.findFirst({
          where: {
            tableId: order.tableId,
            restaurantId: params.restaurantId,
            status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] },
            id: { not: order.id },
          },
          select: { id: true },
        });
        if (!otherActive) {
          await tx.table.update({ where: { id: order.tableId }, data: { status: "FREE" } });
        }
      }
    }

  });
}
