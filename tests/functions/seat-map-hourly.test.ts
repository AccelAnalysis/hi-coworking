import { describe, expect, it } from "vitest";
import {
  EMPTY_SEAT_MAP_PRICING_CONFIG,
  SEAT_MAP_BUSINESS_DAY_END_MINUTES,
  SeatMapPricingError,
  facilityClock,
  hourlyDeskPrice,
  priceSeatMapBooking,
  seatMapBlockStarted,
  seatMapHourlyEndOptions,
  seatMapHourlyLatestEndMinutes,
  seatMapHourlyViolation,
  seatMapHourlyWindow,
  seatMapReceiptLines,
  sumReceiptLines,
  underwayHalfDay,
  windowFor,
} from "../../apps/functions/src/payments/seatMapPricing";
import { priceDeskSegments } from "../../apps/functions/src/payments/deskPricing";

/** Wed Dec 2, 2026 at hh:mm in Carrollton (EST, UTC-5). */
const at = (h: number, m = 0) => Date.UTC(2026, 11, 2, h + 5, m);
const TODAY = "2026-12-02";
const config = EMPTY_SEAT_MAP_PRICING_CONFIG;

describe("mid-block hourly window (Jonathan, Dec 2, 2026)", () => {
  it("reads the facility clock in America/New_York", () => {
    expect(facilityClock(at(10, 15))).toEqual({ date: TODAY, minutes: 615 });
    // 11:30 PM ET is already the next UTC day.
    expect(facilityClock(Date.UTC(2026, 11, 3, 4, 30))).toEqual({ date: TODAY, minutes: 23 * 60 + 30 });
  });

  it("is offered only while a half-day block is under way", () => {
    expect(seatMapHourlyWindow(at(7, 30))).toBeNull();
    expect(seatMapHourlyWindow(at(8, 0))).toBeNull(); // the morning hasn't started yet
    expect(underwayHalfDay(at(10))).toBe("morning");
    expect(seatMapHourlyWindow(at(12, 30))).toBeNull(); // lunch: the afternoon block is still bookable whole
    expect(underwayHalfDay(at(15))).toBe("afternoon");
    expect(seatMapHourlyWindow(at(16, 45))).toBeNull(); // nothing left to book
    expect(seatMapHourlyWindow(at(18))).toBeNull();
  });

  it("starts at the next half hour and may run past noon to 5 PM", () => {
    const w = seatMapHourlyWindow(at(10, 10))!;
    expect(w).toMatchObject({ date: TODAY, block: "morning", earliestStartMinutes: 10 * 60 + 30, latestEndMinutes: 17 * 60 });
    expect(w.startOptions[0]).toBe(630);
    expect(w.startOptions.at(-1)).toBe(16 * 60 + 30);
    const ends = seatMapHourlyEndOptions(w, 10 * 60 + 30);
    expect(ends[0]).toBe(11 * 60);
    expect(ends).toContain(15 * 60); // 10:30 AM–3 PM crosses noon
    expect(ends.at(-1)).toBe(SEAT_MAP_BUSINESS_DAY_END_MINUTES);
    const afternoon = seatMapHourlyWindow(at(15))!;
    expect(afternoon).toMatchObject({ block: "afternoon", earliestStartMinutes: 15 * 60, latestEndMinutes: 17 * 60 });
  });

  it("keeps the block boundary in one named place", () => {
    expect(seatMapHourlyLatestEndMinutes("morning")).toBe(17 * 60);
    expect(seatMapHourlyLatestEndMinutes("afternoon")).toBe(17 * 60);
  });

  it("marks today's blocks as started; other days never", () => {
    expect(seatMapBlockStarted("morning", TODAY, at(10))).toBe(true);
    expect(seatMapBlockStarted("day", TODAY, at(10))).toBe(true);
    expect(seatMapBlockStarted("afternoon", TODAY, at(10))).toBe(false);
    expect(seatMapBlockStarted("morning", "2026-12-03", at(10))).toBe(false);
  });
});

describe("hourly desk pricing reuses the desk rate and caps", () => {
  it("prices Basic $17.50/hr, Window $19/hr, Equipped $22/hr", () => {
    expect(hourlyDeskPrice("basic", { startMinutes: 630, endMinutes: 720 })).toEqual({ hours: 1.5, hourlyRateCents: 1750, cents: 2625, capApplied: null });
    expect(hourlyDeskPrice("window", { startMinutes: 900, endMinutes: 960 })).toMatchObject({ hourlyRateCents: 1900, cents: 1900 });
    expect(hourlyDeskPrice("equipped", { startMinutes: 900, endMinutes: 1020 })).toMatchObject({ hourlyRateCents: 2200, cents: 4400, capApplied: null });
  });

  it("never costs more than the half day for up to 4 hours, or the day for longer", () => {
    // 2 h of Basic = $35 > $29 half day.
    expect(hourlyDeskPrice("basic", { startMinutes: 600, endMinutes: 720 })).toMatchObject({ cents: 2900, capApplied: "half_day" });
    // 10 AM–3 PM counts 5 wall-clock hours (12–1 included, like the 9-hour full day).
    expect(hourlyDeskPrice("basic", { startMinutes: 600, endMinutes: 900 })).toMatchObject({ hours: 5, cents: 4900, capApplied: "day" });
    expect(hourlyDeskPrice("equipped", { startMinutes: 600, endMinutes: 900 })).toMatchObject({ cents: 7900, capApplied: "day" });
  });

  it("matches what booking checkout charges a guest for the same window", () => {
    for (const [resourceId, start, end] of [["seat-1", 630, 720], ["seat-3", 600, 900], ["seat-5", 900, 1020]] as const) {
      const price = priceSeatMapBooking({ resourceId, duration: "hours", dates: [TODAY], range: { startMinutes: start, endMinutes: end }, config });
      const checkout = priceDeskSegments({ plan: "guest", segments: [{ resourceId, hours: (end - start) / 60 }], includedHoursRemaining: 0 });
      expect(price.totalCents).toBe(checkout.subtotalCents);
    }
  });

  it("itemizes the range on the Stripe line", () => {
    const price = priceSeatMapBooking({ resourceId: "seat-1", duration: "hours", dates: [TODAY], range: { startMinutes: 630, endMinutes: 720 }, config });
    expect(price.range).toEqual({ startMinutes: 630, endMinutes: 720 });
    expect(price.days[0]).toMatchObject({ hours: 1.5, hourlyRateCents: 1750, capApplied: null, tierCents: 2625 });
    const lines = seatMapReceiptLines(price);
    expect(lines.map((line) => line.label)).toEqual(["Basic · 10:30 AM–12 PM · Wed Dec 2"]);
    expect(sumReceiptLines(lines)).toBe(2625);
  });

  it("uses half-day add-on prices up to 4 hours and day prices beyond", () => {
    const withLocker = { ...config, addOns: [{ id: "locker", name: "Locker", halfDayCents: 300, dayCents: 500, active: true }] };
    const short = priceSeatMapBooking({ resourceId: "seat-1", duration: "hours", dates: [TODAY], range: { startMinutes: 600, endMinutes: 720 }, addOnIds: ["locker"], config: withLocker });
    expect(short.days[0].addOnCents).toBe(300);
    const long = priceSeatMapBooking({ resourceId: "seat-1", duration: "hours", dates: [TODAY], range: { startMinutes: 600, endMinutes: 900 }, addOnIds: ["locker"], config: withLocker });
    expect(long.days[0].addOnCents).toBe(500);
  });

  it("is for desks, one day, with a range", () => {
    const range = { startMinutes: 600, endMinutes: 720 };
    expect(() => priceSeatMapBooking({ resourceId: "mode-conference", duration: "hours", dates: [TODAY], range, config })).toThrow(SeatMapPricingError);
    expect(() => priceSeatMapBooking({ resourceId: "private-office", duration: "hours", dates: [TODAY], range, config })).toThrow(/desks/);
    expect(() => priceSeatMapBooking({ resourceId: "seat-1", duration: "hours", dates: [TODAY, "2026-12-03"], range, config })).toThrow(/today/);
    expect(() => priceSeatMapBooking({ resourceId: "seat-1", duration: "hours", dates: [TODAY], config })).toThrow(/start and end/);
  });

  it("books the exact facility window", () => {
    const w = windowFor(TODAY, "hours", { startMinutes: 630, endMinutes: 900 });
    expect(new Date(w.start).toISOString()).toBe("2026-12-02T15:30:00.000Z");
    expect(new Date(w.end).toISOString()).toBe("2026-12-02T20:00:00.000Z");
  });
});

describe("server check for hourly requests", () => {
  const range = { startMinutes: 630, endMinutes: 900 };
  it("accepts today once the morning has started", () => {
    expect(seatMapHourlyViolation([TODAY], range, at(10, 10))).toBeNull();
    // A few minutes into lunch while checking out still works (start-in-past is validateWindow's job).
    expect(seatMapHourlyViolation([TODAY], { startMinutes: 13 * 60, endMinutes: 15 * 60 }, at(12, 5))).toBeNull();
  });
  it("refuses other days, before 8 AM, off-step, too short, or outside 8–5", () => {
    expect(seatMapHourlyViolation(["2026-12-03"], range, at(10))).toMatch(/today only/);
    expect(seatMapHourlyViolation([TODAY, "2026-12-03"], range, at(10))).toMatch(/today only/);
    expect(seatMapHourlyViolation([TODAY], range, at(7, 30))).toMatch(/until the morning starts/);
    expect(seatMapHourlyViolation([TODAY], { startMinutes: 625, endMinutes: 900 }, at(10))).toMatch(/half hour/);
    expect(seatMapHourlyViolation([TODAY], { startMinutes: 630, endMinutes: 630 }, at(10))).toMatch(/end time/);
    expect(seatMapHourlyViolation([TODAY], { startMinutes: 630, endMinutes: 18 * 60 }, at(10))).toMatch(/8 AM and 5 PM/);
    expect(seatMapHourlyViolation([TODAY], null, at(10))).toMatch(/start and end/);
  });
});
