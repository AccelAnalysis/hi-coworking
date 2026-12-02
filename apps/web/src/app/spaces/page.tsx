"use client";

import BookingExperience from "@/components/BookingExperience";
import { PublicSiteGate } from "@/components/PublicSiteGate";
import BookRouter from "@/app/book/BookRouter";
import { SEATMAP_BOOKING_V2 } from "@/lib/seatMapPickerFlag";

/**
 * Spaces > Book a space uses the same router as Membership > Book a seat:
 * desks open "Pick your seat"; meeting-room links keep the time-range flow.
 */
export default function SpacesPage() {
  return (
    <PublicSiteGate>
      {SEATMAP_BOOKING_V2 ? <BookRouter /> : <BookingExperience />}
    </PublicSiteGate>
  );
}
