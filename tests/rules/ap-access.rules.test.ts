import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-hi-coworking";

function emulatorAddress(variable: string, fallbackPort: number) {
  const address = process.env[variable] ?? `127.0.0.1:${fallbackPort}`;
  const separator = address.lastIndexOf(":");
  return { host: address.slice(0, separator), port: Number(address.slice(separator + 1)) };
}

describe("Accel Procurement access: server writes only", () => {
  let env: RulesTestEnvironment;

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { ...emulatorAddress("FIRESTORE_EMULATOR_HOST", 8081), rules: readFileSync(resolve("firestore.rules"), "utf8") },
    });
  });

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/member-a"), { uid: "member-a", email: "a@example.com", displayName: "A", membershipStatus: "active" });
      await setDoc(doc(context.firestore(), "apAccessSync/grant_member-a_sub_1"), { uid: "member-a", status: "pending" });
    });
  });

  afterAll(async () => {
    await env.cleanup();
  });

  it("a member cannot make themselves eligible or mark their details shared", async () => {
    const db = env.authenticatedContext("member-a", { role: "member" }).firestore();
    await assertSucceeds(getDoc(doc(db, "users/member-a")));
    await assertFails(updateDoc(doc(db, "users/member-a"), { apAccess: { status: "eligible", subscriptionId: "sub_x" } }));
    await assertFails(updateDoc(doc(db, "users/member-a"), { "apAccess.status": "shared" }));
  });

  it("no client reads or writes the delivery queue", async () => {
    const db = env.authenticatedContext("member-a", { role: "member" }).firestore();
    await assertFails(getDoc(doc(db, "apAccessSync/grant_member-a_sub_1")));
    await assertFails(setDoc(doc(db, "apAccessSync/grant_member-a_sub_2"), { uid: "member-a", status: "pending" }));
    const staff = env.authenticatedContext("admin-a", { role: "admin" }).firestore();
    await assertFails(setDoc(doc(staff, "apAccessSync/x"), { status: "pending" }));
  });
});
