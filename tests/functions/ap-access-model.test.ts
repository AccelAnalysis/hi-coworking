import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  AP_CONSENT_TEXT,
  AP_CONSENT_VERSION,
  canConsent,
  eligibleState,
  endPayload,
  grantPayload,
  isPermanentFailure,
  shouldSendEnd,
  signatureHeader,
} from "../../apps/functions/src/apAccess/model";
import * as view from "../../apps/web/src/lib/apAccessView";

const NOW = Date.UTC(2026, 11, 4, 3, 0, 0);
const member = (apAccess: unknown, extra: Record<string, unknown> = {}) => ({
  membershipStatus: "active",
  membershipSource: "stripe",
  features: { stripeSubscriptionId: "sub_1" },
  apAccess,
  ...extra,
});

describe("Accel Procurement access: who may share", () => {
  it("only an eligible member of the same active paid membership", () => {
    expect(canConsent(member(eligibleState("sub_1", NOW)))).toEqual({ ok: true });
    expect(canConsent(member(undefined))).toEqual({ ok: false, reason: "not_eligible" });
    expect(canConsent(member({ ...eligibleState("sub_1", NOW), status: "shared" }))).toEqual({ ok: false, reason: "already_shared" });
    expect(canConsent(member(eligibleState("sub_1", NOW), { membershipStatus: "cancelled" }))).toEqual({ ok: false, reason: "membership_inactive" });
    expect(canConsent(member(eligibleState("sub_1", NOW), { membershipSource: "comp" }))).toEqual({ ok: false, reason: "not_eligible" });
    expect(canConsent(member(eligibleState("sub_old", NOW)))).toEqual({ ok: false, reason: "other_membership" });
  });

  it("sends the end only for the shared membership", () => {
    const shared = { ...eligibleState("sub_1", NOW), status: "shared" };
    expect(shouldSendEnd(member(shared), "sub_1")).toBe(true);
    expect(shouldSendEnd(member(shared), "sub_other")).toBe(false);
    expect(shouldSendEnd(member(eligibleState("sub_1", NOW)), "sub_1")).toBe(false);
    expect(shouldSendEnd(member(undefined), "sub_1")).toBe(false);
  });
});

describe("Accel Procurement access: what is sent", () => {
  it("shares name, email, business name and website with the consent, and no address", () => {
    const payload = grantPayload({
      uid: "u1", subscriptionId: "sub_1", email: " Mia@Example.com ", displayName: "Mia  Member",
      details: { company: "Mia Design LLC", website: "https://mia.example", phone: "+15555550100", role: "Owner" }, consentAt: NOW,
    });
    expect(payload).toEqual({
      action: "grant", eventId: "grant_u1_sub_1", memberId: "u1", subscriptionId: "sub_1", email: "mia@example.com",
      name: "Mia Member", company: "Mia Design LLC", website: "https://mia.example", address: null,
      consentAt: NOW, consentVersion: AP_CONSENT_VERSION,
    });
    expect(JSON.stringify(payload)).not.toContain("5555550100");
    expect(endPayload("u1", "sub_1", NOW)).toEqual({ action: "end", eventId: "end_u1_sub_1", memberId: "u1", subscriptionId: "sub_1", endedAt: NOW });
  });

  it("signs t.<body> with HMAC-SHA256 the way Accel Procurement verifies it", () => {
    const hmac = (key: string, message: string) => createHmac("sha256", key).update(message).digest("hex");
    const header = signatureHeader('{"a":1}', "secret", 1000, hmac);
    expect(header).toBe(`t=1000,v1=${createHmac("sha256", "secret").update('1000.{"a":1}').digest("hex")}`);
  });

  it("retries server errors, gives up on a refused request", () => {
    expect(isPermanentFailure(400)).toBe(true);
    expect(isPermanentFailure(401)).toBe(true);
    expect(isPermanentFailure(429)).toBe(false);
    expect(isPermanentFailure(500)).toBe(false);
  });
});

describe("My Hi card", () => {
  it("uses the same consent wording and version as the server", () => {
    expect(view.AP_CONSENT_VERSION).toBe(AP_CONSENT_VERSION);
    expect(view.AP_CONSENT_TEXT).toBe(AP_CONSENT_TEXT);
    expect(view.AP_CONSENT_TEXT).toContain("Accel Analysis");
  });
  it("shows the offer, then progress, then the next step", () => {
    expect(view.apAccessCardState({ membershipActive: true, apAccess: { status: "eligible" } }).kind).toBe("offer");
    expect(view.apAccessCardState({ membershipActive: true, apAccess: { status: "shared" } }).kind).toBe("pending");
    expect(view.apAccessCardState({ membershipActive: true, apAccess: { status: "shared", apStatus: "granted" } }).kind).toBe("ready");
    expect(view.apAccessCardState({ membershipActive: true, apAccess: { status: "shared", apStatus: "existing_account" } }).kind).toBe("existing");
    expect(view.apAccessCardState({ membershipActive: false, apAccess: { status: "eligible" } }).kind).toBe("hidden");
    expect(view.apAccessCardState({ membershipActive: true }).kind).toBe("hidden");
  });
  it("never calls it just Accel", () => {
    for (const line of Object.values(view.AP_ACCESS_COPY)) expect(line).not.toMatch(/\bAccel\b(?! (Procurement|Analysis))/);
  });
});
