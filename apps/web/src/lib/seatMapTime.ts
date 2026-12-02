/**
 * Time choices for "Pick your seat" (both /book and /spaces). Pure, so tests
 * can run it at any wall-clock time. The hourly rule itself (when it is
 * offered and how late a range may end) lives in seatMapPricing, shared with
 * the booking functions.
 *
 * Desks book Morning 8–12, Afternoon 1–5 or Full day 8–5. Today, once a
 * half-day block is under way, "By the hour" is added and the blocks that
 * have started can't be chosen.
 */
import {
  SEAT_MAP_DURATIONS,
  SEAT_MAP_HOURLY_MIN_MINUTES,
  clockLabel,
  facilityClock,
  seatMapBlockStarted,
  seatMapHourlyEndOptions,
  seatMapHourlyWindow,
  type SeatMapBlockDuration,
  type SeatMapDuration,
  type SeatMapHourlyWindow,
  type SeatMapRange,
} from "../../../functions/src/payments/seatMapPricing";

export type SeatMapTimeChoice = {
  value: SeatMapDuration;
  label: string;
  hint: string;
  disabled: boolean;
};

export const SEAT_MAP_BLOCK_CHOICES: ReadonlyArray<{ value: SeatMapBlockDuration; label: string; hint: string }> = [
  { value: "morning", label: "Morning", hint: "8–12" },
  { value: "afternoon", label: "Afternoon", hint: "1–5" },
  { value: "day", label: "Full day", hint: "8–5" },
];

export function seatMapTimeChoices(dates: readonly string[], now: number): {
  choices: SeatMapTimeChoice[];
  hourly: SeatMapHourlyWindow | null;
  /** Today is among several chosen days and some of its blocks have started. */
  todayStartedInMultiDay: boolean;
} {
  const today = facilityClock(now).date;
  const hasToday = dates.includes(today);
  const hourly = dates.length === 1 && hasToday ? seatMapHourlyWindow(now) : null;
  const choices: SeatMapTimeChoice[] = SEAT_MAP_BLOCK_CHOICES.map((block) => {
    const started = hasToday && seatMapBlockStarted(block.value, today, now);
    return { ...block, hint: started ? "Started" : block.hint, disabled: started };
  });
  if (hourly) {
    choices.push({ value: "hours", label: "By the hour", hint: `From ${clockLabel(hourly.earliestStartMinutes)}`, disabled: false });
  }
  const todayStartedInMultiDay = hasToday && dates.length > 1 && choices.some((choice) => choice.disabled);
  return { choices, hourly, todayStartedInMultiDay };
}

/** The duration to use: the visitor's pick if it can still be booked, else hourly, else the first open block. */
export function resolveSeatMapDuration(current: SeatMapDuration, choices: readonly SeatMapTimeChoice[]): SeatMapDuration {
  const pick = choices.find((choice) => choice.value === current);
  if (pick && !pick.disabled) return current;
  const hours = choices.find((choice) => choice.value === "hours");
  if (hours) return "hours";
  return choices.find((choice) => !choice.disabled)?.value ?? current;
}

/** Default hourly range: from the next half hour to the end of the block under way (at least the minimum). */
export function defaultSeatMapRange(hourly: SeatMapHourlyWindow): SeatMapRange {
  const startMinutes = hourly.startOptions[0];
  const blockEnd = SEAT_MAP_DURATIONS[hourly.block].endMinutes;
  const endMinutes = Math.min(hourly.latestEndMinutes, Math.max(blockEnd, startMinutes + 60, startMinutes + SEAT_MAP_HOURLY_MIN_MINUTES));
  return { startMinutes, endMinutes };
}

/** Keep a chosen range valid as the clock moves: start no earlier than now, end after start. */
export function resolveSeatMapRange(range: SeatMapRange | null, hourly: SeatMapHourlyWindow | null): SeatMapRange | null {
  if (!hourly) return null;
  if (!range) return defaultSeatMapRange(hourly);
  const startMinutes = hourly.startOptions.includes(range.startMinutes) ? range.startMinutes : hourly.startOptions[0];
  const ends = seatMapHourlyEndOptions(hourly, startMinutes);
  const endMinutes = ends.includes(range.endMinutes) ? range.endMinutes : (ends.find((m) => m >= range.endMinutes) ?? ends[ends.length - 1]);
  return { startMinutes, endMinutes };
}

/** Today stays on the day strip while anything can still be booked today. */
export function todayStillBookable(now: number): boolean {
  const today = facilityClock(now).date;
  return SEAT_MAP_BLOCK_CHOICES.some((block) => !seatMapBlockStarted(block.value, today, now)) || seatMapHourlyWindow(now) !== null;
}
