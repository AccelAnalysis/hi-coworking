/**
 * Pure desk and conference pricing for previews and tests.
 *
 * Canonical rules; apps/functions/src/payments/deskPricing.ts mirrors this
 * file (functions cannot import @hi/shared). tests/functions/tiered-pricing.test.ts
 * checks both produce identical results.
 *
 * - Guests pay the seat tier's guest hourly rate.
 * - Coworking Connect: included hours cover every seat; extra time is 10% off.
 * - Coworking Member: included hours cover Basic and Window seats (D1–D4).
 *   Hours beyond the allowance, and any time on Equipped seats (D5–D6), bill
 *   at 20% off that seat's guest rate.
 * - Coworking Plus: included hours cover D1–D6; extra hours bill at 30% off.
 * - Billable time is capped per seat tier: up to 4 billable hours never cost
 *   more than the half-day price; longer never more than the day price.
 * - Desk-change bookings price each segment on its own tier, then cap the
 *   total at the half-day/day price of the priciest billable tier.
 * - Conference room: flat $249 for a weekday Morning (8–12) or Afternoon
 *   (1–5) slot; other durations are not bookable.
 * - Private Office is a room, not a desk: $49/hr, $129 for 3–4 hours, $199
 *   for longer than 4 hours. It never consumes membership desk hours.
 *   Coworking Member is 10% off and Coworking Plus is 15% off after the cap.
 * - Evening and weekend conference: flat $299 for a 4-hour slot by
 *   appointment (see after-hours helpers below).
 */
import {
  applyMeetingSpaceDiscount,
  PRIVATE_OFFICE_RATES,
  PRIVATE_OFFICE_RESOURCE_ID,
  SEAT_CATALOG,
  SEAT_TIERS,
  isPrivateOfficeResource,
  type SeatTierId,
  type SeatTierRates,
} from "./seatCatalog";

export type DeskPricingPlan = "guest" | "connect" | "member" | "plus";
export type DeskCapApplied = "half_day" | "day" | null;
export type DeskPricingSegmentInput = { resourceId: string; hours: number };

export type DeskPricingSegment = {
  resourceId: string;
  tierId: SeatTierId;
  hours: number;
  includedHoursApplied: number;
  billableHours: number;
  hourlyRateCents: number;
  subtotalCents: number;
  capApplied: DeskCapApplied;
};

export type DeskPricingResult = {
  plan: DeskPricingPlan;
  segments: DeskPricingSegment[];
  durationHours: number;
  includedHoursApplied: number;
  billableHours: number;
  hourlyRateCents: number;
  subtotalCents: number;
  capApplied: DeskCapApplied;
};

export const DESK_HALF_DAY_HOURS = 4;
export const DESK_FULL_DAY_HOURS = 9;
export const CONFERENCE_SLOT_PRICE_CENTS = 24900;
export const AFTER_HOURS_CONFERENCE_SLOT_PRICE_CENTS = 29900;
export const AFTER_HOURS_CONFERENCE_SLOT_HOURS = 4;
export const PRIVATE_OFFICE_HOURLY_CENTS = PRIVATE_OFFICE_RATES.guestHourlyCents;
export const PRIVATE_OFFICE_HALF_DAY_CENTS = PRIVATE_OFFICE_RATES.guestHalfDayCents;
export const PRIVATE_OFFICE_DAY_CENTS = PRIVATE_OFFICE_RATES.guestDayCents;

const INCLUDED_TIERS: Record<DeskPricingPlan, readonly SeatTierId[]> = {
  guest: [],
  connect: ["basic", "window", "equipped"],
  member: ["basic", "window"],
  plus: ["basic", "window", "equipped"],
};

/** Membership plan id → pricing plan. No plan is guest pricing. */
export function deskPricingPlanFor(planId: string | null | undefined): DeskPricingPlan {
  if (planId === "virtual") return "connect";
  if (planId === "coworking") return "member";
  if (planId === "coworking_plus") return "plus";
  return "guest";
}

function bookableTierId(resourceId: string): SeatTierId | undefined {
  const seat = (SEAT_CATALOG as Record<string, (typeof SEAT_CATALOG)[keyof typeof SEAT_CATALOG] | undefined>)[resourceId];
  return seat && seat.bookable ? seat.tierId : undefined;
}

export function deskHourlyRateCents(plan: DeskPricingPlan, tier: SeatTierRates): number {
  if (plan === "connect") return Math.round(tier.guestHourlyCents * 0.9);
  if (plan === "member") return tier.memberOverageHourlyCents;
  if (plan === "plus") return tier.plusOverageHourlyCents;
  return tier.guestHourlyCents;
}

export function planCoversTier(plan: DeskPricingPlan, tierId: SeatTierId): boolean {
  return INCLUDED_TIERS[plan].includes(tierId);
}

function roundHours(value: number) {
  return Math.round(value * 1000) / 1000;
}

/** Cap one billable duration at the tier's half-day (≤4h) or day (>4h) price. */
export function capDeskCharge(
  billableHours: number,
  hourlyRateCents: number,
  tier: Pick<SeatTierRates, "guestHalfDayCents" | "guestDayCents">,
): { subtotalCents: number; capApplied: DeskCapApplied } {
  if (!(billableHours > 0)) return { subtotalCents: 0, capApplied: null };
  const uncapped = Math.round(billableHours * hourlyRateCents);
  const halfDay = billableHours <= DESK_HALF_DAY_HOURS;
  const cap = halfDay ? tier.guestHalfDayCents : tier.guestDayCents;
  return uncapped > cap
    ? { subtotalCents: cap, capApplied: halfDay ? "half_day" : "day" }
    : { subtotalCents: uncapped, capApplied: null };
}

export function priceDeskSegments(input: {
  plan: DeskPricingPlan;
  segments: DeskPricingSegmentInput[];
  includedHoursRemaining: number;
}): DeskPricingResult {
  let remaining = Math.max(0, Number(input.includedHoursRemaining) || 0);
  const segments: DeskPricingSegment[] = input.segments.map((segment) => {
    const tierId = bookableTierId(segment.resourceId);
    if (!tierId) throw new Error(`Unknown desk resource: ${segment.resourceId}`);
    const tier = SEAT_TIERS[tierId];
    const hours = Math.max(0, segment.hours);
    const includedHoursApplied = planCoversTier(input.plan, tierId)
      ? roundHours(Math.min(hours, remaining))
      : 0;
    remaining = roundHours(remaining - includedHoursApplied);
    const billableHours = roundHours(hours - includedHoursApplied);
    const hourlyRateCents = deskHourlyRateCents(input.plan, tier);
    const charge = capDeskCharge(billableHours, hourlyRateCents, tier);
    return {
      resourceId: segment.resourceId,
      tierId,
      hours,
      includedHoursApplied,
      billableHours,
      hourlyRateCents,
      subtotalCents: charge.subtotalCents,
      capApplied: charge.capApplied,
    };
  });

  const durationHours = roundHours(segments.reduce((sum, s) => sum + s.hours, 0));
  const includedHoursApplied = roundHours(segments.reduce((sum, s) => sum + s.includedHoursApplied, 0));
  const billableHours = roundHours(segments.reduce((sum, s) => sum + s.billableHours, 0));
  let subtotalCents = segments.reduce((sum, s) => sum + s.subtotalCents, 0);
  let capApplied: DeskCapApplied = segments.find((s) => s.capApplied)?.capApplied ?? null;

  const billable = segments.filter((s) => s.billableHours > 0);
  if (billable.length > 1) {
    const priciest = billable
      .map((s) => SEAT_TIERS[s.tierId])
      .reduce((a, b) => (b.guestDayCents > a.guestDayCents ? b : a));
    const halfDay = billableHours <= DESK_HALF_DAY_HOURS;
    const overallCap = halfDay ? priciest.guestHalfDayCents : priciest.guestDayCents;
    if (subtotalCents > overallCap) {
      subtotalCents = overallCap;
      capApplied = halfDay ? "half_day" : "day";
    }
  }

  const rateSource = billable[0] ?? segments[0];
  return {
    plan: input.plan,
    segments,
    durationHours,
    includedHoursApplied,
    billableHours,
    hourlyRateCents: rateSource?.hourlyRateCents ?? 0,
    subtotalCents,
    capApplied,
  };
}

/** Weekday conference slot for facility-local "HH:MM" start/end, or undefined. */
export function conferenceSlotForTimes(start: string, end: string): "morning" | "afternoon" | undefined {
  if (start === "08:00" && end === "12:00") return "morning";
  if (start === "13:00" && end === "17:00") return "afternoon";
  return undefined;
}


/** Price the private office at guest room rates (no membership hours or overage). */
export function pricePrivateOffice(hours: number): {
  hours: number;
  billableHours: number;
  hourlyRateCents: number;
  subtotalCents: number;
  capApplied: DeskCapApplied;
} {
  const billableHours = Math.max(0, hours);
  const charge = capDeskCharge(
    billableHours,
    PRIVATE_OFFICE_RATES.guestHourlyCents,
    PRIVATE_OFFICE_RATES,
  );
  return {
    hours: billableHours,
    billableHours,
    hourlyRateCents: PRIVATE_OFFICE_RATES.guestHourlyCents,
    subtotalCents: charge.subtotalCents,
    capApplied: charge.capApplied,
  };
}

/**
 * Full-day (9h / 8:00 AM–5:00 PM) upgrade price minus the amount already paid,
 * floored at 0. Included hours for the target use the allowance as it stood
 * before the original booking (remaining now + hours already applied on it),
 * so a member who already used included time on this visit is not charged as
 * if those hours were still available — and is not charged a fresh 9h overage.
 */
export function priceUpgradeToFullDay(input: {
  resourceId: string;
  plan: DeskPricingPlan;
  /** Included hours still available after the original booking. */
  includedHoursRemaining: number;
  /** Included hours already applied on the original booking. */
  includedHoursApplied: number;
  /** Amount already paid on the original booking, in cents. */
  paidCents: number;
}): {
  resourceId: string;
  plan: DeskPricingPlan;
  targetHours: number;
  targetCents: number;
  paidCents: number;
  deltaCents: number;
  includedHoursApplied: number;
  incrementalIncludedHours: number;
  capApplied: DeskCapApplied;
} {
  const paidCents = Math.max(0, Math.round(Number(input.paidCents) || 0));
  const priorIncluded = Math.max(0, Number(input.includedHoursApplied) || 0);
  const remainingNow = Math.max(0, Number(input.includedHoursRemaining) || 0);
  const includedForTarget = remainingNow + priorIncluded;

  if (isPrivateOfficeResource(input.resourceId)) {
    const priced = pricePrivateOffice(DESK_FULL_DAY_HOURS);
    const planId = input.plan === "member" ? "coworking" : input.plan === "plus" ? "coworking_plus" : null;
    const targetCents = applyMeetingSpaceDiscount(priced.subtotalCents, planId);
    const deltaCents = Math.max(0, targetCents - paidCents);
    return {
      resourceId: input.resourceId,
      plan: input.plan,
      targetHours: DESK_FULL_DAY_HOURS,
      targetCents,
      paidCents,
      deltaCents,
      includedHoursApplied: 0,
      incrementalIncludedHours: 0,
      capApplied: priced.capApplied,
    };
  }

  const priced = priceDeskSegments({
    plan: input.plan,
    segments: [{ resourceId: input.resourceId, hours: DESK_FULL_DAY_HOURS }],
    includedHoursRemaining: includedForTarget,
  });
  const incrementalIncludedHours = Math.max(0, priced.includedHoursApplied - priorIncluded);
  return {
    resourceId: input.resourceId,
    plan: input.plan,
    targetHours: DESK_FULL_DAY_HOURS,
    targetCents: priced.subtotalCents,
    paidCents,
    deltaCents: Math.max(0, priced.subtotalCents - paidCents),
    includedHoursApplied: priced.includedHoursApplied,
    incrementalIncludedHours,
    capApplied: priced.capApplied,
  };
}

export function alreadyPaidCents(booking: {
  subtotalCents?: number | null;
  totalCents?: number | null;
  amountCents?: number | null;
  paidCents?: number | null;
  accountCreditAppliedCents?: number | null;
  totalPrice?: number | null;
}): number {
  const explicit = [
    booking.subtotalCents,
    booking.paidCents,
    booking.amountCents,
  ];
  for (const value of explicit) {
    if (value != null && Number.isFinite(Number(value))) {
      return Math.max(0, Math.round(Number(value)));
    }
  }
  const total = booking.totalCents;
  const credit = booking.accountCreditAppliedCents;
  if (total != null && Number.isFinite(Number(total))) {
    return Math.max(0, Math.round(Number(total) + (Number(credit) || 0)));
  }
  if (booking.totalPrice != null && Number.isFinite(Number(booking.totalPrice))) {
    return Math.max(0, Math.round(Number(booking.totalPrice) * 100));
  }
  return 0;
}

// --- Evening and weekend conference slots ---

export type AfterHoursConferenceKind =
  | "weekday_evening"
  | "weekend_am"
  | "weekend_pm"
  | "weekend_evening";

export type AfterHoursConferenceSlot = {
  id: string;
  kind: AfterHoursConferenceKind;
  label: string;
  timeLabel: string;
  start: string;
  end: string;
  /** Facility-local minutes after midnight. */
  startMinutes: number;
  endMinutes: number;
};

function hm(hours: number, minutes = 0) {
  return hours * 60 + minutes;
}

function clock(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function timeLabel(startMinutes: number, endMinutes: number) {
  const fmt = (minutes: number) => {
    const hour24 = Math.floor(minutes / 60);
    const minute = minutes % 60;
    const suffix = hour24 >= 12 && hour24 < 24 ? "PM" : "AM";
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    return minute === 0 ? `${hour12}:00 ${suffix}` : `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
  };
  const endLabel = endMinutes === 24 * 60 ? "12:00 AM" : fmt(endMinutes);
  const startLabel = fmt(startMinutes);
  return `${startLabel}–${endLabel}`;
}

function slot(
  id: string,
  kind: AfterHoursConferenceKind,
  label: string,
  startMinutes: number,
  endMinutes: number,
): AfterHoursConferenceSlot {
  return {
    id,
    kind,
    label,
    timeLabel: timeLabel(startMinutes, endMinutes),
    start: clock(startMinutes),
    end: endMinutes === 24 * 60 ? "24:00" : clock(endMinutes),
    startMinutes,
    endMinutes,
  };
}

/** Exact weekend 4-hour options (AM, PM, Evening). */
export const WEEKEND_CONFERENCE_SLOTS: readonly AfterHoursConferenceSlot[] = [
  slot("weekend_am", "weekend_am", "Morning", hm(8), hm(12)),
  slot("weekend_pm_noon", "weekend_pm", "Afternoon", hm(12), hm(16)),
  slot("weekend_pm_1", "weekend_pm", "Afternoon", hm(13), hm(17)),
  slot("weekend_evening_4", "weekend_evening", "Evening", hm(16), hm(20)),
  slot("weekend_evening_5", "weekend_evening", "Evening", hm(17), hm(21)),
];

export const WEEKDAY_EVENING_EARLIEST_START_MINUTES = hm(17);
/** Weekday evening starts: on the hour, 5, 6 and 7 PM (Jonathan, CI-25, Nov 30 2026). */
export const WEEKDAY_EVENING_START_MINUTES: readonly number[] = [hm(17), hm(18), hm(19)];
export const AFTER_HOURS_SLOT_DURATION_MINUTES = AFTER_HOURS_CONFERENCE_SLOT_HOURS * 60;

export function parseClockToMinutes(value: string): number | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour === 24 && minute === 0) return 24 * 60;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return undefined;
  return hour * 60 + minute;
}

export function isWeekendDateKey(date: string): boolean {
  // YYYY-MM-DD in facility local time, interpreted as a calendar date (not UTC).
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Use UTC noon to avoid DST issues; weekday of a calendar date is timezone-stable
  // for America/New_York civil dates (same calendar weekday).
  const weekday = new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function windowsOverlapMinutes(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return startA < endB && endA > startB;
}

/**
 * Weekday evening starts: 5:00, 6:00 or 7:00 PM, lasting exactly 4 hours.
 */
export function weekdayEveningConferenceSlots(): AfterHoursConferenceSlot[] {
  const slots: AfterHoursConferenceSlot[] = [];
  for (const start of WEEKDAY_EVENING_START_MINUTES) {
    const end = start + AFTER_HOURS_SLOT_DURATION_MINUTES;
    slots.push(slot(
      `weekday_evening_${clock(start).replace(":", "")}`,
      "weekday_evening",
      "Evening",
      start,
      end,
    ));
  }
  return slots;
}

/** True for a Sunday "YYYY-MM-DD" (calendar date). The meeting room is not offered on Sundays. */
export function isSundayDateKey(date: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return false;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)).getUTCDay() === 0;
}

/** Saturday: the fixed weekend options. Sunday: none. Weekdays: 5, 6 or 7 PM starts. */
export function afterHoursSlotsForDate(date: string): AfterHoursConferenceSlot[] {
  if (isSundayDateKey(date)) return [];
  return isWeekendDateKey(date) ? [...WEEKEND_CONFERENCE_SLOTS] : weekdayEveningConferenceSlots();
}

export type AfterHoursWindowValidation =
  | { ok: true; slot: AfterHoursConferenceSlot }
  | { ok: false; message: string };

export function validateAfterHoursConferenceWindow(
  date: string,
  start: string,
  end: string,
): AfterHoursWindowValidation {
  const startMinutes = parseClockToMinutes(start);
  const endMinutes = parseClockToMinutes(end);
  if (startMinutes == null || endMinutes == null) {
    return { ok: false, message: "Choose a valid start and end time." };
  }
  const candidates = afterHoursSlotsForDate(date);
  const found = candidates.find((item) => item.startMinutes === startMinutes && item.endMinutes === endMinutes);
  if (!found) {
    if (isSundayDateKey(date)) {
      return { ok: false, message: "The meeting room is not available on Sundays." };
    }
    if (isWeekendDateKey(date)) {
      return {
        ok: false,
        message: "On Saturdays the meeting room starts at 8:00 AM, 12:00 PM, 1:00 PM, 4:00 PM or 5:00 PM, for 4 hours.",
      };
    }
    return {
      ok: false,
      message: "Weekday evening meetings start at 5:00 PM, 6:00 PM or 7:00 PM and last 4 hours.",
    };
  }
  return { ok: true, slot: found };
}

export function afterHoursSlotsOverlap(
  a: Pick<AfterHoursConferenceSlot, "startMinutes" | "endMinutes">,
  b: Pick<AfterHoursConferenceSlot, "startMinutes" | "endMinutes">,
): boolean {
  return windowsOverlapMinutes(a.startMinutes, a.endMinutes, b.startMinutes, b.endMinutes);
}

// --- Conference room: one time-range picker for every meeting window ---

/**
 * How a conference window books. "instant" windows (weekday daytime) quote
 * and check out at the weekday slot price; "request" windows (weekday
 * evenings and weekends) are sent for review at the after-hours price. The
 * price itself always comes from the server (quote or slot list).
 */
export type ConferenceWindowBooking = "instant" | "request";

export type ConferenceWindow = {
  start: string;
  end: string;
  startMinutes: number;
  endMinutes: number;
  timeLabel: string;
  booking: ConferenceWindowBooking;
};

/** Meeting length in hours. Every window lasts exactly this long. */
export const CONFERENCE_MEETING_HOURS = AFTER_HOURS_CONFERENCE_SLOT_HOURS;

function conferenceWindow(startMinutes: number, endMinutes: number, booking: ConferenceWindowBooking): ConferenceWindow {
  return {
    start: clock(startMinutes),
    end: endMinutes === 24 * 60 ? "24:00" : clock(endMinutes),
    startMinutes,
    endMinutes,
    timeLabel: timeLabel(startMinutes, endMinutes),
    booking,
  };
}

/** Weekday daytime windows the server quotes and checks out instantly (Morning 8–12, Afternoon 1–5). */
export const WEEKDAY_DAYTIME_CONFERENCE_WINDOWS: readonly ConferenceWindow[] = [
  conferenceWindow(hm(8), hm(12), "instant"),
  conferenceWindow(hm(13), hm(17), "instant"),
];

/**
 * Every bookable conference window on a date, earliest first: weekday
 * daytime windows (instant) plus evening and weekend windows (by request).
 * Matches what booking_createQuote and booking_requestAfterHoursConference accept.
 */
export function conferenceWindowsForDate(date: string): ConferenceWindow[] {
  const instant = isWeekendDateKey(date) ? [] : [...WEEKDAY_DAYTIME_CONFERENCE_WINDOWS];
  const request = afterHoursSlotsForDate(date).map((item) => conferenceWindow(item.startMinutes, item.endMinutes, "request"));
  return [...instant, ...request].sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);
}
