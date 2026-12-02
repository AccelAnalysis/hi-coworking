"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import BookingExperience from "@/components/BookingExperience";
import SeatMapBookingV2 from "@/components/seatmap/SeatMapBookingV2";
import { isMeetingRoomRequest } from "@/lib/bookingRoute";

/**
 * One desk booking experience for every entry point (/book from Membership,
 * /spaces from Spaces): "Pick your seat". Meeting-room links
 * (?resource=mode-…) keep the Date / Start / End flow, which is the only
 * place evening and Saturday requests (CI-25) can be made.
 */
export default function BookRouter() {
  const [meeting, setMeeting] = useState<boolean | null>(null);
  useEffect(() => {
    setMeeting(isMeetingRoomRequest(window.location.search));
  }, []);
  // Until the query is read: the page frame only, never either booking layout.
  if (meeting === null) {
    return (
      <AppShell fullWidth>
        <div className="min-h-[60vh] bg-[#F5F6F8]" data-testid="book-router-pending" />
      </AppShell>
    );
  }
  return meeting ? <BookingExperience /> : <SeatMapBookingV2 />;
}
