/**
 * Centralized availability logic for reservations.
 * Pure functions — no DB access.
 */

export interface BusinessHourSlot {
  weekday: number; // 0=Sunday … 6=Saturday
  openTime: string; // "HH:mm"
  closeTime: string; // "HH:mm"
}

export interface SpecialDayInfo {
  date: string; // "YYYY-MM-DD"
  closed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

export interface ExistingReservation {
  startsAt: Date;
  durationMin: number;
  pax: number;
  status: string;
}

export interface TableInfo {
  id: string;
  seats: number;
  status: string;
}

export interface AvailabilityConfig {
  slotIntervalMin: number; // default 30
  defaultDurationMin: number; // default 90
  timezone: string; // e.g. "America/Argentina/Buenos_Aires"
}

export interface TimeSlot {
  time: string; // "HH:mm"
  available: boolean;
  availableSeats: number;
  shift: "lunch" | "dinner";
}

const DEFAULT_CONFIG: AvailabilityConfig = {
  slotIntervalMin: 30,
  defaultDurationMin: 90,
  timezone: "America/Argentina/Buenos_Aires",
};

function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function minutesToTime(mins: number): string {
  const h = Math.floor(((mins % 1440) + 1440) % 1440 / 60);
  const m = ((mins % 1440) + 1440) % 1440 % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Format a Date to "YYYY-MM-DD" in a given timezone.
 */
export function dateToLocalString(d: Date, tz: string): string {
  return d.toLocaleDateString("en-CA", { timeZone: tz }); // en-CA gives YYYY-MM-DD
}

/**
 * Get the weekday (0=Sunday) for a date string in the restaurant's timezone.
 */
function getWeekday(dateStr: string): number {
  const [y, mo, d] = dateStr.split("-").map(Number);
  return new Date(y, mo - 1, d).getDay();
}

/**
 * Build a Date from date + time + timezone.
 * This creates a proper UTC timestamp representing the local time.
 */
export function buildDateInTz(
  dateStr: string,
  timeStr: string,
  tz: string,
): Date {
  const utcRef = new Date(`${dateStr}T${timeStr}:00Z`);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(utcRef);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "0";

  const localInTz = new Date(
    `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}Z`,
  );
  const offset = localInTz.getTime() - utcRef.getTime();
  return new Date(utcRef.getTime() - offset);
}

/**
 * Parse a Date to local HH:mm in the restaurant's timezone.
 */
export function dateToLocalTime(d: Date, tz: string): string {
  return d.toLocaleTimeString("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Check if a shift crosses midnight (e.g. 19:30 → 01:00).
 */
function crossesMidnight(openTime: string, closeTime: string): boolean {
  return timeToMinutes(closeTime) <= timeToMinutes(openTime);
}

/**
 * Get the effective end time in minutes from the start of the opening day.
 * For midnight-crossing shifts, end is next day, so we add 1440.
 */
function effectiveCloseMinutes(
  openTime: string,
  closeTime: string,
): number {
  const close = timeToMinutes(closeTime);
  const open = timeToMinutes(openTime);
  return close <= open ? close + 1440 : close;
}

/**
 * Get business hour shifts for a specific date, considering special days.
 */
export function getShiftsForDate(
  dateStr: string,
  businessHours: BusinessHourSlot[],
  specialDays: SpecialDayInfo[],
): Array<{ openTime: string; closeTime: string; shift: "lunch" | "dinner" }> {
  const special = specialDays.find((sd) => sd.date === dateStr);

  if (special) {
    if (special.closed) return [];
    if (special.openTime && special.closeTime) {
      const openMin = timeToMinutes(special.openTime);
      return [
        {
          openTime: special.openTime,
          closeTime: special.closeTime,
          shift: openMin < 16 * 60 ? "lunch" : "dinner",
        },
      ];
    }
  }

  const weekday = getWeekday(dateStr);
  const dayHours = businessHours.filter((h) => h.weekday === weekday);

  return dayHours.map((h) => {
    const openMin = timeToMinutes(h.openTime);
    return {
      openTime: h.openTime,
      closeTime: h.closeTime,
      shift: (openMin < 16 * 60 ? "lunch" : "dinner") as "lunch" | "dinner",
    };
  });
}

/**
 * Check if a given local time falls within business hours for a date.
 */
export function isWithinBusinessHours(
  dateStr: string,
  timeStr: string,
  durationMin: number,
  businessHours: BusinessHourSlot[],
  specialDays: SpecialDayInfo[],
): boolean {
  const shifts = getShiftsForDate(dateStr, businessHours, specialDays);
  if (shifts.length === 0) return false;

  const startMin = timeToMinutes(timeStr);
  const endMin = startMin + durationMin;

  return shifts.some((s) => {
    const openMin = timeToMinutes(s.openTime);
    const closeMin = effectiveCloseMinutes(s.openTime, s.closeTime);
    if (startMin >= openMin && endMin <= closeMin) return true;
    if (closeMin > 1440 && startMin < openMin) {
      return startMin + 1440 >= openMin && endMin + 1440 <= closeMin;
    }
    return false;
  });
}

/**
 * Calculate available capacity for a given time slot.
 */
export function getCapacityForSlot(
  dateStr: string,
  timeStr: string,
  durationMin: number,
  existingReservations: ExistingReservation[],
  tables: TableInfo[],
  tz: string,
): number {
  const slotStart = buildDateInTz(dateStr, timeStr, tz);
  const slotEnd = new Date(slotStart.getTime() + durationMin * 60000);

  const activeTables = tables.filter((t) => t.status !== "OUT_OF_SERVICE");
  const totalSeats = activeTables.reduce((sum, t) => sum + t.seats, 0);

  const activeStatuses = ["PENDING", "CONFIRMED", "ARRIVED"];
  const overlapping = existingReservations.filter((r) => {
    if (!activeStatuses.includes(r.status)) return false;
    const rStart = r.startsAt;
    const rEnd = new Date(rStart.getTime() + r.durationMin * 60000);
    return rStart < slotEnd && rEnd > slotStart;
  });

  const occupiedSeats = overlapping.reduce((sum, r) => sum + r.pax, 0);
  return Math.max(0, totalSeats - occupiedSeats);
}

/**
 * Generate all available time slots for a given date.
 */
export function getAvailableSlots(
  dateStr: string,
  pax: number,
  businessHours: BusinessHourSlot[],
  specialDays: SpecialDayInfo[],
  existingReservations: ExistingReservation[],
  tables: TableInfo[],
  config: Partial<AvailabilityConfig> = {},
): TimeSlot[] {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const shifts = getShiftsForDate(dateStr, businessHours, specialDays);

  if (shifts.length === 0) return [];

  const slots: TimeSlot[] = [];

  for (const shift of shifts) {
    const openMin = timeToMinutes(shift.openTime);
    const closeMin = effectiveCloseMinutes(shift.openTime, shift.closeTime);
    const lastSlotMin = closeMin - cfg.defaultDurationMin;

    for (let m = openMin; m <= lastSlotMin; m += cfg.slotIntervalMin) {
      const timeStr = minutesToTime(m);
      const capacity = getCapacityForSlot(
        dateStr,
        timeStr,
        cfg.defaultDurationMin,
        existingReservations,
        tables,
        cfg.timezone,
      );

      slots.push({
        time: timeStr,
        available: capacity >= pax,
        availableSeats: capacity,
        shift: shift.shift,
      });
    }
  }

  return slots;
}

/**
 * Get "today" as YYYY-MM-DD in the restaurant's timezone.
 */
export function todayInTz(tz: string): string {
  return dateToLocalString(new Date(), tz);
}

/**
 * Check if a date string is in the past (in the restaurant's timezone).
 */
export function isDateInPast(dateStr: string, tz: string): boolean {
  const today = todayInTz(tz);
  return dateStr < today;
}

/**
 * Check if a specific date+time is in the past.
 */
export function isDateTimeInPast(
  dateStr: string,
  timeStr: string,
  tz: string,
): boolean {
  const dt = buildDateInTz(dateStr, timeStr, tz);
  return dt.getTime() < Date.now();
}
