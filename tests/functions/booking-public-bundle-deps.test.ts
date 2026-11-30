import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The secret-free public booking bundle ships with only firebase-admin and
 * firebase-functions. Requiring anything else (stripe) makes every container
 * in the codebase fail its startup health check (Nov 30, 2026, #182).
 */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : path.endsWith(".js") ? [path] : [];
  });
}

describe("booking public bundle", () => {
  it("does not export the seat-map callables (they need Stripe)", () => {
    const index = readFileSync("firebase/booking-public-functions/src/index.ts", "utf8");
    expect(index).not.toContain("bookingSeatMap");
    const tx = readFileSync("firebase/booking-transaction-functions/src/index.ts", "utf8");
    expect(tx).toMatch(/booking_seatMapAvailability,\s+booking_seatMapQuote,\s+booking_seatMapBeginCheckout,/);
  });

  it("requires only its declared dependencies once built", () => {
    if (!existsSync("firebase/booking-public-functions/lib")) {
      execSync("npm run build:booking-deploy", { stdio: "ignore" });
    }
    const pkg = JSON.parse(readFileSync("firebase/booking-public-functions/package.json", "utf8"));
    const allowed = new Set(Object.keys(pkg.dependencies));
    const external = new Set<string>();
    for (const file of walk("firebase/booking-public-functions/lib")) {
      for (const match of readFileSync(file, "utf8").matchAll(/require\("([^".][^"]*)"\)/g)) {
        const name = match[1];
        if (name.startsWith("node:") || ["crypto", "fs", "path", "url", "util", "stream", "events", "os", "http", "https", "zlib", "buffer"].includes(name)) continue;
        external.add(name.startsWith("@") ? name.split("/").slice(0, 2).join("/") : name.split("/")[0]);
      }
    }
    expect([...external].filter((name) => !allowed.has(name))).toEqual([]);
  }, 120_000);
});

describe("seat-map callables", () => {
  it("declare public invoke explicitly", () => {
    const src = readFileSync("apps/functions/src/bookingSeatMap.ts", "utf8");
    for (const name of ["booking_seatMapAvailability", "booking_seatMapQuote", "booking_seatMapBeginCheckout"]) {
      const at = src.indexOf(`export const ${name} = onCall(`);
      expect(at, name).toBeGreaterThan(-1);
      expect(src.slice(at, at + 200), name).toContain('invoker: "public"');
    }
  });
});
