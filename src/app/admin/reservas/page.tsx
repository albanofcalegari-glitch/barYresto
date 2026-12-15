import Link from "next/link";
import { prisma } from "@/db/client";
import { requirePermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import { SafeForm } from "@/components/safe-form";
import {
  safeConfirmReservation,
  safeCancelReservation,
  safeMarkArrived,
  safeMarkNoShow,
  safeCompleteReservation,
} from "@/modules/reservations/safe-actions";
import type { ReservationStatus } from "@prisma/client";

export const metadata = { title: "Reservas" };

const STATUS_STYLES: Record<
  ReservationStatus,
  { label: string; cls: string }
> = {
  PENDING: {
    label: "Pendiente",
    cls: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  },
  CONFIRMED: {
    label: "Confirmada",
    cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
  },
  ARRIVED: {
    label: "Llegó",
    cls: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  },
  CANCELED: {
    label: "Cancelada",
    cls: "bg-surface-elevated text-th-text-muted border-th-border",
  },
  NO_SHOW: {
    label: "No vino",
    cls: "bg-red-500/10 text-red-400 border-red-500/30",
  },
  COMPLETED: {
    label: "Completada",
    cls: "bg-surface-elevated text-th-text-muted border-th-border",
  },
};

const SOURCE_LABELS: Record<string, string> = {
  WEB: "Web",
  WHATSAPP: "WhatsApp",
  BACKOFFICE: "Manual",
  PHONE: "Teléfono",
};

function StatusBadge({ status }: { status: ReservationStatus }) {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={`text-xs px-2 py-1 rounded-full border font-medium ${s.cls}`}
    >
      {s.label}
    </span>
  );
}

type Vista = "proximas" | "hoy" | "manana" | "semana" | "todas";

function getDateRange(
  vista: Vista,
  fecha: string | undefined,
  tz: string,
): { gte: Date; lte?: Date; label: string } {
  const nowInTz = new Date(
    new Date().toLocaleString("en-US", { timeZone: tz }),
  );
  const todayStr = nowInTz.toLocaleDateString("en-CA");

  if (fecha) {
    return {
      gte: new Date(`${fecha}T00:00:00Z`),
      lte: new Date(`${fecha}T23:59:59Z`),
      label: new Date(fecha + "T12:00:00").toLocaleDateString("es-AR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }),
    };
  }

  const todayStart = new Date(`${todayStr}T00:00:00Z`);

  switch (vista) {
    case "hoy":
      return {
        gte: todayStart,
        lte: new Date(`${todayStr}T23:59:59Z`),
        label: "Hoy",
      };
    case "manana": {
      const tom = new Date(nowInTz);
      tom.setDate(tom.getDate() + 1);
      const tomStr = tom.toLocaleDateString("en-CA");
      return {
        gte: new Date(`${tomStr}T00:00:00Z`),
        lte: new Date(`${tomStr}T23:59:59Z`),
        label: "Mañana",
      };
    }
    case "semana": {
      const end = new Date(nowInTz);
      end.setDate(end.getDate() + 7);
      const endStr = end.toLocaleDateString("en-CA");
      return {
        gte: todayStart,
        lte: new Date(`${endStr}T23:59:59Z`),
        label: "Próximos 7 días",
      };
    }
    case "todas":
      return {
        gte: new Date("2020-01-01T00:00:00Z"),
        label: "Todas",
      };
    case "proximas":
    default:
      return {
        gte: todayStart,
        label: "Próximas",
      };
  }
}

export default async function ReservasPage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string; estado?: string; vista?: string }>;
}) {
  const { fecha, estado, vista: vistaParam } = await searchParams;
  await requirePermission("reservation.create");
  const { restaurant } = await requireCurrentRestaurant();

  const tz = restaurant.timezone || "America/Argentina/Buenos_Aires";
  const vista: Vista = fecha
    ? "hoy"
    : (["proximas", "hoy", "manana", "semana", "todas"].includes(
          vistaParam ?? "",
        )
        ? (vistaParam as Vista)
        : "proximas");

  const range = getDateRange(vista, fecha, tz);
  const statusFilter = estado as ReservationStatus | undefined;

  const [reservations, pendingCount] = await Promise.all([
    prisma.reservation.findMany({
      where: {
        restaurantId: restaurant.id,
        startsAt: { gte: range.gte, ...(range.lte ? { lte: range.lte } : {}) },
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      orderBy: { startsAt: "asc" },
      include: {
        table: { select: { code: true } },
        customer: { select: { visitsCount: true } },
      },
    }),
    prisma.reservation.count({
      where: {
        restaurantId: restaurant.id,
        status: "PENDING",
        startsAt: { gte: new Date() },
      },
    }),
  ]);

  const counts = {
    total: reservations.length,
    pending: reservations.filter((r) => r.status === "PENDING").length,
    confirmed: reservations.filter((r) => r.status === "CONFIRMED").length,
    pax: reservations
      .filter((r) => ["PENDING", "CONFIRMED", "ARRIVED"].includes(r.status))
      .reduce((s, r) => s + r.pax, 0),
  };

  const quickFilters: { label: string; v: Vista; active: boolean }[] = [
    { label: "Próximas", v: "proximas", active: vista === "proximas" && !fecha },
    { label: "Hoy", v: "hoy", active: vista === "hoy" && !fecha },
    { label: "Mañana", v: "manana", active: vista === "manana" },
    { label: "7 días", v: "semana", active: vista === "semana" },
    { label: "Todas", v: "todas", active: vista === "todas" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-4 mb-6">
        <h1 className="text-2xl font-heading font-bold">Reservas</h1>
        <Link href="/admin/reservas/nueva" className="btn-primary">
          + Nueva reserva
        </Link>
      </div>

      {/* Pending alert */}
      {pendingCount > 0 && (
        <div className="mb-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded-md flex items-center gap-3">
          <span className="text-amber-400 text-lg">⏳</span>
          <span className="text-sm text-amber-300">
            <strong>{pendingCount}</strong> reserva{pendingCount > 1 ? "s" : ""} pendiente{pendingCount > 1 ? "s" : ""} de confirmar
          </span>
          {vista !== "proximas" && (
            <Link
              href="/admin/reservas?vista=proximas&estado=PENDING"
              className="text-xs text-amber-400 hover:underline ml-auto"
            >
              Ver todas →
            </Link>
          )}
        </div>
      )}

      {/* Quick filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        {quickFilters.map((f) => (
          <Link
            key={f.v}
            href={`/admin/reservas?vista=${f.v}${statusFilter ? `&estado=${statusFilter}` : ""}`}
            className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
              f.active
                ? "border-brand-400 bg-brand-500/20 text-brand-300"
                : "border-th-border text-th-text-muted hover:border-brand-400/50"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {/* Date + status filter */}
      <form className="card mb-6 flex flex-wrap items-end gap-4">
        <div>
          <label className="label">Fecha específica</label>
          <input
            name="fecha"
            type="date"
            defaultValue={fecha ?? ""}
            className="input"
          />
        </div>
        <div>
          <label className="label">Estado</label>
          <select name="estado" defaultValue={statusFilter ?? ""} className="input">
            <option value="">Todos</option>
            {Object.entries(STATUS_STYLES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <button className="btn-secondary">Filtrar</button>
        {fecha && (
          <Link
            href="/admin/reservas"
            className="text-xs text-th-text-muted hover:text-brand-300 self-center"
          >
            Limpiar fecha
          </Link>
        )}
      </form>

      {/* View label */}
      <div className="text-xs text-th-text-muted mb-3 uppercase tracking-widest">
        {range.label}
        {statusFilter && ` · ${STATUS_STYLES[statusFilter]?.label}`}
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="card text-center">
          <div className="text-2xl font-bold">{counts.total}</div>
          <div className="text-xs text-th-text-muted">Total</div>
        </div>
        <div className="card text-center">
          <div className="text-2xl font-bold text-amber-400">{counts.pending}</div>
          <div className="text-xs text-th-text-muted">Pendientes</div>
        </div>
        <div className="card text-center">
          <div className="text-2xl font-bold text-emerald-400">{counts.confirmed}</div>
          <div className="text-xs text-th-text-muted">Confirmadas</div>
        </div>
        <div className="card text-center">
          <div className="text-2xl font-bold">{counts.pax}</div>
          <div className="text-xs text-th-text-muted">Personas</div>
        </div>
      </div>

      {reservations.length === 0 ? (
        <div className="card text-center text-th-text-muted">
          Sin reservas para este período.
        </div>
      ) : (
        <div className="space-y-3">
          {reservations.map((r) => {
            const dateStr = r.startsAt.toLocaleDateString("es-AR", {
              timeZone: tz,
              weekday: "short",
              day: "numeric",
              month: "short",
            });
            const timeStr = r.startsAt.toLocaleTimeString("es-AR", {
              timeZone: tz,
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            });

            return (
              <div key={r.id} className="card flex flex-wrap items-start gap-4">
                {/* Date + Time */}
                <div className="w-20 text-center shrink-0">
                  <div className="text-lg font-bold">{timeStr}</div>
                  <div className="text-xs text-th-text-muted">{dateStr}</div>
                  <div className="text-xs text-th-text-muted">{r.pax} pax</div>
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold">{r.contactName}</span>
                    <StatusBadge status={r.status} />
                    <span className="text-xs text-th-text-muted">
                      {SOURCE_LABELS[r.source] ?? r.source}
                    </span>
                    {r.customer && r.customer.visitsCount > 0 && (
                      <span className="text-xs text-brand-300">
                        {r.customer.visitsCount} visita(s)
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-th-text-muted mt-0.5">
                    {r.contactPhone}
                    {r.contactEmail && ` · ${r.contactEmail}`}
                  </div>
                  {r.table && (
                    <div className="text-xs text-th-text-muted mt-0.5">
                      Mesa {r.table.code}
                    </div>
                  )}
                  {r.notes && (
                    <div className="text-xs text-th-text-muted mt-1 italic">
                      {r.notes}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap gap-2 items-center">
                  {r.status === "PENDING" && (
                    <>
                      <SafeForm action={safeConfirmReservation}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="text-xs px-3 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700">
                          Confirmar
                        </button>
                      </SafeForm>
                      <SafeForm action={safeCancelReservation}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="text-xs text-red-400 hover:underline">
                          Cancelar
                        </button>
                      </SafeForm>
                    </>
                  )}
                  {r.status === "CONFIRMED" && (
                    <>
                      <SafeForm action={safeMarkArrived}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="text-xs px-3 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700">
                          Llegó
                        </button>
                      </SafeForm>
                      <SafeForm action={safeMarkNoShow}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="text-xs text-th-text-muted hover:underline">
                          No vino
                        </button>
                      </SafeForm>
                      <SafeForm action={safeCancelReservation}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="text-xs text-red-400 hover:underline">
                          Cancelar
                        </button>
                      </SafeForm>
                    </>
                  )}
                  {r.status === "ARRIVED" && (
                    <SafeForm action={safeCompleteReservation}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="text-xs px-3 py-1.5 rounded-md bg-zinc-700 text-white hover:bg-zinc-800">
                        Completar
                      </button>
                    </SafeForm>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
