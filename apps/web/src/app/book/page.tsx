import BookingExperience from "@/components/BookingExperience";
import { SEATMAP_BOOKING_V2 } from "@/lib/seatMapPickerFlag";
import BookRouter from "./BookRouter";

/** NEXT_PUBLIC_SEATMAP_BOOKING_V2 picks the seat-map flow; meeting-room links keep the time-range flow. */
export default function BookPage() {
  return SEATMAP_BOOKING_V2 ? <BookRouter /> : <BookingExperience />;
}
