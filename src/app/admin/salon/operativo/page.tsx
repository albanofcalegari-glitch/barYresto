import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { formatMoney } from "@/lib/utils";
import { openOrder } from "@/modules/orders/actions";
import type { TableStatus } from "@prisma/client";
import { CocinaTimer } from "@/app/admin/cocina/timer";
import { CocinaAutoRefresh } from "@/app/admin/cocina/auto-refresh";

export const metadata = { title: "Salón operativo" };

const TABLE_COLORS: Record<TableStatus, { bg: string; border: string; label: string }> = {
  FREE: { bg: "bg-emerald-900/30", border: "border-emerald-500/50", label: "Libre" },
  OCCUPIED: { bg: "bg-blue-900/30", border: "border-blue-500/50", label: "Ocupada" },
  RESERVED: { bg: "bg-purple-900/30", border: "border-purple-500/50", label: "Reservada" },
  CLOSING: { bg: "bg-amber-900/30", border: "border-amber-500/50", label: "Pidió cuenta" },
  OUT_OF_SERVICE: { bg: "bg-gray-900/30", border: "border-gray-600/50", label: "Fuera de servicio" },
};

export default async function SalonOperativoPage() {
  await requirePermission("order.create");
  const { restaurant } = await requireCurrentRestaurant();

  const zones = await prisma.zone.findMany({
    where: { restaurantId: restaurant.id },
    orderBy: { orderIndex: "asc" },
    include: {
      tables: {
        orderBy: { code: "asc" },
      },
    },
  });

  const activeOrders = await prisma.order.findMany({
    where: {
      restaurantId: restaurant.id,
      status: { in: ["OPEN", "FIRED", "SERVING", "CLOSING"] },
      tableId: { not: null },
    },
    select: {
      id: true,
      code: true,
      status: true,
      totalCents: true,
      guests: true,
      openedAt: true,
      tableId: true,
      items: {
        where: { status: { not: "CANCELED" } },
        select: { status: true },
      },
    },
  });

  type ActiveOrder = (typeof activeOrders)[number];
  const orderByTable = new Map<string, ActiveOrder>();
  for (const o of activeOrders) {
    if (o.tableId && !orderByTable.has(o.tableId)) {
      orderByTable.set(o.tableId, o);
    }
  }

  function itemStats(items: ActiveOrder["items"]) {
    let pending = 0, fired = 0, ready = 0, delivered = 0;
    for (const i of items) {
      if (i.status === "PENDING") pending++;
      else if (i.status === "FIRED") fired++;
      else if (i.status === "READY") ready++;
      else if (i.status === "DELIVERED") delivered++;
    }
    return { pending, fired, ready, delivered, total: items.length };
  }

  async function quickOpen(formData: FormData) {
    "use server";
    await openOrder(formData);
    redirect("/admin/salon/operativo");
  }

  return (
    <div>
      <CocinaAutoRefresh intervalMs={20000} />

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold">Salón</h1>
          <p className="text-sm text-th-text-muted">
            Vista operativa — tocá una mesa para interactuar
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/salon" className="btn-ghost !text-sm">Configurar mesas</Link>
          <Link href="/admin/cocina" className="btn-ghost !text-sm">Cocina</Link>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 mb-6 text-xs">
        {Object.entries(TABLE_COLORS).map(([status, style]) => (
          <div key={status} className="flex items-center gap-1.5">
            <div className={`w-3 h-3 rounded ${style.bg} border ${style.border}`} />
            <span className="text-th-text-muted">{style.label}</span>
          </div>
        ))}
      </div>

      {zones.length === 0 ? (
        <div className="card text-center text-th-text-muted">
          No hay zonas configuradas.{" "}
          <Link href="/admin/salon" className="text-brand-400 hover:underline">Configurar salón</Link>
        </div>
      ) : (
        <div className="space-y-8">
          {zones.map((zone) => (
            <section key={zone.id}>
              <h2 className="text-sm font-medium text-th-text-muted uppercase tracking-wider mb-3">
                {zone.name}
              </h2>
              {zone.tables.length === 0 ? (
                <div className="text-sm text-th-text-muted">Sin mesas en esta zona.</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {zone.tables.map((table) => {
                    const activeOrder = orderByTable.get(table.id) ?? null;
                    const style = TABLE_COLORS[table.status];
                    const isFree = table.status === "FREE";

                    if (isFree) {
                      return (
                        <div key={table.id} className="relative">
                          <form action={quickOpen}>
                            <input type="hidden" name="tableId" value={table.id} />
                            <input type="hidden" name="guests" value="2" />
                            <input type="hidden" name="type" value="DINE_IN" />
                            <button
                              type="submit"
                              className={`w-full text-left rounded-lg border-2 ${style.border} ${style.bg} p-3 hover:brightness-125 transition-all min-h-[90px]`}
                            >
                              <div className="font-mono font-bold text-lg">{table.code}</div>
                              <div className="text-xs text-th-text-muted mt-1">{table.seats} lug.</div>
                              <div className="text-xs text-emerald-400 mt-1">Abrir mesa →</div>
                            </button>
                          </form>
                        </div>
                      );
                    }

                    if (activeOrder) {
                      const stats = itemStats(activeOrder.items);
                      return (
                        <div key={table.id} className="relative">
                          <Link
                            href={`/admin/ordenes/${activeOrder.id}`}
                            className={`block rounded-lg border-2 ${style.border} ${style.bg} p-3 hover:brightness-125 transition-all min-h-[90px]`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-lg">{table.code}</span>
                              <CocinaTimer createdAt={activeOrder.openedAt.toISOString()} />
                            </div>
                            <div className="text-xs text-th-text-muted mt-1">
                              #{activeOrder.code} · {activeOrder.guests ?? "?"} pers.
                            </div>
                            <div className="text-xs mt-1">
                              {formatMoney(activeOrder.totalCents, restaurant.currency)}
                            </div>
                            {stats.total > 0 && (
                              <div className="flex gap-1 mt-1 text-[9px]">
                                {stats.pending > 0 && <span className="px-1 rounded bg-gray-600/40" title="Pendientes">{stats.pending}⏳</span>}
                                {stats.fired > 0 && <span className="px-1 rounded bg-red-600/30" title="En cocina">{stats.fired}🔥</span>}
                                {stats.ready > 0 && <span className="px-1 rounded bg-amber-600/30" title="Listos">{stats.ready}✓</span>}
                                {stats.delivered > 0 && <span className="px-1 rounded bg-green-600/30" title="Servidos">{stats.delivered}✓✓</span>}
                              </div>
                            )}
                          </Link>
                        </div>
                      );
                    }

                    return (
                      <div key={table.id} className={`rounded-lg border-2 ${style.border} ${style.bg} p-3 opacity-60 min-h-[90px]`}>
                        <div className="font-mono font-bold text-lg">{table.code}</div>
                        <div className="text-xs text-th-text-muted mt-1">{style.label}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
