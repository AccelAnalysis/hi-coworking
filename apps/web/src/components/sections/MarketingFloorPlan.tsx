"use client";

import { useMemo } from "react";
import {
  DEFAULT_SEAT_MAP_TIER_LOOKS,
  rearrangedSeatMapLayout,
  type SeatMapElement,
  type SeatMapLayoutDoc,
} from "@hi/shared";
import { SeatMapCanvas } from "@/components/seatmap/SeatMapCanvas";

/**
 * The rearranged Nov 30 layout, drawn from the built-in data. The private
 * office is not a booking target here; the staff pod stays staff-only.
 */
function marketingLayout(): SeatMapLayoutDoc {
  const layout = rearrangedSeatMapLayout();
  const elements: SeatMapElement[] = layout.elements.map((item) => {
    if (item.id !== "private-office") return item;
    return { ...item, resourceId: undefined, code: undefined, label: "Coming soon" };
  });
  elements.push({
    id: "private-office-soon",
    kind: "label",
    x: 746,
    y: 148,
    w: 140,
    h: 24,
    rotation: 0,
    variant: "pill",
    label: "Coming soon",
  });
  return { ...layout, elements };
}

export function MarketingFloorPlan() {
  const layout = useMemo(() => marketingLayout(), []);
  return (
    <section className="mx-auto max-w-[1360px] px-4 pt-8 sm:px-6" aria-labelledby="layout-heading" data-testid="marketing-floor-plan">
      <h2 id="layout-heading" className="font-display text-3xl font-semibold tracking-tight text-[#101D4B]">
        The layout
      </h2>
      <p className="mt-2 text-base text-slate-600">Monday–Friday, 8 AM–5 PM. High-speed Internet.</p>
      <div className="mt-6 overflow-hidden rounded-2xl border border-[#C5CADB] bg-white">
        <SeatMapCanvas
          layout={layout}
          tiers={DEFAULT_SEAT_MAP_TIER_LOOKS}
          mode="book"
          stateFor={() => "hidden"}
          title="Hi Coworking layout"
        />
      </div>
    </section>
  );
}
