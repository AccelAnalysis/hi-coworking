"use client";

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { httpsCallable } from "firebase/functions";
import { Check, ChevronDown, List, Map as MapIcon, X } from "lucide-react";
import {
  CURRENT_SEAT_MAP_LAYOUT_ID,
  REARRANGED_SEAT_MAP_LAYOUT_ID,
  SEAT_LOCATION_HINTS,
  bookableSeatMapElements,
  builtinSeatMapLayout,
  defaultSeatMapSettings,
  type SeatMapElement,
  type SeatMapLayoutDoc,
  type SeatMapSettingsDoc,
  type SeatMapTierLook,
} from "@hi/shared";
import { AppShell } from "@/components/AppShell";
import { ExclusiveDeskCallout } from "@/components/ExclusiveDeskCallout";
import { functions } from "@/lib/firebase";
import { useAuth } from "@/lib/authContext";
import { loadActiveSeatMap, loadSeatMapLayout } from "@/lib/seatMapDesignStore";
import { resolveSeatMapDuration, resolveSeatMapRange, seatMapTimeChoices, todayStillBookable } from "@/lib/seatMapTime";
import { HIG_LABEL, HIG_LINK, HIG_PRIMARY } from "@/components/forms/HigControls";
import { SeatMapCanvas, type SeatState } from "./SeatMapCanvas";
import { AMENITY_ICON_COMPONENTS, TierSwatch } from "./SeatMapSymbols";
import {
  SEAT_MAP_MAX_DAYS,
  clockLabel,
  facilityClock,
  normalizeSeatMapPricingConfig,
  priceSeatMapBooking,
  seatMapDurationName,
  seatMapHourlyEndOptions,
  seatMapReceiptLines,
  sumReceiptLines,
  type SeatMapDuration,
  type SeatMapPrice,
  type SeatMapRange,
  type SeatMapReceiptLine,
} from "../../../../functions/src/payments/seatMapPricing";
import { INDEPENDENT_LABEL } from "../../../../functions/src/providers/businessProfile";
import { HI_TERMS_VERSION, PRIVACY_PATH, TERMS_PATH } from "../../../../functions/src/providers/termsCompliance";
import { INTENDED_USE_MAX } from "../../../../functions/src/providers/guestCheckoutScreening";

/**
 * Airline-style seat-map booking (CI-23), behind NEXT_PUBLIC_SEATMAP_BOOKING_V2.
 *
 * Order (Jonathan, Nov 30, 2026): days and duration, the map, tap a seat,
 * then the sheet shows tier, amenities and price. No prices on the map or
 * before a seat is tapped. Every price comes from booking_seatMapQuote; the
 * sheet lists exactly the lines Stripe Checkout will show.
 */

export const SEATMAP_HOLDS_STORAGE_KEY = "hi-coworking-seatmap-holds";

/**
 * Patterns adopted from Jonathan's reference picker (Nov 30, 2026):
 *   - high-demand days are marked on the day strip (a tag, never a price)
 *   - "Pick days" or "Date range" selection, and a one-tap "Just one day"
 *   - Map or List view: the list is the same seats in reading order, for
 *     phones and screen readers
 *   - the map sits inside an error boundary with a reload action
 * Left out on purpose: prices on the map (prices come after a seat is
 * tapped) and desk numbers.
 *
 * Time (Jonathan, Dec 2, 2026): Morning / Afternoon / Full day only, with
 * no free-form desk hours, except today once a half-day block is under
 * way: then "By the hour" lets the visitor pick a range up to 5 PM, priced at
 * the hourly rate with the usual caps (lib/seatMapTime, seatMapPricing).
 *
 * The floor plan waits for the active layout (siteSettings/seatMap); the
 * built-in drawing is never painted first. If the read fails, a retry shows.
 */

type Availability = { resourceId: string; available: boolean; freeDays: string[] };
type AvailabilityResult = { dates: string[]; duration: SeatMapDuration; resources: Availability[] };
type QuoteResult = {
  price: SeatMapPrice;
  lines: SeatMapReceiptLine[];
  membershipName: string | null;
  includedHoursApplied: number;
  membershipSavingsCents: number;
  accountCreditAppliedCents: number;
  totalCents: number;
};
type BeginResult =
  | { kind: "checkout"; holdIds: string[]; holdSecret: string; expiresAt: number; checkoutUrl: string; totalCents: number }
  | { kind: "confirmed"; bookingIds: string[]; totalCents: number };

const availabilityFn = httpsCallable<{ dates: string[]; duration: SeatMapDuration; range?: SeatMapRange }, AvailabilityResult>(functions, "booking_seatMapAvailability");
const quoteFn = httpsCallable<{ resourceId: string; dates: string[]; duration: SeatMapDuration; range?: SeatMapRange; addOnIds: string[] }, QuoteResult>(functions, "booking_seatMapQuote");
const beginFn = httpsCallable<Record<string, unknown>, BeginResult>(functions, "booking_seatMapBeginCheckout");

function usd(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
}

function dateKey(d: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return parts;
}

/** Next open weekdays (Mon–Fri), facility time. Today drops off once nothing is left to book. */
function upcomingDays(count: number, now = Date.now()): Array<{ key: string; weekday: string; day: string; month: string }> {
  const out: Array<{ key: string; weekday: string; day: string; month: string }> = [];
  const today = dateKey(new Date(now));
  const [y, m, d] = today.split("-").map(Number);
  for (let offset = 0; out.length < count && offset < 30; offset += 1) {
    const date = new Date(Date.UTC(y, m - 1, d + offset, 12));
    const dow = date.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (offset === 0 && !todayStillBookable(now)) continue;
    out.push({
      key: date.toISOString().slice(0, 10),
      weekday: date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
      day: String(date.getUTCDate()),
      month: date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
    });
  }
  return out;
}

function errorText(caught: unknown, fallback: string) {
  const message = (caught as { message?: string })?.message;
  if (!message || /internal|INTERNAL|Failed to fetch|network/i.test(message)) return fallback;
  return message.split(": ").pop() || fallback;
}

function tierOf(settings: SeatMapSettingsDoc, item: SeatMapElement): SeatMapTierLook {
  return settings.tiers.find((tier) => tier.id === item.tierId) || settings.tiers[0];
}

/** The seat number on the map (e.g. the D numbers). Shown on the map and in the sheet, never on the pricing page. */
function seatCode(item: SeatMapElement): string | undefined {
  const code = item.kind === "room" ? item.code : item.code || item.label;
  return code && /^[A-Z]{1,3}\d{1,3}$/.test(code) ? code : undefined;
}

function seatTitle(tier: SeatMapTierLook, item: SeatMapElement) {
  const name = item.kind === "room" ? tier.name : `${tier.name} seat`;
  const code = seatCode(item);
  return code ? `${code} · ${name}` : name;
}

/** The map's numbered dot, reused in the list and the seat sheet. Falls back to the tier swatch. */
function SeatBadge({ tier, item, size }: { tier: SeatMapTierLook; item: SeatMapElement; size: number }) {
  const code = seatCode(item);
  if (!code) return <TierSwatch tier={tier} size={size} />;
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full border-[2.5px] bg-white font-bold"
      style={{ width: size, height: size, borderColor: tier.color, color: tier.color, fontSize: Math.round(size * 0.36) }}
    >
      {code}
    </span>
  );
}

/** Where a seat is, in visitor words: the layout's own hint, else the catalog hint. */
function seatHint(item: SeatMapElement) {
  return item.hint || (item.resourceId && item.kind === "seat" ? SEAT_LOCATION_HINTS[item.resourceId] : undefined);
}

/** Days any active high-demand premium covers (all tiers or some). Tag only, no amount. */
function highDemandDays(settings: SeatMapSettingsDoc, keys: string[]): Set<string> {
  const out = new Set<string>();
  for (const premium of settings.demandPremiums || []) {
    if (!premium || !premium.active || !premium.startDate || !premium.endDate) continue;
    for (const key of keys) if (key >= premium.startDate && key <= premium.endDate) out.add(key);
  }
  return out;
}

class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Seat map failed to draw", error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex min-h-48 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
        <p className="text-[15px] font-medium text-slate-700">The map didn&apos;t load.</p>
        <button type="button" className={HIG_LINK} onClick={() => this.setState({ failed: false })}>Try again</button>
      </div>
    );
  }
}

/**
 * PR preview builds use a demo Firebase project with no data, so the read
 * always fails there. They show the built-in copy of the live active layout
 * (Rearranged, Nov 30) instead of a retry, so reviews still see the real plan.
 * The live site never uses this: a failed read there shows a retry.
 */
const DEMO_PROJECT = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "").startsWith("demo-");
const PREVIEW_FALLBACK_LAYOUT_ID = REARRANGED_SEAT_MAP_LAYOUT_ID;

/** Neutral frame while the active layout loads: no walls, desks or labels from any drawing. */
function FloorPlanPlaceholder({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return (
    <div className="p-3" data-testid={failed ? "floor-plan-failed" : "floor-plan-loading"}>
      <div
        className="flex aspect-[900/400] w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 bg-[#F5F6F8] px-6 text-center"
        role={failed ? "alert" : "status"}
        aria-live="polite"
        aria-busy={!failed}
      >
        {failed ? (
          <>
            <p className="text-[15px] font-medium text-slate-700">The floor plan didn&apos;t load. Check your connection and try again.</p>
            <button type="button" className={HIG_LINK} onClick={onRetry} data-testid="floor-plan-retry">Try again</button>
          </>
        ) : (
          <>
            <span className="h-6 w-6 rounded-full border-2 border-slate-300 border-t-[#101D4B] motion-safe:animate-spin" aria-hidden="true" />
            <p className="text-[15px] text-slate-600">Loading the floor plan…</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function SeatMapBookingV2({ preface = null }: { preface?: ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<SeatMapSettingsDoc>(() => defaultSeatMapSettings());
  // null until the active layout loads: the first paint never uses a built-in drawing.
  const [layout, setLayout] = useState<SeatMapLayoutDoc | null>(null);
  const [layoutFailed, setLayoutFailed] = useState(false);
  const [layoutAttempt, setLayoutAttempt] = useState(0);
  // Facility clock, refreshed each half minute so "By the hour" stays current.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const todayKey = facilityClock(now).date;
  const days = useMemo(() => upcomingDays(10, now), [now]);
  // Start on the first day a full day can still be booked (after 8 AM, today is too late).
  const [dates, setDates] = useState<string[]>(() => {
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date()));
    const first = days.find((day) => day.key !== dateKey(new Date()) || hour < 8);
    return first ? [first.key] : [];
  });
  const [pickedDuration, setDuration] = useState<SeatMapDuration>("day");
  const [pickedRange, setRange] = useState<SeatMapRange | null>(null);
  const [availability, setAvailability] = useState<Record<string, Availability> | null>(null);
  const [preview, setPreview] = useState(false);
  const [mapError, setMapError] = useState("");
  const [selected, setSelected] = useState<SeatMapElement | null>(null);
  const [addOnIds, setAddOnIds] = useState<string[]>([]);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [step, setStep] = useState<"seat" | "details">("seat");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [view, setView] = useState<"map" | "list">("map");
  const [pickMode, setPickMode] = useState<"days" | "range">("days");
  const [rangeStart, setRangeStart] = useState<string | null>(null);
  /** ?layout=<id> shows a saved, non-active layout for review. Prices are local and checkout is off. */
  const [layoutPreview, setLayoutPreview] = useState<string | null>(null);

  // Time choices follow the days and the clock (blocks that started today
  // can't be picked; "By the hour" appears mid-block). Derived, not stored.
  const time = useMemo(() => seatMapTimeChoices(dates, now), [dates, now]);
  const duration = resolveSeatMapDuration(pickedDuration, time.choices);
  const resolvedRange = duration === "hours" ? resolveSeatMapRange(pickedRange, time.hourly) : null;
  const hourStart = resolvedRange?.startMinutes;
  const hourEnd = resolvedRange?.endMinutes;
  const range = useMemo(
    () => (hourStart != null && hourEnd != null ? { startMinutes: hourStart, endMinutes: hourEnd } : null),
    [hourStart, hourEnd],
  );

  useEffect(() => {
    let cancelled = false;
    const requested = new URLSearchParams(window.location.search).get("layout");
    // Staff review of a saved, non-active layout: its built-in copy may show
    // at once. Visitors (no ?layout) always wait for the active layout.
    const builtin = requested ? builtinSeatMapLayout(requested) : null;
    if (builtin && builtin.id !== CURRENT_SEAT_MAP_LAYOUT_ID) {
      setLayout(builtin);
      setLayoutPreview(builtin.name);
    }
    void loadActiveSeatMap().then(async (state) => {
      if (cancelled) return;
      setSettings(state.settings);
      if (state.readFailed && !(builtin && builtin.id !== CURRENT_SEAT_MAP_LAYOUT_ID)) {
        const fallback = DEMO_PROJECT ? builtinSeatMapLayout(PREVIEW_FALLBACK_LAYOUT_ID) : null;
        if (fallback) {
          setLayoutFailed(false);
          setLayoutPreview(null);
          setLayout(fallback);
          return;
        }
        // Never fall back to an old drawing: offer a retry.
        setLayoutFailed(true);
        return;
      }
      setLayoutFailed(false);
      if (requested && requested !== state.layout.id) {
        const other = await loadSeatMapLayout(requested);
        if (cancelled) return;
        if (other) {
          setLayout(other);
          setLayoutPreview(other.name);
          return;
        }
      }
      setLayoutPreview(null);
      setLayout(state.layout);
    });
    return () => { cancelled = true; };
  }, [layoutAttempt]);

  function retryLayout() {
    setLayoutFailed(false);
    setLayoutAttempt((n) => n + 1);
  }

  // Availability for the chosen days. In a PR preview (no backend) every seat shows open.
  useEffect(() => {
    if (!dates.length) {
      setAvailability(null);
      return;
    }
    if (duration === "hours" && !range) return;
    let cancelled = false;
    setMapError("");
    availabilityFn({ dates, duration, ...(duration === "hours" && range ? { range } : {}) })
      .then((result) => {
        if (cancelled) return;
        setPreview(false);
        setAvailability(Object.fromEntries(result.data.resources.map((item) => [item.resourceId, item])));
      })
      .catch((caught) => {
        if (cancelled) return;
        const code = (caught as { code?: string })?.code || "";
        if (/invalid-argument|failed-precondition|out-of-range/.test(code)) {
          setAvailability({});
          setMapError(errorText(caught, "Those days can't be booked. Try other days."));
        } else {
          setPreview(true);
          setAvailability(null);
        }
      });
    return () => { cancelled = true; };
  }, [dates, duration, range]);

  const stateFor = useCallback((item: SeatMapElement): SeatState => {
    if (item.staffOnly) return "staff";
    if (selected?.id === item.id) return "selected";
    if (!item.resourceId) return "hidden";
    if (item.resourceId === "mode-conference" && duration === "day") return "unavailable";
    // By the hour is for desks only.
    if (duration === "hours" && item.kind !== "seat") return "unavailable";
    if (preview) return "available";
    if (!availability) return "unavailable";
    return availability[item.resourceId]?.available ? "available" : "unavailable";
  }, [availability, duration, preview, selected]);

  // A seat that stops being free (days changed) is let go.
  useEffect(() => {
    if (selected && stateFor({ ...selected, id: "__check" }) === "unavailable") {
      setSelected(null);
      setSheetOpen(false);
    }
  }, [selected, stateFor]);

  const activeAddOns = settings.addOns.filter((item) => item.active);
  const pricingConfig = useMemo(() => normalizeSeatMapPricingConfig({
    addOns: settings.addOns,
    demandPremiums: settings.demandPremiums,
    seats: (layout?.elements || []).filter((item) => item.resourceId).map((item) => ({ resourceId: item.resourceId, tierId: item.tierId })),
  }), [layout, settings]);

  // Server quote once a seat is tapped. Preview builds show the same math locally.
  useEffect(() => {
    if (!selected?.resourceId || !dates.length) {
      setQuote(null);
      return;
    }
    if (duration === "hours" && !range) return;
    let cancelled = false;
    setQuoting(true);
    setQuoteError("");
    const request = { resourceId: selected.resourceId, dates, duration, addOnIds, ...(duration === "hours" && range ? { range } : {}) };
    const local = (): QuoteResult => {
      const price = priceSeatMapBooking({ ...request, config: pricingConfig });
      const lines = seatMapReceiptLines(price);
      return { price, lines, membershipName: null, includedHoursApplied: 0, membershipSavingsCents: 0, accountCreditAppliedCents: 0, totalCents: sumReceiptLines(lines) };
    };
    const run = preview || layoutPreview ? Promise.resolve(local()) : quoteFn(request).then((result) => result.data);
    run
      .then((data) => { if (!cancelled) setQuote(data); })
      .catch((caught) => {
        if (cancelled) return;
        setQuote(null);
        setQuoteError(errorText(caught, "We couldn't price this seat. Try again."));
      })
      .finally(() => { if (!cancelled) setQuoting(false); });
    return () => { cancelled = true; };
  }, [selected, dates, duration, range, addOnIds, preview, layoutPreview, pricingConfig]);

  function toggleDay(key: string) {
    setStep("seat");
    if (pickMode === "range") {
      // First tap starts the range, the second fills every open weekday up to it.
      if (!rangeStart || key <= rangeStart) {
        setRangeStart(key);
        setDates([key]);
        return;
      }
      const span = days.map((day) => day.key).filter((item) => item >= rangeStart && item <= key).slice(0, SEAT_MAP_MAX_DAYS);
      setDates(span);
      setRangeStart(null);
      return;
    }
    setDates((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key);
      if (current.length >= SEAT_MAP_MAX_DAYS) return current;
      return [...current, key].sort();
    });
  }

  function choosePickMode(mode: "days" | "range") {
    setPickMode(mode);
    setRangeStart(null);
  }

  function justOneDay() {
    setDates((current) => current.slice(0, 1));
    setRangeStart(null);
    setStep("seat");
  }

  function choose(item: SeatMapElement) {
    setSelected(item);
    setAddOnIds([]);
    setStep("seat");
    setSheetOpen(true);
  }

  function close() {
    setSelected(null);
    setSheetOpen(false);
    setStep("seat");
  }

  const busyDays = useMemo(() => highDemandDays(settings, days.map((day) => day.key)), [settings, days]);
  const listSeats = useMemo(() => (layout ? bookableSeatMapElements(layout).filter((item) => !item.staffOnly) : []), [layout]);
  const seatLabel = (item: SeatMapElement, state: SeatState) => {
    const tier = tierOf(settings, item);
    const status = state === "unavailable" ? "taken" : state === "selected" ? "selected" : "open";
    return [seatTitle(tier, item), seatHint(item), status].filter(Boolean).join(", ");
  };

  const tiersOnMap = layout
    ? settings.tiers.filter((tier) => layout.elements.some((item) => item.tierId === tier.id && item.resourceId && !item.staffOnly))
    : [];

  const panel = selected ? (
    <SeatPanel
      key={selected.id}
      item={selected}
      settings={settings}
      dates={dates}
      duration={duration}
      range={range}
      today={todayKey}
      addOns={activeAddOns}
      addOnIds={addOnIds}
      onAddOns={setAddOnIds}
      quote={quote}
      quoting={quoting}
      quoteError={quoteError}
      preview={preview || Boolean(layoutPreview)}
      signedIn={Boolean(user)}
      step={step}
      onStep={setStep}
      onClose={close}
    />
  ) : (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 px-6 py-10 text-center" data-testid="seat-panel-empty">
      <svg width="44" height="44" viewBox="-22 -22 44 44" aria-hidden="true">
        <rect x="-15" y="-19" width="30" height="7" rx="3.5" fill="#CBD5E1" />
        <rect x="-17" y="-14" width="34" height="34" rx="10" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="2" />
      </svg>
      <p className="text-[15px] font-medium text-slate-700">Tap a seat to see what&apos;s included.</p>
    </div>
  );

  return (
    <AppShell fullWidth>
      {preface}
      <div className="bg-[#F5F6F8]">
        <div className="mx-auto max-w-[1360px] px-4 pb-32 pt-8 sm:px-6 lg:pb-12">
          <h1 className="font-display text-[34px] font-semibold leading-tight text-[#101D4B] sm:text-[40px]">Pick your seat</h1>
          <p className="mt-1.5 text-[15px] text-slate-600">
            Book for Meetings?{" "}
            <a href="/book?resource=mode-conference" className="font-medium text-[#101D4B] underline decoration-[#101D4B]/30 underline-offset-2 hover:decoration-[#101D4B]" data-testid="meeting-room-link">
              Conference Room or Private Meeting Office
            </a>
          </p>
          <ExclusiveDeskCallout />
          {layoutPreview ? (
            <p className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1.5 text-[13px] font-medium text-amber-900" data-testid="layout-preview">
              Layout preview: {layoutPreview}. Visitors don&apos;t see this layout yet, and checkout is off.
            </p>
          ) : null}

          {/* 1. When */}
          <section aria-labelledby="when-label" className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <h2 id="when-label" className="sr-only">Days and time</h2>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div role="radiogroup" aria-label="How to pick days" className="inline-flex rounded-full bg-slate-100 p-1">
                {([["days", "Pick days"], ["range", "Date range"]] as const).map(([value, text]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={pickMode === value}
                    onClick={() => choosePickMode(value)}
                    className={`min-h-9 rounded-full px-3.5 text-[13px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B] ${
                      pickMode === value ? "bg-white font-semibold text-[#101D4B] shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
              <p className="text-[13px] text-slate-600" aria-live="polite">
                {pickMode === "range" && rangeStart ? "Now tap the last day." : dates.length > 1 ? `${dates.length} days` : pickMode === "range" ? "Tap the first day." : "Tap one or more days."}
                {dates.length > 1 ? (
                  <button type="button" onClick={justOneDay} className={`${HIG_LINK} ml-3`}>Just one day</button>
                ) : null}
              </p>
            </div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Days. Choose one or more.">
              {days.map((day) => {
                const on = dates.includes(day.key);
                const busy = busyDays.has(day.key);
                return (
                  <button
                    key={day.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day.key)}
                    className={`relative flex min-h-[60px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl border text-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B] focus-visible:ring-offset-2 active:scale-[0.97] ${
                      on ? "border-[#101D4B] bg-[#101D4B] text-white" : "border-slate-200 bg-white text-slate-800 hover:border-slate-400"
                    }`}
                  >
                    <span className={`text-[11px] font-semibold uppercase tracking-wide ${on ? "text-white/75" : "text-slate-500"}`}>{day.weekday}</span>
                    <span className="text-lg font-semibold leading-none">{day.day}</span>
                    <span className="sr-only">{day.month}{busy ? ", high demand" : ""}</span>
                    {busy ? <span aria-hidden="true" className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${on ? "bg-amber-300" : "bg-amber-500"}`} /> : null}
                  </button>
                );
              })}
            </div>
            {busyDays.size ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500" data-testid="high-demand-key">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-500" />High-demand day. The seat price shows it.
              </p>
            ) : null}
            <div
              role="radiogroup"
              aria-label="Time"
              className={`mt-4 grid gap-1 rounded-xl bg-slate-100 p-1 ${time.hourly ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}
              data-testid="time-choices"
            >
              {time.choices.map((option) => {
                const on = duration === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-disabled={option.disabled || undefined}
                    disabled={option.disabled}
                    onClick={() => { setDuration(option.value); setStep("seat"); }}
                    data-testid={`time-${option.value}`}
                    className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-2 text-[15px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B] ${
                      on ? "bg-white font-semibold text-[#101D4B] shadow-sm" : option.disabled ? "cursor-not-allowed text-slate-400" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>{option.label}</span>
                    <span className={`text-xs ${option.disabled ? "text-slate-400" : "text-slate-500"}`}>{option.hint}</span>
                  </button>
                );
              })}
            </div>
            {duration === "hours" && time.hourly && range ? (
              <div className="mt-3" data-testid="hourly-range">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className={HIG_LABEL}>Start</span>
                    <select
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B]"
                      value={range.startMinutes}
                      onChange={(event) => { setRange({ startMinutes: Number(event.target.value), endMinutes: range.endMinutes }); setStep("seat"); }}
                      data-testid="hourly-start"
                    >
                      {time.hourly.startOptions.map((minutes) => <option key={minutes} value={minutes}>{clockLabel(minutes)}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className={HIG_LABEL}>End</span>
                    <select
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[15px] text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B]"
                      value={range.endMinutes}
                      onChange={(event) => { setRange({ startMinutes: range.startMinutes, endMinutes: Number(event.target.value) }); setStep("seat"); }}
                      data-testid="hourly-end"
                    >
                      {seatMapHourlyEndOptions(time.hourly, range.startMinutes).map((minutes) => <option key={minutes} value={minutes}>{clockLabel(minutes)}</option>)}
                    </select>
                  </label>
                </div>
                <p className="mt-2 text-[13px] text-slate-600">
                  Today&apos;s {time.hourly.block} has started, so you can book by the hour. You never pay more than a half day for up to 4 hours, or a full day for longer. Tap a seat to see its hourly rate.
                </p>
              </div>
            ) : null}
            {time.todayStartedInMultiDay ? (
              <p className="mt-2 text-[13px] text-slate-600" data-testid="today-started-note">
                Part of today has already started. To book today by the hour, choose today on its own.
              </p>
            ) : null}
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            {/* 2. Map */}
            <section aria-label="Seat map" className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
                <h2 className="px-1 text-[15px] font-semibold text-slate-800">{view === "map" ? "Floor plan" : "Seats"}</h2>
                <div role="radiogroup" aria-label="View" className="inline-flex rounded-full bg-slate-100 p-1">
                  {([["map", "Map", MapIcon], ["list", "List", List]] as const).map(([value, text, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={view === value}
                      onClick={() => setView(value)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B] ${
                        view === value ? "bg-white font-semibold text-[#101D4B] shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                      data-testid={`view-${value}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />{text}
                    </button>
                  ))}
                </div>
              </div>
              {!layout ? (
                <FloorPlanPlaceholder failed={layoutFailed} onRetry={retryLayout} />
              ) : view === "map" ? (
                <>
                  <MapBoundary>
                    <div className="overflow-x-auto" data-testid="floor-plan" data-layout-id={layout.id}>
                      <div className="min-w-[820px] p-3 lg:min-w-0">
                        <SeatMapCanvas
                          layout={layout}
                          tiers={settings.tiers}
                          mode="book"
                          stateFor={stateFor}
                          onSelect={choose}
                          labelFor={seatLabel}
                          title="Floor plan. Tap a seat."
                        />
                      </div>
                    </div>
                  </MapBoundary>
                  <p className="border-t border-slate-100 px-4 pt-2 text-xs text-slate-500 lg:hidden" aria-hidden="true">Swipe the map to see the whole space, or use List →</p>
                </>
              ) : (
                <ul className="divide-y divide-slate-100" data-testid="seat-list">
                  {listSeats.map((item) => {
                    const state = stateFor(item);
                    const tier = tierOf(settings, item);
                    const taken = state === "unavailable" || state === "hidden";
                    const amenities = (item.amenityIds || [])
                      .map((id) => settings.amenities.find((amenity) => amenity.id === id))
                      .filter((amenity): amenity is SeatMapSettingsDoc["amenities"][number] => Boolean(amenity));
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          disabled={taken}
                          aria-pressed={state === "selected"}
                          aria-label={seatLabel(item, state)}
                          onClick={() => choose(item)}
                          className={`flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-150 focus:outline-none focus-visible:bg-slate-50 ${
                            state === "selected" ? "bg-[#101D4B]/[0.05]" : taken ? "cursor-not-allowed opacity-55" : "hover:bg-slate-50"
                          }`}
                        >
                          <SeatBadge tier={tier} item={item} size={32} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-slate-900">{seatTitle(tier, item)}</span>
                            <span className="block truncate text-[13px] text-slate-500">{seatHint(item) || (item.kind === "room" ? "Whole room" : "")}</span>
                          </span>
                          <span className="hidden items-center gap-1.5 text-slate-500 sm:flex" aria-hidden="true">
                            {amenities.slice(0, 5).map((amenity) => {
                              const Icon = AMENITY_ICON_COMPONENTS[amenity.icon];
                              return Icon ? <Icon key={amenity.id} className="h-4 w-4" /> : null;
                            })}
                          </span>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${state === "selected" ? "bg-[#101D4B] text-white" : taken ? "bg-slate-100 text-slate-500" : "bg-emerald-50 text-emerald-800"}`}>
                            {state === "selected" ? "Selected" : taken ? "Taken" : "Open"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 px-4 py-3 text-[13px] text-slate-600 max-lg:border-t-0" aria-label="Key">
                {tiersOnMap.map((tier) => (
                  <span key={tier.id} className="inline-flex items-center gap-1.5"><TierSwatch tier={tier} size={18} />{tier.name}</span>
                ))}
                <span className="inline-flex items-center gap-1.5">
                  <svg width="18" height="18" viewBox="-10 -10 20 20" aria-hidden="true"><rect x="-9" y="-9" width="18" height="18" rx="5" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="2" /><line x1="-5" y1="5" x2="5" y2="-5" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" /></svg>
                  Taken
                </span>
              </div>
              {mapError ? <p role="alert" className="border-t border-slate-100 px-4 py-3 text-sm text-rose-700">{mapError}</p> : null}
              {!dates.length ? <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600">Choose a day to see open seats.</p> : null}
            </section>

            {/* 3. Seat panel (desktop) */}
            <aside aria-label="Your seat" className="hidden self-start rounded-2xl border border-slate-200/80 bg-white lg:sticky lg:top-24 lg:block" data-testid="seat-panel">
              {panel}
            </aside>
          </div>

          <p className="mt-6 text-center text-sm text-slate-500">
            Here often? <Link href="/pricing" className={HIG_LINK}>See memberships</Link>
          </p>
        </div>
      </div>

      {/* 3. Seat sheet (phones) */}
      {selected && sheetOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" data-testid="seat-sheet">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-slate-900/25 motion-safe:animate-[fadeIn_150ms_ease-out]" onClick={close} />
          <div role="dialog" aria-modal="true" aria-label="Your seat" className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[22px] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_rgba(15,23,42,0.18)] motion-safe:animate-[sheetUp_220ms_cubic-bezier(0.2,0.8,0.2,1)]">
            <div className="flex justify-center pt-2"><span className="h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" /></div>
            {panel}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}

function SeatPanel({
  item,
  settings,
  dates,
  duration,
  range,
  today,
  addOns,
  addOnIds,
  onAddOns,
  quote,
  quoting,
  quoteError,
  preview,
  signedIn,
  step,
  onStep,
  onClose,
}: {
  item: SeatMapElement;
  settings: SeatMapSettingsDoc;
  dates: string[];
  duration: SeatMapDuration;
  range: SeatMapRange | null;
  today: string;
  addOns: SeatMapSettingsDoc["addOns"];
  addOnIds: string[];
  onAddOns: (ids: string[]) => void;
  quote: QuoteResult | null;
  quoting: boolean;
  quoteError: string;
  preview: boolean;
  signedIn: boolean;
  step: "seat" | "details";
  onStep: (step: "seat" | "details") => void;
  onClose: () => void;
}) {
  const tier = tierOf(settings, item);
  const hint = seatHint(item);
  const amenities = (item.amenityIds || [])
    .map((id) => settings.amenities.find((amenity) => amenity.id === id))
    .filter((amenity): amenity is SeatMapSettingsDoc["amenities"][number] => Boolean(amenity));
  const [linesOpen, setLinesOpen] = useState<boolean | null>(null);
  // Short receipts open by default; long multi-day ones fold behind Total.
  const showLines = linesOpen ?? (quote ? quote.lines.length <= 5 : true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [guest, setGuest] = useState({ name: "", email: "", phone: "", businessName: "", isIndependent: false, intendedUse: "", termsAccepted: false });
  const firstField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === "details") firstField.current?.focus();
  }, [step]);

  const total = quote?.totalCents ?? null;
  const ready = Boolean(quote) && !quoting && !quoteError;
  const guestReady = Boolean(guest.name.trim() && guest.email.trim() && guest.phone.trim()
    && (guest.isIndependent || guest.businessName.trim()) && guest.intendedUse.trim() && guest.termsAccepted);

  async function pay() {
    if (!item.resourceId || !quote) return;
    if (preview) {
      setError("Checkout is off in this preview.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const origin = window.location.origin;
      const result = await beginFn({
        resourceId: item.resourceId,
        dates,
        duration,
        ...(duration === "hours" && range ? { range } : {}),
        addOnIds,
        successUrl: `${origin}/book/complete`,
        cancelUrl: `${origin}/book?checkout=cancelled`,
        ...(!signedIn ? { guest: { ...guest, name: guest.name.trim(), email: guest.email.trim(), termsVersion: HI_TERMS_VERSION } } : {}),
      });
      if (result.data.kind === "confirmed") {
        window.location.assign(`/book/complete?bookingId=${encodeURIComponent(result.data.bookingIds[0] || "")}`);
        return;
      }
      window.localStorage.setItem(SEATMAP_HOLDS_STORAGE_KEY, JSON.stringify({
        holdIds: result.data.holdIds,
        holdSecret: result.data.holdSecret,
        expiresAt: result.data.expiresAt,
      }));
      // The classic completion page reads this key; keep it pointing at the first day.
      window.localStorage.setItem("hi-coworking-booking-hold", JSON.stringify({
        holdId: result.data.holdIds[0],
        holdSecret: result.data.holdSecret,
        expiresAt: result.data.expiresAt,
      }));
      window.location.assign(result.data.checkoutUrl);
    } catch (caught) {
      setError(errorText(caught, "We couldn't start checkout. You haven't been charged."));
      setBusy(false);
    }
  }

  const primaryLabel = total === null ? "Continue" : total === 0 ? "Book" : `Pay ${usd(total)}`;
  const daysLabel = dates.length === 1 ? (dates[0] === today ? "Today" : "1 day") : `${dates.length} days`;
  const durationLabel = seatMapDurationName(duration, range || undefined);
  const hourlyDay = duration === "hours" ? quote?.price.days[0] : undefined;
  // Add-ons follow the desk caps: up to 4 hours is a half day.
  const addOnIsDay = duration === "day" || (duration === "hours" && range !== null && range.endMinutes - range.startMinutes > 240);

  return (
    <div className="p-5" data-testid="seat-panel-content" data-resource-id={item.resourceId}>
      <div className="flex items-start gap-3">
        <SeatBadge tier={tier} item={item} size={40} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[22px] font-semibold leading-tight text-[#101D4B]">{seatTitle(tier, item)}</h2>
          <p className="mt-0.5 text-sm text-slate-600">{[hint, `${durationLabel} · ${daysLabel}`].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B]">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {step === "seat" ? (
        <>
          {amenities.length ? (
            <ul className="mt-4 grid grid-cols-3 gap-2" aria-label="Included">
              {amenities.map((amenity) => {
                const Icon = AMENITY_ICON_COMPONENTS[amenity.icon];
                return (
                  <li key={amenity.id} className="flex flex-col items-center gap-1.5 rounded-xl bg-[#F5F6F8] px-1 py-2.5 text-center">
                    <Icon className="h-5 w-5 text-[#101D4B]" aria-hidden="true" strokeWidth={1.8} />
                    <span className="text-[12px] leading-tight text-slate-700">{amenity.name}</span>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {addOns.length ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
              {addOns.map((addOn, index) => {
                const on = addOnIds.includes(addOn.id);
                return (
                  <label key={addOn.id} className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 ${index ? "border-t border-slate-100" : ""}`}>
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[#101D4B]"
                      checked={on}
                      onChange={() => onAddOns(on ? addOnIds.filter((id) => id !== addOn.id) : [...addOnIds, addOn.id])}
                    />
                    <span className="flex-1 text-[15px] text-slate-800">{addOn.name}</span>
                    <span className="text-sm text-slate-600">+{usd(addOnIsDay ? addOn.dayCents : addOn.halfDayCents)}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}

      {/* Price: exactly the Stripe Checkout lines */}
      {hourlyDay?.hourlyRateCents && hourlyDay.hours ? (
        <p className="mt-4 text-sm text-slate-700" data-testid="hourly-rate">
          {usd(hourlyDay.hourlyRateCents)} an hour · {hourlyDay.hours} {hourlyDay.hours === 1 ? "hour" : "hours"}
          {hourlyDay.capApplied ? ` · capped at the ${hourlyDay.capApplied === "day" ? "full-day" : "half-day"} price` : ""}
        </p>
      ) : null}
      <div className="mt-4 rounded-xl bg-[#F5F6F8] p-4" aria-live="polite" data-testid="seat-price">
        {quoting && !quote ? (
          <p className="text-sm text-slate-600">Pricing…</p>
        ) : quoteError ? (
          <p role="alert" className="text-sm text-rose-700">{quoteError}</p>
        ) : quote ? (
          <>
            {showLines ? (
              <ul className="space-y-1.5 text-sm" data-testid="price-lines">
                {quote.lines.map((line, index) => (
                  <li key={`${line.date}-${line.component}-${line.refId}-${index}`} className="flex justify-between gap-3">
                    <span className={line.component === "tier" ? "text-slate-700" : "text-slate-600"}>{line.label}</span>
                    <span className="tabular-nums text-slate-800">{usd(line.cents)}</span>
                  </li>
                ))}
                {/* Lines are already net of membership hours and credit (they are the Stripe lines), so savings are a note, not a second deduction. */}
                {quote.membershipSavingsCents > 0 || quote.accountCreditAppliedCents > 0 ? (
                  <li className="pt-1 text-[13px] text-emerald-800" data-testid="price-savings">
                    {[
                      quote.membershipSavingsCents > 0 ? `${quote.membershipName || "Membership"} hours save you ${usd(quote.membershipSavingsCents)}` : "",
                      quote.accountCreditAppliedCents > 0 ? `${usd(quote.accountCreditAppliedCents)} credit applied` : "",
                    ].filter(Boolean).join(" · ")}
                  </li>
                ) : null}
              </ul>
            ) : null}
            <div className={`flex items-baseline justify-between ${showLines ? "mt-3 border-t border-slate-200 pt-3" : ""}`}>
              <button type="button" onClick={() => setLinesOpen(!showLines)} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-[#101D4B]" aria-expanded={showLines}>
                Total
                <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${showLines ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <span className="text-xl font-semibold tabular-nums text-[#101D4B]" data-testid="price-total">{usd(quote.totalCents)}</span>
            </div>
          </>
        ) : null}
      </div>

      {step === "details" && !signedIn ? (
        <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); if (guestReady) void pay(); }} aria-label="Your details">
          <div className="overflow-hidden rounded-xl border border-slate-200 divide-y divide-slate-100">
            <GuestField label="Name" ref={firstField} autoComplete="name" value={guest.name} onChange={(name) => setGuest({ ...guest, name })} />
            <GuestField label="Email" type="email" autoComplete="email" value={guest.email} onChange={(email) => setGuest({ ...guest, email })} />
            <GuestField label="Phone" type="tel" autoComplete="tel" value={guest.phone} onChange={(phone) => setGuest({ ...guest, phone })} />
            {!guest.isIndependent ? (
              <GuestField label="Business" autoComplete="organization" value={guest.businessName} onChange={(businessName) => setGuest({ ...guest, businessName })} />
            ) : null}
            <GuestField label="Working on" maxLength={INTENDED_USE_MAX} placeholder="One line" value={guest.intendedUse} onChange={(intendedUse) => setGuest({ ...guest, intendedUse })} />
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm text-slate-700">
            <input type="checkbox" className="h-5 w-5 accent-[#101D4B]" checked={guest.isIndependent} onChange={(event) => setGuest({ ...guest, isIndependent: event.target.checked })} />
            {INDEPENDENT_LABEL}
          </label>
          <label className="flex min-h-11 items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#101D4B]" checked={guest.termsAccepted} onChange={(event) => setGuest({ ...guest, termsAccepted: event.target.checked })} />
            <span>I agree to the <Link className={HIG_LINK} href={TERMS_PATH}>Terms</Link> and <Link className={HIG_LINK} href={PRIVACY_PATH}>Privacy Policy</Link>.</span>
          </label>
          {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
          <button type="submit" disabled={!guestReady || busy || !ready} className={`${HIG_PRIMARY} w-full`} data-testid="seat-primary">
            {busy ? "Opening checkout…" : primaryLabel}
          </button>
          <p className="text-center text-sm text-slate-600">
            Have an account? <Link className={HIG_LINK} href="/login?next=/book">Log in</Link>
          </p>
        </form>
      ) : (
        <div className="mt-4">
          {error ? <p role="alert" className="mb-3 text-sm text-rose-700">{error}</p> : null}
          <button
            type="button"
            disabled={!ready || busy}
            className={`${HIG_PRIMARY} w-full`}
            data-testid="seat-primary"
            onClick={() => (signedIn ? void pay() : onStep("details"))}
          >
            {busy ? "Opening checkout…" : signedIn ? primaryLabel : "Continue"}
          </button>
          {preview ? (
            <p className="mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-500"><Check className="h-3.5 w-3.5" aria-hidden="true" />Preview: prices shown, checkout off</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

const GuestField = ({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  placeholder,
  maxLength,
  ref,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  ref?: React.Ref<HTMLInputElement>;
}) => (
  <label className="flex min-h-12 items-center gap-3 bg-white px-4">
    <span className={`${HIG_LABEL} w-24 shrink-0`}>{label}</span>
    <input
      ref={ref}
      type={type}
      autoComplete={autoComplete}
      placeholder={placeholder}
      maxLength={maxLength}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
      required
    />
  </label>
);

