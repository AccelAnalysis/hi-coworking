import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  defaultSeatMapRange,
  resolveSeatMapDuration,
  resolveSeatMapRange,
  seatMapTimeChoices,
  todayStillBookable,
} from "../../apps/web/src/lib/seatMapTime";
import { seatMapHourlyWindow } from "../../apps/functions/src/payments/seatMapPricing";
import { isMeetingRoomRequest } from "../../apps/web/src/lib/bookingRoute";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const at = (h: number, m = 0) => Date.UTC(2026, 11, 2, h + 5, m); // Wed Dec 2, 2026, ET
const TODAY = "2026-12-02";
const TOMORROW = "2026-12-03";

describe("one desk booking experience (Jonathan, Dec 2, 2026)", () => {
  it("Membership > Book a seat (/book) and Spaces (/spaces) render the same router and picker", () => {
    const book = read("apps/web/src/app/book/page.tsx");
    const spaces = read("apps/web/src/app/spaces/page.tsx");
    expect(book).toMatch(/SEATMAP_BOOKING_V2 \? <BookRouter \/> : <BookingExperience \/>/);
    expect(spaces).toMatch(/SEATMAP_BOOKING_V2 \? <BookRouter showFloorPlan \/> : <BookingExperience \/>/);
    expect(spaces).toContain('import BookRouter from "@/app/book/BookRouter"');
    expect(read("apps/web/src/app/book/BookRouter.tsx")).toMatch(/meeting \? <BookingExperience \/> : <SeatMapBookingV2 preface=\{floorPlan\} \/>/);
  });

  it("sends only meeting-room links to the time-range flow (evening and Saturday requests, CI-25)", () => {
    expect(isMeetingRoomRequest("?resource=mode-conference")).toBe(true);
    expect(isMeetingRoomRequest("")).toBe(false);
    expect(isMeetingRoomRequest("?resource=seat-3")).toBe(false);
    expect(read("apps/web/src/components/seatmap/SeatMapBookingV2.tsx")).toContain('href="/book?resource=mode-conference"');
    // In the meeting-room flow, "Coworking desk" goes to Pick your seat, not the old desk time pickers.
    const legacy = read("apps/web/src/components/BookingExperienceWithDeskChange.tsx");
    expect(legacy).toMatch(/nextIntent === "DESK" && SEATMAP_BOOKING_V2\) \{\s+\/\/[^\n]*\n[^\n]*\n\s+window\.location\.assign\("\/book"\)/);
    // The meeting-room time range and after-hours request stay.
    expect(legacy).toContain('testId="meeting-time-range"');
    expect(legacy).toContain("AfterHoursConferenceRequest");
  });

  it("has no desk Custom hours or start/end pickers on Pick your seat", () => {
    const picker = read("apps/web/src/components/seatmap/SeatMapBookingV2.tsx");
    expect(picker).not.toMatch(/Custom hours/i);
    expect(picker).not.toContain("TimeRangeFields");
    expect(picker).not.toContain("Show available spaces");
    // The only start/end controls are the mid-block hourly range.
    expect(picker.match(/<select/g)).toHaveLength(2);
    expect(picker).toContain('{duration === "hours" && time.hourly && range ? (');
  });
});

describe("no old-layout flash", () => {
  const picker = read("apps/web/src/components/seatmap/SeatMapBookingV2.tsx");
  it("starts with no layout and never imports the built-in current setup for visitors", () => {
    expect(picker).toContain("useState<SeatMapLayoutDoc | null>(null)");
    expect(picker).not.toContain("currentSeatMapLayout");
    expect(picker).toContain("<FloorPlanPlaceholder failed={layoutFailed} onRetry={retryLayout} />");
    // The canvas only renders once a layout is set.
    expect(picker.indexOf("{!layout ? (")).toBeGreaterThan(-1);
    expect(picker.indexOf("{!layout ? (")).toBeLessThan(picker.indexOf("<SeatMapCanvas"));
  });
  it("shows a retry, not an old drawing, when the active layout can't be read", () => {
    expect(picker).toContain("if (state.readFailed && !(builtin && builtin.id !== CURRENT_SEAT_MAP_LAYOUT_ID))");
    expect(read("apps/web/src/lib/seatMapDesignStore.ts")).toContain('return { settings, layout: currentSeatMapLayout(), source: "builtin", readFailed: true };');
  });
  it("paints only the page frame while the router reads the link", () => {
    const router = read("apps/web/src/app/book/BookRouter.tsx");
    expect(router).toContain('data-testid="book-router-pending"');
    expect(router).not.toMatch(/return null/);
  });
});

describe("time choices", () => {
  it("future days offer only Morning, Afternoon and Full day", () => {
    const { choices, hourly } = seatMapTimeChoices([TOMORROW], at(10));
    expect(choices.map((c) => [c.value, c.label, c.hint, c.disabled])).toEqual([
      ["morning", "Morning", "8–12", false],
      ["afternoon", "Afternoon", "1–5", false],
      ["day", "Full day", "8–5", false],
    ]);
    expect(hourly).toBeNull();
    expect(seatMapTimeChoices([TOMORROW, "2026-12-04"], at(10)).choices).toHaveLength(3);
  });

  it("today before 8 AM: the three blocks, no hourly", () => {
    const { choices } = seatMapTimeChoices([TODAY], at(7, 15));
    expect(choices.map((c) => c.value)).toEqual(["morning", "afternoon", "day"]);
    expect(choices.every((c) => !c.disabled)).toBe(true);
  });

  it("today at 10 AM: By the hour appears, started blocks can't be picked", () => {
    const { choices, hourly } = seatMapTimeChoices([TODAY], at(10));
    expect(choices.map((c) => [c.value, c.disabled])).toEqual([["morning", true], ["afternoon", false], ["day", true], ["hours", false]]);
    expect(choices[3]).toMatchObject({ label: "By the hour", hint: "From 10 AM" });
    expect(hourly?.block).toBe("morning");
    expect(resolveSeatMapDuration("day", choices)).toBe("hours");
    expect(resolveSeatMapDuration("afternoon", choices)).toBe("afternoon");
  });

  it("today at 3 PM: only By the hour", () => {
    const { choices } = seatMapTimeChoices([TODAY], at(15));
    expect(choices.filter((c) => !c.disabled).map((c) => c.value)).toEqual(["hours"]);
    expect(defaultSeatMapRange(seatMapHourlyWindow(at(15))!)).toEqual({ startMinutes: 900, endMinutes: 1020 });
  });

  it("lunch (12:30): the afternoon block, no hourly", () => {
    const { choices } = seatMapTimeChoices([TODAY], at(12, 30));
    expect(choices.map((c) => c.value)).toEqual(["morning", "afternoon", "day"]);
    expect(resolveSeatMapDuration("day", choices)).toBe("afternoon");
  });

  it("today with other days: no hourly, and a note to book today on its own", () => {
    const result = seatMapTimeChoices([TODAY, TOMORROW], at(10));
    expect(result.hourly).toBeNull();
    expect(result.todayStartedInMultiDay).toBe(true);
    expect(resolveSeatMapDuration("hours", result.choices)).toBe("afternoon");
  });

  it("defaults the range to the rest of the block, and keeps it valid as time moves", () => {
    const w = seatMapHourlyWindow(at(10, 10))!;
    expect(defaultSeatMapRange(w)).toEqual({ startMinutes: 630, endMinutes: 720 });
    expect(defaultSeatMapRange(seatMapHourlyWindow(at(11, 45))!)).toEqual({ startMinutes: 720, endMinutes: 780 });
    // The visitor picked 10:30–3; at 10:40 the start moves up to 11.
    expect(resolveSeatMapRange({ startMinutes: 630, endMinutes: 900 }, seatMapHourlyWindow(at(10, 40)))).toEqual({ startMinutes: 660, endMinutes: 900 });
    expect(resolveSeatMapRange({ startMinutes: 630, endMinutes: 900 }, null)).toBeNull();
  });

  it("drops today from the day strip once nothing is left", () => {
    expect(todayStillBookable(at(16))).toBe(true);
    expect(todayStillBookable(at(16, 45))).toBe(false);
  });
});
