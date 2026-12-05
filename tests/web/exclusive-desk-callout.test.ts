import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("exclusive desk callout", () => {
  const callout = read("apps/web/src/components/ExclusiveDeskCallout.tsx");

  it("uses one line and a Contact Us button", () => {
    expect(callout).toContain("Looking for an exclusive desk all month?");
    expect(callout).toContain("Contact Us");
    expect(callout).toContain('href="/contact"');
    expect(callout).toContain("font-display");
    expect(callout).toContain("bg-[#101D4B]");
    expect(callout).toContain('data-testid="exclusive-desk-callout"');
  });

  it("sits under the plans, on Book a desk, and on Book for Meetings", () => {
    expect(read("apps/web/src/app/pricing/page.tsx")).toContain("<ExclusiveDeskCallout />");
    expect(read("apps/web/src/components/seatmap/SeatMapBookingV2.tsx")).toContain("<ExclusiveDeskCallout />");
    expect(read("apps/web/src/components/BookingExperienceWithDeskChange.tsx")).toContain("<ExclusiveDeskCallout />");
  });
});
