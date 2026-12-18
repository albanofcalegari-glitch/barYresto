import { notFound } from "next/navigation";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";

export const metadata = { title: "Imprimir comanda" };

export default async function ComandaPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ comanda?: string }>;
}) {
  const { id } = await params;
  const { comanda: comandaId } = await searchParams;
  await requirePermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const order = await prisma.order.findFirst({
    where: { id, restaurantId: restaurant.id },
    select: {
      code: true,
      guests: true,
      waiterId: true,
      table: { select: { code: true, zone: { select: { name: true } } } },
      comandas: {
        where: comandaId ? { id: comandaId } : {},
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          items: {
            include: { orderItem: { select: { item: { select: { preparationDestination: true } } } } },
          },
        },
      },
      _count: { select: { comandas: true } },
    },
  });

  if (!order || order.comandas.length === 0) notFound();
  const c = order.comandas[0];
  const isAdditional = order._count.comandas > 1 && c.number > 1;

  const [restaurantData, waiter] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurant.id },
      select: { name: true },
    }),
    order.waiterId
      ? prisma.user.findUnique({ where: { id: order.waiterId }, select: { name: true } })
      : null,
  ]);

  const destinations = new Set(
    c.items
      .map((ci) => ci.orderItem?.item?.preparationDestination)
      .filter(Boolean) as string[],
  );
  const destination = destinations.size === 1 ? [...destinations][0] : null;

  return (
    <html>
      <head>
        <style dangerouslySetInnerHTML={{ __html: THERMAL_STYLES }} />
      </head>
      <body>
        <div className="ticket">
          {destination && <div className="destination">{destination.toUpperCase()}</div>}
          {isAdditional && <div className="additional">▶ COMANDA ADICIONAL ◀</div>}

          <div className="header">
            <div className="restaurant-name">{restaurantData?.name ?? "Restaurante"}</div>
            <div className="subtitle">COMANDA #{c.number}</div>
          </div>

          <div className="meta">
            <div className="meta-row">
              <span>Mesa: <strong>{order.table?.code ?? "S/M"}</strong></span>
              {order.table?.zone && <span>Zona: {order.table.zone.name}</span>}
            </div>
            <div className="meta-row">
              <span>Orden: #{order.code}</span>
              {order.guests && <span>Comensales: {order.guests}</span>}
            </div>
            {waiter && <div>Mozo: {waiter.name}</div>}
            <div>{new Date(c.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</div>
          </div>

          <div className="divider" />

          <div className="items">
            {c.items.map((ci) => (
              <div key={ci.id} className="item">
                <div className="item-line">
                  <span className="qty">{ci.quantity}x</span>
                  <span className="name">{ci.nameSnapshot}</span>
                </div>
                {ci.notes && <div className="notes">→ {ci.notes}</div>}
              </div>
            ))}
          </div>

          <div className="divider" />
          <div className="footer">
            {c.status === "PENDING" ? "** NUEVA **" : `Reimpresión — ${c.status}`}
          </div>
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
    font-size: 12px;
    width: 80mm;
    padding: 4mm;
    color: #000;
    background: #fff;
  }
  .ticket { width: 100%; }
  .destination { text-align: center; font-size: 18px; font-weight: bold; letter-spacing: 3px; border: 2px solid #000; padding: 2px; margin-bottom: 4px; }
  .additional { text-align: center; font-size: 12px; font-weight: bold; margin-bottom: 4px; }
  .header { text-align: center; margin-bottom: 4px; }
  .restaurant-name { font-weight: bold; font-size: 14px; text-transform: uppercase; }
  .subtitle { font-size: 16px; font-weight: bold; margin-top: 2px; }
  .meta { font-size: 11px; margin: 4px 0; }
  .meta-row { display: flex; justify-content: space-between; }
  .divider { border-top: 1px dashed #000; margin: 6px 0; }
  .items { margin: 4px 0; }
  .item { margin-bottom: 4px; }
  .item-line { display: flex; gap: 6px; }
  .qty { font-weight: bold; min-width: 24px; }
  .name { font-weight: bold; font-size: 14px; text-transform: uppercase; }
  .notes { font-size: 11px; padding-left: 30px; font-style: italic; }
  .footer { text-align: center; font-size: 11px; font-weight: bold; margin-top: 4px; }

  @media screen {
    body { max-width: 320px; margin: 20px auto; border: 1px dashed #ccc; padding: 12px; }
  }
`;
