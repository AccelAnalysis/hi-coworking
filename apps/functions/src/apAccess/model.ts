/**
 * Hi Coworking members get Accel Procurement Growth (decided 3 Dec 2026).
 *
 * - Only memberships started by Stripe Checkout after this shipped become eligible (users/{uid}.apAccess is
 *   written by the Stripe webhook on that checkout). Existing members are not backfilled, and plan changes or
 *   renewals never make anyone eligible.
 * - Nothing is shared with Accel Analysis until the member says yes on My Hi (consent). Then the member's name,
 *   email, business name and website go to Accel Procurement's signed hcMemberAccess endpoint.
 * - When the membership ends, Accel Procurement puts only the account it set up on hold.
 * - No email is sent by this flow. The member opens Accel Procurement from My Hi.
 */
export const AP_ACCESS_SYNC_COLLECTION = "apAccessSync";
export const AP_CONSENT_VERSION = "hc-ap-share-v1";
export const AP_SIGNING_SECRET_NAME = "AP_ACCESS_SIGNING_SECRET";
export const AP_ACCESS_URL_PARAM = "AP_ACCESS_URL";
export const AP_ACCESS_DEFAULT_URL = "https://us-central1-accel-procurement.cloudfunctions.net/hcMemberAccess";
export const AP_APP_URL = "https://rfx.accelanalysis.com/app/sign-up";

/** Exactly what the member agrees to on My Hi. */
export const AP_CONSENT_TEXT =
  "Share my name, email, business name and website with Accel Analysis to set up my Accel Procurement Growth account.";

export type ApAccessStatus = "eligible" | "shared" | "ended";

/** Server-written on users/{uid}. Members can read it (users rules), never write it. */
export type ApAccessState = {
  status: ApAccessStatus;
  subscriptionId: string;
  eligibleAt: number;
  consentAt?: number | null;
  consentVersion?: string | null;
  /** Accel Procurement's answer: granted, existing_account, claimed, held, ended. */
  apStatus?: string | null;
  endedAt?: number | null;
  updatedAt: number;
};

export function readApAccess(value: unknown): ApAccessState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const status = raw.status;
  if (status !== "eligible" && status !== "shared" && status !== "ended") return null;
  if (typeof raw.subscriptionId !== "string" || !raw.subscriptionId) return null;
  return {
    status,
    subscriptionId: raw.subscriptionId,
    eligibleAt: typeof raw.eligibleAt === "number" ? raw.eligibleAt : 0,
    consentAt: typeof raw.consentAt === "number" ? raw.consentAt : null,
    consentVersion: typeof raw.consentVersion === "string" ? raw.consentVersion : null,
    apStatus: typeof raw.apStatus === "string" ? raw.apStatus : null,
    endedAt: typeof raw.endedAt === "number" ? raw.endedAt : null,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : 0,
  };
}

/** A new paid membership from Checkout: eligible (asks again on a new membership, never shares by itself). */
export function eligibleState(subscriptionId: string, now: number): ApAccessState {
  return { status: "eligible", subscriptionId, eligibleAt: now, consentAt: null, consentVersion: null, apStatus: null, endedAt: null, updatedAt: now };
}

export type ConsentCheck = { ok: true } | { ok: false; reason: "not_eligible" | "already_shared" | "membership_inactive" | "other_membership" };

/** The member may share only for the current, active, paid membership that made them eligible. */
export function canConsent(user: Record<string, unknown> | undefined): ConsentCheck {
  const access = readApAccess(user?.apAccess);
  if (!access || access.status === "ended") return { ok: false, reason: "not_eligible" };
  if (access.status === "shared") return { ok: false, reason: "already_shared" };
  if (user?.membershipStatus !== "active" && user?.membershipStatus !== "trial") return { ok: false, reason: "membership_inactive" };
  if (user?.membershipSource === "comp") return { ok: false, reason: "not_eligible" };
  const features = (user?.features || {}) as Record<string, unknown>;
  const current = typeof features.stripeSubscriptionId === "string" ? features.stripeSubscriptionId : "";
  if (current && current !== access.subscriptionId) return { ok: false, reason: "other_membership" };
  return { ok: true };
}

/** End only a membership whose details were shared, and only that membership. */
export function shouldSendEnd(user: Record<string, unknown> | undefined, subscriptionId: string): boolean {
  const access = readApAccess(user?.apAccess);
  return Boolean(access && access.status === "shared" && subscriptionId && access.subscriptionId === subscriptionId);
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export type GrantPayload = {
  action: "grant";
  eventId: string;
  memberId: string;
  subscriptionId: string;
  email: string;
  name: string;
  company: string;
  website: string;
  address: null;
  consentAt: number;
  consentVersion: string;
};

export type EndPayload = {
  action: "end";
  eventId: string;
  memberId: string;
  subscriptionId: string;
  endedAt: number;
};

export function grantPayload(input: {
  uid: string;
  subscriptionId: string;
  email: string;
  displayName?: unknown;
  details?: Record<string, unknown>;
  consentAt: number;
}): GrantPayload {
  return {
    action: "grant",
    eventId: `grant_${input.uid}_${input.subscriptionId}`,
    memberId: input.uid,
    subscriptionId: input.subscriptionId,
    email: input.email.trim().toLowerCase(),
    name: clean(input.displayName, 80),
    company: clean(input.details?.company, 120),
    website: clean(input.details?.website, 300),
    // Hi Coworking does not keep a business address (the Stripe readback is off); setup asks for it.
    address: null,
    consentAt: input.consentAt,
    consentVersion: AP_CONSENT_VERSION,
  };
}

export function endPayload(uid: string, subscriptionId: string, endedAt: number): EndPayload {
  return { action: "end", eventId: `end_${uid}_${subscriptionId}`, memberId: uid, subscriptionId, endedAt };
}

/** Signature header Accel Procurement verifies: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">. */
export function signatureHeader(body: string, secret: string, nowSeconds: number, hmacHex: (key: string, message: string) => string): string {
  return `t=${nowSeconds},v1=${hmacHex(secret, `${nowSeconds}.${body}`)}`;
}

/** 4xx (except 408/429) will never succeed on retry; anything else is retried. */
export function isPermanentFailure(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
