/**
 * My Hi: Accel Procurement Growth for new members (apps/functions/src/apAccess/model.ts).
 * Copy only; the server decides eligibility and what is shared.
 */
export const AP_CONSENT_VERSION = "hc-ap-share-v1";
export const AP_APP_URL = "https://rfx.accelanalysis.com/app/sign-up";
export const AP_CONSENT_TEXT =
  "Share my name, email, business name and website with Accel Analysis to set up my Accel Procurement Growth account.";

export type ApAccessCardState =
  | { kind: "hidden" }
  | { kind: "offer" }
  | { kind: "pending" }
  | { kind: "ready" }
  | { kind: "existing" };

export function apAccessCardState(input: { apAccess?: unknown; membershipActive: boolean }): ApAccessCardState {
  if (!input.membershipActive) return { kind: "hidden" };
  const access = input.apAccess && typeof input.apAccess === "object" ? input.apAccess as Record<string, unknown> : null;
  if (!access) return { kind: "hidden" };
  if (access.status === "eligible") return { kind: "offer" };
  if (access.status !== "shared") return { kind: "hidden" };
  if (access.apStatus === "existing_account") return { kind: "existing" };
  if (access.apStatus === "granted" || access.apStatus === "claimed") return { kind: "ready" };
  return { kind: "pending" };
}

export const AP_ACCESS_COPY = {
  title: "Accel Procurement Growth is included",
  offer:
    "Your membership includes the Growth plan on Accel Procurement by Accel Analysis, where local businesses post and win work. Nothing is shared until you agree.",
  pending: "We're setting up your access. This page updates when it's ready.",
  ready:
    "Your Growth plan is ready. Create your Accel Procurement account with the same email you use here, then choose Use my membership.",
  existing:
    "You already have an Accel Procurement account with this email, so we didn't change it. Contact us if you'd like your membership applied to it.",
  error: "We couldn't share your details right now. Please try again in a moment.",
} as const;
