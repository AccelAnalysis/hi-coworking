import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BUILTIN_SEAT_MAP_LAYOUT_IDS,
  CURRENT_SEAT_MAP_LAYOUT_ID,
  REARRANGED_SEAT_MAP_LAYOUT_ID,
  bookableSeatMapElements,
  builtinSeatMapLayout,
  rearrangedSeatMapLayout,
  currentSeatMapLayout,
  defaultSeatMapSettings,
  normalizeSeatMapLayout,
  normalizeSeatMapSettings,
  stripUndefined,
} from "../../packages/shared/src/seatMapDesign";
import { SEAT_CATALOG } from "../../packages/shared/src/seatCatalog";
import { resolveSeatMapBookingV2Flag } from "../../apps/web/src/lib/seatMapPickerFlag";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("NEXT_PUBLIC_SEATMAP_BOOKING_V2", () => {
  it("is off unless set, off on the live site, on in PR previews", () => {
    expect(resolveSeatMapBookingV2Flag({})).toBe(false);
    expect(resolveSeatMapBookingV2Flag({ NEXT_PUBLIC_SEATMAP_BOOKING_V2: "true" })).toBe(true);
    expect(read(".github/workflows/firebase-live-hosting.yml")).toMatch(/NEXT_PUBLIC_SEATMAP_BOOKING_V2: "false"/);
    expect(read(".github/workflows/pr-preview-build.yml")).toMatch(/NEXT_PUBLIC_SEATMAP_BOOKING_V2: "true"/);
    expect(read("apps/web/next.config.ts")).toContain("NEXT_PUBLIC_SEATMAP_BOOKING_V2");
    expect(read("apps/web/src/app/book/page.tsx")).toMatch(/SEATMAP_BOOKING_V2 \? <SeatMapBookingV2 \/> : <BookingExperience \/>/);
  });
});

describe("current setup layout", () => {
  const layout = currentSeatMapLayout();

  it("places every bookable space once, with today's tiers", () => {
    const bookable = bookableSeatMapElements(layout);
    const ids = bookable.map((item) => item.resourceId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(["mode-conference", "private-office", "seat-1", "seat-2", "seat-3", "seat-4", "seat-5", "seat-6", "seat-7"]);
    for (const item of bookable.filter((entry) => entry.kind === "seat" && !entry.staffOnly)) {
      expect(item.tierId).toBe(SEAT_CATALOG[item.resourceId as keyof typeof SEAT_CATALOG].tierId);
    }
    expect(bookable.find((item) => item.resourceId === "seat-7")?.staffOnly).toBe(true);
  });

  it("is the default active layout and survives a save round trip", () => {
    expect(defaultSeatMapSettings().activeLayoutId).toBe(CURRENT_SEAT_MAP_LAYOUT_ID);
    const again = normalizeSeatMapLayout(JSON.parse(JSON.stringify(layout)), layout.id);
    expect(again.elements).toEqual(layout.elements);
  });

  it("never writes undefined to Firestore", () => {
    const cleaned = stripUndefined({ a: 1, b: undefined, c: [{ d: undefined, e: 2 }] });
    expect(cleaned).toEqual({ a: 1, c: [{ e: 2 }] });
    const element = normalizeSeatMapLayout({ elements: [{ kind: "seat", x: 1, y: 2, w: 30, h: 30, label: undefined, meta: undefined }] });
    expect(JSON.stringify(element)).not.toContain("undefined");
    expect(Object.keys(element.elements[0])).not.toContain("label");
  });

  it("keeps tier looks to five fixed tiers with a color and a symbol", () => {
    const settings = normalizeSeatMapSettings({ tiers: [{ id: "window", color: "not-a-color", symbol: "blob", name: "" }] });
    expect(settings.tiers.map((tier) => tier.id)).toEqual(["basic", "window", "equipped", "private", "conference"]);
    expect(settings.tiers[1]).toEqual({ id: "window", name: "Window sit-stand", color: "#0F766E", symbol: "diamond" });
  });
});

describe("shared floor-plan art (Jonathan's references, Nov 30)", () => {
  const canvas = read("apps/web/src/components/seatmap/SeatMapCanvas.tsx");
  for (const layout of [currentSeatMapLayout(), rearrangedSeatMapLayout()]) {
    const byId = (id: string) => layout.elements.find((item) => item.id === id);
    it(`${layout.name}: doors hinge and swing as drawn`, () => {
      expect(byId("door-west")).toMatchObject({ x: 26, y: 250, rotation: 0, variant: "mirror" });
      expect(byId("door-north")).toMatchObject({ x: 825, y: 12, rotation: 270 });
      expect(byId("door-front")).toMatchObject({ x: 829, y: 364, rotation: 90, variant: "mirror" });
      expect(byId("door-wc-1")).toMatchObject({ rotation: 270, variant: "ajar" });
    });
    it(`${layout.name}: has the TV, entry stand, kitchenette pieces, restroom fixtures and lounge`, () => {
      for (const id of ["tv-conference", "tv-office", "entry-stand", "closet", "kitchen-sink", "appliance", "turning-circle", "toilet-1", "toilet-2", "wc-sink-1", "wc-sink-2", "lounge-sofa", "lounge-chair-1", "lounge-chair-2"]) {
        expect(byId(id), id).toBeTruthy();
      }
      expect(layout.canvas).toEqual({ x: 0, y: 0, width: 980, height: 540 });
    });
  }
  it("draws each symbol the references use", () => {
    for (const variant of ['case "toilet"', 'case "sink"', 'case "turning"', 'case "closet"', 'case "counter-sink"', 'case "appliance"', 'case "cabinet"', 'case "lounge-chair"', 'case "chair"']) {
      expect(canvas).toContain(variant);
    }
    expect(canvas).toContain('has(item, "mirror")');
    expect(canvas).toContain('has(item, "ajar")');
  });
});

describe("rearranged layout (Jonathan, Nov 30)", () => {
  const layout = rearrangedSeatMapLayout();
  const bookable = bookableSeatMapElements(layout);
  const byResource = (id: string) => bookable.find((item) => item.resourceId === id);

  it("is a second named layout, not the active one", () => {
    expect(layout.id).toBe(REARRANGED_SEAT_MAP_LAYOUT_ID);
    expect(layout.name).toBe("Rearranged (Nov 30)");
    expect(BUILTIN_SEAT_MAP_LAYOUT_IDS).toEqual([CURRENT_SEAT_MAP_LAYOUT_ID, REARRANGED_SEAT_MAP_LAYOUT_ID]);
    expect(defaultSeatMapSettings().activeLayoutId).toBe(CURRENT_SEAT_MAP_LAYOUT_ID);
    expect(normalizeSeatMapSettings({ activeLayoutId: CURRENT_SEAT_MAP_LAYOUT_ID, layoutIds: [CURRENT_SEAT_MAP_LAYOUT_ID] }).activeLayoutId).toBe(CURRENT_SEAT_MAP_LAYOUT_ID);
    expect(builtinSeatMapLayout(REARRANGED_SEAT_MAP_LAYOUT_ID)?.elements).toEqual(layout.elements);
  });

  it("places every bookable space once, with unique element ids", () => {
    const ids = bookable.map((item) => item.resourceId);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(["mode-conference", "private-office", "seat-1", "seat-2", "seat-3", "seat-4", "seat-5", "seat-6", "seat-7"]);
    const elementIds = layout.elements.map((item) => item.id);
    expect(new Set(elementIds).size).toBe(elementIds.length);
  });

  it("maps seats to the decided tiers", () => {
    // Basic: the shared conference table.
    expect(byResource("seat-1")?.tierId).toBe("basic");
    expect(byResource("seat-2")?.tierId).toBe("basic");
    // Window sit-stand pods, and Equipped = window sit-stand plus curved monitor and dock.
    for (const id of ["seat-3", "seat-4"]) {
      expect(byResource(id)?.tierId).toBe("window");
      expect(byResource(id)?.amenityIds).toEqual(expect.arrayContaining(["window", "sit-stand"]));
    }
    expect(byResource("seat-5")?.tierId).toBe("equipped");
    expect(byResource("seat-5")?.amenityIds).toEqual(expect.arrayContaining(["window", "sit-stand", "monitor", "dock"]));
    expect(byResource("seat-7")?.staffOnly).toBe(true);
    expect(byResource("private-office")?.tierId).toBe("private");
    expect(byResource("mode-conference")?.tierId).toBe("conference");
  });

  it("gives visitors a place for every seat, never a desk number", () => {
    for (const item of bookable.filter((entry) => entry.kind === "seat" && !entry.staffOnly)) {
      expect(item.hint).toBeTruthy();
      expect(item.hint).not.toMatch(/\bD[1-7]\b/);
    }
    const again = normalizeSeatMapLayout(JSON.parse(JSON.stringify(layout)), layout.id);
    expect(again.elements).toEqual(layout.elements);
    expect(again.canvas).toEqual({ x: 0, y: 0, width: 980, height: 540 });
  });

  it("keeps every element inside the plan", () => {
    for (const item of layout.elements) {
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.y).toBeGreaterThanOrEqual(0);
      expect(item.x + item.w).toBeLessThanOrEqual(980);
      expect(item.y + item.h).toBeLessThanOrEqual(540);
    }
  });
});

describe("seat-map booking page copy", () => {
  const source = read("apps/web/src/components/seatmap/SeatMapBookingV2.tsx");
  const canvas = read("apps/web/src/components/seatmap/SeatMapCanvas.tsx");

  it("shows no desk numbers and no hourly prices to visitors", () => {
    expect(source).not.toMatch(/\bD[1-7]\b/);
    expect(source).not.toMatch(/\/hr|per hour|hourly/i);
    // Visitor seat labels come from the tier and place, never the admin label.
    expect(canvas).toMatch(/mode === "design"|const design = mode === "design"/);
  });

  it("reveals price only in the seat panel, from the server quote", () => {
    expect(source).toContain('httpsCallable<{ resourceId: string; dates: string[]; duration: SeatMapDuration; addOnIds: string[] }, QuoteResult>(functions, "booking_seatMapQuote")');
    expect(canvas).not.toMatch(/usd\(|\$\{.*Cents/);
    expect(source).toContain("Tap a seat to see what&apos;s included.");
    // Lines are the net Stripe lines; savings are a note, never a second deduction.
    expect(source).toContain('data-testid="price-savings"');
    expect(source).not.toMatch(/−\{usd\(quote\.membershipSavingsCents\)\}/);
  });

  it("adopts the reference picker's day, view and layout-preview patterns without early prices", () => {
    expect(source).toContain("Date range");
    expect(source).toContain("Just one day");
    expect(source).toContain('data-testid="seat-list"');
    expect(source).toContain("High-demand day. The seat price shows it.");
    expect(source).toContain("class MapBoundary");
    // A non-active layout preview never reaches checkout or the server quote.
    expect(source).toContain("preview || layoutPreview ? Promise.resolve(local())");
    expect(source).toContain("preview={preview || Boolean(layoutPreview)}");
  });

  it("keeps one primary button per step and uses the brand", () => {
    expect(source.match(/className=\{`\$\{HIG_PRIMARY\} w-full`\}/g)).toHaveLength(2);
    expect(source).toContain("font-display");
  });
});

describe("seat-map designer", () => {
  const designer = read("apps/web/src/components/seatmap/SeatMapDesigner.tsx");

  it("places new elements in the middle of the plan and rotates around the center", () => {
    expect(designer).toContain("canvas.x + canvas.width / 2");
    expect(read("apps/web/src/components/seatmap/SeatMapCanvas.tsx")).toContain("rotate(${item.rotation} ${item.w / 2} ${item.h / 2})");
  });

  it("writes nothing until Save, and records history outside state updaters", () => {
    expect(designer).not.toMatch(/setInterval|autosave/i);
    expect(designer).toContain("History is kept outside the updater");
  });
});
