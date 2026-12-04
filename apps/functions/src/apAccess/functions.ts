import * as admin from "firebase-admin";
import { createHmac } from "node:crypto";
import * as logger from "firebase-functions/logger";
import { defineSecret, defineString } from "firebase-functions/params";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  AP_ACCESS_DEFAULT_URL,
  AP_ACCESS_SYNC_COLLECTION,
  AP_ACCESS_URL_PARAM,
  AP_CONSENT_VERSION,
  AP_SIGNING_SECRET_NAME,
  canConsent,
  eligibleState,
  endPayload,
  grantPayload,
  isPermanentFailure,
  readApAccess,
  shouldSendEnd,
  signatureHeader,
  type EndPayload,
  type GrantPayload,
} from "./model";

const signingSecret = defineSecret(AP_SIGNING_SECRET_NAME);
const apAccessUrl = defineString(AP_ACCESS_URL_PARAM, { default: AP_ACCESS_DEFAULT_URL });

function db() {
  return admin.firestore();
}

async function createOnce(ref: FirebaseFirestore.DocumentReference, data: Record<string, unknown>): Promise<boolean> {
  try {
    await ref.create(data);
    return true;
  } catch (err) {
    if ((err as { code?: unknown })?.code === 6) return false; // ALREADY_EXISTS
    throw err;
  }
}

/**
 * Stripe webhook, membership Checkout completed: this new membership may share with Accel Procurement.
 * Once per subscription. Shares nothing by itself.
 */
export async function markApAccessEligible(uid: string, subscriptionId: string, now = Date.now()): Promise<void> {
  if (!uid || !subscriptionId) return;
  const ref = db().collection("users").doc(uid);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const current = readApAccess(snap.get("apAccess"));
    if (current && current.subscriptionId === subscriptionId) return;
    tx.update(ref, { apAccess: eligibleState(subscriptionId, now) });
  });
}

/** Stripe webhook, membership ended: ask Accel Procurement to hold the account, if this member shared. */
export async function queueApAccessEnd(uid: string, subscriptionId: string, endedAt: number, now = Date.now()): Promise<boolean> {
  if (!uid || !subscriptionId) return false;
  const userRef = db().collection("users").doc(uid);
  const user = (await userRef.get()).data();
  if (!shouldSendEnd(user, subscriptionId)) return false;
  const payload = endPayload(uid, subscriptionId, endedAt || now);
  await createOnce(db().collection(AP_ACCESS_SYNC_COLLECTION).doc(payload.eventId), {
    uid, payload, status: "pending", createdAt: now,
  });
  await userRef.update({ "apAccess.status": "ended", "apAccess.endedAt": endedAt || now, "apAccess.updatedAt": now });
  return true;
}

/** My Hi: the member agrees to share their details with Accel Analysis for Accel Procurement Growth. */
export async function consentToApAccess(uid: string, email: string, now = Date.now()): Promise<{ ok: true }> {
  const userRef = db().collection("users").doc(uid);
  const details = (await db().collection("accountDetails").doc(uid).get()).data() || {};
  const payload = await db().runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    const user = snap.data();
    const check = canConsent(user);
    if (!check.ok) {
      if (check.reason === "already_shared") return null;
      throw new HttpsError("failed-precondition", "This is available with a current membership that started recently.");
    }
    const access = readApAccess(user?.apAccess)!;
    const next: GrantPayload = grantPayload({
      uid,
      subscriptionId: access.subscriptionId,
      email: email || (typeof user?.email === "string" ? user.email : ""),
      displayName: user?.displayName,
      details,
      consentAt: now,
    });
    if (!next.email) throw new HttpsError("failed-precondition", "Add an email to your account first.");
    tx.update(userRef, {
      "apAccess.status": "shared",
      "apAccess.consentAt": now,
      "apAccess.consentVersion": AP_CONSENT_VERSION,
      "apAccess.updatedAt": now,
    });
    tx.create(db().collection(AP_ACCESS_SYNC_COLLECTION).doc(next.eventId), { uid, payload: next, status: "pending", createdAt: now });
    return next;
  });
  if (payload) logger.info("Accel Procurement access shared", { uid, eventId: payload.eventId });
  return { ok: true };
}

export const apAccess_consent = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  if (request.data?.agree !== true || request.data?.consentVersion !== AP_CONSENT_VERSION) {
    throw new HttpsError("invalid-argument", "Agree to share your details to continue.");
  }
  const email = typeof request.auth.token.email === "string" ? request.auth.token.email : "";
  return consentToApAccess(request.auth.uid, email);
});

export type Sender = (url: string, body: string, signature: string) => Promise<{ status: number; json: Record<string, unknown> | null }>;

const fetchSender: Sender = async (url, body, signature) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hc-signature": signature },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const json = await response.json().catch(() => null) as Record<string, unknown> | null;
  return { status: response.status, json };
};

const hmacHex = (key: string, message: string) => createHmac("sha256", key).update(message).digest("hex");

/** Send one queued request. Throws on a retryable failure so the trigger retries. */
export async function deliverApAccess(
  ref: FirebaseFirestore.DocumentReference,
  data: { uid?: unknown; payload?: GrantPayload | EndPayload; status?: unknown },
  options: { url: string; secret: string; send?: Sender; now?: number },
): Promise<string> {
  if (data.status !== "pending" || !data.payload) return "skipped";
  if (!options.secret) throw new Error("AP access signing secret is missing.");
  const body = JSON.stringify(data.payload);
  const now = options.now ?? Date.now();
  const result = await (options.send ?? fetchSender)(options.url, body, signatureHeader(body, options.secret, Math.floor(now / 1000), hmacHex));
  if (result.status >= 200 && result.status < 300) {
    const apStatus = typeof result.json?.status === "string" ? result.json.status : "ok";
    await ref.update({ status: "sent", apStatus, sentAt: now });
    if (typeof data.uid === "string" && data.uid) {
      await db().collection("users").doc(data.uid).update({ "apAccess.apStatus": apStatus, "apAccess.updatedAt": now }).catch(() => undefined);
    }
    return apStatus;
  }
  if (isPermanentFailure(result.status)) {
    await ref.update({ status: "failed", httpStatus: result.status, failedAt: now });
    logger.error("Accel Procurement refused the access request", { eventId: data.payload.eventId, httpStatus: result.status });
    return "failed";
  }
  throw new Error(`Accel Procurement access request failed with ${result.status}`);
}

export const apAccess_sync = onDocumentCreated(
  { document: `${AP_ACCESS_SYNC_COLLECTION}/{id}`, secrets: [signingSecret], retry: true },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    // Give up after a day of retries (Accel Procurement down); the queued doc stays for staff to resend.
    const createdAt = typeof snap.get("createdAt") === "number" ? snap.get("createdAt") : Date.now();
    if (Date.now() - createdAt > 24 * 60 * 60 * 1000) {
      await snap.ref.update({ status: "expired" });
      logger.error("Accel Procurement access request expired", { id: snap.id });
      return;
    }
    await deliverApAccess(snap.ref, snap.data(), { url: apAccessUrl.value(), secret: signingSecret.value() });
  },
);
