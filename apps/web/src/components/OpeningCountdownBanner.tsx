"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  PUBLIC_LAUNCH_AT,
  formatOpeningCountdownLabel,
  getOpeningCountdownParts,
  isPublicLaunchReached,
} from "@/lib/publicLaunch";
import styles from "./OpeningCountdownBanner.module.css";

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Slim opening banner above the nav. Coming Soon on/off is decided in Admin
 * (PublicSiteGate); this only counts down to the opening moment and removes
 * itself once it arrives.
 */
export function OpeningCountdownBanner({
  launchAt = PUBLIC_LAUNCH_AT,
}: {
  launchAt?: number;
}) {
  // null until mounted so the static export never bakes in build-time numbers.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();

    const msToNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    let interval = 0;
    const starter = window.setTimeout(() => {
      tick();
      interval = window.setInterval(tick, 60_000);
    }, msToNextMinute);
    const untilLaunch = Math.max(0, launchAt - Date.now());
    const launchTimer = untilLaunch < 2_147_000_000 ? window.setTimeout(tick, untilLaunch + 50) : 0;
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearTimeout(starter);
      if (launchTimer) window.clearTimeout(launchTimer);
      if (interval) window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [launchAt]);

  // null until mounted, and nothing after launch, so the static HTML never
  // includes the opening label or a countdown.
  if (now === null || isPublicLaunchReached(now, launchAt)) {
    return null;
  }

  const parts = now === null ? null : getOpeningCountdownParts(now, launchAt);
  const label = formatOpeningCountdownLabel(launchAt);
  const show = (value: number | undefined) => (value === undefined ? "--" : twoDigits(value));
  const accessible = parts
    ? `${parts.days} days, ${parts.hours} hours, and ${parts.minutes} minutes until opening`
    : "";

  return (
    <aside className={styles.banner} aria-label="Opening countdown">
      <div className={styles.inner}>
        <div className={styles.lead}>
          <p className={styles.title}>{label}</p>
          <Link href="/book" className={styles.cta}>
            Book a desk
          </Link>
        </div>
        <div className={styles.clock} aria-hidden="true">
          <div className={styles.unit}>
            <strong className={styles.value}>{show(parts?.days)}</strong>
            <span className={styles.unitLabel}>Days</span>
          </div>
          <div className={styles.unit}>
            <strong className={styles.value}>{show(parts?.hours)}</strong>
            <span className={styles.unitLabel}>Hours</span>
          </div>
          <div className={styles.unit}>
            <strong className={styles.value}>{show(parts?.minutes)}</strong>
            <span className={styles.unitLabel}>Minutes</span>
          </div>
        </div>
        <p className="sr-only" aria-live="off">{accessible}</p>
      </div>
    </aside>
  );
}
