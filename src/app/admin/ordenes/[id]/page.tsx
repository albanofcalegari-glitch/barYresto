import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { formatMoney } from "@/lib/utils";
import { SafeForm } from "@/components/safe-form";
import {
  safeAddItemToOrder,
  safeRemoveItemFromOrder,
  safeFireOrder,
  safeRequestClose,
  safeCancelOrder,
  safeCancelOrderItem,
  safeMarkItemReady,
  safeMarkItemDelivered,
  safeApplyDiscount,
  safeApplySurcharge,
  safeMarkUnpaid,
} from "@/modules/orders/safe-actions";
import { calculateMenuAvailability } from "@/lib/availability-stock";
import type { OrderItemStatus } from "@prisma/client";

export const metadata = { title: "Detalle de orden" };

const ITEM_STATUS: Record<OrderItemStatus, { label: string; cls: string }> = {
  PENDING: { label: "Pendiente", cls: "bg-gray-500/10 text-gray-400" },
  FIRED: { label: "En cocina", cls: "bg-amber-500/10 text-amber-400" },
  READY: { label: "Listo", cls: "bg-green-500/10 text-green-400" },
  DELIVERED: { label: "Entregado", cls: "bg-blue-500/10 text-blue-400" },
  CANCELED: { label: "Cancelado", cls: "bg-red-500/10 text-red-400" },
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const order = await prisma.order.findFirst({
    where: { id, restaurantId: restaurant.id },
    include: {
      table: { select: { code: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: { item: { select: { name: true } } },
      },
      comandas: {
        orderBy: { createdAt: "desc" },
        include: { items: true },
      },
      precuentas: { orderBy: { generatedAt: "desc" }, take: 1 },
    },
  });

  if (!order) notFound();

  const categories = await prisma.menuCategory.findMany({
    where: { restaurantId: restaurant.id, visible: true },
    orderBy: { orderIndex: "asc" },
    include: {
      items: {
        where: { available: true },
        orderBy: { orderIndex: "asc" },
        select: { id: true, name: true, priceCents: true },
      },
    },
  });

  const canEdit = ["OPEN", "FIRED", "SERVING"].includes(order.status);
  const canFire = ["OPEN", "FIRED", "SERVING"].includes(order.status);
  const hasPendingItems = order.items.some((i) => i.status === "PENDING");
  const canRequestClose = ["FIRED", "SERVING"].includes(order.status);

  const availability = canEdit ? await calculateMenuAvailability(restaurant.id) : null;

  return (
    <div className="max-w-4xl">
      <div className="flex items-baseline justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold">
            Orden #{order.code}
            {order.table && (
              <span className="text-th-text-muted font-normal ml-2">Mesa {order.table.code}</span>
            )}
          </h1>
          <div className="text-sm text-th-text-muted">
            {order.guests && `${order.guests} comensales · `}
            {order.type === "TAKEAWAY" ? "Para llevar" : "En salón"}
            {" · "}
            <span className="font-medium capitalize">{order.status.toLowerCase()}</span>
          </div>
        </div>
        <Link href="/admin/ordenes" className="text-sm text-th-text-muted hover:underline">
          ← volver
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Items de la orden */}
        <div className="card">
          <h2 className="font-heading font-semibold mb-3">Items de la orden</h2>
          {order.items.length === 0 ? (
            <div className="text-sm text-th-text-muted">Sin items todavía.</div>
          ) : (
            <div className="divide-y divide-th-border">
              {order.items.map((oi) => (
                <div key={oi.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium flex items-center gap-2">
                      {oi.quantity}x {oi.nameSnapshot}
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${ITEM_STATUS[oi.status].cls}`}>
                        {ITEM_STATUS[oi.status].label}
                      </span>
                      {oi.quantityDelivered > 0 && oi.quantityDelivered < oi.quantity && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-300">
                          {oi.quantityDelivered}/{oi.quantity} servidos
                        </span>
                      )}
                    </div>
                    {oi.notes && (
                      <div className="text-xs text-th-text-muted">{oi.notes}</div>
                    )}
                    <div className="text-xs text-th-text-muted">
                      {formatMoney(oi.priceCentsSnapshot * oi.quantity, restaurant.currency)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {oi.status === "FIRED" && (
                      <>
                        <SafeForm action={safeMarkItemReady}>
                          <input type="hidden" name="orderItemId" value={oi.id} />
                          <button className="text-[10px] px-2 py-0.5 rounded bg-green-600 text-white hover:bg-green-700">
                            Listo
                          </button>
                        </SafeForm>
                        <SafeForm action={safeMarkItemDelivered}>
                          <input type="hidden" name="orderItemId" value={oi.id} />
                          <button className="text-[10px] px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700">
                            Servido
                          </button>
                        </SafeForm>
                      </>
                    )}
                    {oi.status === "READY" && (
                      <SafeForm action={safeMarkItemDelivered}>
                        <input type="hidden" name="orderItemId" value={oi.id} />
                        <button className="text-[10px] px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700">
                          Servido
                        </button>
                      </SafeForm>
                    )}
                    {canEdit && oi.status === "PENDING" && (
                      <SafeForm action={safeRemoveItemFromOrder}>
                        <input type="hidden" name="orderItemId" value={oi.id} />
                        <button className="text-xs text-red-400 hover:underline">
                          quitar
                        </button>
                      </SafeForm>
                    )}
                    {canEdit && ["FIRED", "READY"].includes(oi.status) && (
                      <SafeForm action={safeCancelOrderItem}>
                        <input type="hidden" name="orderItemId" value={oi.id} />
                        <button className="text-xs text-red-400 hover:underline">
                          cancelar
                        </button>
                      </SafeForm>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Totals */}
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
            <div className="flex justify-between font-semibold text-base pt-1">
              <span>Total</span>
              <span>{formatMoney(order.totalCents, restaurant.currency)}</span>
            </div>
          </div>

          {/* Order actions */}
          <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-th-border">
            {canFire && hasPendingItems && (
              <SafeForm action={safeFireOrder}>
                <input type="hidden" name="id" value={order.id} />
                <button className="btn-primary !text-sm">🔥 Enviar a cocina</button>
              </SafeForm>
            )}
            {canRequestClose && (
              <SafeForm action={safeRequestClose}>
                <input type="hidden" name="id" value={order.id} />
                <button className="btn-secondary !text-sm">Pedir cuenta</button>
              </SafeForm>
            )}
            {order.status === "CLOSING" && (
              <>
                <Link href={`/admin/ordenes/${order.id}/cobrar`} className="btn-primary !text-sm">
                  Cobrar
                </Link>
                <SafeForm action={safeMarkUnpaid}>
                  <input type="hidden" name="orderId" value={order.id} />
                  <button className="btn-ghost !text-sm text-orange-400">Marcar impaga</button>
                </SafeForm>
              </>
            )}
            {canEdit && (
              <SafeForm action={safeCancelOrder}>
                <input type="hidden" name="id" value={order.id} />
                <button className="btn-ghost !text-sm text-red-400">Cancelar orden</button>
              </SafeForm>
            )}
          </div>
        </div>

        <div className="space-y-6">
          {/* Add items (only when editable) */}
          {canEdit && (
            <div className="card">
              <h2 className="font-heading font-semibold mb-3">Agregar platos</h2>
              <div className="space-y-4 max-h-[40vh] overflow-y-auto">
                {categories
                  .filter((c) => c.items.length > 0)
                  .map((cat) => (
                    <div key={cat.id}>
                      <div className="text-xs uppercase text-th-text-muted font-medium mb-1">
                        {cat.name}
                      </div>
                      <div className="space-y-1">
                        {cat.items.map((it) => {
                          const avail = availability?.get(it.id);
                          const isOut = avail && avail.status === "OUT";
                          return (
                          <SafeForm
                            key={it.id}
                            action={safeAddItemToOrder}
                            className={`flex items-center gap-2 py-1 ${isOut ? "opacity-50" : ""}`}
                            resetOnSuccess={false}
                          >
                            <input type="hidden" name="orderId" value={order.id} />
                            <input type="hidden" name="itemId" value={it.id} />
                            <input
                              type="number"
                              name="quantity"
                              defaultValue={1}
                              min={1}
                              max={50}
                              className="input !py-1 !text-xs w-14"
                            />
                            <div className="flex-1 min-w-0 text-sm truncate">
                              {it.name}
                              {avail && avail.available < 999 && (
                                <span className={`ml-1 text-[10px] ${
                                  avail.status === "OUT" ? "text-red-400" :
                                  avail.status === "CRITICAL" ? "text-orange-400" :
                                  avail.status === "LOW" ? "text-amber-400" : "text-green-400"
                                }`}>
                                  ({avail.available} disp.)
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-th-text-muted whitespace-nowrap">
                              {formatMoney(it.priceCents, restaurant.currency)}
                            </div>
                            <button
                              className="text-xs px-2 py-1 rounded bg-brand-500 text-white hover:bg-brand-600"
                              disabled={isOut}
                            >
                              +
                            </button>
                          </SafeForm>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Discount / Surcharge (active orders only) */}
          {["OPEN", "FIRED", "SERVING", "CLOSING"].includes(order.status) && (
            <div className="card">
              <h2 className="font-heading font-semibold mb-3">Descuento / Recargo</h2>
              <SafeForm action={safeApplyDiscount} className="mb-3 space-y-2" successMessage="Descuento aplicado">
                <input type="hidden" name="orderId" value={order.id} />
                <div className="flex gap-2">
                  <select name="type" className="input w-28" defaultValue={order.discountType ?? "PERCENTAGE"}>
                    <option value="PERCENTAGE">%</option>
                    <option value="FIXED">Fijo ($)</option>
                  </select>
                  <input name="value" type="number" min={0} placeholder="Valor" className="input flex-1" defaultValue={order.discountValue || ""} />
                </div>
                <input name="reason" placeholder="Motivo (opcional)" className="input" defaultValue={order.discountReason ?? ""} />
                <button className="btn-secondary !text-sm w-full">Aplicar descuento</button>
              </SafeForm>
              <SafeForm action={safeApplySurcharge} className="space-y-2" successMessage="Recargo aplicado">
                <input type="hidden" name="orderId" value={order.id} />
                <input name="amount" type="number" min={0} step="0.01" placeholder="Recargo en $" className="input" defaultValue={order.surchargeCents ? (order.surchargeCents / 100).toString() : ""} />
                <input name="reason" placeholder="Motivo (opcional)" className="input" defaultValue={order.surchargeReason ?? ""} />
                <button className="btn-secondary !text-sm w-full">Aplicar recargo</button>
              </SafeForm>
            </div>
          )}

          {/* Comandas history */}
          {order.comandas.length > 0 && (
            <div className="card">
              <h2 className="font-heading font-semibold mb-3">Comandas ({order.comandas.length})</h2>
              <div className="space-y-2">
                {order.comandas.map((c) => (
                  <div key={c.id} className="border border-th-border rounded p-2 text-sm">
                    <div className="flex justify-between text-xs text-th-text-muted mb-1">
                      <span>#{c.number} · {c.status.toLowerCase()}</span>
                      <div className="flex items-center gap-2">
                        <span>{new Date(c.createdAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}</span>
                        <a
                          href={`/admin/ordenes/${order.id}/comanda-print?comanda=${c.id}`}
                          target="_blank"
                          rel="noopener"
                          className="text-brand-400 hover:underline"
                        >
                          imprimir
                        </a>
                      </div>
                    </div>
                    {c.items.map((ci) => (
                      <div key={ci.id} className="text-xs">
                        {ci.quantity}x {ci.nameSnapshot}
                        {ci.notes && <span className="text-th-text-muted ml-1">({ci.notes})</span>}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Print precuenta */}
          {order.precuentas.length > 0 && (
            <div className="card">
              <div className="flex items-center justify-between">
                <h2 className="font-heading font-semibold">Precuenta</h2>
                <a
                  href={`/admin/ordenes/${order.id}/precuenta-print`}
                  target="_blank"
                  rel="noopener"
                  className="btn-secondary !text-sm"
                >
                  Imprimir precuenta
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
