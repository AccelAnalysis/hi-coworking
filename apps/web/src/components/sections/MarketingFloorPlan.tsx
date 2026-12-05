"use client";

import { useMemo } from "react";
import {
  DEFAULT_SEAT_MAP_TIER_LOOKS,
  PRIVATE_OFFICE_RESOURCE_ID,
  conferenceMeetingPriceNote,
  privateOfficeMeetingPriceNote,
  rearrangedSeatMapLayout,
  type SeatMapElement,
  type SeatMapLayoutDoc,
} from "@hi/shared";
import { SeatMapCanvas } from "@/components/seatmap/SeatMapCanvas";
import { useResourceOffering } from "@/lib/resourceOffering";

/**
 * The rearranged Nov 30 layout, drawn from the built-in data. The private
 * office label follows the Admin offering switch. The staff pod stays staff-only.
 */
function marketingLayout(officeOffered: boolean): SeatMapLayoutDoc {
  const layout = rearrangedSeatMapLayout();
  const label = officeOffered ? "Private Meeting Office" : "Coming soon";
  const elements: SeatMapElement[] = layout.elements.map((item) => {
    if (item.id !== "private-office") return item;
    return { ...item, resourceId: undefined, code: undefined, label };
  });
  elements.push({
    id: "private-office-soon",
    kind: "label",
    x: 746,
    y: 148,
    w: officeOffered ? 188 : 140,
    h: 24,
    rotation: 0,
    variant: "pill",
    label,
  });
  return { ...layout, elements };
}

export function MarketingFloorPlan() {
  const { isOffered } = useResourceOffering();
  const officeOffered = isOffered(PRIVATE_OFFICE_RESOURCE_ID);
  const layout = useMemo(() => marketingLayout(officeOffered), [officeOffered]);
  return (
    <section className="mx-auto max-w-[1360px] px-4 pt-8 sm:px-6" aria-labelledby="layout-heading" data-testid="marketing-floor-plan" data-office-label={officeOffered ? "Private Meeting Office" : "Coming soon"}>
      <h2 id="layout-heading" className="font-display text-3xl font-semibold tracking-tight text-[#101D4B]">
        The layout
      </h2>
      <p className="mt-2 text-base text-slate-600">Monday–Friday, 8 AM–5 PM.</p>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600" data-testid="meeting-space-prices">
        Conference Room: {conferenceMeetingPriceNote()} Private Meeting Office: {privateOfficeMeetingPriceNote()}
      </p>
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
