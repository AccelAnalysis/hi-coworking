import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AFTER_HOURS_CONFERENCE_SLOT_PRICE_CENTS,
  CONFERENCE_MEETING_HOURS,
  CONFERENCE_ROOM_CONFIG,
  CONFERENCE_SLOT_PRICE_CENTS,
  conferenceWindowsForDate,
  validateAfterHoursConferenceWindow,
} from "../../packages/shared/src";

const root = join(__dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("conference room time-range picker", () => {
  it("offers weekday daytime windows instantly and evenings by request", () => {
    const monday = conferenceWindowsForDate("2030-01-07");
    expect(monday.filter((w) => w.booking === "instant").map((w) => `${w.start}-${w.end}`)).toEqual(["08:00-12:00", "13:00-17:00"]);
    const evening = monday.filter((w) => w.booking === "request");
    expect(evening.map((w) => w.start)).toEqual(["17:00", "18:00", "19:00"]);
    expect(evening.at(-1)).toMatchObject({ start: "19:00", end: "23:00", timeLabel: "7:00 PM–11:00 PM" });
    expect(monday.map((w) => w.start)).toEqual(["08:00", "13:00", "17:00", "18:00", "19:00"]);
    for (const w of monday) {
      expect(w.endMinutes - w.startMinutes).toBe(CONFERENCE_MEETING_HOURS * 60);
      if (w.booking === "request") expect(validateAfterHoursConferenceWindow("2030-01-07", w.start, w.end).ok).toBe(true);
    }
    // Sorted earliest first
    const starts = monday.map((w) => w.startMinutes);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });

  it("offers nothing on Sundays", () => {
    expect(conferenceWindowsForDate("2030-01-06")).toEqual([]);
  });

  it("offers only by-request windows on Saturdays", () => {
    const saturday = conferenceWindowsForDate("2030-01-05");
    expect(saturday.every((w) => w.booking === "request")).toBe(true);
    expect(saturday.map((w) => w.start)).toEqual(["08:00", "12:00", "13:00", "16:00", "17:00"]);
  });

  it("keeps one price source per window type", () => {
    expect(CONFERENCE_ROOM_CONFIG.slotPriceCents).toBe(CONFERENCE_SLOT_PRICE_CENTS);
    expect(CONFERENCE_ROOM_CONFIG.afterHoursSlotPriceCents).toBe(AFTER_HOURS_CONFERENCE_SLOT_PRICE_CENTS);
    expect(CONFERENCE_ROOM_CONFIG.slotHours).toBe(CONFERENCE_MEETING_HOURS);
  });

  it("uses the shared Date / Start / End picker and no hardcoded prices in copy", () => {
    const booking = read("apps/web/src/components/BookingExperienceWithDeskChange.tsx");
    const request = read("apps/web/src/components/booking/AfterHoursConferenceRequest.tsx");
    const admin = read("apps/web/src/app/admin/conference-requests/page.tsx");
    expect(booking).toContain('testId="meeting-time-range"');
    expect(booking).toContain('testId="desk-time-range"');
    expect(booking).not.toContain("conference-slot-picker");
    expect(booking).not.toContain("CONFERENCE_ROOM_SLOTS");
    expect(booking).not.toContain("Weekday 4-hour slots");
    expect(request).not.toContain("Evening and weekend, by appointment");
    expect(request).not.toContain("Weekday evening 4-hour slot");
    expect(request).not.toMatch(/principal/i);
    expect(request).not.toContain("CONFERENCE_ROOM_CONFIG");
    for (const source of [booking, request, admin]) {
      expect(source).not.toMatch(/\$2[49]9|2[49]900/);
    }
  });
});

describe("published seat layout query", () => {
  it("needs no composite index (equality filter only, sorted client-side)", () => {
    const source = read("apps/web/src/lib/firestore.ts");
    const fn = source.slice(source.indexOf("export async function getPublishedLayouts"), source.indexOf("function isWithinRuleWindow"));
    expect(fn).toContain('where("status", "==", "PUBLISHED")');
    expect(fn).not.toContain("orderBy(");
  });
});
