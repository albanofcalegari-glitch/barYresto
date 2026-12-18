import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { Decimal } from "@prisma/client/runtime/library";
import Link from "next/link";

export const metadata = { title: "Dashboard Económico" };

function fmtMoney(cents: number): string {
  return `$${(cents / 100).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtDec(val: number): string {
  return `$${val.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default async function DashboardEconomicoPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  await requirePermission("report.view");
  const { restaurant } = await requireCurrentRestaurant();
  const { periodo } = await searchParams;

  const now = new Date();
  let dateFrom: Date;
  const dateTo = now;
  const label = periodo ?? "7d";

  switch (label) {
    case "hoy": dateFrom = new Date(now); dateFrom.setHours(0, 0, 0, 0); break;
    case "ayer": dateFrom = new Date(now); dateFrom.setDate(dateFrom.getDate() - 1); dateFrom.setHours(0, 0, 0, 0); break;
    case "30d": dateFrom = new Date(now); dateFrom.setDate(dateFrom.getDate() - 30); break;
    case "mes": dateFrom = new Date(now.getFullYear(), now.getMonth(), 1); break;
    default: dateFrom = new Date(now); dateFrom.setDate(dateFrom.getDate() - 7);
  }

  const rid = restaurant.id;

  const [
    closedOrders,
    payments,
    saleMoves,
    wasteMoves,
    purchaseOrders,
    inventoryValue,
  ] = await Promise.all([
    prisma.order.findMany({
      where: { restaurantId: rid, status: { in: ["CLOSED", "UNPAID"] }, closedAt: { gte: dateFrom, lte: dateTo } },
      select: { totalCents: true, guests: true, status: true },
    }),
    prisma.payment.findMany({
      where: { restaurantId: rid, status: "APPROVED", createdAt: { gte: dateFrom, lte: dateTo } },
      select: { amountCents: true, tipCents: true, method: true },
    }),
    prisma.stockMovement.findMany({
      where: { restaurantId: rid, type: "SALE", createdAt: { gte: dateFrom, lte: dateTo } },
      select: { quantity: true, costPerUnitSnapshot: true },
    }),
    prisma.stockMovement.findMany({
      where: { restaurantId: rid, type: "WASTE", createdAt: { gte: dateFrom, lte: dateTo } },
      select: { quantity: true, costPerUnitSnapshot: true },
    }),
    prisma.purchaseOrder.findMany({
      where: { restaurantId: rid, status: "RECEIVED", receivedAt: { gte: dateFrom, lte: dateTo } },
      select: { totalCents: true },
    }),
    prisma.$queryRaw<{ total: string }[]>`
      SELECT COALESCE(SUM("currentStock" * "costPerUnit"), 0) as total
      FROM "RawMaterial"
      WHERE "restaurantId" = ${rid} AND "isActive" = true
    `,
  ]);

  const totalSalesCents = closedOrders.reduce((s, o) => s + o.totalCents, 0);
  const totalCollected = payments.reduce((s, p) => s + p.amountCents, 0);
  const totalTips = payments.reduce((s, p) => s + p.tipCents, 0);
  const pendingCents = totalSalesCents - totalCollected;
  const totalGuests = closedOrders.reduce((s, o) => s + (o.guests ?? 0), 0);
  const avgTicket = closedOrders.length > 0 ? totalSalesCents / closedOrders.length : 0;
  const avgPerGuest = totalGuests > 0 ? totalSalesCents / totalGuests : 0;
  const unpaidCount = closedOrders.filter((o) => o.status === "UNPAID").length;

  const costMP = saleMoves.reduce((s, m) => {
    const qty = m.quantity as unknown as Decimal;
    const cost = m.costPerUnitSnapshot as unknown as Decimal;
    return s + (cost ? qty.mul(cost).toNumber() : 0);
  }, 0);

  const wasteCost = wasteMoves.reduce((s, m) => {
    const qty = m.quantity as unknown as Decimal;
    const cost = m.costPerUnitSnapshot as unknown as Decimal;
    return s + (cost ? qty.mul(cost).toNumber() : 0);
  }, 0);

  const purchasesTotal = purchaseOrders.reduce((s, po) => s + po.totalCents, 0);
  const invValue = Number(inventoryValue[0]?.total ?? 0);
  const grossMargin = (totalSalesCents / 100) - costMP;
  const foodCostPct = totalSalesCents > 0 ? (costMP / (totalSalesCents / 100)) * 100 : 0;

  // Profitability by product
  const profitByProduct = await prisma.$queryRaw<
    { menuItemId: string; name: string; sold: string; revenue: string; cost: string }[]
  >`
    SELECT
      oss."menuItemId",
      mi.name,
      CAST(COUNT(DISTINCT oss."orderItemId") AS TEXT) as sold,
      CAST(COALESCE(SUM(CASE WHEN oss.status = 'CONSUMED' THEN oi."priceCentsSnapshot" * oi.quantity ELSE 0 END), 0) AS TEXT) as revenue,
      CAST(COALESCE(SUM(CASE WHEN oss.status = 'CONSUMED' THEN oss."costTotalSnapshot" ELSE 0 END), 0) AS TEXT) as cost
    FROM "OrderStockSnapshot" oss
    JOIN "MenuItem" mi ON mi.id = oss."menuItemId"
    LEFT JOIN "OrderItem" oi ON oi.id = oss."orderItemId"
    WHERE oss."orderId" IN (
      SELECT id FROM "Order"
      WHERE "restaurantId" = ${rid}
        AND status IN ('CLOSED', 'UNPAID')
        AND "closedAt" >= ${dateFrom}
        AND "closedAt" <= ${dateTo}
    )
    GROUP BY oss."menuItemId", mi.name
    ORDER BY sold DESC
    LIMIT 20
  `;

  const PERIODS = [
    { key: "hoy", label: "Hoy" },
    { key: "ayer", label: "Ayer" },
    { key: "7d", label: "7 días" },
    { key: "30d", label: "30 días" },
    { key: "mes", label: "Este mes" },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold">Dashboard Económico</h1>
          <p className="text-sm text-th-text-muted">
            Período: {PERIODS.find((p) => p.key === label)?.label ?? label}
          </p>
        </div>
        <Link href="/admin/reportes" className="btn-ghost !text-sm">← Reportes</Link>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={`/admin/reportes/economico?periodo=${p.key}`}
            className={`px-3 py-1.5 rounded-lg text-sm transition-colors ${
              label === p.key
                ? "bg-brand-500/20 text-brand-300 border border-brand-500/30"
                : "text-th-text-muted hover:bg-surface-elevated"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Ventas</div>
          <div className="text-xl font-bold text-brand-400">{fmtMoney(totalSalesCents)}</div>
          <div className="text-xs text-th-text-muted">{closedOrders.length} órdenes</div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Cobrado</div>
          <div className="text-xl font-bold text-green-400">{fmtMoney(totalCollected)}</div>
          {pendingCents > 0 && <div className="text-xs text-amber-400">Pendiente: {fmtMoney(pendingCents)}</div>}
        </div>
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Ticket promedio</div>
          <div className="text-xl font-bold">{fmtMoney(Math.round(avgTicket))}</div>
          <div className="text-xs text-th-text-muted">x comensal: {fmtMoney(Math.round(avgPerGuest))}</div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Food cost</div>
          <div className={`text-xl font-bold ${foodCostPct <= 35 ? "text-green-400" : foodCostPct <= 50 ? "text-amber-400" : "text-red-400"}`}>
            {foodCostPct.toFixed(1)}%
          </div>
          <div className="text-xs text-th-text-muted">MP: {fmtDec(costMP)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Margen bruto</div>
          <div className={`text-xl font-bold ${grossMargin >= 0 ? "text-green-400" : "text-red-400"}`}>
            {fmtDec(grossMargin)}
          </div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Compras</div>
          <div className="text-xl font-bold">{fmtMoney(purchasesTotal)}</div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Valor inventario</div>
          <div className="text-xl font-bold">{fmtDec(invValue)}</div>
        </div>
        <div className="card text-center">
          <div className="text-xs text-th-text-muted uppercase">Merma</div>
          <div className="text-xl font-bold text-red-400">{fmtDec(wasteCost)}</div>
          {unpaidCount > 0 && <div className="text-xs text-amber-400">{unpaidCount} impagos</div>}
        </div>
      </div>

      {/* Payment methods */}
      {payments.length > 0 && (
        <div className="mb-8">
          <h2 className="text-lg font-heading font-semibold mb-3">Métodos de pago</h2>
          <div className="flex flex-wrap gap-3">
            {Object.entries(
              payments.reduce<Record<string, number>>((acc, p) => {
                acc[p.method] = (acc[p.method] ?? 0) + p.amountCents;
                return acc;
              }, {}),
            ).map(([method, amount]) => (
              <div key={method} className="card px-4 py-2 text-center min-w-[120px]">
                <div className="text-xs text-th-text-muted">{method.replace("_", " ")}</div>
                <div className="font-bold">{fmtMoney(amount)}</div>
              </div>
            ))}
            {totalTips > 0 && (
              <div className="card px-4 py-2 text-center min-w-[120px]">
                <div className="text-xs text-th-text-muted">Propinas</div>
                <div className="font-bold text-green-400">{fmtMoney(totalTips)}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Product profitability */}
      {profitByProduct.length > 0 && (
        <div>
          <h2 className="text-lg font-heading font-semibold mb-3">Rentabilidad por producto</h2>
          <div className="card p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-th-border bg-surface-elevated text-left text-xs uppercase tracking-wide text-th-text-muted">
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3 text-right">Vendidos</th>
                  <th className="px-4 py-3 text-right">Facturación</th>
                  <th className="px-4 py-3 text-right">Costo MP</th>
                  <th className="px-4 py-3 text-right">Margen</th>
                  <th className="px-4 py-3 text-right">Food cost %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-th-border">
                {profitByProduct.map((p) => {
                  const revenue = Number(p.revenue) / 100;
                  const cost = Number(p.cost);
                  const margin = revenue - cost;
                  const fc = revenue > 0 ? (cost / revenue) * 100 : 0;
                  return (
                    <tr key={p.menuItemId} className="hover:bg-surface-elevated">
                      <td className="px-4 py-3 font-medium">{p.name}</td>
                      <td className="px-4 py-3 text-right">{p.sold}</td>
                      <td className="px-4 py-3 text-right">{fmtDec(revenue)}</td>
                      <td className="px-4 py-3 text-right text-th-text-muted">{fmtDec(cost)}</td>
                      <td className={`px-4 py-3 text-right font-medium ${margin >= 0 ? "text-green-400" : "text-red-400"}`}>
                        {fmtDec(margin)}
                      </td>
                      <td className={`px-4 py-3 text-right ${fc <= 35 ? "text-green-400" : fc <= 50 ? "text-amber-400" : "text-red-400"}`}>
                        {fc.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
