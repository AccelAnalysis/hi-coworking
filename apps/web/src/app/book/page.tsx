import BookingExperience from "@/components/BookingExperience";
import SeatMapBookingV2 from "@/components/seatmap/SeatMapBookingV2";
import { SEATMAP_BOOKING_V2 } from "@/lib/seatMapPickerFlag";

/** NEXT_PUBLIC_SEATMAP_BOOKING_V2 is off in production; the classic flow ships unchanged. */
export default function BookPage() {
  return SEATMAP_BOOKING_V2 ? <SeatMapBookingV2 /> : <BookingExperience />;
}
