import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_LAUNCH_AT,
  formatOpeningCountdownLabel,
  getOpeningCountdownParts,
  isComingSoonPubliclyActive,
  isPublicLaunchReached,
} from "../../apps/web/src/lib/publicLaunch";

const LAUNCH_UTC = Date.UTC(2026, 10, 30, 13, 0, 0);
const read = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");

describe("opening countdown on the live site", () => {
  it("lets the Admin Coming Soon setting decide what visitors see", () => {
    expect(isComingSoonPubliclyActive({ comingSoonEnabled: true }, LAUNCH_UTC - 1)).toBe(true);
    expect(isComingSoonPubliclyActive({ comingSoonEnabled: false }, LAUNCH_UTC - 1)).toBe(false);
  });

  it("formats the default opening label in America/New_York", () => {
    expect(formatOpeningCountdownLabel(PUBLIC_LAUNCH_AT)).toBe("Opening Monday, Nov 30 · 8 AM");
    expect(formatOpeningCountdownLabel(Date.UTC(2026, 10, 30, 13, 30, 0))).toBe(
      "Opening Monday, Nov 30 · 8:30 AM",
    );
  });

  it("counts remaining days, hours, and minutes, then reaches zero at launch", () => {
    expect(getOpeningCountdownParts(LAUNCH_UTC - (1 * 86_400_000 + 15 * 3_600_000 + 12 * 60_000), LAUNCH_UTC)).toEqual({
      days: 1,
      hours: 15,
      minutes: 12,
      remainingMs: 1 * 86_400_000 + 15 * 3_600_000 + 12 * 60_000,
    });
    expect(getOpeningCountdownParts(LAUNCH_UTC, LAUNCH_UTC)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      remainingMs: 0,
    });
    expect(isPublicLaunchReached(LAUNCH_UTC, LAUNCH_UTC)).toBe(true);
  });

  it("keeps the Coming Soon overlay in PublicSiteGate, driven only by Admin settings", () => {
    const gate = read("apps/web/src/components/PublicSiteGate.tsx");
    expect(gate).not.toContain("PUBLIC_PRELAUNCH_PRESENTATION");
    expect(gate).toContain("isComingSoonPubliclyActive(settings, now)");
    expect(gate).toContain("<ComingSoonExperience />");
    expect(gate).toContain("<LaunchCountdown launchAt={effectiveLaunchAt} />");
  });

  it("renders the slim banner from AppShell and hides it after launch", () => {
    const shell = read("apps/web/src/components/AppShell.tsx");
    const banner = read("apps/web/src/components/OpeningCountdownBanner.tsx");
    const styles = read("apps/web/src/components/OpeningCountdownBanner.module.css");
    expect(shell).toContain("<OpeningCountdownBanner />");
    expect(banner).toContain("isPublicLaunchReached(now, launchAt)");
    expect(banner).toContain("return null");
    expect(banner).toContain("formatOpeningCountdownLabel(launchAt)");
    expect(banner).toContain("getOpeningCountdownParts(now, launchAt)");
    expect(banner).not.toMatch(/seconds/i);
    expect(banner).toContain('href="/book"');
    expect(banner).toContain("useState<number | null>(null)");
    expect(banner).toContain("now === null || isPublicLaunchReached(now, launchAt)");
    expect(banner).toContain("Book a desk");
    expect(styles).toContain("#101d4b");
    expect(styles).toContain("var(--font-fraunces)");
    expect(styles).toContain("var(--font-dm-sans)");
  });
});
