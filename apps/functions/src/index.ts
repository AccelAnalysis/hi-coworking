import { randomBytes } from "node:crypto";
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as functionsV1 from "firebase-functions/v1";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { defineSecret } from "firebase-functions/params";
import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { provisionAuthUser } from "./authProvisioning";
import { changeUserRole, RoleChangeError } from "./roleAuthority";
import { leadCaptchaFailureResponse, verifyLeadRecaptcha } from "./leadRecaptcha";
import { leadMarketingConsent, parseLeadSubmission } from "./leadContact";
import { resendApiKey } from "./providers/emailSecret";
import { buildWebLeadAlert, sendLeadAlert } from "./leadAlerts";
import { ResendEmailProvider } from "./providers/emailProvider";
import "./leadAlertParams";
import { handleStripeWebhook, createPayment, updatePaymentStatus, getTierById, StripeProvider, QuickBooksLinkProvider, QuickBooksPaymentsProvider, getAuthorizationUrl, exchangeCodeForTokens, isQuickBooksConnected, createQuickBooksInvoice, getInvoiceStatus, mapInvoiceStatusToPaymentStatus, queryPayments, syncPaymentToQBO, handleQuickBooksPaymentsWebhook, backfillPaymentsToQBO } from "./payments";

// Secrets (set via `firebase functions:secrets:set <KEY>`)
const recaptchaSecret = defineSecret("RECAPTCHA_SECRET_KEY");
const stripeSecretKey = defineSecret("STRIPE_SECRET_KEY");
const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");
const intuitClientId = defineSecret("INTUIT_CLIENT_ID");
const intuitClientSecret = defineSecret("INTUIT_CLIENT_SECRET");

// MIRROR of @hi/shared userRoleSchema — kept inline because @hi/shared is ESM-only.
// Keep in sync with: packages/shared/src/index.ts → userRoleSchema

admin.initializeApp();
const db = admin.firestore();

// --- Types & Constants ---

// MIRROR of @hi/shared RESOURCE_CATALOG — kept inline because @hi/shared is ESM-only.
// Keep in sync with: packages/shared/src/index.ts → RESOURCE_CATALOG
const RESOURCE_CONFIG: Record<string, {
  name: string;
  type: "SEAT" | "MODE";
  guestRateHourly: number;
  exclusiveGroupId: string;
  capacity: number;
}> = {
  "seat-1": { name: "Seat 1", type: "SEAT", guestRateHourly: 17.5, exclusiveGroupId: "main_space", capacity: 1 },
  "seat-2": { name: "Seat 2", type: "SEAT", guestRateHourly: 17.5, exclusiveGroupId: "main_space", capacity: 1 },
  "seat-3": { name: "Seat 3", type: "SEAT", guestRateHourly: 19, exclusiveGroupId: "main_space", capacity: 1 },
  "seat-4": { name: "Seat 4", type: "SEAT", guestRateHourly: 19, exclusiveGroupId: "main_space", capacity: 1 },
  "seat-5": { name: "Seat 5", type: "SEAT", guestRateHourly: 22, exclusiveGroupId: "main_space", capacity: 1 },
  "seat-6": { name: "Seat 6", type: "SEAT", guestRateHourly: 22, exclusiveGroupId: "main_space", capacity: 1 },
  // Flat $249 per weekday 4-hour slot; hourly figure is the slot spread over 4 hours.
  "mode-conference": { name: "Conference Room", type: "MODE", guestRateHourly: 62.25, exclusiveGroupId: "main_space", capacity: 6 },
};

interface CreateBookingInput {
  resourceId: string;
  start: number; // timestamp
  end: number;   // timestamp
  userId?: string; // Optional if we trust the context auth, but good to have for admin overrides
}

// --- Helpers ---

// Check if two time ranges overlap
const isOverlapping = (startA: number, endA: number, startB: number, endB: number) => {
  return startA < endB && endA > startB;
};

/**
 * Provision membership entitlements for a user.
 * Sets membershipStatus to "active", assigns the plan, and sets a 35-day expiry.
 */
async function provisionMembership(uid: string, plan: string): Promise<void> {
  const now = Date.now();
  const expiresAt = now + 35 * 24 * 60 * 60 * 1000;
  await db.collection("users").doc(uid).update({
    membershipStatus: "active",
    plan,
    expiresAt,
    updatedAt: now,
  });
  logger.info("Membership provisioned", { uid, plan, expiresAt });
}

import { allocateMonthlyCredits } from "./scheduled/monthlyAllocations";
import {
  rfx_publish,
  rfx_update,
  rfx_moderate,
  rfx_cancel,
  rfx_submitResponse,
  rfx_evaluateResponse,
  rfx_backfillGeo,
  rfx_prepareResponseUploads,
  rfx_prepareResponseDownload,
  rfx_cleanupResponseUploadGrants,
} from "./rfx";
import {
  referral_create,
  referral_contact,
  referral_convert,
  referral_markPaid,
  referral_accept,
  referral_decline,
  referral_createPayoutCheckout,
  platformInvite_listReceived,
  legacyBusinessReferral_listReceived,
} from "./referrals";
import {
  businessReferral_create,
  businessReferral_send,
  businessReferral_respond,
  businessReferral_progress,
  businessReferral_updateConsent,
  businessReferral_confirmConsent,
  businessReferral_withdrawConsent,
  businessReferral_createDispute,
  businessReferral_prepareEvidenceAccess,
  businessReferral_resolveDispute,
  businessReferral_expireSent,
} from "./businessReferrals";
import { onReferralWritten } from "./triggers/referralTriggers";
import {
  events_createTicketCheckout,
  events_createSponsorshipCheckout,
  events_registerFree,
  events_cancelRegistration,
  events_joinWaitlist,
} from "./events";
import { events_upsertSeries, events_extendHorizon, events_setSeriesOccurrenceOverride } from "./eventSeries";
// eventMarketing (Twilio, LinkedIn and X secrets) is exported from main.ts,
// not from here, so firebase/core-functions can load this file without
// declaring those secrets.
import { events_onMediaUploaded } from "./eventMedia";
import { membershipCheckoutExtras, virtualAddressEnabled, virtualAddressPriceId } from "./sayhi/config";
import { bookstore_createCheckoutSession } from "./bookstore";
import { bookstore_getDownloadLink } from "./digitalFulfillment";
import {
  territory_create,
  territory_update,
  territory_list_released,
  territory_release_scheduled,
} from "./territories";
import { enrichment_search, enrichment_link } from "./enrichment";
import { verification_submit, verification_review, verification_flag } from "./verification";
import { profile_update } from "./profiles";
import {
  team_listMine,
  team_create,
  team_invite,
  team_respond_invite,
  team_revoke_invite,
  team_manage_member,
  team_expire_invites,
} from "./teaming";
import {
  rfx_refreshSuggestions,
  rfx_refreshSuggestions_scheduled,
} from "./rfxSuggestions";
import { rfx_listManaged } from "./rfxQueries";
import {
  exchange_privateStorage,
  exchange_normalizeSensitiveStorageMetadata,
} from "./exchangeStorage";
import { access_expireGrants, access_noShowRevoke } from "./scheduled/accessCleanup";
import {
  createAccessGrant,
  access_getMyGrants,
  access_adminRevoke,
  access_adminUnlock,
  access_adminResendPin,
  access_adminGetDoorStatus,
  access_seamWebhook,
} from "./access";

// --- Exports ---

// Scheduled Functions
export { allocateMonthlyCredits };
export { rfx_refreshSuggestions_scheduled };
export { team_expire_invites };
export { businessReferral_expireSent };
export { rfx_cleanupResponseUploadGrants };
export { access_expireGrants, access_noShowRevoke };

// Firestore Triggers
export { onReferralWritten };

// Access Control Functions
export {
  access_getMyGrants,
  access_adminRevoke,
  access_adminUnlock,
  access_adminResendPin,
  access_adminGetDoorStatus,
  access_seamWebhook,
};

// RFx Functions
export {
  rfx_publish,
  rfx_update,
  rfx_moderate,
  rfx_cancel,
  rfx_submitResponse,
  rfx_evaluateResponse,
  rfx_prepareResponseUploads,
  rfx_prepareResponseDownload,
};
export { rfx_backfillGeo };
export { rfx_refreshSuggestions };
export { rfx_listManaged };
export { exchange_privateStorage, exchange_normalizeSensitiveStorageMetadata };

// Referral Functions
export {
  referral_create,
  referral_contact,
  referral_convert,
  referral_markPaid,
  referral_accept,
  referral_decline,
  referral_createPayoutCheckout,
  platformInvite_listReceived,
  legacyBusinessReferral_listReceived,
  businessReferral_create,
  businessReferral_send,
  businessReferral_respond,
  businessReferral_progress,
  businessReferral_updateConsent,
  businessReferral_confirmConsent,
  businessReferral_withdrawConsent,
  businessReferral_prepareEvidenceAccess,
  businessReferral_createDispute,
  businessReferral_resolveDispute,
};

// Event Functions
export {
  events_createTicketCheckout,
  events_createSponsorshipCheckout,
  events_registerFree,
  events_cancelRegistration,
  events_joinWaitlist,
  events_upsertSeries,
  events_extendHorizon,
  events_setSeriesOccurrenceOverride,
  events_onMediaUploaded,
};

// Bookstore Functions
export { bookstore_createCheckoutSession, bookstore_getDownloadLink };

// Territory / Enrichment / Verification Functions
export {
  territory_create,
  territory_update,
  territory_list_released,
  territory_release_scheduled,
  enrichment_search,
  enrichment_link,
  verification_submit,
  verification_review,
  verification_flag,
  profile_update,
  team_listMine,
  team_create,
  team_invite,
  team_respond_invite,
  team_revoke_invite,
  team_manage_member,
};

export const health = onCall(async () => {
  return { ok: true, timestamp: Date.now() };
});

export const createBookingQuote = onCall(async (request) => {
  const { resourceId, start, end } = request.data as CreateBookingInput;
  const uid = request.auth?.uid;

  if (!resourceId || !start || !end) {
    throw new HttpsError("invalid-argument", "Missing resourceId, start, or end");
  }

  const resource = RESOURCE_CONFIG[resourceId];
  if (!resource) {
    throw new HttpsError("not-found", "Resource not found");
  }

  // Determine rate based on user type and tier
  let userType: "guest" | "member" = "guest";
  let rate = resource.guestRateHourly;

  if (uid && resource.type === "SEAT") {
    const userSnap = await db.collection("users").doc(uid).get();
    const userData = userSnap.data();
    if (userData?.membershipStatus === "active" && userData?.plan) {
      const tier = getTierById(userData.plan);
      if (tier) {
        userType = "member";
        rate = tier.extraHourlyRateCents / 100;
      }
    }
  }

  const durationHours = (end - start) / (1000 * 60 * 60);
  const total = Math.round(durationHours * rate * 100) / 100;

  return {
    resourceId,
    resourceName: resource.name,
    start,
    end,
    userType,
    hourlyRate: rate,
    durationHours,
    total,
    currency: "USD"
  };
});

export const createBooking = onCall(async (request) => {
  // 1. Auth & Input Validation
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "User must be logged in to book");
  }
  const { resourceId, start, end } = request.data as CreateBookingInput;
  
  if (!resourceId || !start || !end) {
    throw new HttpsError("invalid-argument", "Missing required fields");
  }
  
  if (end <= start) {
    throw new HttpsError("invalid-argument", "End time must be after start time");
  }

  const targetResource = RESOURCE_CONFIG[resourceId];
  if (!targetResource) {
    throw new HttpsError("not-found", "Resource configuration not found");
  }

  const userId = request.auth.uid;
  const userName = request.auth.token.name || request.auth.token.email || "Member";

  // 2. Transaction for Slot Locking
  return await db.runTransaction(async (transaction) => {
    // A. Query potential conflicts
    // We need to check ANY booking that overlaps with our time window.
    // Firestore query limitations mean we usually query for bookings that start before our end time
    // and end after our start time.
    // Simpler query: get bookings ending AFTER our start time, then filter in memory.
    const bookingsRef = db.collection("bookings");
    const q = bookingsRef.where("end", ">", start); 
    const snapshot = await transaction.get(q);

    const conflicts: any[] = [];

    snapshot.docs.forEach((doc) => {
      const b = doc.data();
      // Filter out bookings that don't actually overlap (since query is only on 'end')
      if (!isOverlapping(start, end, b.start, b.end)) return;
      if (b.status === "CANCELLED") return;

      const conflictResId = b.resourceId;
      const conflictResConfig = RESOURCE_CONFIG[conflictResId];

      // Rule 1: Direct Resource Conflict
      if (conflictResId === resourceId) {
        conflicts.push({ type: "DIRECT", bookingId: doc.id });
        return;
      }

      // Rule 2: Mutual Exclusion (Modes vs Seats)
      // If we are in the same exclusive group (e.g. "main_space")
      if (conflictResConfig && targetResource.exclusiveGroupId === conflictResConfig.exclusiveGroupId) {
        
        // Scenario A: I am booking a MODE (e.g. Podcast)
        // -> I conflict with EVERYTHING else in this group (Seat or other Mode)
        if (targetResource.type === "MODE") {
          conflicts.push({ type: "GROUP_MODE_BLOCK", bookingId: doc.id });
        }
        
        // Scenario B: I am booking a SEAT
        // -> I conflict if the existing booking is a MODE
        else if (targetResource.type === "SEAT") {
          if (conflictResConfig.type === "MODE") {
            conflicts.push({ type: "GROUP_SEAT_BLOCKED_BY_MODE", bookingId: doc.id });
          }
        }
      }
    });

    if (conflicts.length > 0) {
      logger.info(`Booking conflict for ${resourceId} at ${start}-${end}`, { conflicts });
      throw new HttpsError("failed-precondition", "Slot is not available.", { conflicts });
    }

    // B. Calculate Price (Recalculate to be safe)
    let rate = targetResource.guestRateHourly;
    if (targetResource.type === "SEAT") {
      const userSnap = await transaction.get(db.collection("users").doc(userId));
      const userData = userSnap.data();
      if (userData?.membershipStatus === "active" && userData?.plan) {
        const tier = getTierById(userData.plan);
        if (tier) rate = tier.extraHourlyRateCents / 100;
      }
    }
    const durationHours = (end - start) / (1000 * 60 * 60);
    const totalPrice = Math.round(durationHours * rate * 100) / 100;

    // C. Write Booking
    const newBookingRef = bookingsRef.doc();
    const newBooking = {
      id: newBookingRef.id,
      resourceId,
      resourceName: targetResource.name,
      userId,
      userName,
      start,
      end,
      status: "CONFIRMED",
      totalPrice,
      paymentMethod: "STRIPE", // Default
      createdAt: Date.now()
    };

    transaction.set(newBookingRef, newBooking);

    return { success: true, bookingId: newBookingRef.id, booking: newBooking };
  }).then(async (result) => {
    // Trigger access grant creation after booking is committed (non-blocking to the booking response)
    createAccessGrant(
      result.bookingId,
      resourceId,
      userId,
      start,
      end
    ).catch((err) => {
      logger.error("createAccessGrant failed after booking", {
        bookingId: result.bookingId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
    return result;
  });
});

// --- Auth Triggers (PR-02) ---

// Non-blocking: runs after the Auth user exists, so it can never block sign-up.
// Idempotent and safe alongside account_initialize (see authProvisioning.ts).
// A client that signed in before this ran needs getIdToken(true) to see the role claim.
export const authProvisionOnCreate = functionsV1.region("us-central1").auth.user().onCreate(async (user) => {
  const auth = admin.auth();
  const result = await provisionAuthUser(
    { uid: user.uid, email: user.email, displayName: user.displayName },
    {
      userRef: (uid) => db.collection("users").doc(uid),
      runTransaction: (fn) => db.runTransaction((transaction) => fn({
        get: (ref) => transaction.get(ref as admin.firestore.DocumentReference),
        set: (ref, data, options) => transaction.set(ref as admin.firestore.DocumentReference, data, options),
      })),
      getCustomClaims: async (uid) => (await auth.getUser(uid)).customClaims,
      setCustomClaims: (uid, claims) => auth.setCustomUserClaims(uid, claims),
    },
  );
  logger.info("Provisioned new auth user", { uid: user.uid, ...result });
});

// --- Admin: Set User Role (PR-02) ---

interface SetUserRoleInput {
  targetUid: string;
  role: string;
}

export const setUserRole = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be logged in");
  }
  const { targetUid, role } = (request.data ?? {}) as Partial<SetUserRoleInput>;
  const auth = admin.auth();
  try {
    const result = await changeUserRole(
      {
        actorUid: request.auth.uid,
        actorRole: request.auth.token.role as string | undefined,
        targetUid,
        role,
      },
      {
        getCustomClaims: async (uid) => (await auth.getUser(uid)).customClaims,
        setCustomClaims: (uid, claims) => auth.setCustomUserClaims(uid, claims),
        userExists: async (uid) => (await db.collection("users").doc(uid).get()).exists,
        updateUserRole: async (uid, nextRole, at) => {
          await db.collection("users").doc(uid).update({ role: nextRole, updatedAt: at });
        },
        writeAudit: async (record) => {
          const ref = db.collection("roleAudit").doc();
          await ref.set({ id: ref.id, ...record });
          return ref.id;
        },
      },
    );
    logger.info("Role changed", { targetUid: result.uid, fromRole: result.fromRole, toRole: result.role, actorUid: request.auth.uid, auditId: result.auditId });
    return { success: true, uid: result.uid, role: result.role };
  } catch (error) {
    if (error instanceof RoleChangeError) {
      throw new HttpsError(error.code, error.message);
    }
    throw error;
  }
});

// --- Leads (PR-04) ---

// Allowed origins for CORS (Coming Soon Page)
const ALLOWED_ORIGINS = [
  "https://jonathanholman.github.io",
  "https://hi-coworking-plat.web.app",
  "https://hi-coworking.com",
  "https://www.hi-coworking.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

function setCorsHeaders(req: any, res: any): boolean {
  const origin = req.headers.origin || "";
  if (ALLOWED_ORIGINS.includes(origin)) {
    res.set("Access-Control-Allow-Origin", origin);
  }
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  res.set("Access-Control-Max-Age", "3600");

  // Handle preflight
  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return true;
  }
  return false;
}

async function leadVerifierAccessToken(): Promise<string> {
  const credential = admin.app().options.credential ?? admin.credential.applicationDefault();
  const token = await credential.getAccessToken();
  return token.access_token;
}

/**
 * HTTP Cloud Function: accepts POST from Coming Soon Page.
 * Verifies a reCAPTCHA Enterprise token (legacy v3 tokens still accepted), then
 * writes to leads/{leadId}. Logs carry the lead id, type and score, never email or name.
 * Replaces the Google Apps Script (code.gs) backend.
 */
export const leads_submitLead = onRequest(
  { secrets: [recaptchaSecret], cors: false },
  async (req, res) => {
    // CORS
    if (setCorsHeaders(req, res)) return;

    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    try {
      const body = req.body;

      // --- Validate contact fields (surveys may be anonymous) ---
      const parsed = parseLeadSubmission(body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      // --- reCAPTCHA verification (Enterprise first, legacy v3 fallback) ---
      const captchaResult = await verifyLeadRecaptcha({
        body,
        fetchImpl: fetch,
        getAccessToken: leadVerifierAccessToken,
        legacySecret: () => recaptchaSecret.value(),
      });

      if (!captchaResult.ok) {
        const failure = leadCaptchaFailureResponse(captchaResult);
        logger.warn("Lead rejected by reCAPTCHA", {
          reason: captchaResult.reason,
          provider: captchaResult.provider,
          score: captchaResult.score,
          type: parsed.type,
          status: failure.status,
        });
        res.status(failure.status).json({ error: failure.error });
        return;
      }

      // --- Compute interest score (mirrors code.gs logic) ---
      let interestScore = 1;
      const interests = Array.isArray(body.interests) ? body.interests : [];
      interestScore += interests.length;
      if (body.message && body.message.length > 5) interestScore += 2;

      // --- Write to Firestore ---
      const leadRef = db.collection("leads").doc();
      const createdAt = Date.now();
      const leadDoc = {
        id: leadRef.id,
        name: parsed.name,
        email: parsed.email,
        interests,
        message: body.message || "",
        intent: body.intent || "",
        // Nurture enrolls only on an explicit, versioned opt-in.
        ...leadMarketingConsent(body, parsed, createdAt),
        source: body.source || "coming-soon-page",
        version: body.submission_version || "2.0",
        interestScore,
        type: parsed.type,  // "early_access" or "survey"
        surveyAnswers: body.answers || null, // Survey data if type === "survey"
        recaptchaScore: captchaResult.score,
        createdAt,
      };

      await leadRef.set(leadDoc);

      logger.info("Lead created", {
        id: leadRef.id,
        type: leadDoc.type,
        marketingConsent: leadDoc.marketingConsent,
        provider: captchaResult.provider,
        score: captchaResult.score,
      });
      res.status(200).json({ status: "success", id: leadRef.id });
    } catch (err) {
      logger.error("leads_submitLead error", { message: err instanceof Error ? err.message : String(err) });
      res.status(500).json({ error: "Internal server error" });
    }
  }
);

/**
 * Firestore trigger: fires when a new lead is created.
 * Logs it, then emails the team when LEAD_ALERTS_ENABLED is "true"
 * (default off). Imported leads (sheets backfill, nurtureExempt) never alert.
 */
export const leads_onNewLead = onDocumentCreated(
  { document: "leads/{leadId}", secrets: [resendApiKey] },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const lead = snap.data();
    logger.info("New lead received", {
      id: snap.id,
      type: lead.type,
      interestScore: lead.interestScore,
      source: lead.source,
    });

    await sendLeadAlert({
      leadKey: `leads/${snap.id}`,
      data: lead,
      build: buildWebLeadAlert,
      provider: () => new ResendEmailProvider(resendApiKey.value()),
    });
  }
);

/**
 * Callable: Submit a contact form message from the platform contact page.
 * Writes to leads/{leadId} with type "contact".
 */
export const leads_submitContact = onCall(async (request) => {
  const { name, email, message, source } = request.data as {
    name: string;
    email: string;
    message: string;
    source?: string;
  };

  if (!name || !email) {
    throw new HttpsError("invalid-argument", "Name and email are required");
  }

  const leadRef = db.collection("leads").doc();
  await leadRef.set({
    id: leadRef.id,
    name,
    email,
    message: message || "",
    source: source || "contact_page",
    type: "contact",
    interests: [],
    interestScore: 0,
    createdAt: Date.now(),
    uid: request.auth?.uid || null,
  });

  logger.info("Contact form lead created", { id: leadRef.id });

  return { success: true, id: leadRef.id };
});

// --- Stripe Payments (PR-10) ---

interface CreateCheckoutInput {
  tierId: string;
  successUrl: string;
  cancelUrl: string;
  /** Picked the virtual address on Plans and pricing (ignored while VA is off). */
  virtualAddress?: boolean;
}

/**
 * Callable: Create a Stripe Checkout Session for a membership subscription.
 * The frontend redirects the user to the returned URL.
 */
export const stripe_createCheckoutSession = onCall(
  { secrets: [stripeSecretKey, stripeWebhookSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }

    const { tierId, successUrl, cancelUrl, virtualAddress } = request.data as CreateCheckoutInput;

    if (!tierId || !successUrl || !cancelUrl) {
      throw new HttpsError("invalid-argument", "tierId, successUrl, and cancelUrl are required");
    }

    const tier = getTierById(tierId);
    if (!tier) {
      throw new HttpsError("not-found", `Unknown tier: ${tierId}`);
    }

    const uid = request.auth.uid;
    const email = request.auth.token.email || "";

    // Create a pending payment in the ledger first
    const payment = await createPayment({
      uid,
      provider: "stripe",
      amount: tier.amountCents,
      currency: tier.currency,
      purpose: "membership",
      purposeRefId: tier.id,
      status: "pending",
    });

    // Create Stripe checkout session
    const provider = new StripeProvider(
      stripeSecretKey.value(),
      stripeWebhookSecret.value()
    );

    const session = await provider.createCheckoutSession({
      uid,
      amount: tier.amountCents,
      currency: tier.currency,
      purpose: "membership",
      purposeRefId: tier.id,
      successUrl,
      cancelUrl,
      collectBillingAddress: true,
      ...(() => {
        const extras = membershipCheckoutExtras({
          enabled: virtualAddressEnabled() && tier.id !== "virtual",
          priceId: virtualAddressPriceId(),
          chosen: virtualAddress === true,
        });
        return { extraLineItems: extras.lineItems, optionalItems: extras.optionalItems };
      })(),
      metadata: {
        email,
        stripePriceId: tier.stripePriceId,
        paymentId: payment.id,
        plan: tier.id,
      },
    });

    logger.info("Checkout session created", {
      uid,
      tierId,
      sessionId: session.sessionId,
      paymentId: payment.id,
    });

    return {
      sessionId: session.sessionId,
      url: session.url,
      paymentId: payment.id,
    };
  }
);

/**
 * HTTP endpoint: Stripe webhook receiver.
 * Must be configured as the webhook endpoint in the Stripe Dashboard.
 * URL: https://<region>-<project>.cloudfunctions.net/stripe_webhook
 */
// Accel Procurement access for new members (consent on My Hi, signed requests, no email).
export { apAccess_consent, apAccess_sync } from "./apAccess/functions";

export const stripe_webhook = onRequest(
  { secrets: [stripeSecretKey, stripeWebhookSecret, intuitClientId, intuitClientSecret, resendApiKey], cors: false },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    const result = await handleStripeWebhook(
      req.rawBody as Buffer,
      req.headers as Record<string, string>,
      stripeSecretKey.value(),
      stripeWebhookSecret.value(),
      intuitClientId.value(),
      intuitClientSecret.value(),
      resendApiKey.value()
    );

    res.status(result.status).json(result.body);
  }
);

// --- QuickBooks Payment Links (PR-11) ---

interface QBCheckoutInput {
  productId: string;
  successUrl: string;
  cancelUrl: string;
}

/**
 * Callable: Create a QuickBooks payment link checkout.
 * Looks up the product's QB payment link URL and creates a pending payment.
 */
export const qb_createCheckout = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be logged in");
  }

  const { productId, successUrl, cancelUrl } = request.data as QBCheckoutInput;

  if (!productId || !successUrl) {
    throw new HttpsError("invalid-argument", "productId and successUrl are required");
  }

  const uid = request.auth.uid;

  // Fetch product to get amount and QB link
  const productSnap = await db.collection("products").doc(productId).get();
  if (!productSnap.exists) {
    throw new HttpsError("not-found", "Product not found");
  }

  const product = productSnap.data()!;
  if (!product.quickbooksPaymentLinkUrl) {
    throw new HttpsError("failed-precondition", "This product does not have a QuickBooks payment link configured");
  }

  // Create a pending payment in the ledger
  const payment = await createPayment({
    uid,
    provider: "quickbooks_link",
    amount: product.amount || 0,
    currency: product.currency || "USD",
    purpose: product.purpose || "other",
    purposeRefId: productId,
    status: "pending",
    providerRefs: { productId },
  });

  // Create the QB checkout session
  const provider = new QuickBooksLinkProvider();
  const session = await provider.createCheckoutSession({
    uid,
    amount: product.amount || 0,
    currency: product.currency || "USD",
    purpose: product.purpose || "other",
    purposeRefId: productId,
    successUrl,
    cancelUrl,
    metadata: { productId },
  });

  logger.info("QB Link checkout created", {
    uid,
    productId,
    paymentId: payment.id,
  });

  return {
    sessionId: session.sessionId,
    url: session.url,
    paymentId: payment.id,
  };
});

// --- Admin: Mark Payment Paid / Update Status (PR-11) ---

interface AdminMarkPaymentInput {
  paymentId: string;
  newStatus: "paid" | "failed" | "refunded";
  note?: string;
}

/**
 * Callable: Admin marks a payment as paid (or failed/refunded).
 * Creates an audit trail entry in paymentAudit/{auditId}.
 * On "paid" for membership purpose → provisions entitlements.
 */
export const admin_markPaymentStatus = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be logged in");
  }

  const callerRole = request.auth.token.role as string | undefined;
  if (callerRole !== "admin" && callerRole !== "master") {
    throw new HttpsError("permission-denied", "Only admin or master users can mark payments");
  }

  const { paymentId, newStatus, note } = request.data as AdminMarkPaymentInput;

  if (!paymentId || !newStatus) {
    throw new HttpsError("invalid-argument", "paymentId and newStatus are required");
  }

  if (!["paid", "failed", "refunded"].includes(newStatus)) {
    throw new HttpsError("invalid-argument", "newStatus must be paid, failed, or refunded");
  }

  // Fetch current payment
  const paymentSnap = await db.collection("payments").doc(paymentId).get();
  if (!paymentSnap.exists) {
    throw new HttpsError("not-found", "Payment not found");
  }

  const payment = paymentSnap.data()!;
  const previousStatus = payment.status;

  // Update payment status
  await updatePaymentStatus(paymentId, newStatus);

  // Create audit trail entry
  const auditRef = db.collection("paymentAudit").doc();
  const auditEntry = {
    id: auditRef.id,
    paymentId,
    action: newStatus === "paid" ? "mark_paid" : newStatus === "refunded" ? "refund" : "mark_failed",
    performedBy: request.auth.uid,
    note: note || "",
    previousStatus,
    newStatus,
    createdAt: Date.now(),
  };
  await auditRef.set(auditEntry);

  // If marking as paid for a membership → provision entitlements
  if (newStatus === "paid" && payment.purpose === "membership" && payment.uid) {
    await provisionMembership(payment.uid, payment.purposeRefId || "other");
  }

  logger.info("Payment status updated by admin", {
    paymentId,
    previousStatus,
    newStatus,
    adminUid: request.auth.uid,
  });

  return { success: true, paymentId, previousStatus, newStatus, auditId: auditRef.id };
});

// --- QuickBooks Invoice Flow (PR-12) ---

const INTUIT_OAUTH_STATE_TTL_MS = 15 * 60 * 1000;

/** Accept an OAuth state once, and only before it expires. */
async function consumeIntuitOAuthState(state: string | undefined): Promise<boolean> {
  if (!state || !/^hi_[0-9a-f]{48}$/.test(state)) return false;
  const ref = db.collection("intuitOAuthStates").doc(state);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    tx.delete(ref);
    return Number(snap.data()?.expiresAt || 0) > Date.now();
  });
}

/**
 * Callable: Get the Intuit OAuth authorization URL.
 * Admin clicks this to connect QuickBooks.
 */
export const intuit_getAuthUrl = onCall(
  { secrets: [intuitClientId] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }
    const callerRole = request.auth.token.role as string | undefined;
    if (callerRole !== "admin" && callerRole !== "master") {
      throw new HttpsError("permission-denied", "Only admin users can connect QuickBooks");
    }

    const { redirectUri } = request.data as { redirectUri: string };
    if (!redirectUri) {
      throw new HttpsError("invalid-argument", "redirectUri is required");
    }

    // Single-use, short-lived state: the callback only accepts a state this
    // function issued to an admin (OAuth CSRF protection).
    const state = `hi_${randomBytes(24).toString("hex")}`;
    await db.collection("intuitOAuthStates").doc(state).set({
      uid: request.auth.uid,
      createdAt: Date.now(),
      expiresAt: Date.now() + INTUIT_OAUTH_STATE_TTL_MS,
    });
    const url = getAuthorizationUrl(intuitClientId.value(), redirectUri, state);

    return { url, state };
  }
);

/**
 * HTTP endpoint: Intuit OAuth callback.
 * Receives the authorization code and exchanges it for tokens.
 */
export const intuit_oauthCallback = onRequest(
  { secrets: [intuitClientId, intuitClientSecret], cors: false },
  async (req, res) => {
    if (req.method !== "GET") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }

    const code = req.query.code as string;
    const realmId = req.query.realmId as string;
    const state = req.query.state as string;
    const error = req.query.error as string;

    if (error) {
      // Never echo query text into the page (reflected XSS); log it instead.
      logger.warn("Intuit OAuth error", { error: String(error).slice(0, 200) });
      res.status(400).send("<html><body><h2>QuickBooks connection failed</h2><p>QuickBooks did not grant access. You can close this window and try again from the admin dashboard.</p></body></html>");
      return;
    }

    if (!code || !realmId) {
      res.status(400).send("<html><body><h2>Missing code or realmId</h2></body></html>");
      return;
    }

    if (!(await consumeIntuitOAuthState(state))) {
      logger.warn("Intuit OAuth callback with an unknown or expired state");
      res.status(400).send("<html><body><h2>This QuickBooks link has expired</h2><p>Start the connection again from the admin dashboard.</p></body></html>");
      return;
    }

    try {
      const redirectUri = `https://${req.hostname}/${req.path}`.replace(/\/+$/, "");
      await exchangeCodeForTokens(
        code,
        redirectUri,
        intuitClientId.value(),
        intuitClientSecret.value(),
        realmId
      );

      res.status(200).send(
        '<html><body style="font-family:sans-serif;text-align:center;padding:60px">' +
        '<h2 style="color:#059669">QuickBooks Connected!</h2>' +
        '<p>You can close this window and return to the admin dashboard.</p>' +
        '</body></html>'
      );
    } catch (err) {
      logger.error("Intuit OAuth callback error", { err });
      res.status(500).send("<html><body><h2>Connection failed</h2><p>Please try again.</p></body></html>");
    }
  }
);

/**
 * Callable: Check if QuickBooks is connected.
 */
export const intuit_checkConnection = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be logged in");
  }
  const callerRole = request.auth.token.role as string | undefined;
  if (callerRole !== "admin" && callerRole !== "master") {
    throw new HttpsError("permission-denied", "Only admin users can check the QuickBooks connection");
  }
  const connected = await isQuickBooksConnected();
  return { connected };
});

/**
 * Callable: Create a QuickBooks invoice for a payment.
 * Creates a pending payment in the ledger and a QBO invoice.
 */
export const payments_createQuickBooksInvoice = onCall(
  { secrets: [intuitClientId, intuitClientSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }
    // Creates ledger payments and QuickBooks invoices: admin/master only.
    const callerRole = request.auth.token.role as string | undefined;
    if (callerRole !== "admin" && callerRole !== "master") {
      throw new HttpsError("permission-denied", "Only admin users can create QuickBooks invoices");
    }

    const { productId, customerEmail, customerName, memo } = request.data as {
      productId: string;
      customerEmail?: string;
      customerName?: string;
      memo?: string;
    };

    if (!productId) {
      throw new HttpsError("invalid-argument", "productId is required");
    }

    const uid = request.auth.uid;
    const email = customerEmail || request.auth.token.email || "";
    const name = customerName || request.auth.token.name || email;

    // Fetch product
    const productSnap = await db.collection("products").doc(productId).get();
    if (!productSnap.exists) {
      throw new HttpsError("not-found", "Product not found");
    }
    const product = productSnap.data()!;

    // Create pending payment in ledger
    const payment = await createPayment({
      uid,
      provider: "quickbooks_invoice",
      amount: product.amount || 0,
      currency: product.currency || "USD",
      purpose: product.purpose || "other",
      purposeRefId: productId,
      status: "pending",
      providerRefs: { productId },
    });

    // Create QBO invoice
    const amountDollars = (product.amount || 0) / 100;
    const invoice = await createQuickBooksInvoice(
      {
        customerEmail: email,
        customerName: name,
        lineItems: [
          {
            description: product.name || "Hi Coworking",
            amount: amountDollars,
            quantity: 1,
          },
        ],
        memo: memo || `Payment for ${product.name}`,
      },
      intuitClientId.value(),
      intuitClientSecret.value()
    );

    // Update payment with QB refs
    await updatePaymentStatus(payment.id, "pending", {
      providerRefs: {
        qbInvoiceId: invoice.invoiceId,
        qbInvoiceNumber: invoice.invoiceNumber,
        qbInvoiceUrl: invoice.invoiceUrl,
      },
    });

    logger.info("QB invoice created for payment", {
      paymentId: payment.id,
      invoiceId: invoice.invoiceId,
      invoiceNumber: invoice.invoiceNumber,
    });

    return {
      paymentId: payment.id,
      invoiceId: invoice.invoiceId,
      invoiceNumber: invoice.invoiceNumber,
      invoiceUrl: invoice.invoiceUrl,
      totalAmount: invoice.totalAmount,
    };
  }
);

/**
 * Scheduled function: Poll pending QB invoices every hour.
 * Updates payment status when invoices are paid in QuickBooks.
 */
export const payments_pollQBInvoices = onSchedule(
  {
    schedule: "every 60 minutes",
    secrets: [intuitClientId, intuitClientSecret],
  },
  async () => {
    // Check if QB is connected before polling
    const connected = await isQuickBooksConnected();
    if (!connected) {
      logger.info("QB not connected, skipping invoice poll");
      return;
    }

    // Fetch all pending QB invoice payments
    const pendingPayments = await queryPayments({
      provider: "quickbooks_invoice",
      status: "pending",
      limitTo: 50,
    });

    if (pendingPayments.length === 0) {
      logger.info("No pending QB invoices to poll");
      return;
    }

    logger.info(`Polling ${pendingPayments.length} pending QB invoices`);

    let updated = 0;
    for (const payment of pendingPayments) {
      const invoiceId = payment.providerRefs?.qbInvoiceId;
      if (!invoiceId) continue;

      try {
        const invoiceStatus = await getInvoiceStatus(
          invoiceId,
          intuitClientId.value(),
          intuitClientSecret.value()
        );

        const newStatus = mapInvoiceStatusToPaymentStatus(invoiceStatus.status);
        if (newStatus !== payment.status) {
          await updatePaymentStatus(payment.id, newStatus);
          updated++;
          logger.info("QB invoice status updated", {
            paymentId: payment.id,
            invoiceId,
            oldStatus: payment.status,
            newStatus,
          });

          // If paid and purpose is membership, provision entitlements
          if (newStatus === "paid" && payment.purpose === "membership" && payment.uid) {
            await provisionMembership(payment.uid, payment.purposeRefId || "other");
          }
        }
      } catch (err) {
        logger.error("Failed to poll QB invoice", { paymentId: payment.id, invoiceId, err });
      }
    }

    logger.info(`QB invoice poll complete: ${updated} updated out of ${pendingPayments.length}`);
  }
);

// --- QuickBooks Payments API (PR-13) ---

/**
 * Callable: Charge a card via QB Payments API.
 * The frontend tokenizes the card using the QB.js SDK, then calls this
 * with the card token. Creates a payment in the ledger, charges the card,
 * and creates a Sales Receipt in QBO for accounting.
 */
export const qb_chargeCard = onCall(
  { secrets: [intuitClientId, intuitClientSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }

    const { cardToken, productId, memo } = request.data as {
      cardToken: string;
      productId: string;
      memo?: string;
    };

    if (!cardToken || !productId) {
      throw new HttpsError("invalid-argument", "cardToken and productId are required");
    }

    const uid = request.auth.uid;
    const email = request.auth.token.email || "";

    // Fetch product
    const productSnap = await db.collection("products").doc(productId).get();
    if (!productSnap.exists) {
      throw new HttpsError("not-found", "Product not found");
    }
    const product = productSnap.data()!;
    const amountDollars = (product.amount || 0) / 100;

    // Create pending payment in ledger
    const payment = await createPayment({
      uid,
      provider: "quickbooks_payments",
      amount: product.amount || 0,
      currency: product.currency || "USD",
      purpose: product.purpose || "other",
      purposeRefId: productId,
      status: "pending",
      providerRefs: { productId },
    });

    const provider = new QuickBooksPaymentsProvider(
      intuitClientId.value(),
      intuitClientSecret.value()
    );

    try {
      // Charge the card
      const charge = await provider.chargeCard({
        amount: amountDollars,
        currency: product.currency || "USD",
        cardToken,
        description: memo || product.name || "Hi Coworking Payment",
        customerEmail: email,
      });

      // Update payment with charge refs
      const newStatus = charge.status === "CAPTURED" ? "paid" : "failed";
      await updatePaymentStatus(payment.id, newStatus, {
        providerRefs: {
          qbChargeId: charge.chargeId,
          qbAuthCode: charge.authCode || "",
        },
      });

      // Create Sales Receipt for accounting association
      if (newStatus === "paid") {
        try {
          const receipt = await provider.createSalesReceipt(
            charge,
            email,
            product.name || "Hi Coworking Payment"
          );
          await updatePaymentStatus(payment.id, "paid", {
            accountingRefs: {
              qboSalesReceiptId: receipt.salesReceiptId,
            },
          });
        } catch (err) {
          // Non-fatal: payment succeeded but accounting entry failed
          logger.error("Failed to create sales receipt", { paymentId: payment.id, err });
        }

        // Provision membership if applicable
        if (product.purpose === "membership" && uid) {
          await provisionMembership(uid, productId);
        }
      }

      logger.info("QB Payments charge completed", {
        paymentId: payment.id,
        chargeId: charge.chargeId,
        status: newStatus,
      });

      return {
        paymentId: payment.id,
        chargeId: charge.chargeId,
        status: newStatus,
        amount: charge.amount,
      };
    } catch (err) {
      await updatePaymentStatus(payment.id, "failed");
      logger.error("QB Payments charge failed", { paymentId: payment.id, err });
      throw new HttpsError("internal", "Payment processing failed");
    }
  }
);

/**
 * Callable: Refund a QB Payments charge.
 * Admin-only — refunds the charge via QB Payments API and updates the ledger.
 */
export const qb_refundCharge = onCall(
  { secrets: [intuitClientId, intuitClientSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }
    const callerRole = request.auth.token.role as string | undefined;
    if (callerRole !== "admin" && callerRole !== "master") {
      throw new HttpsError("permission-denied", "Only admin users can issue refunds");
    }

    const { paymentId, amount, note } = request.data as {
      paymentId: string;
      amount?: number;
      note?: string;
    };

    if (!paymentId) {
      throw new HttpsError("invalid-argument", "paymentId is required");
    }

    // Fetch payment
    const paymentSnap = await db.collection("payments").doc(paymentId).get();
    if (!paymentSnap.exists) {
      throw new HttpsError("not-found", "Payment not found");
    }
    const payment = paymentSnap.data()!;
    const chargeId = payment.providerRefs?.qbChargeId;
    if (!chargeId) {
      throw new HttpsError("failed-precondition", "No QB charge ID found on this payment");
    }

    const provider = new QuickBooksPaymentsProvider(
      intuitClientId.value(),
      intuitClientSecret.value()
    );

    const refundAmountDollars = amount !== undefined ? amount / 100 : undefined;
    const refund = await provider.refundCharge(chargeId, refundAmountDollars);

    await updatePaymentStatus(paymentId, "refunded", {
      providerRefs: {
        qbRefundId: refund.refundId,
      },
    });

    // Audit trail
    const auditRef = db.collection("paymentAudit").doc();
    await auditRef.set({
      id: auditRef.id,
      paymentId,
      action: "refund",
      performedBy: request.auth.uid,
      note: note || `QB Payments refund: ${refund.refundId}`,
      previousStatus: payment.status,
      newStatus: "refunded",
      createdAt: Date.now(),
    });

    logger.info("QB Payments refund completed", {
      paymentId,
      refundId: refund.refundId,
      amount: refund.amount,
    });

    return {
      paymentId,
      refundId: refund.refundId,
      amount: refund.amount,
      auditId: auditRef.id,
    };
  }
);

/**
 * HTTP endpoint: QuickBooks Payments webhook receiver.
 * Handles Intuit event notifications for payment status changes.
 * Signed (Intuit HMAC), lease-idempotent per entity; see payments/quickbooksWebhook.ts.
 */
export const qb_paymentsWebhook = onRequest(
  { secrets: [intuitClientId, intuitClientSecret], cors: false },
  async (req, res) => {
    if (req.method !== "POST") {
      res.status(405).json({ error: "Method not allowed" });
      return;
    }
    // Signature verification fails closed until the Intuit webhook verifier
    // token is stored in Secret Manager as INTUIT_WEBHOOK_VERIFIER_TOKEN and
    // added to this function's `secrets` (owner step; see quickbooksWebhook.ts).
    const result = await handleQuickBooksPaymentsWebhook(
      req.rawBody as Buffer,
      req.headers as Record<string, string | string[] | undefined>,
      process.env.INTUIT_WEBHOOK_VERIFIER_TOKEN || "",
    );
    res.status(result.status).json(result.body);
  }
);

// --- QBO Accounting Sync (PR-14) ---

/**
 * Callable: Manually sync a single payment to QBO.
 * Admin can use this to retry a failed sync or sync an older payment.
 */
export const admin_syncPaymentToQBO = onCall(
  { secrets: [intuitClientId, intuitClientSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }
    const callerRole = request.auth.token.role as string | undefined;
    if (callerRole !== "admin" && callerRole !== "master") {
      throw new HttpsError("permission-denied", "Only admin users can trigger QBO sync");
    }

    const { paymentId } = request.data as { paymentId: string };
    if (!paymentId) {
      throw new HttpsError("invalid-argument", "paymentId is required");
    }

    const result = await syncPaymentToQBO(
      paymentId,
      intuitClientId.value(),
      intuitClientSecret.value()
    );

    return result;
  }
);

/**
 * Callable: Backfill all paid payments missing QBO accounting refs.
 * Admin reconciliation tool — syncs up to `limit` payments at once.
 */
export const admin_backfillQBO = onCall(
  { secrets: [intuitClientId, intuitClientSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in");
    }
    const callerRole = request.auth.token.role as string | undefined;
    if (callerRole !== "admin" && callerRole !== "master") {
      throw new HttpsError("permission-denied", "Only admin users can trigger QBO backfill");
    }

    const { limit: maxLimit } = request.data as { limit?: number };

    const result = await backfillPaymentsToQBO(
      intuitClientId.value(),
      intuitClientSecret.value(),
      maxLimit || 50
    );

    logger.info("Admin triggered QBO backfill", {
      adminUid: request.auth.uid,
      ...result,
    });

    return result;
  }
);

// --- Referral & Teaming (PR-16) ---

/**
 * Firestore trigger: when a referral doc is created with status "converted",
 * increment the referrer's referral count and send a notification.
 */
export const referral_onStatusChange = onDocumentCreated(
  "referrals/{referralId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const referral = snap.data();
    if (referral.status !== "converted") return;

    const referrerUid = referral.referrerUid as string;
    if (!referrerUid) return;

    try {
      await db.collection("users").doc(referrerUid).update({
        "stats.referralCount": FieldValue.increment(1),
        updatedAt: Date.now(),
      });

      await createNotification({
        uid: referrerUid,
        type: "referral",
        title: "Referral converted!",
        body: `Your referral to ${referral.referredEmail} has converted.`,
        linkTo: "/referrals",
      });

      logger.info("Referral conversion notification sent", {
        referralId: event.params.referralId,
        referrerUid,
        referredEmail: referral.referredEmail,
      });
    } catch (err) {
      logger.error("Failed to process referral conversion", {
        referralId: event.params.referralId,
        err,
      });
    }
  }
);

// --- Corporate Org (PR-17) ---

/**
 * Callable: Create a new organization.
 * Creates the org doc and adds the caller as owner.
 */
export const org_create = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be logged in");
  }

  const { name, slug, website, address, billingEmail, seats } = request.data as {
    name: string;
    slug: string;
    website?: string;
    address?: string;
    billingEmail?: string;
    seats?: number;
  };

  if (!name?.trim() || !slug?.trim()) {
    throw new HttpsError("invalid-argument", "name and slug are required");
  }

  // Check slug uniqueness
  const existing = await db.collection("orgs").where("slug", "==", slug.trim()).limit(1).get();
  if (!existing.empty) {
    throw new HttpsError("already-exists", "An org with that slug already exists");
  }

  const orgRef = db.collection("orgs").doc();
  const orgDoc = {
    id: orgRef.id,
    name: name.trim(),
    slug: slug.trim().toLowerCase(),
    ownerUid: request.auth.uid,
    website: website?.trim() || "",
    address: address?.trim() || "",
    billingEmail: billingEmail?.trim() || "",
    seatsPurchased: seats || 5,
    seatsUsed: 1,
    status: "active",
    createdAt: Date.now(),
  };

  const memberDoc = {
    id: `${orgRef.id}_${request.auth.uid}`,
    orgId: orgRef.id,
    uid: request.auth.uid,
    role: "owner",
    joinedAt: Date.now(),
  };

  const batch = db.batch();
  batch.set(orgRef, orgDoc);
  batch.set(db.collection("orgMembers").doc(memberDoc.id), memberDoc);
  await batch.commit();

  logger.info("Organization created", { orgId: orgRef.id, ownerUid: request.auth.uid });

  return { orgId: orgRef.id };
});

/**
 * Callable: Purchase additional seats for an organization.
 * In a real implementation this would create a payment via the payment abstraction.
 * For now it increments seatsPurchased directly.
 */
export const org_purchaseSeats = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Must be logged in");
  }

  const { orgId, seats } = request.data as { orgId: string; seats: number };

  if (!orgId || !seats || seats < 1) {
    throw new HttpsError("invalid-argument", "orgId and seats (>= 1) are required");
  }

  // Verify caller is org owner or admin
  const memberSnap = await db.collection("orgMembers")
    .doc(`${orgId}_${request.auth.uid}`)
    .get();

  if (!memberSnap.exists) {
    throw new HttpsError("permission-denied", "Not a member of this organization");
  }

  const memberRole = memberSnap.data()?.role;
  if (memberRole !== "owner" && memberRole !== "admin") {
    throw new HttpsError("permission-denied", "Only org owners/admins can purchase seats");
  }

  await db.collection("orgs").doc(orgId).update({
    seatsPurchased: FieldValue.increment(seats),
    updatedAt: Date.now(),
  });

  logger.info("Seats purchased", { orgId, seats, purchasedBy: request.auth.uid });

  return { success: true };
});

// --- Notifications (PR-18) ---

/**
 * Helper: create a notification document in the top-level notifications collection.
 */
async function createNotification(params: {
  uid: string;
  type: "rfx_new" | "rfx_response" | "referral" | "event_registration" | "payment" | "system";
  title: string;
  body: string;
  linkTo?: string;
}): Promise<void> {
  const ref = db.collection("notifications").doc();
  await ref.set({
    id: ref.id,
    uid: params.uid,
    type: params.type,
    title: params.title,
    body: params.body,
    linkTo: params.linkTo || "",
    read: false,
    createdAt: Date.now(),
  });
}

/**
 * Firestore trigger: when a new RFx is created, notify all members.
 */
export const notify_rfxCreated = onDocumentCreated(
  "rfx/{rfxId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const rfx = snap.data();
    const title = rfx.title || "New RFx";

    // Notify all users with role member/admin (simplified: get all users)
    try {
      const usersSnap = await db.collection("users").limit(200).get();
      const promises = usersSnap.docs
        .filter((u) => u.id !== rfx.createdBy)
        .map((u) =>
          createNotification({
            uid: u.id,
            type: "rfx_new",
            title: "New RFx Posted",
            body: `"${title}" was just posted. Check it out!`,
            linkTo: `/rfx/detail?id=${event.params.rfxId}`,
          })
        );
      await Promise.all(promises);
      logger.info("RFx creation notifications sent", { rfxId: event.params.rfxId, count: promises.length });
    } catch (err) {
      logger.error("Failed to send rfx notifications", { err });
    }
  }
);

/**
 * Firestore trigger: when a new RFx response is created, notify the RFx owner.
 */
export const notify_rfxResponse = onDocumentCreated(
  "rfxResponses/{responseId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const response = snap.data();
    const rfxId = response.rfxId as string;

    try {
      const rfxSnap = await db.collection("rfx").doc(rfxId).get();
      if (!rfxSnap.exists) return;
      const rfx = rfxSnap.data()!;

      await createNotification({
        uid: rfx.createdBy,
        type: "rfx_response",
        title: "New RFx Response",
        body: `Someone responded to your RFx "${rfx.title || ""}".`,
        linkTo: `/rfx/detail?id=${rfxId}`,
      });
      logger.info("RFx response notification sent", { rfxId, responseId: event.params.responseId });
    } catch (err) {
      logger.error("Failed to send rfx response notification", { err });
    }
  }
);

/**
 * Firestore trigger: when a referral status changes to "converted",
 * notify the referrer. (Supplements the existing referral_onStatusChange.)
 */
export const notify_referralUpdate = onDocumentCreated(
  "referrals/{referralId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const referral = snap.data();

    // Only notify on initial creation (status = pending) to the referred person
    if (referral.status === "pending" && referral.referredEmail) {
      // Look up user by email
      try {
        const userSnap = await db.collection("users")
          .where("email", "==", referral.referredEmail)
          .limit(1)
          .get();

        if (!userSnap.empty) {
          await createNotification({
            uid: userSnap.docs[0].id,
            type: "referral",
            title: "You've been referred!",
            body: "Someone referred you to Hi Coworking. Check your referrals.",
            linkTo: "/referrals",
          });
        }
      } catch (err) {
        logger.error("Failed to send referral notification", { err });
      }
    }
  }
);

/**
 * Firestore trigger: when someone registers for an event, notify the event creator.
 */
export const notify_eventRegistration = onDocumentCreated(
  "events/{eventId}/registrations/{uid}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const registration = snap.data();
    const eventId = event.params.eventId;

    try {
      const eventSnap = await db.collection("events").doc(eventId).get();
      if (!eventSnap.exists) return;
      const eventDoc = eventSnap.data()!;

      if (eventDoc.createdBy && eventDoc.createdBy !== registration.uid) {
        await createNotification({
          uid: eventDoc.createdBy,
          type: "event_registration",
          title: "New Event Registration",
          body: `${registration.displayName || "Someone"} registered for "${eventDoc.title || "your event"}".`,
          linkTo: `/events/detail?id=${eventId}`,
        });
      }
      logger.info("Event registration notification sent", { eventId, registrantUid: event.params.uid });
    } catch (err) {
      logger.error("Failed to send event registration notification", { err });
    }
  }
);

/**
 * Firestore trigger: when a payment is created, notify the payer.
 */
export const notify_paymentCreated = onDocumentCreated(
  "payments/{paymentId}",
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const payment = snap.data();

    try {
      await createNotification({
        uid: payment.uid,
        type: "payment",
        title: "Payment Received",
        body: `Your ${payment.purpose} payment of $${((payment.amount || 0) / 100).toFixed(2)} has been recorded.`,
        linkTo: "/dashboard",
      });
      logger.info("Payment notification sent", { paymentId: event.params.paymentId });
    } catch (err) {
      logger.error("Failed to send payment notification", { err });
    }
  }
);

export { members_createBillingPortalSession } from "./memberBillingPortal";
