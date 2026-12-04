"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import BookingExperience from "@/components/BookingExperience";
import { MarketingFloorPlan } from "@/components/sections/MarketingFloorPlan";
import SeatMapBookingV2 from "@/components/seatmap/SeatMapBookingV2";
import { isMeetingRoomRequest } from "@/lib/bookingRoute";

/**
 * One desk booking experience for every entry point (/book from Membership,
 * /spaces from Spaces): "Pick your seat". Meeting-room links
 * (?resource=mode-…) keep the Date / Start / End flow, which is the only
 * place evening and Saturday requests (CI-25) can be made.
 */
export default function BookRouter({ showFloorPlan = false }: { showFloorPlan?: boolean }) {
  const [meeting, setMeeting] = useState<boolean | null>(null);
  useEffect(() => {
    setMeeting(isMeetingRoomRequest(window.location.search));
  }, []);
  const floorPlan = showFloorPlan ? <MarketingFloorPlan /> : null;
  // Until the query is read: the page frame only, never either booking layout.
  if (meeting === null) {
    return (
      <AppShell fullWidth>
        <div className="min-h-[60vh] bg-[#F5F6F8]" data-testid="book-router-pending">
          {floorPlan}
          <div className="mx-auto max-w-3xl px-6 py-12">
            <h1 className="font-display text-[34px] font-semibold leading-tight text-[#101D4B] sm:text-[40px]">Pick your seat</h1>
            <p className="mt-3 max-w-xl text-base leading-7 text-slate-600">
              Book a desk. Choose a time, then choose a desk on the layout.
            </p>
          </div>
        </div>
      </AppShell>
    );
  }
  return meeting ? <BookingExperience /> : <SeatMapBookingV2 preface={floorPlan} />;
}
