/**
 * Seat-map booking pricing (CI-23). Pure: no Firebase imports, so the web
 * booking page imports this file for its instant estimate and the booking
 * functions import it for the authoritative server price.
 *
 * Price per day = seat tier price for the duration (half day or full day)
 *               + high-demand premium for that date (admin, optional)
 *               + add-ons (admin, optional).
 * Multi-day bookings sum the per-day prices.
 *
 * Tier prices are the decided ladder (Jonathan, Nov 24 and Nov 30, 2026):
 * Basic $29 / $49, Window sit-stand $39 / $65, Equipped $49 / $79. They come
 * from DESK_SEAT_TIERS and are not editable in Admin. The private office and
 * conference room keep their existing room prices.
 *
 * Hourly (Jonathan, Dec 2, 2026): desks book in Morning / Afternoon / Full
 * day blocks. The one exception is today, once a half-day block is already
 * underway: the visitor may pick an hourly range from the next half hour to
 * as late as the end of the business day (it may cross noon). Hourly desk
 * time uses the existing guest hourly rate and caps (capDeskCharge): up to 4
 * hours never costs more than the half-day price, longer never more than the
 * day price. Hours are wall-clock, so a range across noon counts the 12–1
 * hour, the same way the 8–5 full day is 9 hours in deskPricing.
 *
 * With no premiums and no add-ons configured (the default), every price is
 * exactly what booking_beginCheckout charges today.
 */
import { capDeskCharge } from "./deskPricing";
import {
  CONFERENCE_ROOM_SLOT_PRICE_CENTS,
  DESK_SEAT_TIERS,
  DESK_SEAT_TIER_BY_RESOURCE,
  PRIVATE_OFFICE_RATES,
  PRIVATE_OFFICE_RESOURCE_ID,
} from "./stripeConfig";

export const SEAT_MAP_PRICING_MODEL = "seatmap-v1";
export const SEAT_MAP_MAX_DAYS = 10;
export const SEAT_MAP_TIME_ZONE = "America/New_York";
export const CONFERENCE_RESOURCE_ID = "mode-conference";
/** Visitor-facing name for every admin high-demand premium (sheet and Stripe receipt). */
export const SEAT_MAP_PREMIUM_LABEL = "High-demand day";

/** The three bookable blocks. */
export type SeatMapBlockDuration = "morning" | "afternoon" | "day";
/** "hours" is the mid-block hourly range for today only (see seatMapHourlyWindow). */
export type SeatMapDuration = SeatMapBlockDuration | "hours";
export type SeatMapHalfDay = "morning" | "afternoon";
export type SeatMapBlock = "half_day" | "day";
/** Facility-local minutes after midnight, for an hourly range. */
export type SeatMapRange = { startMinutes: number; endMinutes: number };
export type SeatMapTierId = "basic" | "window" | "equipped" | "private" | "conference";
export type SeatMapSpaceKind = "desk" | "office" | "conference";

export const SEAT_MAP_DURATIONS: Record<SeatMapBlockDuration, {
  label: string;
  block: SeatMapBlock;
  startMinutes: number;
  endMinutes: number;
}> = {
  morning: { label: "Morning", block: "half_day", startMinutes: 8 * 60, endMinutes: 12 * 60 },
  afternoon: { label: "Afternoon", block: "half_day", startMinutes: 13 * 60, endMinutes: 17 * 60 },
  day: { label: "Full day", block: "day", startMinutes: 8 * 60, endMinutes: 17 * 60 },
};

// --- Mid-block hourly rule (Jonathan, Dec 2, 2026) -------------------------
// Every hourly boundary lives here, so the rule changes in one place.

/** End of the desk business day. Hourly ranges may end as late as this. */
export const SEAT_MAP_BUSINESS_DAY_END_MINUTES = SEAT_MAP_DURATIONS.day.endMinutes;
/** Hourly ranges move in the same 30-minute steps every booking uses. */
export const SEAT_MAP_HOURLY_STEP_MINUTES = 30;
/** Shortest hourly range (the existing desk minimum, one step). */
export const SEAT_MAP_HOURLY_MIN_MINUTES = 30;

/**
 * Latest end for an hourly range that starts while `block` is underway.
 * Jonathan, Dec 2 4:38 AM: up to the end of the business day, so a range may
 * run past noon (10 AM–3 PM). To keep ranges inside the current half-day
 * block instead, return SEAT_MAP_DURATIONS[block].endMinutes here.
 */
export function seatMapHourlyLatestEndMinutes(block: SeatMapHalfDay): number {
  void block;
  return SEAT_MAP_BUSINESS_DAY_END_MINUTES;
}

/** Facility-local date key and minutes after midnight for an instant. */
export function facilityClock(now: number): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SEAT_MAP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { date: `${v.year}-${v.month}-${v.day}`, minutes: Number(v.hour) * 60 + Number(v.minute) };
}

/** True once a block's start time has passed on `date` (always false for other days). */
export function seatMapBlockStarted(duration: SeatMapBlockDuration, date: string, now: number): boolean {
  const clock = facilityClock(now);
  if (date !== clock.date) return date < clock.date;
  return clock.minutes > SEAT_MAP_DURATIONS[duration].startMinutes;
}

/** The half-day block under way right now (started, not yet over), if any. */
export function underwayHalfDay(now: number): SeatMapHalfDay | null {
  const { minutes } = facilityClock(now);
  for (const block of ["morning", "afternoon"] as const) {
    const spec = SEAT_MAP_DURATIONS[block];
    if (minutes > spec.startMinutes && minutes < spec.endMinutes) return block;
  }
  return null;
}

export type SeatMapHourlyWindow = {
  date: string;
  block: SeatMapHalfDay;
  /** The next half hour from now. */
  earliestStartMinutes: number;
  latestEndMinutes: number;
  startOptions: number[];
};

/**
 * The hourly option for today, or null when it isn't offered: only while a
 * half-day block is already under way, and only with room for one step.
 */
export function seatMapHourlyWindow(now: number): SeatMapHourlyWindow | null {
  const block = underwayHalfDay(now);
  if (!block) return null;
  const { date, minutes } = facilityClock(now);
  const step = SEAT_MAP_HOURLY_STEP_MINUTES;
  const earliestStartMinutes = Math.ceil(minutes / step) * step;
  const latestEndMinutes = seatMapHourlyLatestEndMinutes(block);
  const startOptions: number[] = [];
  for (let m = earliestStartMinutes; m + SEAT_MAP_HOURLY_MIN_MINUTES <= latestEndMinutes; m += step) startOptions.push(m);
  if (!startOptions.length) return null;
  return { date, block, earliestStartMinutes, latestEndMinutes, startOptions };
}

/** End times for an hourly range that starts at `startMinutes`. */
export function seatMapHourlyEndOptions(window: SeatMapHourlyWindow, startMinutes: number): number[] {
  const out: number[] = [];
  for (let m = startMinutes + SEAT_MAP_HOURLY_MIN_MINUTES; m <= window.latestEndMinutes; m += SEAT_MAP_HOURLY_STEP_MINUTES) out.push(m);
  return out;
}

/**
 * Server check for an hourly request. Lenient about the exact minute (the
 * visitor may take a few minutes to check out): the day must be today, the
 * day's first block must have started, and the range must sit on 30-minute
 * steps inside the business day. Start-in-the-past is checked by
 * validateWindow. Returns an error message, or null when it is fine.
 */
export function seatMapHourlyViolation(dates: readonly string[], range: SeatMapRange | null | undefined, now: number): string | null {
  if (!range || !Number.isInteger(range.startMinutes) || !Number.isInteger(range.endMinutes)) return "Choose a start and end time.";
  const clock = facilityClock(now);
  if (dates.length !== 1 || dates[0] !== clock.date) return "Hourly times are for today only. Other days book by morning, afternoon, or full day.";
  if (clock.minutes <= SEAT_MAP_DURATIONS.morning.startMinutes) return "Today books by morning, afternoon, or full day until the morning starts.";
  const step = SEAT_MAP_HOURLY_STEP_MINUTES;
  if (range.startMinutes % step || range.endMinutes % step) return "Choose times on the hour or half hour.";
  if (range.endMinutes - range.startMinutes < SEAT_MAP_HOURLY_MIN_MINUTES) return "Choose an end time after the start time.";
  if (range.startMinutes < SEAT_MAP_DURATIONS.morning.startMinutes || range.endMinutes > SEAT_MAP_BUSINESS_DAY_END_MINUTES) {
    return "Desks book between 8 AM and 5 PM.";
  }
  return null;
}

/** "10:30 AM" / "3 PM" for minutes after midnight. */
export function clockLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function rangeLabel(range: SeatMapRange): string {
  return `${clockLabel(range.startMinutes)}–${clockLabel(range.endMinutes)}`;
}

export function rangeHours(range: SeatMapRange): number {
  return (range.endMinutes - range.startMinutes) / 60;
}

/** Tier price for each duration, in cents. `null` means not bookable for that duration. */
export const SEAT_MAP_TIER_PRICES: Record<SeatMapTierId, { half_day: number | null; day: number | null }> = {
  basic: { half_day: DESK_SEAT_TIERS.basic.guestHalfDayCents, day: DESK_SEAT_TIERS.basic.guestDayCents },
  window: { half_day: DESK_SEAT_TIERS.window.guestHalfDayCents, day: DESK_SEAT_TIERS.window.guestDayCents },
  equipped: { half_day: DESK_SEAT_TIERS.equipped.guestHalfDayCents, day: DESK_SEAT_TIERS.equipped.guestDayCents },
  private: { half_day: PRIVATE_OFFICE_RATES.guestHalfDayCents, day: PRIVATE_OFFICE_RATES.guestDayCents },
  conference: { half_day: CONFERENCE_ROOM_SLOT_PRICE_CENTS, day: null },
};

export const SEAT_MAP_TIER_NAMES: Record<SeatMapTierId, string> = {
  basic: "Basic",
  window: "Window sit-stand",
  equipped: "Equipped",
  private: "Private office",
  conference: "Conference room",
};

export type SeatMapAddOn = {
  id: string;
  name: string;
  halfDayCents: number;
  dayCents: number;
  active: boolean;
};

export type SeatMapDemandPremium = {
  id: string;
  name: string;
  /** Facility-local date keys, inclusive. */
  startDate: string;
  endDate: string;
  /** Empty or missing: applies to every tier. */
  tierIds?: SeatMapTierId[];
  kind: "flat" | "percent";
  /** Flat premium per day, in cents (kind "flat"). */
  amountCents?: number;
  /** Percent of the tier price (kind "percent"), e.g. 20 for 20%. */
  percent?: number;
  active: boolean;
};

export type SeatMapSeatPricing = {
  resourceId: string;
  tierId: SeatMapTierId;
};

export type SeatMapPricingConfig = {
  addOns: SeatMapAddOn[];
  demandPremiums: SeatMapDemandPremium[];
  /** Seat → tier from the active layout. Missing seats use the catalog tier. */
  seats: SeatMapSeatPricing[];
};

export type SeatMapLine = {
  kind: "tier" | "premium" | "addon" | "membership";
  id: string;
  label: string;
  cents: number;
};

export type SeatMapDayPrice = {
  date: string;
  duration: SeatMapDuration;
  tierId: SeatMapTierId;
  /** Hourly bookings only: the range, hours, guest hourly rate and any cap. */
  range?: SeatMapRange;
  hours?: number;
  hourlyRateCents?: number;
  capApplied?: "half_day" | "day" | null;
  tierCents: number;
  premiumCents: number;
  addOnCents: number;
  totalCents: number;
  lines: SeatMapLine[];
};

export type SeatMapPrice = {
  model: typeof SEAT_MAP_PRICING_MODEL;
  resourceId: string;
  tierId: SeatMapTierId;
  duration: SeatMapDuration;
  range?: SeatMapRange;
  addOnIds: string[];
  days: SeatMapDayPrice[];
  totalCents: number;
};

export class SeatMapPricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeatMapPricingError";
  }
}

const TIER_IDS: readonly SeatMapTierId[] = ["basic", "window", "equipped", "private", "conference"];
const MAX_CENTS = 100_000;

export function isSeatMapTierId(value: unknown): value is SeatMapTierId {
  return typeof value === "string" && (TIER_IDS as readonly string[]).includes(value);
}

export function isSeatMapDuration(value: unknown): value is SeatMapDuration {
  return value === "morning" || value === "afternoon" || value === "day" || value === "hours";
}

export function isSeatMapBlockDuration(value: unknown): value is SeatMapBlockDuration {
  return value === "morning" || value === "afternoon" || value === "day";
}

export function spaceKindFor(resourceId: string): SeatMapSpaceKind | null {
  if (resourceId === PRIVATE_OFFICE_RESOURCE_ID) return "office";
  if (resourceId === CONFERENCE_RESOURCE_ID) return "conference";
  if (DESK_SEAT_TIER_BY_RESOURCE[resourceId]) return "desk";
  return null;
}

/** Catalog tier for a bookable resource (what checkout charges today). */
export function catalogTierFor(resourceId: string): SeatMapTierId | null {
  const kind = spaceKindFor(resourceId);
  if (kind === "office") return "private";
  if (kind === "conference") return "conference";
  if (kind === "desk") return DESK_SEAT_TIER_BY_RESOURCE[resourceId] as SeatMapTierId;
  return null;
}

/**
 * Tier the active layout assigns to a resource. Desks may move between the
 * three desk tiers; rooms keep their own tier.
 */
export function tierForResource(resourceId: string, config: Pick<SeatMapPricingConfig, "seats">): SeatMapTierId | null {
  const catalog = catalogTierFor(resourceId);
  if (!catalog) return null;
  if (catalog === "private" || catalog === "conference") return catalog;
  const assigned = config.seats.find((seat) => seat.resourceId === resourceId)?.tierId;
  if (assigned === "basic" || assigned === "window" || assigned === "equipped") return assigned;
  return catalog;
}

function cleanCents(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, MAX_CENTS);
}

function cleanPercent(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n * 100) / 100, 200);
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Sanitize an Admin-written config. Unknown or malformed entries are dropped. */
export function normalizeSeatMapPricingConfig(raw: unknown): SeatMapPricingConfig {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const addOns: SeatMapAddOn[] = Array.isArray(source.addOns)
    ? source.addOns.flatMap((item) => {
        const a = (item || {}) as Record<string, unknown>;
        const id = typeof a.id === "string" ? a.id.trim() : "";
        const name = typeof a.name === "string" ? a.name.trim().slice(0, 60) : "";
        if (!id || !name) return [];
        return [{
          id,
          name,
          halfDayCents: cleanCents(a.halfDayCents),
          dayCents: cleanCents(a.dayCents),
          active: a.active === true,
        }];
      })
    : [];
  const demandPremiums: SeatMapDemandPremium[] = Array.isArray(source.demandPremiums)
    ? source.demandPremiums.flatMap((item) => {
        const p = (item || {}) as Record<string, unknown>;
        const id = typeof p.id === "string" ? p.id.trim() : "";
        if (!id || !isDateKey(p.startDate)) return [];
        const endDate = isDateKey(p.endDate) ? p.endDate : p.startDate;
        if (endDate < p.startDate) return [];
        const kind = p.kind === "percent" ? "percent" : "flat";
        const tierIds = Array.isArray(p.tierIds) ? p.tierIds.filter(isSeatMapTierId) : [];
        return [{
          id,
          name: typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 60) : "High-demand day",
          startDate: p.startDate,
          endDate,
          tierIds,
          kind,
          ...(kind === "flat" ? { amountCents: cleanCents(p.amountCents) } : { percent: cleanPercent(p.percent) }),
          active: p.active === true,
        } as SeatMapDemandPremium];
      })
    : [];
  const seats: SeatMapSeatPricing[] = Array.isArray(source.seats)
    ? source.seats.flatMap((item) => {
        const s = (item || {}) as Record<string, unknown>;
        if (typeof s.resourceId !== "string" || !isSeatMapTierId(s.tierId)) return [];
        return [{ resourceId: s.resourceId, tierId: s.tierId }];
      })
    : [];
  return { addOns, demandPremiums, seats };
}

export const EMPTY_SEAT_MAP_PRICING_CONFIG: SeatMapPricingConfig = { addOns: [], demandPremiums: [], seats: [] };

export function premiumsForDate(
  date: string,
  tierId: SeatMapTierId,
  premiums: readonly SeatMapDemandPremium[],
): SeatMapDemandPremium[] {
  return premiums.filter((premium) => (
    premium.active
    && date >= premium.startDate
    && date <= premium.endDate
    && (!premium.tierIds?.length || premium.tierIds.includes(tierId))
  ));
}

export function premiumCents(premium: SeatMapDemandPremium, tierCents: number): number {
  if (premium.kind === "percent") return Math.round((tierCents * (premium.percent || 0)) / 100);
  return premium.amountCents || 0;
}

export function blockFor(duration: SeatMapBlockDuration): SeatMapBlock {
  return SEAT_MAP_DURATIONS[duration].block;
}

export function tierPriceFor(tierId: SeatMapTierId, duration: SeatMapBlockDuration): number | null {
  return SEAT_MAP_TIER_PRICES[tierId][blockFor(duration)];
}

/**
 * Guest price of an hourly desk range: the tier's hourly rate, capped the
 * same way every desk booking is (capDeskCharge). Desks only.
 */
export function hourlyDeskPrice(tierId: SeatMapTierId, range: SeatMapRange): {
  hours: number;
  hourlyRateCents: number;
  cents: number;
  capApplied: "half_day" | "day" | null;
} | null {
  if (tierId !== "basic" && tierId !== "window" && tierId !== "equipped") return null;
  const tier = DESK_SEAT_TIERS[tierId];
  const hours = rangeHours(range);
  const charge = capDeskCharge(hours, tier.guestHourlyCents, tier);
  return { hours, hourlyRateCents: tier.guestHourlyCents, cents: charge.subtotalCents, capApplied: charge.capApplied };
}

/** Lowest tier price shown before a seat is chosen ("starting at"). */
export function lowestDeskPriceCents(duration: SeatMapBlockDuration): number {
  return Math.min(
    ...(["basic", "window", "equipped"] as const).map((tier) => tierPriceFor(tier, duration) ?? Infinity),
  );
}

function durationLabel(duration: SeatMapDuration, range?: SeatMapRange) {
  if (duration === "hours") return range ? rangeLabel(range) : "By the hour";
  return duration === "day" ? "Full day" : "Half day";
}

/** Visitor label for a duration: "Morning", "Full day", or "10:30 AM–3 PM". */
export function seatMapDurationName(duration: SeatMapDuration, range?: SeatMapRange): string {
  if (duration === "hours") return range ? rangeLabel(range) : "By the hour";
  return SEAT_MAP_DURATIONS[duration].label;
}

/**
 * Price one seat for one or more days. Throws SeatMapPricingError for a bad
 * resource, duration, date, or add-on.
 */
export function priceSeatMapBooking(input: {
  resourceId: string;
  duration: SeatMapDuration;
  dates: readonly string[];
  addOnIds?: readonly string[];
  /** Required when duration is "hours". */
  range?: SeatMapRange;
  config: SeatMapPricingConfig;
}): SeatMapPrice {
  const { resourceId, duration, config } = input;
  if (!isSeatMapDuration(duration)) throw new SeatMapPricingError("Choose morning, afternoon, or full day.");
  const tierId = tierForResource(resourceId, config);
  if (!tierId) throw new SeatMapPricingError("That space is not bookable.");
  let tierCents: number | null;
  let hourly: ReturnType<typeof hourlyDeskPrice> = null;
  const range = duration === "hours" ? input.range : undefined;
  if (duration === "hours") {
    if (!range || !(range.endMinutes > range.startMinutes)) throw new SeatMapPricingError("Choose a start and end time.");
    hourly = hourlyDeskPrice(tierId, range);
    if (!hourly) throw new SeatMapPricingError("Hourly times are for desks. Choose morning or afternoon.");
    if (input.dates.length > 1) throw new SeatMapPricingError("Hourly times are for today only.");
    tierCents = hourly.cents;
  } else {
    tierCents = tierPriceFor(tierId, duration);
  }
  if (tierCents == null) throw new SeatMapPricingError("The conference room books in morning or afternoon slots.");

  const dates = Array.from(new Set(input.dates));
  if (!dates.length) throw new SeatMapPricingError("Choose at least one day.");
  if (dates.length > SEAT_MAP_MAX_DAYS) throw new SeatMapPricingError(`Choose up to ${SEAT_MAP_MAX_DAYS} days.`);
  for (const date of dates) {
    if (!isDateKey(date)) throw new SeatMapPricingError("Choose a valid day.");
  }
  dates.sort();

  const addOnIds = Array.from(new Set(input.addOnIds || []));
  const addOns = addOnIds.map((id) => {
    const found = config.addOns.find((item) => item.id === id && item.active);
    if (!found) throw new SeatMapPricingError("That add-on is no longer offered.");
    return found;
  });

  // Add-ons follow the same caps as the desk: up to 4 hours is a half day.
  const block: SeatMapBlock = hourly ? (hourly.hours <= 4 ? "half_day" : "day") : blockFor(duration as SeatMapBlockDuration);
  const days: SeatMapDayPrice[] = dates.map((date) => {
    const lines: SeatMapLine[] = [{
      kind: "tier",
      id: tierId,
      label: `${SEAT_MAP_TIER_NAMES[tierId]} · ${durationLabel(duration, range)}`,
      cents: tierCents,
    }];
    let premiumTotal = 0;
    for (const premium of premiumsForDate(date, tierId, config.demandPremiums)) {
      const cents = premiumCents(premium, tierCents);
      if (cents <= 0) continue;
      premiumTotal += cents;
      lines.push({ kind: "premium", id: premium.id, label: SEAT_MAP_PREMIUM_LABEL, cents });
    }
    let addOnTotal = 0;
    for (const addOn of addOns) {
      const cents = block === "day" ? addOn.dayCents : addOn.halfDayCents;
      addOnTotal += cents;
      lines.push({ kind: "addon", id: addOn.id, label: addOn.name, cents });
    }
    return {
      date,
      duration,
      tierId,
      ...(hourly && range ? { range: { ...range }, hours: hourly.hours, hourlyRateCents: hourly.hourlyRateCents, capApplied: hourly.capApplied } : {}),
      tierCents,
      premiumCents: premiumTotal,
      addOnCents: addOnTotal,
      totalCents: tierCents + premiumTotal + addOnTotal,
      lines,
    };
  });

  return {
    model: SEAT_MAP_PRICING_MODEL,
    resourceId,
    tierId,
    duration,
    ...(range ? { range: { ...range } } : {}),
    addOnIds,
    days,
    totalCents: days.reduce((sum, day) => sum + day.totalCents, 0),
  };
}

/**
 * Catalog seat to price a desk as, so membership eligibility, included hours
 * and overage follow the seat's map tier (a Basic seat re-tiered to Equipped
 * prices exactly like an Equipped seat). Rooms keep their own resource.
 */
export function pricingResourceFor(resourceId: string, tierId: SeatMapTierId): string {
  if (spaceKindFor(resourceId) !== "desk") return resourceId;
  if (catalogTierFor(resourceId) === tierId) return resourceId;
  const proxy = Object.keys(DESK_SEAT_TIER_BY_RESOURCE).sort().find((id) => DESK_SEAT_TIER_BY_RESOURCE[id] === tierId);
  return proxy || resourceId;
}

/**
 * Amount added on top of the existing booking quote for one day (priced with
 * pricingResourceFor, so the tier is already right): the high-demand premium
 * and add-ons. Membership hours never cover these.
 */
export function seatMapSurchargesForDay(day: SeatMapDayPrice): number {
  return day.premiumCents + day.addOnCents;
}

/** Facility-local wall time → epoch ms (America/New_York). */
export function facilityTimestamp(date: string, minutes: number): number {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day, Math.floor(minutes / 60), minutes % 60);
  let guess = target;
  for (let pass = 0; pass < 2; pass += 1) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: SEAT_MAP_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(guess));
    const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const observed = Date.UTC(Number(v.year), Number(v.month) - 1, Number(v.day), Number(v.hour), Number(v.minute));
    guess += target - observed;
  }
  return guess;
}

export function windowFor(date: string, duration: SeatMapDuration, range?: SeatMapRange): { start: number; end: number } {
  if (duration === "hours") {
    if (!range) throw new SeatMapPricingError("Choose a start and end time.");
    return { start: facilityTimestamp(date, range.startMinutes), end: facilityTimestamp(date, range.endMinutes) };
  }
  const spec = SEAT_MAP_DURATIONS[duration];
  return { start: facilityTimestamp(date, spec.startMinutes), end: facilityTimestamp(date, spec.endMinutes) };
}

/** "Tue Dec 1" for a facility date key. Formatted from the key itself, so no time-zone drift. */
export function shortDayLabel(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day, 12));
  const weekday = d.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  const mon = d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return `${weekday} ${mon} ${day}`;
}

export type SeatMapReceiptLine = {
  /** Stripe Checkout line name, e.g. "Window sit-stand · Full day · Tue Dec 1". */
  label: string;
  cents: number;
  component: "tier" | "premium" | "addon";
  date: string;
  tierId: SeatMapTierId;
  duration: SeatMapDuration;
  /** Membership hours or account credit taken off this line, in cents. */
  appliedCents: number;
  refId: string;
};

/**
 * Itemized receipt for Stripe Checkout and the seat sheet: one line per
 * seat-day for the tier base, one per high-demand premium, one per add-on.
 * `chargedDayCents[i]` is what day i actually costs after membership hours and
 * account credit (from the hold quotes). The difference is taken off that
 * day's tier line first, then premium, then add-ons, so the lines always sum to
 * exactly the charged total and no line is negative. Zero lines are dropped.
 */
export function seatMapReceiptLines(price: SeatMapPrice, chargedDayCents?: readonly number[]): SeatMapReceiptLine[] {
  const out: SeatMapReceiptLine[] = [];
  price.days.forEach((day, index) => {
    const charged = chargedDayCents ? Math.max(0, Math.min(day.totalCents, Math.round(chargedDayCents[index] ?? day.totalCents))) : day.totalCents;
    let reduction = day.totalCents - charged;
    const when = shortDayLabel(day.date);
    for (const line of day.lines) {
      if (line.kind === "membership") continue;
      const applied = Math.min(reduction, line.cents);
      reduction -= applied;
      const cents = line.cents - applied;
      if (cents <= 0) continue;
      const label = line.kind === "tier"
        ? `${SEAT_MAP_TIER_NAMES[day.tierId]} · ${durationLabel(day.duration, day.range)} · ${when}`
        : `${line.label} · ${when}`;
      out.push({
        label,
        cents,
        component: line.kind,
        date: day.date,
        tierId: day.tierId,
        duration: day.duration,
        appliedCents: applied,
        refId: line.id,
      });
    }
  });
  return out;
}

export function sumReceiptLines(lines: readonly SeatMapReceiptLine[]): number {
  return lines.reduce((sum, line) => sum + line.cents, 0);
}
