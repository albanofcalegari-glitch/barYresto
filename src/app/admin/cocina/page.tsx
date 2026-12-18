import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { SafeForm } from "@/components/safe-form";
import {
  safeAcknowledgeComanda,
  safeMarkItemReady,
} from "@/modules/orders/safe-actions";
import Link from "next/link";
import type { ComandaStatus } from "@prisma/client";
import { CocinaTimer } from "./timer";
import { CocinaAutoRefresh } from "./auto-refresh";

export const metadata = { title: "Cocina" };

const STATUS_STYLES: Record<ComandaStatus, { label: string; cls: string }> = {
  PENDING: { label: "Pendiente", cls: "bg-red-500/10 text-red-400 border-red-500/30 animate-pulse" },
  PRINTED: { label: "Impresa", cls: "bg-amber-500/10 text-amber-400 border-amber-500/30" },
  ACKNOWLEDGED: { label: "Recibida", cls: "bg-green-500/10 text-green-400 border-green-500/30" },
};

export default async function CocinaPage() {
  await requirePermission("order.edit");
  const { restaurant } = await requireCurrentRestaurant();

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const comandas = await prisma.comanda.findMany({
    where: {
      restaurantId: restaurant.id,
      createdAt: { gte: today },
      order: { status: { in: ["FIRED", "SERVING"] } },
    },
    orderBy: { createdAt: "desc" },
    include: {
      order: { select: { id: true, code: true, table: { select: { code: true } } } },
      items: {
        include: {
          orderItem: { select: { id: true, status: true, item: { select: { preparationDestination: true } } } },
        },
      },
    },
  });

  const pending = comandas.filter((c) => c.status !== "ACKNOWLEDGED");
  const acknowledged = comandas.filter((c) => c.status === "ACKNOWLEDGED");

  return (
    <div>
      <CocinaAutoRefresh intervalMs={15000} />

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold">Cocina</h1>
          <p className="text-sm text-th-text-muted">
            {pending.length} comanda(s) pendientes · {comandas.length} hoy
          </p>
        </div>
        <Link href="/admin/salon/operativo" className="btn-ghost !text-sm">
          ← Salón
        </Link>
      </div>

      {pending.length === 0 && (
        <div className="card text-center text-th-text-muted py-12">
          No hay comandas pendientes. Se actualiza automáticamente.
        </div>
      )}

      {pending.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          {pending.map((comanda) => {
            const style = STATUS_STYLES[comanda.status];
            return (
              <div key={comanda.id} className={`rounded-lg border-2 ${style.cls} p-4`}>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <span className="font-mono font-bold text-lg">#{comanda.number}</span>
                    {comanda.order.table && (
                      <span className="ml-2 text-sm text-th-text-muted">
                        Mesa {comanda.order.table.code}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <CocinaTimer createdAt={comanda.createdAt.toISOString()} />
                    <Link
                      href={`/admin/ordenes/${comanda.order.id}/comanda-print?comanda=${comanda.id}`}
                      target="_blank"
                      className="text-[10px] px-1.5 py-0.5 rounded border border-th-border text-th-text-muted hover:text-th-text"
                      title="Reimprimir"
                    >
                      🖨
                    </Link>
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  {comanda.items.map((ci) => {
                    const itemStatus = ci.orderItem?.status ?? "PENDING";
                    const isReady = itemStatus === "READY" || itemStatus === "DELIVERED";
                    const dest = ci.orderItem?.item?.preparationDestination;
                    return (
                      <div key={ci.id} className={`flex items-center justify-between gap-2 ${isReady ? "opacity-50 line-through" : ""}`}>
                        <div>
                          <span className="font-semibold">{ci.quantity}x</span>{" "}
                          <span className="text-sm">{ci.nameSnapshot}</span>
                          {dest && (
                            <span className="ml-1 text-[9px] font-mono px-1 rounded bg-th-border text-th-text-muted uppercase">
                              {dest}
                            </span>
                          )}
                          {ci.notes && (
                            <div className="text-xs text-amber-300 ml-4">⚠ {ci.notes}</div>
                          )}
                        </div>
                        {ci.orderItem && itemStatus === "FIRED" && (
                          <SafeForm action={safeMarkItemReady}>
                            <input type="hidden" name="orderItemId" value={ci.orderItem.id} />
                            <button className="text-xs px-3 py-1 rounded bg-green-600 text-white hover:bg-green-700 whitespace-nowrap min-w-[48px] min-h-[36px]">
                              Listo ✓
                            </button>
                          </SafeForm>
                        )}
                      </div>
                    );
                  })}
                </div>

                {comanda.status !== "ACKNOWLEDGED" && (
                  <SafeForm action={safeAcknowledgeComanda} className="w-full">
                    <input type="hidden" name="comandaId" value={comanda.id} />
                    <button className="btn-primary !text-sm w-full min-h-[44px]">
                      ✓ Recibida
                    </button>
                  </SafeForm>
                )}
              </div>
            );
          })}
        </div>
      )}

      {acknowledged.length > 0 && (
        <details>
          <summary className="text-sm text-th-text-muted cursor-pointer mb-3">
            {acknowledged.length} comanda(s) recibidas hoy
          </summary>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {acknowledged.map((comanda) => (
              <div key={comanda.id} className="rounded-lg border border-th-border p-3 opacity-60">
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-mono font-semibold">#{comanda.number}</span>
                  {comanda.order.table && (
                    <span className="text-th-text-muted">Mesa {comanda.order.table.code}</span>
                  )}
                </div>
                <div className="text-xs text-th-text-muted">
                  {comanda.items.map((ci) => `${ci.quantity}x ${ci.nameSnapshot}`).join(", ")}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
