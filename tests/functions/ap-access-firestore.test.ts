// Runs against the Firestore emulator. Nothing is sent: delivery uses a stub sender.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";

const PROJECT_ID = "demo-hi-coworking";
process.env.GCLOUD_PROJECT = PROJECT_ID;
process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8081";

let db: Firestore;
let mod: typeof import("../../apps/functions/src/apAccess/functions");

async function clearFirestore() {
  const response = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  if (!response.ok) throw new Error(`Could not clear Firestore emulator: ${response.status}`);
}

beforeAll(async () => {
  // apAccess/functions uses the default app of the functions workspace's own firebase-admin.
  const admin = await import("../../apps/functions/node_modules/firebase-admin");
  if (admin.apps.length === 0) admin.initializeApp({ projectId: PROJECT_ID });
  db = admin.firestore() as unknown as Firestore;
  mod = await import("../../apps/functions/src/apAccess/functions");
});
beforeEach(clearFirestore);
afterAll(clearFirestore);

const NOW = Date.UTC(2026, 11, 4, 3, 0, 0);

async function seedMember(extra: Record<string, unknown> = {}) {
  await db.doc("users/u1").set({
    uid: "u1", email: "mia@example.com", displayName: "Mia Member",
    membershipStatus: "active", membershipSource: "stripe", features: { stripeSubscriptionId: "sub_1" }, ...extra,
  });
  await db.doc("accountDetails/u1").set({ company: "Mia Design LLC", website: "https://mia.example", phone: "+15555550100" });
}

describe("eligibility from a new Checkout membership", () => {
  it("marks eligible once per subscription and shares nothing", async () => {
    await seedMember();
    await mod.markApAccessEligible("u1", "sub_1", NOW);
    expect((await db.doc("users/u1").get()).get("apAccess")).toMatchObject({ status: "eligible", subscriptionId: "sub_1" });
    expect((await db.collection("apAccessSync").get()).size).toBe(0);
    await db.doc("users/u1").update({ "apAccess.status": "shared" });
    await mod.markApAccessEligible("u1", "sub_1", NOW + 1);
    expect((await db.doc("users/u1").get()).get("apAccess.status")).toBe("shared");
  });

  it("an existing member without apAccess cannot share (no backfill)", async () => {
    await seedMember();
    await expect(mod.consentToApAccess("u1", "mia@example.com", NOW)).rejects.toThrow();
    expect((await db.collection("apAccessSync").get()).size).toBe(0);
  });
});

describe("consent and delivery", () => {
  it("queues one signed grant after consent and records the answer", async () => {
    await seedMember();
    await mod.markApAccessEligible("u1", "sub_1", NOW);
    await mod.consentToApAccess("u1", "mia@example.com", NOW);
    await mod.consentToApAccess("u1", "mia@example.com", NOW + 5);
    const queued = await db.collection("apAccessSync").get();
    expect(queued.size).toBe(1);
    const doc = queued.docs[0];
    expect(doc.id).toBe("grant_u1_sub_1");
    expect(doc.get("payload")).toMatchObject({ company: "Mia Design LLC", email: "mia@example.com", consentAt: NOW });
    expect((await db.doc("users/u1").get()).get("apAccess")).toMatchObject({ status: "shared", consentAt: NOW });

    const calls: Array<{ url: string; body: string; signature: string }> = [];
    const answer = await mod.deliverApAccess(doc.ref, doc.data(), {
      url: "https://ap.example/hcMemberAccess", secret: "s", now: NOW,
      send: async (url, body, signature) => { calls.push({ url, body, signature }); return { status: 200, json: { ok: true, status: "granted" } }; },
    });
    expect(answer).toBe("granted");
    expect(calls).toHaveLength(1);
    expect(calls[0].signature).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(JSON.parse(calls[0].body)).toMatchObject({ action: "grant", memberId: "u1" });
    expect((await db.doc("users/u1").get()).get("apAccess.apStatus")).toBe("granted");
    expect((await doc.ref.get()).get("status")).toBe("sent");
  });

  it("retries a server error and gives up on a refused request", async () => {
    await seedMember();
    await mod.markApAccessEligible("u1", "sub_1", NOW);
    await mod.consentToApAccess("u1", "mia@example.com", NOW);
    const doc = (await db.collection("apAccessSync").get()).docs[0];
    await expect(mod.deliverApAccess(doc.ref, doc.data(), { url: "x", secret: "s", send: async () => ({ status: 503, json: null }) })).rejects.toThrow();
    expect((await doc.ref.get()).get("status")).toBe("pending");
    expect(await mod.deliverApAccess(doc.ref, doc.data(), { url: "x", secret: "s", send: async () => ({ status: 401, json: null }) })).toBe("failed");
  });

  it("tries again in the same run, then marks the request for staff without throwing", async () => {
    await seedMember();
    await mod.markApAccessEligible("u1", "sub_1", NOW);
    await mod.consentToApAccess("u1", "mia@example.com", NOW);
    const doc = (await db.collection("apAccessSync").get()).docs[0];
    const waits: number[] = [];
    const sleep = async (ms: number) => { waits.push(ms); };
    let calls = 0;
    const flaky = async () => (++calls < 3 ? { status: 503, json: null } : { status: 200, json: { status: "granted" } });
    expect(await mod.deliverWithRetries(doc.ref, doc.data(), { url: "x", secret: "s", send: flaky, sleep })).toBe("granted");
    expect(waits).toEqual(mod.AP_DELIVERY_WAITS_MS);
    expect((await doc.ref.get()).get("status")).toBe("sent");

    await doc.ref.update({ status: "pending" });
    const down = async () => ({ status: 503, json: null });
    expect(await mod.deliverWithRetries(doc.ref, (await doc.ref.get()).data()!, { url: "x", secret: "s", send: down, sleep })).toBe("error");
    expect((await doc.ref.get()).data()).toMatchObject({ status: "error", attempts: 3 });
  });
});

describe("membership end", () => {
  it("asks to hold only the shared membership", async () => {
    await seedMember();
    await mod.markApAccessEligible("u1", "sub_1", NOW);
    expect(await mod.queueApAccessEnd("u1", "sub_1", NOW)).toBe(false); // never shared
    await mod.consentToApAccess("u1", "mia@example.com", NOW);
    expect(await mod.queueApAccessEnd("u1", "sub_other", NOW)).toBe(false);
    expect(await mod.queueApAccessEnd("u1", "sub_1", NOW)).toBe(true);
    const end = await db.doc("apAccessSync/end_u1_sub_1").get();
    expect(end.get("payload")).toMatchObject({ action: "end", subscriptionId: "sub_1" });
    expect((await db.doc("users/u1").get()).get("apAccess.status")).toBe("ended");
  });
});
