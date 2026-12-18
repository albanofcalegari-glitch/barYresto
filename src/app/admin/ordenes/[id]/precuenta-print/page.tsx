import { notFound } from "next/navigation";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";

export const metadata = { title: "Imprimir precuenta" };

function fmtMoney(cents: number): string {
  return `$${(cents / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default async function PrecuentaPrintPage({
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
      items: { where: { status: { not: "CANCELED" } }, orderBy: { createdAt: "asc" } },
      precuentas: { orderBy: { generatedAt: "desc" }, take: 1 },
    },
  });

  if (!order) notFound();

  const [restaurantData, waiter] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurant.id },
      select: { name: true, address: true },
    }),
    order.waiterId
      ? prisma.user.findUnique({ where: { id: order.waiterId }, select: { name: true } })
      : null,
  ]);

  const precuenta = order.precuentas[0] ?? null;

  return (
    <html>
      <head>
        <style dangerouslySetInnerHTML={{ __html: THERMAL_STYLES }} />
      </head>
      <body>
        <div className="ticket">
          <div className="header">
            <div className="restaurant-name">{restaurantData?.name ?? "Restaurante"}</div>
            {restaurantData?.address && <div className="address">{restaurantData.address}</div>}
            <div className="subtitle">PRECUENTA</div>
          </div>

          <div className="meta">
            <div className="meta-row">
              <span>Mesa: {order.table?.code ?? "S/M"}</span>
              <span>Orden #{order.code}</span>
            </div>
            {waiter && <div>Mozo: {waiter.name}</div>}
            <div>{new Date().toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</div>
          </div>

          <div className="divider" />

          <div className="items">
            {order.items.map((oi) => (
              <div key={oi.id} className="item">
                <div className="item-line">
                  <span className="item-desc">{oi.quantity}x {oi.nameSnapshot}</span>
                  <span className="item-price">{fmtMoney(oi.priceCentsSnapshot * oi.quantity)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="divider" />

          <div className="totals">
            <div className="total-row">
              <span>Subtotal</span>
              <span>{fmtMoney(order.subtotalCents)}</span>
            </div>
            {order.discountCents > 0 && (
              <div className="total-row discount">
                <span>Descuento{order.discountReason ? ` (${order.discountReason})` : ""}</span>
                <span>-{fmtMoney(order.discountCents)}</span>
              </div>
            )}
            {order.surchargeCents > 0 && (
              <div className="total-row">
                <span>Recargo{order.surchargeReason ? ` (${order.surchargeReason})` : ""}</span>
                <span>+{fmtMoney(order.surchargeCents)}</span>
              </div>
            )}
            <div className="divider" />
            <div className="total-row grand-total">
              <span>TOTAL</span>
              <span>{fmtMoney(order.totalCents)}</span>
            </div>
          </div>

          <div className="divider" />

          <div className="disclaimer">
            DOCUMENTO NO VÁLIDO COMO FACTURA
          </div>

          <div className="thank-you">¡Gracias por su visita!</div>
        </div>
        <script dangerouslySetInnerHTML={{ __html: "window.onload=()=>window.print()" }} />
      </body>
    </html>
  );
}

const THERMAL_STYLES = `
  @page {
    margin: 0;
    size: 80mm auto;
  }
  @media print {
    @page { size: 58mm auto; }
    body { width: 58mm; }
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Courier New', monospace;
    font-size: 11px;
    width: 80mm;
    padding: 4mm;
    color: #000;
    background: #fff;
  }
  .ticket { width: 100%; }
  .header { text-align: center; margin-bottom: 4px; }
  .restaurant-name { font-weight: bold; font-size: 14px; text-transform: uppercase; }
  .address { font-size: 10px; }
  .subtitle { font-size: 14px; font-weight: bold; margin-top: 4px; letter-spacing: 2px; }
  .meta { font-size: 10px; margin: 4px 0; }
  .meta-row { display: flex; justify-content: space-between; }
  .divider { border-top: 1px dashed #000; margin: 6px 0; }
  .items { margin: 4px 0; }
  .item { margin-bottom: 2px; }
  .item-line { display: flex; justify-content: space-between; gap: 4px; }
  .item-desc { flex: 1; }
  .item-price { text-align: right; white-space: nowrap; }
  .totals { margin: 4px 0; }
  .total-row { display: flex; justify-content: space-between; font-size: 11px; }
  .total-row.discount { }
  .grand-total { font-weight: bold; font-size: 14px; margin-top: 2px; }
  .disclaimer {
    text-align: center;
    font-size: 10px;
    font-weight: bold;
    padding: 4px 0;
    border: 1px solid #000;
    margin: 6px 0;
  }
  .thank-you { text-align: center; font-size: 10px; margin-top: 4px; }

  @media screen {
    body { max-width: 320px; margin: 20px auto; border: 1px dashed #ccc; padding: 12px; }
  }
`;
