"use client";

import { useEffect, useState } from "react";
import BookingExperience from "@/components/BookingExperience";
import SeatMapBookingV2 from "@/components/seatmap/SeatMapBookingV2";

/**
 * Seat-map booking for desks. Meeting-room links (?resource=mode-…) keep the
 * Date / Start / End flow, which is the only place evening and Saturday
 * requests (CI-25) can be made.
 */
export default function BookRouter() {
  const [meeting, setMeeting] = useState<boolean | null>(null);
  useEffect(() => {
    const resource = new URLSearchParams(window.location.search).get("resource") || "";
    setMeeting(resource.startsWith("mode-"));
  }, []);
  if (meeting === null) return null;
  return meeting ? <BookingExperience /> : <SeatMapBookingV2 />;
}
