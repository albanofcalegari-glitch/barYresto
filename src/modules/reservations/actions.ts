"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/db/client";
import { assertPermission } from "@/lib/rbac";
import { requireCurrentRestaurant } from "@/lib/tenant";
import type { ReservationSource } from "@prisma/client";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { headers } from "next/headers";
import {
  buildDateInTz,
  isWithinBusinessHours,
  isDateTimeInPast,
  getCapacityForSlot,
  type BusinessHourSlot,
  type SpecialDayInfo,
  type ExistingReservation,
  type TableInfo,
} from "@/lib/availability";

// =============================================================================
// SCHEMAS
// =============================================================================

const publicReservationSchema = z.object({
  contactName: z.string().min(2).max(80),
  contactPhone: z.string().min(6).max(30),
  contactEmail: z.string().email().or(z.literal("")),
  pax: z.coerce.number().int().min(1).max(50),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().max(500).optional(),
});

const backofficeReservationSchema = publicReservationSchema.extend({
  source: z.enum(["BACKOFFICE", "PHONE", "WHATSAPP"]).default("BACKOFFICE"),
  tableId: z.string().optional(),
});

// =============================================================================
// PUBLIC — create reservation from the public site
// =============================================================================

export async function createPublicReservation(
  slug: string,
  formData: FormData,
) {
  const ip = getClientIp(await headers());
  rateLimit(`reservation-ip:${ip}`, { windowMs: 60 * 60_000, max: 20 });

  const contactEmail = String(formData.get("contactEmail") ?? "").toLowerCase();
  rateLimit(`reservation:${contactEmail || slug}`, { windowMs: 60 * 60_000, max: 10 });

  const restaurant = await prisma.restaurant.findUnique({
    where: { slug },
  });
  if (!restaurant || restaurant.status === "SUSPENDED") {
    throw new Error("Restaurante no encontrado");
  }

  const parsed = publicReservationSchema.parse({
    contactName: String(formData.get("contactName") ?? ""),
    contactPhone: String(formData.get("contactPhone") ?? ""),
    contactEmail: formData.get("contactEmail")
      ? String(formData.get("contactEmail"))
      : "",
    pax: formData.get("pax"),
    date: String(formData.get("date") ?? ""),
    time: String(formData.get("time") ?? ""),
    notes: formData.get("notes") ? String(formData.get("notes")) : undefined,
  });

  const tz = restaurant.timezone || "America/Argentina/Buenos_Aires";
  const startsAt = buildDateInTz(parsed.date, parsed.time, tz);

  if (isDateTimeInPast(parsed.date, parsed.time, tz)) {
    throw new Error("No se puede reservar en un horario pasado");
  }

  const [businessHours, specialDays, existingRes, tables] = await Promise.all([
    prisma.businessHours.findMany({
      where: { restaurantId: restaurant.id },
      select: { weekday: true, openTime: true, closeTime: true },
    }),
    prisma.specialDay.findMany({
      where: { restaurantId: restaurant.id },
      select: { date: true, closed: true, openTime: true, closeTime: true },
    }),
    prisma.reservation.findMany({
      where: {
        restaurantId: restaurant.id,
        status: { in: ["PENDING", "CONFIRMED", "ARRIVED"] },
        startsAt: {
          gte: new Date(new Date(`${parsed.date}T00:00:00Z`).getTime() - 86400000),
          lt: new Date(new Date(`${parsed.date}T23:59:59Z`).getTime() + 86400000),
        },
      },
      select: { startsAt: true, durationMin: true, pax: true, status: true },
    }),
    prisma.table.findMany({
      where: { restaurantId: restaurant.id },
      select: { id: true, seats: true, status: true },
    }),
  ]);

  const bhSlots: BusinessHourSlot[] = businessHours;
  const sdInfo: SpecialDayInfo[] = specialDays.map((sd) => ({
    date: sd.date.toISOString().split("T")[0],
    closed: sd.closed,
    openTime: sd.openTime,
    closeTime: sd.closeTime,
  }));

  if (bhSlots.length > 0) {
    const durationMin = 90;
    if (!isWithinBusinessHours(parsed.date, parsed.time, durationMin, bhSlots, sdInfo)) {
      throw new Error("El horario seleccionado está fuera del horario de atención");
    }

    const resInfo: ExistingReservation[] = existingRes;
    const tblInfo: TableInfo[] = tables;
    const capacity = getCapacityForSlot(
      parsed.date, parsed.time, durationMin, resInfo, tblInfo, tz,
    );
    if (capacity < parsed.pax) {
      throw new Error("No hay capacidad disponible para ese horario y cantidad de personas");
    }
  }

  let customerId: string | null = null;
  if (parsed.contactEmail) {
    const customer = await prisma.customer.upsert({
      where: {
        restaurantId_email: {
          restaurantId: restaurant.id,
          email: parsed.contactEmail,
        },
      },
      create: {
        restaurantId: restaurant.id,
        name: parsed.contactName,
        phone: parsed.contactPhone || null,
        email: parsed.contactEmail,
      },
      update: {
        name: parsed.contactName,
        ...(parsed.contactPhone ? { phone: parsed.contactPhone } : {}),
      },
    });
    customerId = customer.id;
  }

  const reservation = await prisma.reservation.create({
    data: {
      restaurantId: restaurant.id,
      customerId,
      startsAt,
      pax: parsed.pax,
      contactName: parsed.contactName,
      contactPhone: parsed.contactPhone,
      contactEmail: parsed.contactEmail || null,
      notes: parsed.notes ?? null,
      source: "WEB",
      status: "PENDING",
    },
  });

  revalidatePath("/admin/reservas");
  return reservation.publicToken;
}

// =============================================================================
// BACKOFFICE — create reservation manually
// =============================================================================

export async function createBackofficeReservation(formData: FormData) {
  await assertPermission("reservation.create");
  const { restaurant, session } = await requireCurrentRestaurant();

  const parsed = backofficeReservationSchema.parse({
    contactName: String(formData.get("contactName") ?? ""),
    contactPhone: String(formData.get("contactPhone") ?? ""),
    contactEmail: formData.get("contactEmail")
      ? String(formData.get("contactEmail"))
      : "",
    pax: formData.get("pax"),
    date: String(formData.get("date") ?? ""),
    time: String(formData.get("time") ?? ""),
    notes: formData.get("notes") ? String(formData.get("notes")) : undefined,
    source: formData.get("source") ?? "BACKOFFICE",
    tableId: formData.get("tableId") ? String(formData.get("tableId")) : undefined,
  });

  const tz = restaurant.timezone || "America/Argentina/Buenos_Aires";
  const startsAt = buildDateInTz(parsed.date, parsed.time, tz);

  if (parsed.tableId) {
    const table = await prisma.table.findFirst({
      where: { id: parsed.tableId, restaurantId: restaurant.id },
    });
    if (!table) throw new Error("Mesa no encontrada");
  }

  let customerId: string | null = null;
  if (parsed.contactEmail) {
    const customer = await prisma.customer.upsert({
      where: {
        restaurantId_email: {
          restaurantId: restaurant.id,
          email: parsed.contactEmail,
        },
      },
      create: {
        restaurantId: restaurant.id,
        name: parsed.contactName,
        phone: parsed.contactPhone || null,
        email: parsed.contactEmail,
      },
      update: {
        name: parsed.contactName,
        ...(parsed.contactPhone ? { phone: parsed.contactPhone } : {}),
      },
    });
    customerId = customer.id;
  }

  await prisma.reservation.create({
    data: {
      restaurantId: restaurant.id,
      customerId,
      tableId: parsed.tableId || null,
      startsAt,
      pax: parsed.pax,
      contactName: parsed.contactName,
      contactPhone: parsed.contactPhone,
      contactEmail: parsed.contactEmail || null,
      notes: parsed.notes ?? null,
      source: parsed.source as ReservationSource,
      status: "CONFIRMED",
      confirmedAt: new Date(),
      createdBy: session.user.id,
    },
  });

  revalidatePath("/admin/reservas");
}

// =============================================================================
// STATUS TRANSITIONS
// =============================================================================

export async function confirmReservation(formData: FormData) {
  await assertPermission("reservation.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  await prisma.reservation.updateMany({
    where: { id, restaurantId: restaurant.id, status: "PENDING" },
    data: { status: "CONFIRMED", confirmedAt: new Date() },
  });
  revalidatePath("/admin/reservas");
}

export async function cancelReservation(formData: FormData) {
  await assertPermission("reservation.cancel");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  await prisma.reservation.updateMany({
    where: {
      id,
      restaurantId: restaurant.id,
      status: { in: ["PENDING", "CONFIRMED"] },
    },
    data: { status: "CANCELED", canceledAt: new Date() },
  });
  revalidatePath("/admin/reservas");
}

export async function markArrived(formData: FormData) {
  await assertPermission("reservation.checkin");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  await prisma.reservation.updateMany({
    where: { id, restaurantId: restaurant.id, status: "CONFIRMED" },
    data: { status: "ARRIVED", arrivedAt: new Date() },
  });
  revalidatePath("/admin/reservas");
}

export async function markNoShow(formData: FormData) {
  await assertPermission("reservation.checkin");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  await prisma.reservation.updateMany({
    where: { id, restaurantId: restaurant.id, status: "CONFIRMED" },
    data: { status: "NO_SHOW" },
  });
  revalidatePath("/admin/reservas");
}

export async function completeReservation(formData: FormData) {
  await assertPermission("reservation.checkin");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");

  const reservation = await prisma.reservation.findFirst({
    where: { id, restaurantId: restaurant.id, status: "ARRIVED" },
  });
  if (!reservation) return;

  await prisma.$transaction([
    prisma.reservation.update({
      where: { id },
      data: { status: "COMPLETED" },
    }),
    ...(reservation.customerId
      ? [
          prisma.customer.update({
            where: { id: reservation.customerId },
            data: {
              visitsCount: { increment: 1 },
              lastVisitAt: new Date(),
            },
          }),
        ]
      : []),
  ]);
  revalidatePath("/admin/reservas");
}

// =============================================================================
// ASSIGN TABLE
// =============================================================================

export async function assignTable(formData: FormData) {
  await assertPermission("reservation.edit");
  const { restaurant } = await requireCurrentRestaurant();
  const id = String(formData.get("id") ?? "");
  const tableId = String(formData.get("tableId") ?? "") || null;

  if (tableId) {
    const table = await prisma.table.findFirst({
      where: { id: tableId, restaurantId: restaurant.id },
    });
    if (!table) throw new Error("Mesa no encontrada");
  }

  await prisma.reservation.updateMany({
    where: { id, restaurantId: restaurant.id },
    data: { tableId },
  });
  revalidatePath("/admin/reservas");
}

// =============================================================================
// PUBLIC — cancel by token
// =============================================================================

export async function cancelByToken(token: string) {
  const reservation = await prisma.reservation.findUnique({
    where: { publicToken: token },
  });
  if (!reservation) throw new Error("Reserva no encontrada");
  if (!["PENDING", "CONFIRMED"].includes(reservation.status)) {
    throw new Error("Esta reserva ya no se puede cancelar");
  }

  await prisma.reservation.update({
    where: { id: reservation.id },
    data: { status: "CANCELED", canceledAt: new Date() },
  });
  revalidatePath("/admin/reservas");
}
