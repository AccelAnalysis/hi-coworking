/**
 * Stripe Product & Price Configuration
 *
 * MIRROR of @hi/shared pricing — kept inline because @hi/shared is ESM-only.
 * Keep in sync with: packages/shared/src/index.ts → MEMBERSHIP_TIERS /
 * GUEST_PRICING / CONFERENCE_ROOM_CONFIG and packages/shared/src/seatCatalog.ts
 * → SEAT_TIERS.
 *
 * Secrets are never stored here. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET via:
 *    firebase functions:secrets:set STRIPE_SECRET_KEY
 *    firebase functions:secrets:set STRIPE_WEBHOOK_SECRET
 */

// --- Membership Tiers ---
//
// Live Stripe prices created 24 Nov 2026 (Hi Coworking live account). The
// legacy $49 / $129 / $199 prices stay recognized so webhooks, history and any
// grandfathered subscription still resolve to the right plan.

export type MembershipTierId = "virtual" | "coworking" | "coworking_plus";

/** Desk tiers a membership's included hours can be used on. */
export type DeskSeatTierId = "basic" | "window" | "equipped";

export interface MembershipTier {
  id: MembershipTierId;
  name: string;
  stripePriceId: string;
  /** Earlier live Stripe prices that still map to this plan. */
  legacyStripePriceIds: string[];
  /** Stripe lookup key for the current price. */
  stripeLookupKey: string;
  interval: "month";
  /** Amount in cents */
  amountCents: number;
  currency: string;
  features: string[];
  /** Included desk hours per month */
  includedHoursPerMonth: number;
  /** Seat tiers that included hours cover. */
  includedSeatTiers: DeskSeatTierId[];
  /** Discount off the guest hourly rate on overage hours. */
  overageDiscountPercent: number;
  /**
   * Lowest overage rate in cents per hour (Basic seats). Per-seat-tier rates
   * live in DESK_SEAT_TIERS; this is kept for summaries and older callers.
   */
  extraHourlyRateCents: number;
  /** Booking window: max days ahead */
  bookingWindowDays: number;
}

/** A booking window at or above this has no horizon. Plus uses it. */
export const UNLIMITED_BOOKING_WINDOW_DAYS = 10000;

export function isUnlimitedBookingWindow(days: number): boolean {
  return days >= UNLIMITED_BOOKING_WINDOW_DAYS;
}

export function bookingAheadLabel(days: number): string {
  return isUnlimitedBookingWindow(days) ? "No limit on booking ahead" : `Book up to ${days} days ahead`;
}

export const MEMBERSHIP_TIERS: MembershipTier[] = [
  {
    id: "virtual",
    name: "Coworking Connect",
    stripePriceId: "price_1UfCfpAHu8lEXCs8Xw0ruygi",
    legacyStripePriceIds: ["price_1U9J0xAHu8lEXCs8UHv7AAiz"],
    stripeLookupKey: "hic_sayhi_connect_monthly",
    interval: "month",
    amountCents: 6900,
    currency: "usd",
    includedHoursPerMonth: 10,
    includedSeatTiers: ["basic", "window", "equipped"],
    overageDiscountPercent: 10,
    extraHourlyRateCents: 1575,
    bookingWindowDays: 14,
    features: [
      "10% off regular rates",
      "Book up to 14 days ahead",
      "10 included hours",
      "Access to SayHi Free Events",
    ],
  },
  {
    id: "coworking",
    name: "Coworking Member",
    stripePriceId: "price_1UfCfvAHu8lEXCs85BgcHiJy",
    legacyStripePriceIds: ["price_1U9J1CAHu8lEXCs8X1o0O5hG"],
    stripeLookupKey: "hic_coworking_member_monthly",
    interval: "month",
    amountCents: 15900,
    currency: "usd",
    includedHoursPerMonth: 20,
    includedSeatTiers: ["basic", "window"],
    overageDiscountPercent: 20,
    extraHourlyRateCents: 1400,
    bookingWindowDays: 30,
    features: [
      "20% off regular rates",
      "Book up to 30 days ahead",
      "20 included hours",
      "Access to SayHi Free Events",
      "Access to SayHi Business Content",
      "10% off meeting space",
    ],
  },
  {
    id: "coworking_plus",
    name: "Coworking Plus",
    stripePriceId: "price_1UfCfxAHu8lEXCs8ueNs9jAk",
    legacyStripePriceIds: ["price_1U9J1KAHu8lEXCs8xZETzk7F"],
    stripeLookupKey: "hic_coworking_plus_monthly",
    interval: "month",
    amountCents: 28900,
    currency: "usd",
    includedHoursPerMonth: 30,
    includedSeatTiers: ["basic", "window", "equipped"],
    overageDiscountPercent: 30,
    extraHourlyRateCents: 1225,
    bookingWindowDays: UNLIMITED_BOOKING_WINDOW_DAYS,
    features: [
      "30% off regular rates",
      "No limit on booking ahead",
      "30 included hours",
      "Access to SayHi Free Events",
      "Access to SayHi Business Content",
      "Exclusive Event Access",
      "15% off meeting space",
    ],
  },
];

// --- Desk seat tiers (D1–D6; D7 is staff-only) ---
// MIRROR of packages/shared/src/seatCatalog.ts → SEAT_TIERS.

export interface DeskSeatTierRates {
  id: DeskSeatTierId;
  name: string;
  guestHourlyCents: number;
  /** 4-hour half-day price and the cap for bookings up to 4 billable hours. */
  guestHalfDayCents: number;
  /** 9-hour day price and the cap for longer bookings. */
  guestDayCents: number;
  /** Coworking Member overage (20% off guest hourly). */
  memberOverageHourlyCents: number;
  /** Coworking Plus overage (30% off guest hourly). */
  plusOverageHourlyCents: number;
}

export const DESK_SEAT_TIERS: Record<DeskSeatTierId, DeskSeatTierRates> = {
  basic: {
    id: "basic",
    name: "Basic",
    guestHourlyCents: 1750,
    guestHalfDayCents: 2900,
    guestDayCents: 4900,
    memberOverageHourlyCents: 1400,
    plusOverageHourlyCents: 1225,
  },
  window: {
    id: "window",
    name: "Window sit-stand",
    guestHourlyCents: 1900,
    guestHalfDayCents: 3900,
    guestDayCents: 6500,
    memberOverageHourlyCents: 1520,
    plusOverageHourlyCents: 1330,
  },
  equipped: {
    id: "equipped",
    name: "Equipped",
    guestHourlyCents: 2200,
    guestHalfDayCents: 4900,
    guestDayCents: 7900,
    memberOverageHourlyCents: 1760,
    plusOverageHourlyCents: 1540,
  },
};

/** Bookable desk resource → seat tier. seat-7 (D7) is staff-only and absent. */
export const DESK_SEAT_TIER_BY_RESOURCE: Record<string, DeskSeatTierId> = {
  "seat-1": "basic",
  "seat-2": "basic",
  "seat-3": "window",
  "seat-4": "window",
  "seat-5": "equipped",
  "seat-6": "equipped",
};

export function deskSeatTierForResource(resourceId: string): DeskSeatTierRates | undefined {
  const tierId = DESK_SEAT_TIER_BY_RESOURCE[resourceId];
  return tierId ? DESK_SEAT_TIERS[tierId] : undefined;
}

// --- Guest (Walk-In) Rates ---

/** Lowest guest desk rate (Basic seats). Per-tier rates live in DESK_SEAT_TIERS. */
export const GUEST_HOURLY_RATE_CENTS = DESK_SEAT_TIERS.basic.guestHourlyCents;
export const GUEST_BOOKING_WINDOW_DAYS = 14;
export const HALF_DAY_HOURS = 4;
export const FULL_DAY_HOURS = 9;

// --- Conference Room ---

/** Weekday 4-hour slot, flat price. Blocks D1–D6 (exclusive main_space). */
export const CONFERENCE_ROOM_SLOT_PRICE_CENTS = 24900;
/** Evening / weekend 4-hour slot by appointment. */
export const CONFERENCE_ROOM_AFTER_HOURS_SLOT_PRICE_CENTS = 29900;
export const CONFERENCE_ROOM_SLOT_HOURS = 4;
/** Marketed as 6 seats (permit cap). Was 10 in earlier code. */
export const CONFERENCE_ROOM_MAX_CAPACITY = 6;

export type ConferenceSlotId = "morning" | "afternoon";
export const CONFERENCE_ROOM_WEEKDAY_SLOTS: ReadonlyArray<{
  id: ConferenceSlotId;
  label: string;
  /** Facility-local minutes after midnight. */
  startMinutes: number;
  endMinutes: number;
}> = [
  { id: "morning", label: "Morning 8:00 AM–12:00 PM", startMinutes: 8 * 60, endMinutes: 12 * 60 },
  { id: "afternoon", label: "Afternoon 1:00 PM–5:00 PM", startMinutes: 13 * 60, endMinutes: 17 * 60 },
];

export const CONFERENCE_SLOT_MESSAGE =
  `On weekdays the meeting room books 8:00 AM–12:00 PM or 1:00 PM–5:00 PM ($${CONFERENCE_ROOM_SLOT_PRICE_CENTS / 100}). Evenings and weekends are by request.`;

// --- Private Office ---
// MIRROR of packages/shared/src/seatCatalog.ts → PRIVATE_OFFICE_*.

export const PRIVATE_OFFICE_RESOURCE_ID = "private-office";
/** Regular Private Office rate. Checkout uses inline price_data, not a Stripe Price. */
export const PRIVATE_OFFICE_HOURLY_RATE_CENTS = 4900;

export const PRIVATE_OFFICE_RATES = {
  name: "Private Office",
  shortLabel: "Right-hand room",
  guestHourlyCents: PRIVATE_OFFICE_HOURLY_RATE_CENTS,
  /** 3–4 hours, and the cap for any stay of 4 hours or less. */
  guestHalfDayCents: 12900,
  /** Stays longer than 4 hours, including 8 AM–5 PM. */
  guestDayCents: 19900,
} as const;

/** Meeting-space discount, separate from desk discounts. Connect and guests pay the regular rate. */
export const MEETING_SPACE_MEMBER_DISCOUNT_PERCENT = 10;
export const MEETING_SPACE_PLUS_DISCOUNT_PERCENT = 15;

export function meetingSpaceDiscountPercent(planId: string | null | undefined): number {
  if (planId === "coworking") return MEETING_SPACE_MEMBER_DISCOUNT_PERCENT;
  if (planId === "coworking_plus") return MEETING_SPACE_PLUS_DISCOUNT_PERCENT;
  return 0;
}

/** Apply a meeting-space discount after the room's regular price or cap. */
export function applyMeetingSpaceDiscount(cents: number, planId: string | null | undefined): number {
  const percent = meetingSpaceDiscountPercent(planId);
  return percent ? Math.round((cents * (100 - percent)) / 100) : cents;
}
export const PRIVATE_OFFICE_BLOCKED_SEAT_ID = "seat-1";

export function isPrivateOfficeResource(resourceId: string): boolean {
  return resourceId === PRIVATE_OFFICE_RESOURCE_ID;
}

// --- Lookup Helpers ---

/** Current or legacy live Stripe price → plan. */
export function getTierByPriceId(priceId: string): MembershipTier | undefined {
  if (!priceId) return undefined;
  return MEMBERSHIP_TIERS.find(
    (t) => t.stripePriceId === priceId || t.legacyStripePriceIds.includes(priceId),
  );
}

export function isLegacyStripePriceId(priceId: string): boolean {
  return MEMBERSHIP_TIERS.some((t) => t.legacyStripePriceIds.includes(priceId));
}

export function getTierById(tierId: string): MembershipTier | undefined {
  return MEMBERSHIP_TIERS.find((t) => t.id === tierId);
}

/** Plans that receive included desk hours and the plan discount. */
export function getDeskMembershipTierById(tierId: string): MembershipTier | undefined {
  const tier = getTierById(tierId);
  return tier && (tier.id === "virtual" || tier.id === "coworking" || tier.id === "coworking_plus")
    ? tier
    : undefined;
}
