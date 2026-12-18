import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { formatMoney } from "@/lib/utils";
import { registerPayment } from "@/modules/orders/actions";

export const metadata = { title: "Cobrar orden" };

export default async function CobrarPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePermission("payment.create");
  const { restaurant } = await requireCurrentRestaurant();

  const order = await prisma.order.findFirst({
    where: { id, restaurantId: restaurant.id, status: "CLOSING" },
    include: {
      table: { select: { code: true } },
      items: { where: { status: { not: "CANCELED" } }, orderBy: { createdAt: "asc" } },
      payments: { where: { status: "APPROVED" }, select: { amountCents: true } },
    },
  });

  if (!order) notFound();

  const previouslyPaid = order.payments.reduce((sum, p) => sum + p.amountCents, 0);
  const remaining = order.totalCents - previouslyPaid;
  const remainingDisplay = (remaining / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

  async function pay(formData: FormData) {
    "use server";
    await registerPayment(formData);
    redirect("/admin/ordenes");
  }

  return (
    <div className="max-w-md">
      <div className="flex items-baseline justify-between mb-6">
        <h1 className="text-2xl font-heading font-bold">
          Cobrar #{order.code}
          {order.table && (
            <span className="text-th-text-muted font-normal ml-2">Mesa {order.table.code}</span>
          )}
        </h1>
        <Link href={`/admin/ordenes/${order.id}`} className="text-sm text-th-text-muted hover:underline">
          ← volver
        </Link>
      </div>

      <div className="card mb-6">
        <h2 className="font-heading font-semibold mb-2">Resumen</h2>
        <div className="divide-y divide-th-border text-sm">
          {order.items.map((oi) => (
            <div key={oi.id} className="py-1 flex justify-between">
              <span>{oi.quantity}x {oi.nameSnapshot}</span>
              <span>{formatMoney(oi.priceCentsSnapshot * oi.quantity, restaurant.currency)}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-th-border mt-3 pt-3 space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-th-text-muted">Subtotal</span>
            <span>{formatMoney(order.subtotalCents, restaurant.currency)}</span>
          </div>
          {order.discountCents > 0 && (
            <div className="flex justify-between text-green-400">
              <span>Descuento{order.discountReason ? ` (${order.discountReason})` : ""}</span>
              <span>-{formatMoney(order.discountCents, restaurant.currency)}</span>
            </div>
          )}
          {order.surchargeCents > 0 && (
            <div className="flex justify-between text-amber-400">
              <span>Recargo{order.surchargeReason ? ` (${order.surchargeReason})` : ""}</span>
              <span>+{formatMoney(order.surchargeCents, restaurant.currency)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-lg pt-1">
            <span>Total</span>
            <span>{formatMoney(order.totalCents, restaurant.currency)}</span>
          </div>
          {previouslyPaid > 0 && (
            <>
              <div className="flex justify-between text-th-text-muted">
                <span>Ya pagado</span>
                <span>-{formatMoney(previouslyPaid, restaurant.currency)}</span>
              </div>
              <div className="flex justify-between font-semibold text-brand-400">
                <span>Saldo pendiente</span>
                <span>{formatMoney(remaining, restaurant.currency)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <form action={pay} className="card space-y-4">
        <input type="hidden" name="orderId" value={order.id} />

        <div>
          <label className="label">Método de pago *</label>
          <select name="method" required className="input">
            <option value="CASH">Efectivo</option>
            <option value="CARD_MANUAL">Tarjeta (manual)</option>
            <option value="TRANSFER">Transferencia</option>
          </select>
        </div>

        <div>
          <label className="label">Monto ({restaurant.currency}) *</label>
          <input
            name="amount"
            required
            defaultValue={remainingDisplay}
            className="input"
            inputMode="decimal"
          />
        </div>

        <div>
          <label className="label">Propina ({restaurant.currency})</label>
          <input
            name="tip"
            defaultValue="0"
            className="input"
            inputMode="decimal"
          />
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-th-border">
          <Link href={`/admin/ordenes/${order.id}`} className="btn-ghost">
            Volver
          </Link>
          <button className="btn-primary">Registrar pago</button>
        </div>
      </form>
    </div>
  );
}
