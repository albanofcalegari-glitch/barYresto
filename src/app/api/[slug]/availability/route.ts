import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/db/client";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { headers } from "next/headers";
import {
  getAvailableSlots,
  todayInTz,
  isDateInPast,
  type BusinessHourSlot,
  type SpecialDayInfo,
  type ExistingReservation,
  type TableInfo,
} from "@/lib/availability";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const ip = getClientIp(await headers());
  try {
    rateLimit(`avail-ip:${ip}`, { windowMs: 60_000, max: 60 });
  } catch {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { slug } = await params;
  const { searchParams } = request.nextUrl;
  const date = searchParams.get("date");
  const pax = Number(searchParams.get("pax") || "2");

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }
  if (pax < 1 || pax > 50) {
    return NextResponse.json({ error: "Invalid pax" }, { status: 400 });
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { slug },
    select: { id: true, timezone: true, status: true },
  });

  if (!restaurant || restaurant.status === "SUSPENDED") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const tz = restaurant.timezone || "America/Argentina/Buenos_Aires";

  if (isDateInPast(date, tz)) {
    return NextResponse.json({ slots: [], closed: false, past: true });
  }

  const [businessHours, specialDays, reservations, tables] = await Promise.all([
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
          gte: new Date(new Date(`${date}T00:00:00Z`).getTime() - 86400000),
          lt: new Date(new Date(`${date}T23:59:59Z`).getTime() + 86400000),
        },
      },
      select: { startsAt: true, durationMin: true, pax: true, status: true },
    }),
    prisma.table.findMany({
      where: { restaurantId: restaurant.id },
      select: { id: true, seats: true, status: true },
    }),
  ]);

  const bhSlots: BusinessHourSlot[] = businessHours.map((h) => ({
    weekday: h.weekday,
    openTime: h.openTime,
    closeTime: h.closeTime,
  }));

  const sdInfo: SpecialDayInfo[] = specialDays.map((sd) => ({
    date: sd.date.toISOString().split("T")[0],
    closed: sd.closed,
    openTime: sd.openTime,
    closeTime: sd.closeTime,
  }));

  const existingRes: ExistingReservation[] = reservations.map((r) => ({
    startsAt: r.startsAt,
    durationMin: r.durationMin,
    pax: r.pax,
    status: r.status,
  }));

  const tableInfo: TableInfo[] = tables.map((t) => ({
    id: t.id,
    seats: t.seats,
    status: t.status,
  }));

  const slots = getAvailableSlots(
    date,
    pax,
    bhSlots,
    sdInfo,
    existingRes,
    tableInfo,
    { timezone: tz },
  );

  const today = todayInTz(tz);
  const now = new Date();
  const filteredSlots =
    date === today
      ? slots.filter((s) => {
          const [h, m] = s.time.split(":").map(Number);
          const slotDate = new Date(now);
          slotDate.setHours(h, m, 0, 0);
          const nowLocal = new Date(
            now.toLocaleString("en-US", { timeZone: tz }),
          );
          const slotLocal = new Date(
            `${date}T${s.time}:00`,
          );
          return slotLocal > nowLocal;
        })
      : slots;

  return NextResponse.json({
    slots: filteredSlots,
    closed: bhSlots.length === 0 && sdInfo.length === 0,
  });
}
