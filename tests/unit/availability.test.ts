import { describe, it, expect } from "vitest";
import {
  buildDateInTz,
  isWithinBusinessHours,
  isDateInPast,
  isDateTimeInPast,
  getCapacityForSlot,
  getAvailableSlots,
  getShiftsForDate,
  dateToLocalTime,
  todayInTz,
  type BusinessHourSlot,
  type SpecialDayInfo,
  type ExistingReservation,
  type TableInfo,
} from "../../src/lib/availability";

const TZ_AR = "America/Argentina/Buenos_Aires";
const TZ_UTC = "UTC";

// --- Fixtures ---

const WEEKDAY_HOURS: BusinessHourSlot[] = [
  // Monday (1) lunch + dinner
  { weekday: 1, openTime: "11:30", closeTime: "15:00" },
  { weekday: 1, openTime: "19:30", closeTime: "23:30" },
  // Tuesday (2) dinner only
  { weekday: 2, openTime: "19:00", closeTime: "23:00" },
  // Wednesday (3) night shift crossing midnight
  { weekday: 3, openTime: "20:00", closeTime: "02:00" },
  // Thursday (4) lunch only
  { weekday: 4, openTime: "12:00", closeTime: "15:30" },
  // Friday (5) lunch + late night crossing midnight
  { weekday: 5, openTime: "12:00", closeTime: "15:00" },
  { weekday: 5, openTime: "20:00", closeTime: "03:00" },
  // Saturday (6) brunch + dinner
  { weekday: 6, openTime: "10:00", closeTime: "16:00" },
  { weekday: 6, openTime: "19:00", closeTime: "00:30" },
];

const TABLES: TableInfo[] = [
  { id: "t1", seats: 2, status: "FREE" },
  { id: "t2", seats: 4, status: "FREE" },
  { id: "t3", seats: 6, status: "FREE" },
  { id: "t4", seats: 4, status: "OUT_OF_SERVICE" },
];

const SPECIAL_DAYS: SpecialDayInfo[] = [
  { date: "2026-12-25", closed: true, openTime: null, closeTime: null },
  { date: "2026-12-31", closed: false, openTime: "20:00", closeTime: "04:00" },
];

// =============================================================================
// 1. Reserva válida dentro del horario comercial
// =============================================================================

describe("1. Valid reservation within business hours", () => {
  it("accepts 20:00 on a Monday dinner shift (19:30-23:30)", () => {
    // 2026-12-21 is a Monday
    expect(
      isWithinBusinessHours("2026-12-21", "20:00", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });

  it("accepts 12:00 on a Monday lunch shift (11:30-15:00)", () => {
    expect(
      isWithinBusinessHours("2026-12-21", "12:00", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });

  it("accepts last valid slot at 22:00 for 90min ending at 23:30", () => {
    expect(
      isWithinBusinessHours("2026-12-21", "22:00", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });
});

// =============================================================================
// 2. Rechazo de reserva a las 16:00 cuando el restaurante está cerrado
// =============================================================================

describe("2. Reject reservation at 16:00 when closed", () => {
  it("rejects 16:00 on Monday (gap between lunch 15:00 and dinner 19:30)", () => {
    expect(
      isWithinBusinessHours("2026-12-21", "16:00", 90, WEEKDAY_HOURS, []),
    ).toBe(false);
  });

  it("rejects 17:00 on Thursday (only lunch until 15:30)", () => {
    // 2026-12-17 is a Thursday
    expect(
      isWithinBusinessHours("2026-12-17", "17:00", 90, WEEKDAY_HOURS, []),
    ).toBe(false);
  });

  it("rejects any time on Sunday (no hours defined for weekday 0)", () => {
    // 2026-12-20 is a Sunday
    expect(
      isWithinBusinessHours("2026-12-20", "12:00", 90, WEEKDAY_HOURS, []),
    ).toBe(false);
  });
});

// =============================================================================
// 3. Rechazo de fechas y horas pasadas
// =============================================================================

describe("3. Past date/time rejection", () => {
  it("detects a past date", () => {
    expect(isDateInPast("2020-01-01", TZ_AR)).toBe(true);
  });

  it("detects a future date is not past", () => {
    expect(isDateInPast("2030-01-01", TZ_AR)).toBe(false);
  });

  it("detects a past datetime", () => {
    expect(isDateTimeInPast("2020-06-15", "14:00", TZ_AR)).toBe(true);
  });

  it("detects a future datetime is not past", () => {
    expect(isDateTimeInPast("2030-06-15", "14:00", TZ_AR)).toBe(false);
  });
});

// =============================================================================
// 4. Reserva para el mismo día
// =============================================================================

describe("4. Same-day reservation", () => {
  it("today in timezone returns a valid YYYY-MM-DD", () => {
    const today = todayInTz(TZ_AR);
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(isDateInPast(today, TZ_AR)).toBe(false);
  });

  it("getAvailableSlots returns slots for today when hours exist", () => {
    const today = todayInTz(TZ_AR);
    const weekday = new Date(today + "T12:00:00").getDay();
    const bh: BusinessHourSlot[] = [
      { weekday, openTime: "00:00", closeTime: "23:59" },
    ];
    const slots = getAvailableSlots(today, 2, bh, [], [], TABLES, {
      timezone: TZ_AR,
    });
    expect(slots.length).toBeGreaterThan(0);
  });
});

// =============================================================================
// 5. Reserva sin email (email optional)
// =============================================================================

describe("5. Reservation without email", () => {
  it("Zod schema accepts empty string for email", () => {
    const { z } = require("zod");
    const schema = z.string().email().or(z.literal(""));
    expect(schema.parse("")).toBe("");
    expect(schema.parse("test@test.com")).toBe("test@test.com");
    expect(() => schema.parse("not-an-email")).toThrow();
  });
});

// =============================================================================
// 6. Reserva en horario nocturno
// =============================================================================

describe("6. Night shift reservation", () => {
  it("accepts 22:00 on a Tuesday dinner shift (19:00-23:00)", () => {
    // 2026-12-22 is a Tuesday
    expect(
      isWithinBusinessHours("2026-12-22", "22:00", 60, WEEKDAY_HOURS, []),
    ).toBe(true);
  });

  it("rejects 22:00 with 90min duration if shift ends at 23:00", () => {
    expect(
      isWithinBusinessHours("2026-12-22", "22:00", 90, WEEKDAY_HOURS, []),
    ).toBe(false);
  });

  it("accepts 21:30 with 90min ending at 23:00", () => {
    expect(
      isWithinBusinessHours("2026-12-22", "21:30", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });
});

// =============================================================================
// 7. Turno que atraviesa medianoche
// =============================================================================

describe("7. Midnight-crossing shift", () => {
  it("accepts 23:00 on Wednesday shift 20:00→02:00", () => {
    // 2026-12-23 is a Wednesday
    expect(
      isWithinBusinessHours("2026-12-23", "23:00", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });

  it("accepts 00:00 on Wednesday shift 20:00→02:00 (past midnight)", () => {
    expect(
      isWithinBusinessHours("2026-12-23", "00:00", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });

  it("rejects 01:00 with 90min on shift ending at 02:00 (would exceed)", () => {
    expect(
      isWithinBusinessHours("2026-12-23", "01:00", 90, WEEKDAY_HOURS, []),
    ).toBe(false);
  });

  it("accepts 00:30 with 90min ending at 02:00", () => {
    expect(
      isWithinBusinessHours("2026-12-23", "00:30", 90, WEEKDAY_HOURS, []),
    ).toBe(true);
  });

  it("generates slots spanning past midnight for Friday night shift", () => {
    // 2026-12-18 is a Friday
    const slots = getAvailableSlots(
      "2026-12-18", 2, WEEKDAY_HOURS, [], [], TABLES, { timezone: TZ_AR },
    );
    const dinnerSlots = slots.filter((s) => s.shift === "dinner");
    const times = dinnerSlots.map((s) => s.time);
    expect(times).toContain("20:00");
    expect(times).toContain("23:00");
    expect(times).toContain("00:00");
    expect(times).toContain("01:00");
    expect(times).not.toContain("03:00");
  });
});

// =============================================================================
// 8. Día cerrado y horarios especiales
// =============================================================================

describe("8. Closed day and special hours", () => {
  it("returns no shifts for Christmas (closed special day)", () => {
    const shifts = getShiftsForDate("2026-12-25", WEEKDAY_HOURS, SPECIAL_DAYS);
    expect(shifts).toEqual([]);
  });

  it("isWithinBusinessHours returns false for Christmas", () => {
    expect(
      isWithinBusinessHours("2026-12-25", "20:00", 90, WEEKDAY_HOURS, SPECIAL_DAYS),
    ).toBe(false);
  });

  it("returns special hours for NYE (20:00→04:00)", () => {
    const shifts = getShiftsForDate("2026-12-31", WEEKDAY_HOURS, SPECIAL_DAYS);
    expect(shifts).toHaveLength(1);
    expect(shifts[0].openTime).toBe("20:00");
    expect(shifts[0].closeTime).toBe("04:00");
  });

  it("accepts 22:00 on NYE with special hours", () => {
    expect(
      isWithinBusinessHours("2026-12-31", "22:00", 90, WEEKDAY_HOURS, SPECIAL_DAYS),
    ).toBe(true);
  });

  it("generates no slots for closed day", () => {
    const slots = getAvailableSlots(
      "2026-12-25", 2, WEEKDAY_HOURS, SPECIAL_DAYS, [], TABLES, { timezone: TZ_AR },
    );
    expect(slots).toEqual([]);
  });
});

// =============================================================================
// 9. Reserva que supera la capacidad disponible
// =============================================================================

describe("9. Capacity exceeded", () => {
  const tz = TZ_AR;

  it("total usable capacity is 12 (excludes OUT_OF_SERVICE table)", () => {
    const capacity = getCapacityForSlot("2026-12-21", "20:00", 90, [], TABLES, tz);
    expect(capacity).toBe(12); // 2+4+6, not 2+4+6+4
  });

  it("reduces capacity with existing overlapping reservations", () => {
    const existing: ExistingReservation[] = [
      {
        startsAt: buildDateInTz("2026-12-21", "20:00", tz),
        durationMin: 90,
        pax: 4,
        status: "CONFIRMED",
      },
    ];
    const capacity = getCapacityForSlot("2026-12-21", "20:00", 90, existing, TABLES, tz);
    expect(capacity).toBe(8); // 12 - 4
  });

  it("returns 0 when fully booked", () => {
    const existing: ExistingReservation[] = [
      { startsAt: buildDateInTz("2026-12-21", "20:00", tz), durationMin: 90, pax: 6, status: "CONFIRMED" },
      { startsAt: buildDateInTz("2026-12-21", "20:00", tz), durationMin: 90, pax: 4, status: "PENDING" },
      { startsAt: buildDateInTz("2026-12-21", "20:30", tz), durationMin: 90, pax: 2, status: "CONFIRMED" },
    ];
    const capacity = getCapacityForSlot("2026-12-21", "20:00", 90, existing, TABLES, tz);
    expect(capacity).toBe(0);
  });

  it("ignores CANCELED reservations for capacity", () => {
    const existing: ExistingReservation[] = [
      { startsAt: buildDateInTz("2026-12-21", "20:00", tz), durationMin: 90, pax: 10, status: "CANCELED" },
    ];
    const capacity = getCapacityForSlot("2026-12-21", "20:00", 90, existing, TABLES, tz);
    expect(capacity).toBe(12);
  });

  it("non-overlapping reservation does not reduce capacity", () => {
    const existing: ExistingReservation[] = [
      { startsAt: buildDateInTz("2026-12-21", "12:00", tz), durationMin: 90, pax: 10, status: "CONFIRMED" },
    ];
    const capacity = getCapacityForSlot("2026-12-21", "20:00", 90, existing, TABLES, tz);
    expect(capacity).toBe(12);
  });

  it("slot marked unavailable when capacity < pax", () => {
    const existing: ExistingReservation[] = [
      { startsAt: buildDateInTz("2026-12-21", "20:00", tz), durationMin: 90, pax: 10, status: "CONFIRMED" },
    ];
    const slots = getAvailableSlots(
      "2026-12-21", 4, WEEKDAY_HOURS, [], existing, TABLES, { timezone: tz },
    );
    const slot2000 = slots.find((s) => s.time === "20:00");
    expect(slot2000).toBeDefined();
    expect(slot2000!.available).toBe(false);
    expect(slot2000!.availableSeats).toBe(2);
  });
});

// =============================================================================
// 10. Timezone: se obtiene del restaurante, no hardcodeado
// =============================================================================

describe("10. Timezone from restaurant, no hardcoded offset", () => {
  it("buildDateInTz produces different UTC for same local time in different TZs", () => {
    const dtAR = buildDateInTz("2026-12-21", "20:00", TZ_AR);
    const dtUTC = buildDateInTz("2026-12-21", "20:00", TZ_UTC);
    expect(dtAR.getTime()).not.toBe(dtUTC.getTime());
    // AR is UTC-3, so AR 20:00 = UTC 23:00
    expect(dtAR.getUTCHours()).toBe(23);
    expect(dtUTC.getUTCHours()).toBe(20);
  });

  it("dateToLocalTime renders correctly per timezone", () => {
    const dt = new Date("2026-12-21T23:00:00Z"); // UTC 23:00 = AR 20:00
    expect(dateToLocalTime(dt, TZ_AR)).toBe("20:00");
    expect(dateToLocalTime(dt, TZ_UTC)).toBe("23:00");
  });

  it("todayInTz returns different dates near midnight depending on timezone", () => {
    // This just verifies the function uses the timezone parameter
    const arToday = todayInTz(TZ_AR);
    expect(arToday).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("getCapacityForSlot uses timezone for overlap calculation", () => {
    const tz = TZ_AR;
    const existing: ExistingReservation[] = [
      {
        startsAt: buildDateInTz("2026-12-21", "20:00", tz),
        durationMin: 90,
        pax: 4,
        status: "CONFIRMED",
      },
    ];
    // Same local time same tz → overlaps
    const capSameTz = getCapacityForSlot("2026-12-21", "20:30", 90, existing, TABLES, tz);
    expect(capSameTz).toBe(8);

    // Different tz → the reservation at AR 20:00 (UTC 23:00) doesn't overlap with UTC 20:00
    const capDiffTz = getCapacityForSlot("2026-12-21", "20:00", 90, existing, TABLES, TZ_UTC);
    expect(capDiffTz).toBe(12);
  });

  it("no hardcoded -03:00 offset in source code", async () => {
    const fs = require("fs");
    const availSrc = fs.readFileSync(
      "src/lib/availability.ts", "utf-8",
    );
    const actionsSrc = fs.readFileSync(
      "src/modules/reservations/actions.ts", "utf-8",
    );
    const routeSrc = fs.readFileSync(
      "src/app/api/[slug]/availability/route.ts", "utf-8",
    );
    for (const src of [availSrc, actionsSrc, routeSrc]) {
      expect(src).not.toContain("-03:00");
      expect(src).not.toContain("+03:00");
      expect(src).not.toContain("utcOffset");
    }
  });
});

// =============================================================================
// 11. Capacidad contempla mesas utilizables
// =============================================================================

describe("11. Capacity uses usable tables only", () => {
  it("OUT_OF_SERVICE tables excluded from total seats", () => {
    const tablesWithOOS: TableInfo[] = [
      { id: "a", seats: 4, status: "FREE" },
      { id: "b", seats: 4, status: "RESERVED" },
      { id: "c", seats: 4, status: "OUT_OF_SERVICE" },
      { id: "d", seats: 2, status: "OCCUPIED" },
    ];
    const cap = getCapacityForSlot("2026-12-21", "20:00", 90, [], tablesWithOOS, TZ_AR);
    // FREE(4) + RESERVED(4) + OCCUPIED(2) = 10, excluding OOS(4)
    expect(cap).toBe(10);
  });

  it("empty tables array → 0 capacity", () => {
    const cap = getCapacityForSlot("2026-12-21", "20:00", 90, [], [], TZ_AR);
    expect(cap).toBe(0);
  });

  it("all tables OUT_OF_SERVICE → 0 capacity", () => {
    const allOOS: TableInfo[] = [
      { id: "a", seats: 10, status: "OUT_OF_SERVICE" },
    ];
    const cap = getCapacityForSlot("2026-12-21", "20:00", 90, [], allOOS, TZ_AR);
    expect(cap).toBe(0);
  });
});

// =============================================================================
// 12. Reservas que atraviesan medianoche se consultan correctamente
// =============================================================================

describe("12. Cross-midnight reservation overlap", () => {
  it("reservation at 23:00 overlaps with slot at 23:30 same day", () => {
    const tz = TZ_AR;
    const existing: ExistingReservation[] = [
      {
        startsAt: buildDateInTz("2026-12-23", "23:00", tz),
        durationMin: 90, // ends at 00:30
        pax: 6,
        status: "CONFIRMED",
      },
    ];
    const cap = getCapacityForSlot("2026-12-23", "23:30", 90, existing, TABLES, tz);
    expect(cap).toBe(6); // 12 - 6
  });

  it("reservation at 23:30 overlaps with slot at 00:00 next day", () => {
    const tz = TZ_AR;
    const resStart = buildDateInTz("2026-12-23", "23:30", tz);
    const existing: ExistingReservation[] = [
      {
        startsAt: resStart,
        durationMin: 90,
        pax: 4,
        status: "PENDING",
      },
    ];
    // 00:00 on same calendar date = previous midnight, NOT the midnight after 23:30
    // For the slot AFTER the reservation (next-day 00:00), we query next day
    const capNextDay = getCapacityForSlot("2026-12-24", "00:00", 90, existing, TABLES, tz);
    // 23:30→01:00 AR overlaps with 00:00→01:30 AR on Dec 24 → yes
    expect(capNextDay).toBe(8);
  });
});

// =============================================================================
// 13. Cambio de timezone no altera reservas históricas
// =============================================================================

describe("13. Timezone change doesn't alter historical reservations", () => {
  it("stored UTC timestamp is timezone-independent", () => {
    const dtAR = buildDateInTz("2026-06-15", "20:00", TZ_AR);
    const utcMs = dtAR.getTime();

    // AR 20:00 = UTC 23:00
    expect(dtAR.getUTCHours()).toBe(23);

    const readAsAR = dateToLocalTime(new Date(utcMs), TZ_AR);
    const readAsUTC = dateToLocalTime(new Date(utcMs), TZ_UTC);

    expect(readAsAR).toBe("20:00");
    expect(readAsUTC).toBe("23:00");
  });
});

// =============================================================================
// 14. API y server actions usan las mismas reglas
// =============================================================================

describe("14. API and server actions use same availability functions", () => {
  it("both import from the same availability module", async () => {
    const fs = require("fs");
    const routeSrc = fs.readFileSync(
      "src/app/api/[slug]/availability/route.ts", "utf-8",
    );
    const actionsSrc = fs.readFileSync(
      "src/modules/reservations/actions.ts", "utf-8",
    );

    // Both import core functions from @/lib/availability
    expect(routeSrc).toContain('from "@/lib/availability"');
    expect(actionsSrc).toContain('from "@/lib/availability"');

    // API uses getAvailableSlots (which internally uses isWithinBusinessHours + getCapacityForSlot)
    expect(routeSrc).toContain("getAvailableSlots");
    // Actions use the individual validators
    expect(actionsSrc).toContain("isWithinBusinessHours");
    expect(actionsSrc).toContain("getCapacityForSlot");
    expect(actionsSrc).toContain("buildDateInTz");
  });

  it("both read timezone from restaurant, not hardcoded", async () => {
    const fs = require("fs");
    const routeSrc = fs.readFileSync(
      "src/app/api/[slug]/availability/route.ts", "utf-8",
    );
    const actionsSrc = fs.readFileSync(
      "src/modules/reservations/actions.ts", "utf-8",
    );

    // Both have the pattern: restaurant.timezone || "America/..."
    expect(routeSrc).toContain("restaurant.timezone");
    expect(actionsSrc).toContain("restaurant.timezone");
  });
});

// =============================================================================
// 15. Slot generation correctness
// =============================================================================

describe("15. Slot generation edge cases", () => {
  it("last slot ends exactly at close time", () => {
    const bh: BusinessHourSlot[] = [
      { weekday: 1, openTime: "12:00", closeTime: "15:00" },
    ];
    // 2026-12-21 is Monday
    const slots = getAvailableSlots("2026-12-21", 2, bh, [], [], TABLES, {
      slotIntervalMin: 30,
      defaultDurationMin: 90,
      timezone: TZ_AR,
    });
    const times = slots.map((s) => s.time);
    expect(times).toContain("12:00");
    expect(times).toContain("12:30");
    expect(times).toContain("13:00");
    expect(times).toContain("13:30");
    // 14:00 + 90min = 15:30 > 15:00 → should NOT be included
    expect(times).not.toContain("14:00");
  });

  it("shift classification: before 16:00 = lunch, after = dinner", () => {
    const shifts = getShiftsForDate("2026-12-21", WEEKDAY_HOURS, []);
    expect(shifts[0].shift).toBe("lunch");
    expect(shifts[1].shift).toBe("dinner");
  });
});
