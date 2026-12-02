/**
 * Seat-map booking callables (CI-23). Used only by the new public booking
 * page, which stays behind NEXT_PUBLIC_SEATMAP_BOOKING_V2 (off in
 * production). The existing booking_getAvailability / booking_createQuote /
 * booking_beginCheckout callables are untouched.
 *
 * Every price is computed here from Firestore config; the client sends only
 * the seat, the days, the duration and add-on ids.
 *
 * A multi-day booking is one hold per day (each created with the existing
 * createHoldAtomically, so membership hours, account credit and slot locking
 * work as before), one Stripe Checkout session for the sum, and one booking
 * per day after payment. All holds share the payment and the hold secret, so
 * the existing booking_finalizeCheckout finalizes each one.
 */
import { randomBytes } from "node:crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import * as logger from "firebase-functions/logger";
import { createPayment, updatePaymentStatus } from "./payments/ledger";
import { StripeProvider } from "./payments/stripeProvider";
import { sayhiFlowEnabled } from "./sayhi/config";
import { seamApiKey } from "./access";
import { resendApiKey } from "./providers/emailSecret";
import { validateGuestScreening, type GuestScreening } from "./providers/guestCheckoutScreening";
import {
  DESK_RESOURCE_IDS,
  RESOURCE_CONFIG,
  db,
  enforceBookingHorizon,
  getBusy,
  localMonthKey,
  quoteForChoice,
  resolveChoice,
  resourceConflicts,
  validateWindow,
  type BookingQuote,
} from "./bookingFlexShared";
import { assertWindowWithinOperatingCalendar } from "./bookingOperatingCalendar";
import { assertResourceOffered, isResourceOffered, loadResourceOfferingMap } from "./resourceOffering";
import { createHoldAtomically, finalizeHeldBooking, type GuestDetails } from "./bookingFlexTransaction";
import {
  SEAT_MAP_MAX_DAYS,
  SEAT_MAP_TIER_NAMES,
  SeatMapPricingError,
  isDateKey,
  isSeatMapDuration,
  normalizeSeatMapPricingConfig,
  priceSeatMapBooking,
  pricingResourceFor,
  seatMapDurationName,
  seatMapHourlyViolation,
  seatMapSurchargesForDay,
  seatMapReceiptLines,
  sumReceiptLines,
  windowFor,
  type SeatMapDuration,
  type SeatMapPrice,
  type SeatMapPricingConfig,
  type SeatMapRange,
} from "./payments/seatMapPricing";

const stripeSecretKey = defineSecret("STRIPE_SECRET_KEY");
const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");

export const SEAT_MAP_SETTINGS_DOC = "seatMap";
export const SEAT_MAP_LAYOUT_DOC_PREFIX = "seatMapLayout__";

/** Admin config: siteSettings/seatMap plus the active layout's seat tiers. */
export async function loadSeatMapPricingConfig(): Promise<SeatMapPricingConfig> {
  const settingsSnap = await db().collection("siteSettings").doc(SEAT_MAP_SETTINGS_DOC).get();
  const settings = (settingsSnap.data() || {}) as Record<string, unknown>;
  let seats: unknown[] = [];
  const activeLayoutId = typeof settings.activeLayoutId === "string" ? settings.activeLayoutId : "";
  if (activeLayoutId && /^[A-Za-z0-9_-]{1,80}$/.test(activeLayoutId)) {
    const layoutSnap = await db().collection("siteSettings").doc(`${SEAT_MAP_LAYOUT_DOC_PREFIX}${activeLayoutId}`).get();
    const elements = layoutSnap.data()?.elements;
    if (Array.isArray(elements)) {
      seats = elements
        .filter((el) => el && typeof el.resourceId === "string" && el.resourceId)
        .map((el) => ({ resourceId: el.resourceId, tierId: el.tierId }));
    }
  }
  return normalizeSeatMapPricingConfig({
    addOns: settings.addOns,
    demandPremiums: settings.demandPremiums,
    seats,
  });
}

type SeatMapRequest = {
  resourceId?: string;
  dates?: unknown;
  duration?: unknown;
  /** duration "hours" only: facility-local minutes after midnight. */
  range?: unknown;
  addOnIds?: unknown;
};

function parseRange(value: unknown): SeatMapRange | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  const startMinutes = Number(r.startMinutes);
  const endMinutes = Number(r.endMinutes);
  if (!Number.isInteger(startMinutes) || !Number.isInteger(endMinutes)) return null;
  return { startMinutes, endMinutes };
}

type ParsedRequest = {
  resourceId: string;
  dates: string[];
  duration: SeatMapDuration;
  range?: SeatMapRange;
  addOnIds: string[];
  windows: Array<{ date: string; start: number; end: number }>;
};

async function parseRequest(data: SeatMapRequest, uid?: string): Promise<ParsedRequest> {
  const resourceId = typeof data.resourceId === "string" ? data.resourceId : "";
  if (!resourceId || !RESOURCE_CONFIG[resourceId]) throw new HttpsError("invalid-argument", "Choose a seat.");
  if (!isSeatMapDuration(data.duration)) throw new HttpsError("invalid-argument", "Choose morning, afternoon, or full day.");
  const rawDates = Array.isArray(data.dates) ? data.dates : [];
  const dates = Array.from(new Set(rawDates.filter(isDateKey))).sort();
  if (!dates.length || dates.length !== rawDates.length) throw new HttpsError("invalid-argument", "Choose valid days.");
  if (dates.length > SEAT_MAP_MAX_DAYS) throw new HttpsError("invalid-argument", `Choose up to ${SEAT_MAP_MAX_DAYS} days.`);
  const addOnIds = Array.isArray(data.addOnIds)
    ? Array.from(new Set(data.addOnIds.filter((id): id is string => typeof id === "string"))).slice(0, 10)
    : [];
  let range: SeatMapRange | undefined;
  if (data.duration === "hours") {
    // Mid-block hourly (today only, once a half-day block is under way).
    const parsedRange = parseRange(data.range);
    const violation = seatMapHourlyViolation(dates, parsedRange, Date.now());
    if (violation || !parsedRange) throw new HttpsError("invalid-argument", violation || "Choose a start and end time.");
    range = parsedRange;
  }
  const windows = [] as ParsedRequest["windows"];
  for (const date of dates) {
    const { start, end } = windowFor(date, data.duration, range);
    validateWindow(start, end);
    await enforceBookingHorizon(start, uid);
    await assertWindowWithinOperatingCalendar(start, end);
    windows.push({ date, start, end });
  }
  return { resourceId, dates, duration: data.duration, ...(range ? { range } : {}), addOnIds, windows };
}

function priceOrThrow(parsed: ParsedRequest, config: SeatMapPricingConfig): SeatMapPrice {
  try {
    return priceSeatMapBooking({
      resourceId: parsed.resourceId,
      duration: parsed.duration,
      dates: parsed.dates,
      addOnIds: parsed.addOnIds,
      range: parsed.range,
      config,
    });
  } catch (error) {
    if (error instanceof SeatMapPricingError) throw new HttpsError("invalid-argument", error.message);
    throw error;
  }
}

function stripeLabel(price: SeatMapPrice) {
  const duration = seatMapDurationName(price.duration, price.range);
  const days = price.days.length === 1 ? "" : ` × ${price.days.length} days`;
  const seat = price.tierId === "private" || price.tierId === "conference"
    ? SEAT_MAP_TIER_NAMES[price.tierId]
    : `${SEAT_MAP_TIER_NAMES[price.tierId]} seat`;
  return `${seat} · ${duration}${days}`;
}

/** Per-resource availability across every chosen day. */
// invoker "public": these callables were first created by a deploy that failed
// its health checks, so the CLI never granted public invoke. Being explicit
// makes every deploy (re)apply it, the same as the other booking callables.
export const booking_seatMapAvailability = onCall({ invoker: "public" }, async (request) => {
  const data = (request.data || {}) as SeatMapRequest;
  const parsed = await parseRequest({ ...data, resourceId: "seat-1" }, request.auth?.uid);
  const offered = await loadResourceOfferingMap();
  const busyByDay = await Promise.all(parsed.windows.map((w) => getBusy(w.start, w.end)));
  const resources = Object.keys(RESOURCE_CONFIG)
    .filter((resourceId) => isResourceOffered(resourceId, offered))
    .filter((resourceId) => parsed.duration !== "day" || RESOURCE_CONFIG[resourceId].type !== "MODE")
    // Hourly ranges are for desks only (not the conference room or the office).
    .filter((resourceId) => parsed.duration !== "hours" || RESOURCE_CONFIG[resourceId].type === "SEAT")
    .map((resourceId) => {
      const freeDays = parsed.windows
        .filter((w, index) => !resourceConflicts(resourceId, w.start, w.end, busyByDay[index]))
        .map((w) => w.date);
      return {
        resourceId,
        available: freeDays.length === parsed.windows.length,
        freeDays,
      };
    });
  return { dates: parsed.dates, duration: parsed.duration, ...(parsed.range ? { range: parsed.range } : {}), resources };
});

async function singleChoiceFor(resourceId: string, start: number, end: number) {
  const offered = await loadResourceOfferingMap();
  assertResourceOffered(resourceId, offered);
  const busy = await getBusy(start, end);
  const offeredDeskIds = DESK_RESOURCE_IDS.filter((id) => isResourceOffered(id, offered));
  const choice = resolveChoice({ resourceId }, start, end, busy, offeredDeskIds);
  if (choice.kind !== "single") throw new HttpsError("failed-precondition", "That seat is no longer available.");
  return choice;
}

/** Itemized price for the seat sheet. Read-only: creates nothing. */
export const booking_seatMapQuote = onCall({ invoker: "public" }, async (request) => {
  const parsed = await parseRequest((request.data || {}) as SeatMapRequest, request.auth?.uid);
  const config = await loadSeatMapPricingConfig();
  const price = priceOrThrow(parsed, config);
  let subtotalCents = 0;
  let includedHoursApplied = 0;
  let membershipName: string | null = null;
  const days = [] as Array<{ date: string; desk: BookingQuote; extrasCents: number; subtotalCents: number }>;
  const pricingResourceId = pricingResourceFor(parsed.resourceId, price.tierId);
  // Included hours planned for earlier days, per membership month, so the
  // quote uses hours up in the same order checkout reserves them.
  const hoursAhead = new Map<string, number>();
  for (const [index, w] of parsed.windows.entries()) {
    const choice = await singleChoiceFor(parsed.resourceId, w.start, w.end);
    const month = localMonthKey(w.start);
    const desk = await quoteForChoice(choice, w.start, w.end, request.auth?.uid, {
      pricingResourceId,
      reservedHoursAhead: hoursAhead.get(month) || 0,
    });
    hoursAhead.set(month, (hoursAhead.get(month) || 0) + desk.includedHoursApplied);
    const extrasCents = seatMapSurchargesForDay(price.days[index]);
    const daySubtotal = Math.max(0, desk.subtotalCents + extrasCents);
    subtotalCents += daySubtotal;
    includedHoursApplied += desk.includedHoursApplied;
    membershipName = membershipName || desk.membershipName;
    days.push({ date: w.date, desk, extrasCents, subtotalCents: daySubtotal });
  }
  const accountCreditAvailableCents = days[0]?.desk.accountCreditAvailableCents || 0;
  const accountCreditAppliedCents = Math.min(subtotalCents, accountCreditAvailableCents);
  // Credit is used day by day in order, the same way checkout holds use it.
  let creditLeft = accountCreditAppliedCents;
  const chargedDayCents = days.map((day) => {
    const used = Math.min(creditLeft, day.subtotalCents);
    creditLeft -= used;
    return day.subtotalCents - used;
  });
  const lines = seatMapReceiptLines(price, chargedDayCents);
  return {
    price,
    // Exactly what Stripe Checkout will list; sums to totalCents.
    lines,
    membershipName,
    includedHoursApplied,
    // Members: desk time their hours cover, per day, is subtracted here.
    membershipSavingsCents: Math.max(0, price.totalCents - subtotalCents),
    subtotalCents,
    accountCreditAppliedCents,
    totalCents: sumReceiptLines(lines),
    currency: "usd",
  };
});

export const booking_seatMapBeginCheckout = onCall(
  { invoker: "public", secrets: [stripeSecretKey, stripeWebhookSecret, seamApiKey, resendApiKey] },
  async (request) => {
    const data = (request.data || {}) as SeatMapRequest & {
      successUrl?: string;
      cancelUrl?: string;
      guest?: GuestDetails;
    };
    if (!data.successUrl || !data.cancelUrl) throw new HttpsError("invalid-argument", "Return URLs are required.");
    const guest = data.guest;
    let screening: GuestScreening | null = null;
    if (!request.auth) {
      if (!guest?.name?.trim() || !guest?.email?.trim()) {
        throw new HttpsError("invalid-argument", "Name and email are required for guest checkout.");
      }
      const checked = validateGuestScreening(guest, Date.now());
      if (!checked.ok) {
        throw new HttpsError(
          checked.code === "stale-terms" ? "failed-precondition" : "invalid-argument",
          checked.message,
          { field: checked.field },
        );
      }
      screening = checked.value;
    }

    const parsed = await parseRequest(data, request.auth?.uid);
    const config = await loadSeatMapPricingConfig();
    const price = priceOrThrow(parsed, config);
    const groupId = db().collection("bookingHolds").doc().id;
    const holdSecret = randomBytes(24).toString("hex");
    const holds: Array<{ id: string; quote: BookingQuote; expiresAt: number }> = [];
    const pricingResourceId = pricingResourceFor(parsed.resourceId, price.tierId);

    try {
    for (const [index, w] of parsed.windows.entries()) {
      const choice = await singleChoiceFor(parsed.resourceId, w.start, w.end);
      const baseQuote = await quoteForChoice(choice, w.start, w.end, request.auth?.uid, { pricingResourceId });
      const day = price.days[index];
      const extrasCents = seatMapSurchargesForDay(day);
      const holdRef = db().collection("bookingHolds").doc();
      const held = await createHoldAtomically(
        holdRef,
        holdSecret,
        choice,
        baseQuote,
        w.start,
        w.end,
        guest,
        request.auth?.uid,
        screening,
        (quote) => ({
          ...quote,
          subtotalCents: Math.max(0, quote.subtotalCents + extrasCents),
          seatMap: {
            model: price.model,
            groupId,
            dayIndex: index,
            dayCount: price.days.length,
            date: day.date,
            duration: price.duration,
            ...(price.range ? { range: price.range } : {}),
            tierId: price.tierId,
            addOnIds: price.addOnIds,
            lines: day.lines.map((line) => ({ ...line })),
            dayTotalCents: day.totalCents,
            groupTotalCents: price.totalCents,
          },
        }),
        pricingResourceId,
      );
      holds.push({ id: holdRef.id, quote: held.quote, expiresAt: held.expiresAt });
    }
    } catch (error) {
      // One day could not be held: release the days already held so the seat
      // is free again right away, then report the original error.
      await Promise.all(holds.map((hold) => db().collection("bookingHolds").doc(hold.id).update({
        status: "EXPIRED",
        expiredAt: Date.now(),
        expiresAt: Date.now(),
      }).catch(() => undefined)));
      throw error;
    }

    const totalCents = holds.reduce((sum, hold) => sum + hold.quote.totalCents, 0);
    const receiptLines = seatMapReceiptLines(price, holds.map((hold) => hold.quote.totalCents));
    if (sumReceiptLines(receiptLines) !== totalCents) {
      // Membership pricing raised a day above the seat-map price: never
      // charge an amount the itemized lines don't explain.
      await Promise.all(holds.map((hold) => db().collection("bookingHolds").doc(hold.id).update({
        status: "EXPIRED",
        expiredAt: Date.now(),
        expiresAt: Date.now(),
      }).catch(() => undefined)));
      logger.error("Seat-map receipt mismatch", { groupId, totalCents, lines: sumReceiptLines(receiptLines) });
      throw new HttpsError("internal", "We could not price this booking. Your card has not been charged.");
    }
    const holdIds = holds.map((hold) => hold.id);
    const expiresAt = Math.min(...holds.map((hold) => hold.expiresAt));

    if (totalCents === 0 && request.auth) {
      const bookingIds: string[] = [];
      for (const hold of holds) {
        const paymentMethod = hold.quote.accountCreditAppliedCents > 0 ? "ACCOUNT_CREDIT" : "MEMBERSHIP_HOURS";
        const result = await finalizeHeldBooking(
          hold.id,
          request.auth.uid,
          String(request.auth.token.name || request.auth.token.email || "Member"),
          false,
          paymentMethod,
        );
        bookingIds.push(result.bookingId);
      }
      return { kind: "confirmed", bookingIds, price, totalCents };
    }

    const userId = request.auth?.uid || `guest:${holdIds[0]}`;
    const payment = await createPayment({
      uid: userId,
      provider: "stripe",
      amount: totalCents,
      currency: "usd",
      purpose: "booking",
      purposeRefId: holdIds[0],
      status: "pending",
      providerRefs: { holdId: holdIds[0], seatMapGroupId: groupId, holdIds: holdIds.join(",") },
    });
    await Promise.all(holdIds.map((id) => db().collection("bookingHolds").doc(id).update({
      paymentId: payment.id,
      seatMapGroupId: groupId,
      seatMapGroupHoldIds: holdIds,
    })));

    const provider = new StripeProvider(stripeSecretKey.value(), stripeWebhookSecret.value());
    const session = await provider.createCheckoutSession({
      uid: userId,
      amount: totalCents,
      currency: "usd",
      purpose: "booking",
      purposeRefId: holdIds[0],
      successUrl: data.successUrl,
      cancelUrl: data.cancelUrl,
      mode: "payment",
      collectBillingAddress: true,
      saveCardForLaterCharges: sayhiFlowEnabled(),
      lineItemLabel: stripeLabel(price),
      itemizedLines: receiptLines.map((line) => ({
        label: line.label,
        amount: line.cents,
        metadata: {
          component: line.component,
          tier: line.tierId,
          date: line.date,
          duration: line.duration,
          ref: line.refId,
          seatMapGroupId: groupId,
          ...(line.appliedCents > 0 ? { appliedCents: String(line.appliedCents) } : {}),
        },
      })),
      metadata: {
        paymentId: payment.id,
        holdId: holdIds[0],
        holdIds: holdIds.join(","),
        seatMapGroupId: groupId,
        purpose: "booking",
        purposeRefId: holdIds[0],
        uid: userId,
        bookingKind: "single",
        ...(guest?.email ? { email: guest.email.trim().toLowerCase() } : {}),
      },
    });
    await Promise.all([
      updatePaymentStatus(payment.id, "pending", {
        providerRefs: {
          holdId: holdIds[0],
          seatMapGroupId: groupId,
          holdIds: holdIds.join(","),
          stripeCheckoutSessionId: session.sessionId,
        },
      }),
      ...holdIds.map((id) => db().collection("bookingHolds").doc(id).update({ stripeCheckoutSessionId: session.sessionId })),
    ]);
    logger.info("Seat-map checkout started", { groupId, days: holdIds.length, totalCents });

    return {
      kind: "checkout",
      groupId,
      holdIds,
      holdSecret,
      expiresAt,
      paymentId: payment.id,
      checkoutUrl: session.url,
      price,
      totalCents,
    };
  },
);
