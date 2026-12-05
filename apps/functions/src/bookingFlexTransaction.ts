import { createHash, randomBytes } from "node:crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import * as admin from "firebase-admin";
import * as logger from "firebase-functions/logger";
import { createPayment, updatePaymentStatus } from "./payments/ledger";
import { StripeProvider } from "./payments/stripeProvider";
import { sayhiFlowEnabled } from "./sayhi/config";
import { getDeskMembershipTierById } from "./payments/stripeConfig";
import { createAccessGrant, seamApiKey } from "./access";
import { sendBookingConfirmationEmail } from "./bookingConfirmationEmail";
import { resendApiKey } from "./providers/emailSecret";
import {
  validateGuestScreening,
  type GuestScreening,
} from "./providers/guestCheckoutScreening";
import type { TermsAcceptanceRecord } from "./providers/termsCompliance";
import {
  FLEX_RESOURCE_ID,
  HOLD_MS,
  RESCHEDULE_LOCK_END,
  DESK_RESOURCE_IDS,
  RESOURCE_CONFIG,
  type BookingChoice,
  type BookingQuote,
  type CreditReservation,
  type DeskSegment,
  type MembershipUsage,
  type UsageReservation,
  activeCreditReservations,
  activeUsageReservations,
  busyFromSnapshots,
  checkoutLineLabel,
  db,
  enforceBookingHorizon,
  getBusy,
  hoursFromBookingDocs,
  localMonthKey,
  priceChoice,
  quoteForChoice,
  reservedCreditCents,
  reservedHours,
  resolveChoice,
  resourceConflicts,
  validateWindow,
} from "./bookingFlexShared";
import { assertResourceOffered, isResourceOffered, loadResourceOfferingMap } from "./resourceOffering";

if (admin.apps.length === 0) admin.initializeApp();

const stripeSecretKey = defineSecret("STRIPE_SECRET_KEY");
const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");

export type GuestDetails = {
  name?: string;
  email?: string;
  phone?: string;
  // Renter screening (guest checkout): business use only.
  businessName?: string;
  isIndependent?: boolean;
  intendedUse?: string;
  termsAccepted?: boolean;
  termsVersion?: string;
};

type HoldData = {
  id: string;
  resourceId: string;
  resourceName: string;
  bookingKind: "single" | "desk_change";
  deskChangePlanId?: string;
  segments?: [DeskSegment, DeskSegment];
  start: number;
  end: number;
  userId: string;
  guest?: GuestDetails | null;
  quote: BookingQuote;
  status: string;
  secretHash: string;
  createdAt: number;
  expiresAt: number;
  membershipUsageId?: string | null;
  accountCreditReservationCents?: number;
  occupancyHoldIds?: string[];
  rescheduleLockHoldId?: string | null;
  paymentId?: string;
  bookingId?: string;
  guestAccountCreated?: boolean;
  /** Guest checkout clickwrap (source "guest-checkout"); null for signed-in holds. */
  termsAcceptance?: TermsAcceptanceRecord | null;
};

function occupancyHoldId(parentHoldId: string, index: number) {
  return `${parentHoldId}_segment_${index + 1}`;
}

function rescheduleLockHoldId(parentHoldId: string) {
  return `${parentHoldId}_reschedule_lock`;
}

function consumeMembershipReservation(
  tx: FirebaseFirestore.Transaction,
  usageRef: FirebaseFirestore.DocumentReference,
  usageSnap: FirebaseFirestore.DocumentSnapshot,
  holdId: string,
) {
  if (!usageSnap.exists) return;
  const usage = usageSnap.data() as MembershipUsage;
  const reservations = activeUsageReservations(usage.reservations);
  const reservation = reservations[holdId];
  if (!reservation) return;
  delete reservations[holdId];
  tx.set(usageRef, {
    ...usage,
    usedHours: Math.max(0, usage.usedHours || 0) + Math.max(0, reservation.hours),
    reservations,
    updatedAt: Date.now(),
  }, { merge: true });
}

function consumeAccountCreditReservation(
  tx: FirebaseFirestore.Transaction,
  userRef: FirebaseFirestore.DocumentReference,
  userSnap: FirebaseFirestore.DocumentSnapshot,
  holdId: string,
  expectedAmountCents: number,
) {
  if (!userSnap.exists || expectedAmountCents <= 0) return;
  const user = userSnap.data() || {};
  const reservations = activeCreditReservations(
    user.accountCreditReservations as Record<string, CreditReservation> | undefined,
  );
  const reserved = Math.max(
    0,
    Math.round(Number(reservations[holdId]?.amountCents ?? expectedAmountCents)),
  );
  delete reservations[holdId];
  const current = Math.max(0, Math.round(Number(user.accountCreditCents || 0)));
  const amountCents = Math.min(current, reserved);
  tx.set(userRef, {
    accountCreditCents: current - amountCents,
    accountCreditReservations: reservations,
    updatedAt: Date.now(),
  }, { merge: true });
  tx.set(db().collection("accountCreditRedemptions").doc(`booking_hold_${holdId}`), {
    id: `booking_hold_${holdId}`,
    userId: userRef.id,
    holdId,
    amountCents,
    reason: "booking_checkout",
    createdAt: Date.now(),
  }, { merge: true });
}

async function ensureGuestAccount(guest?: GuestDetails) {
  const email = guest?.email?.trim().toLowerCase();
  if (!email) throw new HttpsError("failed-precondition", "Guest email is missing.");

  let userRecord: admin.auth.UserRecord;
  let created = false;
  try {
    userRecord = await admin.auth().getUserByEmail(email);
  } catch (error: unknown) {
    const coded = error as { code?: string };
    if (coded.code !== "auth/user-not-found") throw error;
    try {
      userRecord = await admin.auth().createUser({
        email,
        displayName: guest?.name?.trim() || undefined,
        emailVerified: false,
      });
      created = true;
    } catch (createError: unknown) {
      // Another checkout or signup may create the account after our lookup.
      if ((createError as { code?: string }).code !== "auth/email-already-exists") {
        throw createError;
      }
      userRecord = await admin.auth().getUserByEmail(email);
    }
  }

  // An email entered at checkout does not prove ownership of an existing
  // account. Keep its profile, role, membership, and credits untouched.
  if (!created) return { uid: userRecord.uid, created: false };

  const userRef = db().collection("users").doc(userRecord.uid);
  await db().runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    const now = Date.now();
    if (userSnap.exists) {
      // Another workflow (for example the Auth onCreate provisioner) created
      // the profile first. Never change its role, membership, or credits;
      // only fill contact details that are still blank.
      const existing = userSnap.data() || {};
      const fill: Record<string, unknown> = {};
      const guestName = guest?.name?.trim();
      const guestPhone = guest?.phone?.trim();
      if (guestName && !String(existing.displayName || "").trim()) fill.displayName = guestName;
      if (guestPhone && !String(existing.phone || "").trim()) fill.phone = guestPhone;
      if (Object.keys(fill).length > 0) {
        tx.set(userRef, { ...fill, updatedAt: now }, { merge: true });
      }
      return;
    }
    tx.create(userRef, {
      uid: userRecord.uid,
      email,
      displayName: guest?.name?.trim() || userRecord.displayName || "",
      phone: guest?.phone?.trim() || "",
      role: "member",
      membershipStatus: "none",
      createdAt: now,
      updatedAt: now,
    });
  });

  return { uid: userRecord.uid, created };
}

/**
 * Copies the guest's screening answers and Terms acceptance onto the booking,
 * and onto the account only when checkout just created it. An email typed at
 * checkout does not prove ownership of an existing account (see PR #66), so
 * existing users/{uid} and accountDetails/{uid} docs are left untouched.
 * Best effort: the booking is already paid and confirmed.
 */
async function recordGuestScreening(
  hold: HoldData,
  bookingId: string,
  uid: string,
  accountCreated: boolean,
) {
  const terms = hold.termsAcceptance;
  const guest = hold.guest;
  if (!terms || !guest) return;
  try {
    const batch = db().batch();
    batch.set(db().collection("bookings").doc(bookingId), {
      guestScreening: {
        businessName: guest.businessName || "",
        isIndependent: guest.isIndependent === true,
        intendedUse: guest.intendedUse || "",
      },
      termsAcceptance: terms,
    }, { merge: true });
    if (accountCreated) {
      batch.set(db().collection("users").doc(uid), {
        termsAcceptance: terms,
        termsAcceptanceHistory: admin.firestore.FieldValue.arrayUnion({
          version: terms.version,
          source: terms.source,
          at: terms.acceptedAt,
        }),
        updatedAt: Date.now(),
      }, { merge: true });
      batch.set(db().collection("accountDetails").doc(uid), {
        company: guest.businessName || "",
        isIndependent: guest.isIndependent === true,
        ...(guest.phone ? { phone: guest.phone } : {}),
        updatedAt: Date.now(),
      }, { merge: true });
    }
    await batch.commit();
  } catch (error) {
    logger.error("Guest screening record failed after booking confirmation", {
      bookingId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function issueAccessSafely(
  bookingId: string,
  resourceId: string,
  userId: string,
  start: number,
  end: number,
) {
  try {
    await createAccessGrant(bookingId, resourceId, userId, start, end);
  } catch (error) {
    logger.error("Access grant failed after booking confirmation", {
      bookingId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Booking confirmation email. Transactional, at most once per booking (claimed
 * on bookings/{id}.confirmationEmail), and never throws: an email outage must
 * not undo or fail a paid booking. Called on every finalize, so a retry of the
 * callable also retries a send that failed earlier.
 */
async function sendConfirmationEmailSafely(bookingId: string) {
  let apiKey = "";
  try {
    apiKey = resendApiKey.value();
  } catch {
    apiKey = "";
  }
  try {
    await sendBookingConfirmationEmail(bookingId, { apiKey });
  } catch (error) {
    logger.error("Booking confirmation email threw unexpectedly (non-fatal)", {
      bookingId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

function checkChoiceAgainstBusy(choice: BookingChoice, start: number, end: number, busy: ReturnType<typeof busyFromSnapshots>) {
  if (choice.kind === "single") {
    return resourceConflicts(choice.resourceId, start, end, busy);
  }
  return choice.segments.some((segment) => (
    resourceConflicts(segment.resourceId, segment.start, segment.end, busy)
  ));
}

export async function createHoldAtomically(
  holdRef: FirebaseFirestore.DocumentReference,
  holdSecret: string,
  choice: BookingChoice,
  baseQuote: BookingQuote,
  start: number,
  end: number,
  guest: GuestDetails | undefined,
  authenticatedUid?: string,
  screening?: GuestScreening | null,
  /**
   * Seat-map booking (CI-23) only: adds that day's premium and add-ons after
   * membership pricing and before account credit. booking_beginCheckout
   * never passes it, so its prices are unchanged.
   */
  adjustQuote?: (quote: BookingQuote) => BookingQuote,
  /** Seat-map booking (CI-23) only: price as this catalog seat (the seat's map tier). */
  pricingResourceId?: string,
) {
  return db().runTransaction(async (tx) => {
    const bookingQuery = db().collection("bookings").where("end", ">", start);
    const holdQuery = db().collection("bookingHolds").where("end", ">", start);
    const userRef = authenticatedUid ? db().collection("users").doc(authenticatedUid) : null;
    const reads: Array<Promise<FirebaseFirestore.DocumentSnapshot | FirebaseFirestore.QuerySnapshot>> = [
      tx.get(bookingQuery),
      tx.get(holdQuery),
    ];
    if (userRef) reads.push(tx.get(userRef));
    const initialReads = await Promise.all(reads);
    const bookingSnap = initialReads[0] as FirebaseFirestore.QuerySnapshot;
    const holdSnap = initialReads[1] as FirebaseFirestore.QuerySnapshot;
    const userSnap = userRef ? initialReads[2] as FirebaseFirestore.DocumentSnapshot : null;
    const busy = busyFromSnapshots(bookingSnap, holdSnap, end);

    if (checkChoiceAgainstBusy(choice, start, end, busy)) {
      throw new HttpsError(
        "failed-precondition",
        choice.kind === "desk_change"
          ? "That desk-change option was just booked. Check availability again."
          : "That option was just booked. Choose another available space.",
      );
    }

    const now = Date.now();
    const expiresAt = now + HOLD_MS;
    const user = userSnap?.data();
    let adjustedQuote: BookingQuote = { ...baseQuote };
    let usageRef: FirebaseFirestore.DocumentReference | null = null;
    let usageData: MembershipUsage | null = null;

    if (authenticatedUid && choice.resourceType === "SEAT") {
      const tier = user?.membershipStatus === "active" && user?.plan
        ? getDeskMembershipTierById(user.plan)
        : undefined;
      if (tier) {
        const monthKey = localMonthKey(start);
        usageRef = db().collection("membershipUsage").doc(`${authenticatedUid}_${monthKey}`);
        const usageSnap = await tx.get(usageRef);
        let usedHours = 0;
        let reservations: Record<string, UsageReservation> = {};
        if (usageSnap.exists) {
          const existing = usageSnap.data() as MembershipUsage;
          usedHours = Math.max(0, existing.usedHours || 0);
          reservations = activeUsageReservations(existing.reservations);
        } else {
          const memberBookings = await tx.get(
            db().collection("bookings").where("userId", "==", authenticatedUid),
          );
          usedHours = hoursFromBookingDocs(memberBookings.docs, monthKey);
        }
        const remaining = Math.max(
          0,
          tier.includedHoursPerMonth - usedHours - reservedHours(reservations),
        );
        // Same tier, eligibility and cap rules as the public quote.
        const pricing = priceChoice(choice, start, end, {
          membershipTier: tier,
          includedHoursRemaining: remaining,
          pricingResourceId,
        });
        adjustedQuote = { ...adjustedQuote, ...pricing };
        if (pricing.includedHoursApplied > 0) {
          reservations[holdRef.id] = { hours: pricing.includedHoursApplied, expiresAt };
        }
        usageData = {
          uid: authenticatedUid,
          monthKey,
          usedHours,
          reservations,
          updatedAt: now,
        };
      } else {
        adjustedQuote = { ...adjustedQuote, ...priceChoice(choice, start, end, { pricingResourceId }) };
      }
    }

    if (adjustQuote) adjustedQuote = adjustQuote(adjustedQuote);

    let creditReservations: Record<string, CreditReservation> = {};
    if (userRef && userSnap) {
      creditReservations = activeCreditReservations(
        user?.accountCreditReservations as Record<string, CreditReservation> | undefined,
      );
      const availableCredit = Math.max(
        0,
        Math.round(Number(user?.accountCreditCents || 0)) - reservedCreditCents(creditReservations),
      );
      const accountCreditAppliedCents = Math.min(adjustedQuote.subtotalCents, availableCredit);
      if (accountCreditAppliedCents > 0) {
        creditReservations[holdRef.id] = { amountCents: accountCreditAppliedCents, expiresAt };
      }
      adjustedQuote = {
        ...adjustedQuote,
        accountCreditAvailableCents: availableCredit,
        accountCreditAppliedCents,
        totalCents: Math.max(0, adjustedQuote.subtotalCents - accountCreditAppliedCents),
      };
    } else {
      adjustedQuote = {
        ...adjustedQuote,
        accountCreditAvailableCents: 0,
        accountCreditAppliedCents: 0,
        totalCents: adjustedQuote.subtotalCents,
      };
    }

    const occupancyHoldIds = choice.kind === "desk_change"
      ? choice.segments.map((_, index) => occupancyHoldId(holdRef.id, index))
      : [];
    const lockHoldId = choice.kind === "desk_change" ? rescheduleLockHoldId(holdRef.id) : null;
    const primaryHold: HoldData = {
      id: holdRef.id,
      resourceId: choice.resourceId,
      resourceName: choice.resourceName,
      bookingKind: choice.kind,
      ...(choice.kind === "desk_change" ? {
        deskChangePlanId: choice.planId,
        segments: choice.segments,
      } : {}),
      start,
      end,
      userId: authenticatedUid || `guest:${holdRef.id}`,
      guest: authenticatedUid ? null : {
        name: guest?.name?.trim(),
        email: guest?.email?.trim().toLowerCase(),
        phone: screening?.phone || guest?.phone?.trim() || "",
        businessName: screening?.businessName ?? "",
        isIndependent: screening?.isIndependent === true,
        intendedUse: screening?.intendedUse ?? "",
      },
      termsAcceptance: authenticatedUid ? null : screening?.termsAcceptance ?? null,
      quote: adjustedQuote,
      status: "HELD",
      secretHash: createHash("sha256").update(holdSecret).digest("hex"),
      createdAt: now,
      expiresAt,
      membershipUsageId: usageRef?.id || null,
      accountCreditReservationCents: adjustedQuote.accountCreditAppliedCents,
      occupancyHoldIds,
      rescheduleLockHoldId: lockHoldId,
    };

    if (usageRef && usageData) tx.set(usageRef, usageData, { merge: true });
    if (userRef && userSnap) {
      tx.set(userRef, { accountCreditReservations: creditReservations, updatedAt: now }, { merge: true });
    }
    tx.set(holdRef, primaryHold);

    if (choice.kind === "desk_change") {
      choice.segments.forEach((segment, index) => {
        tx.set(db().collection("bookingHolds").doc(occupancyHoldIds[index]), {
          id: occupancyHoldIds[index],
          kind: "DESK_CHANGE_OCCUPANCY",
          parentHoldId: holdRef.id,
          resourceId: segment.resourceId,
          resourceName: segment.resourceName,
          start: segment.start,
          end: segment.end,
          userId: `occupancy:${holdRef.id}`,
          status: "HELD",
          createdAt: now,
          expiresAt,
        });
      });
      tx.set(db().collection("bookingHolds").doc(lockHoldId!), {
        id: lockHoldId,
        kind: "DESK_CHANGE_RESCHEDULE_LOCK",
        parentHoldId: holdRef.id,
        resourceId: FLEX_RESOURCE_ID,
        resourceName: "Desk-change reschedule lock",
        start: 0,
        end: RESCHEDULE_LOCK_END,
        userId: `occupancy:${holdRef.id}`,
        status: "HELD",
        createdAt: now,
        expiresAt,
      });
    }

    return { quote: adjustedQuote, expiresAt };
  });
}

export async function finalizeHeldBooking(
  ...args: Parameters<typeof finalizeHeldBookingRecord>
) {
  const result = await finalizeHeldBookingRecord(...args);
  await sendConfirmationEmailSafely(result.bookingId);
  return result;
}

async function finalizeHeldBookingRecord(
  holdId: string,
  finalUserId: string,
  userName: string,
  guestAccountCreated: boolean,
  paymentMethod: "STRIPE" | "ACCOUNT_CREDIT" | "MEMBERSHIP_HOURS",
) {
  const holdRef = db().collection("bookingHolds").doc(holdId);
  const initialSnap = await holdRef.get();
  if (!initialSnap.exists) throw new HttpsError("not-found", "Booking hold not found.");
  const initial = initialSnap.data() as HoldData;
  if (initial.status === "CONSUMED" && initial.bookingId) {
    return { bookingId: initial.bookingId, createdNow: false };
  }

  const bookingRef = db().collection("bookings").doc();
  const result = await db().runTransaction(async (tx) => {
    const latestSnap = await tx.get(holdRef);
    if (!latestSnap.exists) throw new HttpsError("not-found", "Booking hold not found.");
    const hold = latestSnap.data() as HoldData;
    if (hold.status === "CONSUMED" && hold.bookingId) {
      return { bookingId: hold.bookingId, createdNow: false };
    }
    if (Number(hold.expiresAt || 0) <= Date.now()) {
      throw new HttpsError("deadline-exceeded", "Your hold expired. Please choose the space again.");
    }

    const bookingQuery = db().collection("bookings").where("end", ">", hold.start);
    const holdQuery = db().collection("bookingHolds").where("end", ">", hold.start);
    const userRef = db().collection("users").doc(finalUserId);
    const usageRef = hold.membershipUsageId
      ? db().collection("membershipUsage").doc(hold.membershipUsageId)
      : null;
    const reads: Array<Promise<FirebaseFirestore.DocumentSnapshot | FirebaseFirestore.QuerySnapshot>> = [
      tx.get(bookingQuery),
      tx.get(holdQuery),
      tx.get(userRef),
    ];
    if (usageRef) reads.push(tx.get(usageRef));
    const results = await Promise.all(reads);
    const bookingSnap = results[0] as FirebaseFirestore.QuerySnapshot;
    const holdRangeSnap = results[1] as FirebaseFirestore.QuerySnapshot;
    const userSnap = results[2] as FirebaseFirestore.DocumentSnapshot;
    const usageSnap = usageRef ? results[3] as FirebaseFirestore.DocumentSnapshot : null;

    const excluded = new Set<string>([
      holdId,
      ...(hold.occupancyHoldIds || []),
      ...(hold.rescheduleLockHoldId ? [hold.rescheduleLockHoldId] : []),
    ]);
    const busy = busyFromSnapshots(bookingSnap, holdRangeSnap, hold.end, excluded);
    const choice: BookingChoice = hold.bookingKind === "desk_change" && hold.segments && hold.deskChangePlanId
      ? {
          kind: "desk_change",
          resourceId: FLEX_RESOURCE_ID,
          resourceName: hold.resourceName,
          resourceType: "SEAT",
          planId: hold.deskChangePlanId,
          segments: hold.segments,
        }
      : {
          kind: "single",
          resourceId: hold.resourceId,
          resourceName: hold.resourceName,
          resourceType: RESOURCE_CONFIG[hold.resourceId]?.type || "SEAT",
        };

    if (checkChoiceAgainstBusy(choice, hold.start, hold.end, busy)) {
      logger.error("Held booking encountered a conflict during finalization", {
        holdId,
        paymentId: hold.paymentId,
      });
      throw new HttpsError(
        "aborted",
        "We received payment but the held space cannot be finalized automatically. Staff has been alerted.",
      );
    }

    const quote = hold.quote;
    const guest = hold.guest;
    tx.set(bookingRef, {
      id: bookingRef.id,
      resourceId: hold.resourceId,
      resourceName: hold.resourceName,
      userId: finalUserId,
      userName: guest?.name || userName || "Guest",
      guestEmail: guest?.email || null,
      guestPhone: guest?.phone || null,
      start: hold.start,
      end: hold.end,
      status: "CONFIRMED",
      totalPrice: (quote.totalCents || 0) / 100,
      totalCents: quote.totalCents || 0,
      subtotalCents: quote.subtotalCents || quote.totalCents || 0,
      accountCreditAppliedCents: quote.accountCreditAppliedCents || 0,
      paymentMethod,
      paymentId: hold.paymentId || null,
      includedHoursApplied: quote.includedHoursApplied || 0,
      capApplied: quote.capApplied ?? null,
      ...(quote.conferenceSlot ? { conferenceSlot: quote.conferenceSlot } : {}),
      ...(quote.seatMap ? { seatMap: quote.seatMap } : {}),
      bookingKind: hold.bookingKind,
      deskChange: hold.bookingKind === "desk_change",
      ...(hold.bookingKind === "desk_change" ? {
        deskChangePlanId: hold.deskChangePlanId,
        segments: hold.segments,
        rescheduleEligible: false,
      } : {}),
      createdAt: Date.now(),
    });
    tx.update(holdRef, {
      status: "CONSUMED",
      consumedAt: Date.now(),
      bookingId: bookingRef.id,
      userId: finalUserId,
      guestAccountCreated,
    });

    if (hold.bookingKind === "desk_change" && hold.segments) {
      (hold.occupancyHoldIds || []).forEach((childId, index) => {
        const segment = hold.segments![index];
        if (!segment) return;
        tx.set(db().collection("bookingHolds").doc(childId), {
          status: "CONFIRMED_OCCUPANCY",
          bookingId: bookingRef.id,
          userId: `occupancy:${bookingRef.id}`,
          confirmedAt: Date.now(),
          expiresAt: segment.end + 60_000,
        }, { merge: true });
      });
      if (hold.rescheduleLockHoldId) {
        tx.set(db().collection("bookingHolds").doc(hold.rescheduleLockHoldId), {
          status: "RESCHEDULE_LOCK",
          bookingId: bookingRef.id,
          userId: `occupancy:${bookingRef.id}`,
          confirmedAt: Date.now(),
          expiresAt: RESCHEDULE_LOCK_END,
        }, { merge: true });
      }
    }

    if (usageRef && usageSnap) {
      consumeMembershipReservation(tx, usageRef, usageSnap, holdId);
    }
    consumeAccountCreditReservation(
      tx,
      userRef,
      userSnap,
      holdId,
      quote.accountCreditAppliedCents || 0,
    );

    return { bookingId: bookingRef.id, createdNow: true };
  });

  if (result.createdNow) {
    const accessResourceId = initial.bookingKind === "desk_change" && initial.segments
      ? initial.segments[0].resourceId
      : initial.resourceId;
    await issueAccessSafely(
      result.bookingId,
      accessResourceId,
      finalUserId,
      initial.start,
      initial.end,
    );
  }
  return result;
}

export const booking_beginCheckout = onCall(
  { secrets: [stripeSecretKey, stripeWebhookSecret, seamApiKey, resendApiKey] },
  async (request) => {
    const { resourceId, deskChangePlanId, start, end, successUrl, cancelUrl, guest, hourly } = request.data as {
      resourceId?: string;
      deskChangePlanId?: string;
      start: number;
      end: number;
      successUrl: string;
      cancelUrl: string;
      guest?: GuestDetails;
      hourly?: boolean;
    };
    if ((!resourceId && !deskChangePlanId) || !successUrl || !cancelUrl) {
      throw new HttpsError("invalid-argument", "Space and return URLs are required.");
    }
    if (!request.auth && (!guest?.name?.trim() || !guest?.email?.trim())) {
      throw new HttpsError("invalid-argument", "Name and email are required for guest checkout.");
    }
    // Renter screening: signed-out guests give phone, business name (or None /
    // independent), a one-line intended use, and tick the Terms checkbox.
    let screening: GuestScreening | null = null;
    if (!request.auth) {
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

    validateWindow(start, end);
    await enforceBookingHorizon(start, request.auth?.uid);
    const offered = await loadResourceOfferingMap();
    if (resourceId) assertResourceOffered(resourceId, offered);
    const busy = await getBusy(start, end);
    const offeredDeskIds = DESK_RESOURCE_IDS.filter((id) => isResourceOffered(id, offered));
    const choice = resolveChoice({ resourceId, deskChangePlanId }, start, end, busy, offeredDeskIds);
    if (choice.kind === "desk_change") {
      for (const segment of choice.segments) assertResourceOffered(segment.resourceId, offered);
    } else {
      assertResourceOffered(choice.resourceId, offered);
    }
    const baseQuote = await quoteForChoice(choice, start, end, request.auth?.uid, undefined, {
      hourlyOffice: hourly === true && choice.kind === "single" && choice.resourceId === "private-office",
    });
    const holdRef = db().collection("bookingHolds").doc();
    const holdSecret = randomBytes(24).toString("hex");
    const held = await createHoldAtomically(
      holdRef,
      holdSecret,
      choice,
      baseQuote,
      start,
      end,
      guest,
      request.auth?.uid,
      screening,
    );
    const quote = held.quote;

    if (quote.totalCents === 0 && request.auth) {
      const paymentMethod = quote.accountCreditAppliedCents > 0
        ? "ACCOUNT_CREDIT"
        : "MEMBERSHIP_HOURS";
      const result = await finalizeHeldBooking(
        holdRef.id,
        request.auth.uid,
        String(request.auth.token.name || request.auth.token.email || "Member"),
        false,
        paymentMethod,
      );
      return { kind: "confirmed", bookingId: result.bookingId, quote };
    }

    const userId = request.auth?.uid || `guest:${holdRef.id}`;
    const payment = await createPayment({
      uid: userId,
      provider: "stripe",
      amount: quote.totalCents,
      currency: quote.currency,
      purpose: "booking",
      purposeRefId: holdRef.id,
      status: "pending",
      providerRefs: { holdId: holdRef.id },
    });
    await holdRef.update({ paymentId: payment.id });

    const provider = new StripeProvider(stripeSecretKey.value(), stripeWebhookSecret.value());
    const session = await provider.createCheckoutSession({
      uid: userId,
      amount: quote.totalCents,
      currency: quote.currency,
      purpose: "booking",
      purposeRefId: holdRef.id,
      successUrl,
      cancelUrl,
      mode: "payment",
      collectBillingAddress: true,
      // SayHi overtime: keep the card for extra time past the booking.
      saveCardForLaterCharges: sayhiFlowEnabled(),
      lineItemLabel: checkoutLineLabel(quote),
      metadata: {
        paymentId: payment.id,
        holdId: holdRef.id,
        purpose: "booking",
        purposeRefId: holdRef.id,
        uid: userId,
        bookingKind: quote.bookingKind,
        ...(guest?.email ? { email: guest.email.trim().toLowerCase() } : {}),
      },
    });
    await Promise.all([
      updatePaymentStatus(payment.id, "pending", {
        providerRefs: {
          holdId: holdRef.id,
          stripeCheckoutSessionId: session.sessionId,
        },
      }),
      holdRef.update({ stripeCheckoutSessionId: session.sessionId }),
    ]);

    return {
      kind: "checkout",
      holdId: holdRef.id,
      holdSecret,
      expiresAt: held.expiresAt,
      paymentId: payment.id,
      checkoutUrl: session.url,
      quote,
    };
  },
);

export const booking_finalizeCheckout = onCall(
  { secrets: [seamApiKey, resendApiKey] },
  async (request) => {
    const { holdId, holdSecret } = request.data as { holdId: string; holdSecret?: string };
    if (!holdId) throw new HttpsError("invalid-argument", "holdId is required.");
    const holdRef = db().collection("bookingHolds").doc(holdId);
    const holdSnap = await holdRef.get();
    if (!holdSnap.exists) throw new HttpsError("not-found", "Booking hold not found.");
    const hold = holdSnap.data() as HoldData;

    const authOwns = Boolean(request.auth && hold.userId === request.auth.uid);
    const secretMatches = Boolean(
      holdSecret && hold.secretHash === createHash("sha256").update(holdSecret).digest("hex"),
    );
    if (!authOwns && !secretMatches) {
      throw new HttpsError("permission-denied", "This booking hold does not belong to you.");
    }

    if (hold.status === "CONSUMED" && hold.bookingId) {
      let customToken: string | undefined;
      if (
        !request.auth
        && secretMatches
        && hold.guestAccountCreated === true
        && typeof hold.userId === "string"
        && !hold.userId.startsWith("guest:")
      ) {
        customToken = await admin.auth().createCustomToken(hold.userId, { bookingCheckout: true });
      }
      // Retries a confirmation email that failed on the first finalize; a no-op once sent.
      await sendConfirmationEmailSafely(hold.bookingId);
      return {
        success: true,
        bookingId: hold.bookingId,
        alreadyFinalized: true,
        customToken,
      };
    }

    if (Number(hold.expiresAt || 0) <= Date.now()) {
      await holdRef.update({ status: "EXPIRED", expiredAt: Date.now() });
      throw new HttpsError("deadline-exceeded", "Your booking hold expired before payment completed.");
    }
    if (!hold.paymentId) {
      throw new HttpsError("failed-precondition", "No payment is associated with this hold.");
    }
    const paymentSnap = await db().collection("payments").doc(hold.paymentId).get();
    if (!paymentSnap.exists || paymentSnap.data()?.status !== "paid") {
      throw new HttpsError("failed-precondition", "Payment has not been confirmed yet.");
    }

    // Resolve ownership from the hold, not from whichever account happens to
    // be signed in when a guest returns from Stripe with the hold secret.
    const isGuestHold = hold.userId.startsWith("guest:");
    const guestAccount = isGuestHold
      ? await ensureGuestAccount(hold.guest || undefined)
      : { uid: hold.userId, created: false };
    const finalUserId = guestAccount.uid;
    // A guest hold keeps the name entered at checkout, even if some other
    // account is signed in on the browser that returns from Stripe.
    const bookingName = isGuestHold
      ? hold.guest?.name || "Guest"
      : request.auth?.token.name || request.auth?.token.email || hold.guest?.name || "Guest";
    const result = await finalizeHeldBooking(
      holdId,
      finalUserId,
      String(bookingName),
      guestAccount.created,
      "STRIPE",
    );
    if (hold.guest && hold.termsAcceptance) {
      await recordGuestScreening(hold, result.bookingId, guestAccount.uid, guestAccount.created);
    }

    const customToken = !request.auth && guestAccount.created
      ? await admin.auth().createCustomToken(finalUserId, { bookingCheckout: true })
      : undefined;

    return {
      success: true,
      bookingId: result.bookingId,
      customToken,
    };
  },
);

export const booking_onDeskChangeBookingUpdated = onDocumentUpdated(
  "bookings/{bookingId}",
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!after || after.deskChange !== true) return;
    if (before?.status === "CANCELLED" || after.status !== "CANCELLED") return;

    const bookingId = event.params.bookingId;
    const occupancySnap = await db()
      .collection("bookingHolds")
      .where("bookingId", "==", bookingId)
      .get();
    const batch = db().batch();
    let changed = 0;
    occupancySnap.docs.forEach((doc) => {
      const kind = String(doc.data().kind || "");
      if (kind !== "DESK_CHANGE_OCCUPANCY" && kind !== "DESK_CHANGE_RESCHEDULE_LOCK") return;
      batch.set(doc.ref, {
        status: "CANCELLED",
        cancelledAt: Date.now(),
        expiresAt: Date.now(),
      }, { merge: true });
      changed += 1;
    });
    if (changed > 0) await batch.commit();
  },
);
