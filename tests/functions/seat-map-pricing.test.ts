import { describe, expect, it } from "vitest";
import {
  EMPTY_SEAT_MAP_PRICING_CONFIG,
  SEAT_MAP_TIER_PRICES,
  SeatMapPricingError,
  lowestDeskPriceCents,
  normalizeSeatMapPricingConfig,
  priceSeatMapBooking,
  seatMapExtrasForDay,
  tierForResource,
  windowFor,
  type SeatMapPricingConfig,
} from "../../apps/functions/src/payments/seatMapPricing";
import { pricePrivateOffice, priceDeskSegments } from "../../apps/functions/src/payments/deskPricing";
import { SEAT_TIERS, PRIVATE_OFFICE_RATES } from "../../packages/shared/src/seatCatalog";

const config = (patch: Partial<SeatMapPricingConfig> = {}): SeatMapPricingConfig => ({
  ...EMPTY_SEAT_MAP_PRICING_CONFIG,
  ...patch,
});

describe("seat-map tier prices", () => {
  it("are the decided ladder and match the shared catalog", () => {
    expect(SEAT_MAP_TIER_PRICES.basic).toEqual({ half_day: 2900, day: 4900 });
    expect(SEAT_MAP_TIER_PRICES.window).toEqual({ half_day: 3900, day: 6500 });
    expect(SEAT_MAP_TIER_PRICES.equipped).toEqual({ half_day: 4900, day: 7900 });
    for (const tier of ["basic", "window", "equipped"] as const) {
      expect(SEAT_MAP_TIER_PRICES[tier].half_day).toBe(SEAT_TIERS[tier].guestHalfDayCents);
      expect(SEAT_MAP_TIER_PRICES[tier].day).toBe(SEAT_TIERS[tier].guestDayCents);
    }
    expect(SEAT_MAP_TIER_PRICES.private).toEqual({
      half_day: PRIVATE_OFFICE_RATES.guestHalfDayCents,
      day: PRIVATE_OFFICE_RATES.guestDayCents,
    });
    expect(SEAT_MAP_TIER_PRICES.conference).toEqual({ half_day: 24900, day: null });
    expect(lowestDeskPriceCents("morning")).toBe(2900);
  });

  it("with no premiums or add-ons charge exactly what checkout charges today", () => {
    for (const resourceId of ["seat-1", "seat-2", "seat-3", "seat-4", "seat-5", "seat-6"]) {
      for (const [duration, hours] of [["morning", 4], ["afternoon", 4], ["day", 9]] as const) {
        const price = priceSeatMapBooking({ resourceId, duration, dates: ["2026-12-02"], config: config() });
        const today = priceDeskSegments({ plan: "guest", segments: [{ resourceId, hours }] });
        expect(price.totalCents).toBe(today.subtotalCents);
        expect(seatMapExtrasForDay(resourceId, price.days[0])).toBe(0);
      }
    }
    const office = priceSeatMapBooking({ resourceId: "private-office", duration: "day", dates: ["2026-12-02"], config: config() });
    expect(office.totalCents).toBe(pricePrivateOffice(9).subtotalCents);
    const conference = priceSeatMapBooking({ resourceId: "mode-conference", duration: "afternoon", dates: ["2026-12-02"], config: config() });
    expect(conference.totalCents).toBe(24900);
  });

  it("itemizes tier, premium and add-ons and sums them", () => {
    const price = priceSeatMapBooking({
      resourceId: "seat-3",
      duration: "day",
      dates: ["2026-12-15"],
      addOnIds: ["locker"],
      config: config({
        addOns: [{ id: "locker", name: "Day locker", halfDayCents: 300, dayCents: 500, active: true }],
        demandPremiums: [{ id: "p1", name: "High-demand day", startDate: "2026-12-14", endDate: "2026-12-16", kind: "flat", amountCents: 1000, active: true }],
      }),
    });
    expect(price.days[0].lines).toEqual([
      { kind: "tier", id: "window", label: "Window sit-stand · Full day", cents: 6500 },
      { kind: "premium", id: "p1", label: "High-demand day", cents: 1000 },
      { kind: "addon", id: "locker", label: "Day locker", cents: 500 },
    ]);
    expect(price.totalCents).toBe(8000);
    expect(seatMapExtrasForDay("seat-3", price.days[0])).toBe(1500);
  });

  it("applies percent premiums to the tier price, only on matching dates and tiers", () => {
    const cfg = config({
      demandPremiums: [
        { id: "pct", name: "Busy week", startDate: "2026-12-07", endDate: "2026-12-11", kind: "percent", percent: 20, tierIds: ["equipped"], active: true },
        { id: "off", name: "Inactive", startDate: "2026-12-07", endDate: "2026-12-11", kind: "flat", amountCents: 9999, active: false },
      ],
    });
    const equipped = priceSeatMapBooking({ resourceId: "seat-5", duration: "morning", dates: ["2026-12-08", "2026-12-14"], config: cfg });
    expect(equipped.days.map((d) => d.premiumCents)).toEqual([980, 0]);
    expect(equipped.totalCents).toBe(4900 + 980 + 4900);
    const basic = priceSeatMapBooking({ resourceId: "seat-1", duration: "morning", dates: ["2026-12-08"], config: cfg });
    expect(basic.days[0].premiumCents).toBe(0);
  });

  it("sums multi-day bookings per day, sorted and de-duplicated", () => {
    const price = priceSeatMapBooking({
      resourceId: "seat-2",
      duration: "afternoon",
      dates: ["2026-12-04", "2026-12-02", "2026-12-04"],
      config: config(),
    });
    expect(price.days.map((d) => d.date)).toEqual(["2026-12-02", "2026-12-04"]);
    expect(price.totalCents).toBe(5800);
  });

  it("uses the layout tier for a re-tiered desk and charges the difference as an extra", () => {
    const cfg = config({ seats: [{ resourceId: "seat-1", tierId: "window" }] });
    expect(tierForResource("seat-1", cfg)).toBe("window");
    const price = priceSeatMapBooking({ resourceId: "seat-1", duration: "day", dates: ["2026-12-02"], config: cfg });
    expect(price.totalCents).toBe(6500);
    expect(seatMapExtrasForDay("seat-1", price.days[0])).toBe(1600);
    // Rooms cannot be re-tiered as desks.
    expect(tierForResource("private-office", config({ seats: [{ resourceId: "private-office", tierId: "basic" }] }))).toBe("private");
  });

  it("rejects bad input", () => {
    expect(() => priceSeatMapBooking({ resourceId: "seat-7", duration: "day", dates: ["2026-12-02"], config: config() })).toThrow(SeatMapPricingError);
    expect(() => priceSeatMapBooking({ resourceId: "mode-conference", duration: "day", dates: ["2026-12-02"], config: config() })).toThrow(SeatMapPricingError);
    expect(() => priceSeatMapBooking({ resourceId: "seat-1", duration: "day", dates: [], config: config() })).toThrow(SeatMapPricingError);
    expect(() => priceSeatMapBooking({ resourceId: "seat-1", duration: "day", dates: ["2026-02-30"], config: config() })).toThrow(SeatMapPricingError);
    expect(() => priceSeatMapBooking({ resourceId: "seat-1", duration: "day", dates: ["2026-12-02"], addOnIds: ["ghost"], config: config() })).toThrow(SeatMapPricingError);
    const many = Array.from({ length: 11 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    expect(() => priceSeatMapBooking({ resourceId: "seat-1", duration: "day", dates: many, config: config() })).toThrow(SeatMapPricingError);
  });

  it("normalizes Admin config defensively", () => {
    const cfg = normalizeSeatMapPricingConfig({
      addOns: [{ id: "a", name: "Monitor", halfDayCents: -5, dayCents: "700", active: true }, { id: "", name: "x" }],
      demandPremiums: [
        { id: "p", startDate: "2026-12-10", kind: "percent", percent: 500, active: true },
        { id: "bad", startDate: "2026-12-10", endDate: "2026-12-01", kind: "flat", amountCents: 100, active: true },
      ],
      seats: [{ resourceId: "seat-1", tierId: "gold" }, { resourceId: "seat-2", tierId: "equipped" }],
    });
    expect(cfg.addOns).toEqual([{ id: "a", name: "Monitor", halfDayCents: 0, dayCents: 700, active: true }]);
    expect(cfg.demandPremiums).toHaveLength(1);
    expect(cfg.demandPremiums[0]).toMatchObject({ endDate: "2026-12-10", percent: 200, name: "High-demand day" });
    expect(cfg.seats).toEqual([{ resourceId: "seat-2", tierId: "equipped" }]);
  });

  it("maps durations to facility-time windows", () => {
    const w = windowFor("2026-12-02", "morning");
    expect(new Date(w.start).toISOString()).toBe("2026-12-02T13:00:00.000Z");
    expect((w.end - w.start) / 3_600_000).toBe(4);
    const d = windowFor("2026-07-01", "day");
    expect(new Date(d.start).toISOString()).toBe("2026-07-01T12:00:00.000Z");
    expect((d.end - d.start) / 3_600_000).toBe(9);
  });
});
