import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { membershipSummary } from "../../apps/web/src/lib/membershipCopy";
import { MEMBERSHIP_TIERS } from "../../packages/shared/src/index";

const read = (path: string) => readFileSync(path, "utf8");

describe("Membership page (CI-21, Jonathan Nov 30, 2026)", () => {
  const page = read("apps/web/src/app/pricing/page.tsx");

  it("is titled Membership and lists only the membership plans", () => {
    expect(page).toMatch(/>\s*Membership\s*</);
    expect(page).toContain("MEMBERSHIP_TIERS.map");
    expect(page).not.toMatch(/Desks by the hour, half-day, or day/i);
    expect(page).not.toContain("desk-rate-table");
    expect(page).not.toContain("Private Office");
    expect(page).not.toContain("Conference Room");
  });

  it("offers Book a seat with the half-day starting price", () => {
    expect(page).toContain("Book a seat");
    expect(page).toContain("Half-day seating starting at {usd(SEAT_TIERS.basic.guestHalfDayCents)}");
    expect(page).toContain('href="/book"');
  });

  it("names the nav item Membership", () => {
    const shell = read("apps/web/src/components/AppShell.tsx");
    expect(shell).toContain('{ href: "/pricing", label: "Membership" }');
    expect(shell).not.toMatch(/label: "Pricing"/);
  });
});

describe("no D1–D7 desk numbers in visitor-facing copy", () => {
  const files = [
    "apps/web/src/app/pricing/page.tsx",
    "apps/web/src/lib/membershipCopy.ts",
    "apps/web/src/components/BookingExperienceWithDeskChange.tsx",
    "apps/web/src/components/booking/DeskOptionList.tsx",
    "apps/web/src/components/booking/SeatMapPicker.tsx",
    "apps/functions/src/payments/membershipWelcomeEmail.ts",
  ];
  it.each(files)("%s", (file) => {
    const visible = read(file)
      .split("\n")
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
      .join("\n");
    expect(visible).not.toMatch(/\bD[1-7]\b(?!["'`]\))/);
  });

  it("membership summaries name seat tiers, not numbers", () => {
    for (const tier of MEMBERSHIP_TIERS) {
      expect(membershipSummary(tier)).not.toMatch(/\bD[1-7]\b/);
      for (const feature of tier.features) expect(feature).not.toMatch(/\bD[1-7]\b/);
    }
  });
});

describe("seat list without desk numbers", () => {
  it("gives every visitor seat a distinct place cue and no D number in its name", async () => {
    const { SEAT_LOCATION_HINTS, accessibleSeatName } = await import("../../packages/shared/src/seatCatalog");
    const ids = ["seat-1", "seat-2", "seat-3", "seat-4", "seat-5", "seat-6"];
    const hints = ids.map((id) => SEAT_LOCATION_HINTS[id]);
    expect(hints.every(Boolean)).toBe(true);
    expect(new Set(hints).size).toBe(ids.length);
    for (const id of ids) expect(accessibleSeatName(id)).not.toMatch(/\bD[1-7]\b/);
  });
});
