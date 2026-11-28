"use client";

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

export function OpeningCountdownBanner({
  launchAt = PUBLIC_LAUNCH_AT,
}: {
  launchAt?: number;
}) {
  const [now, setNow] = useState(() => Date.now());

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
    const launchTimer = window.setTimeout(tick, untilLaunch);

    return () => {
      window.clearTimeout(starter);
      window.clearTimeout(launchTimer);
      if (interval) window.clearInterval(interval);
    };
  }, [launchAt]);

  if (isPublicLaunchReached(now, launchAt)) {
    return null;
  }

  const parts = getOpeningCountdownParts(now, launchAt);
  const label = formatOpeningCountdownLabel(launchAt);
  const accessible = `${parts.days} days, ${parts.hours} hours, and ${parts.minutes} minutes until opening`;

  return (
    <aside className={styles.banner} aria-label="Opening countdown">
      <div className={styles.inner}>
        <p className={styles.title}>{label}</p>
        <div className={styles.clock} aria-hidden="true">
          <div className={styles.unit}>
            <strong className={styles.value}>{twoDigits(parts.days)}</strong>
            <span className={styles.unitLabel}>Days</span>
          </div>
          <div className={styles.unit}>
            <strong className={styles.value}>{twoDigits(parts.hours)}</strong>
            <span className={styles.unitLabel}>Hours</span>
          </div>
          <div className={styles.unit}>
            <strong className={styles.value}>{twoDigits(parts.minutes)}</strong>
            <span className={styles.unitLabel}>Minutes</span>
          </div>
        </div>
        <p className="sr-only">{accessible}</p>
      </div>
    </aside>
  );
}
