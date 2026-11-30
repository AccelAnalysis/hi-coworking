"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { httpsCallable } from "firebase/functions";
import { Check, ChevronDown, X } from "lucide-react";
import {
  SEAT_LOCATION_HINTS,
  currentSeatMapLayout,
  defaultSeatMapSettings,
  type SeatMapElement,
  type SeatMapLayoutDoc,
  type SeatMapSettingsDoc,
  type SeatMapTierLook,
} from "@hi/shared";
import { AppShell } from "@/components/AppShell";
import { functions } from "@/lib/firebase";
import { useAuth } from "@/lib/authContext";
import { loadActiveSeatMap } from "@/lib/seatMapDesignStore";
import { HIG_LABEL, HIG_LINK, HIG_PRIMARY } from "@/components/forms/HigControls";
import { SeatMapCanvas, type SeatState } from "./SeatMapCanvas";
import { AMENITY_ICON_COMPONENTS, TierSwatch } from "./SeatMapSymbols";
import {
  SEAT_MAP_MAX_DAYS,
  normalizeSeatMapPricingConfig,
  priceSeatMapBooking,
  seatMapReceiptLines,
  sumReceiptLines,
  type SeatMapDuration,
  type SeatMapPrice,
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

const availabilityFn = httpsCallable<{ dates: string[]; duration: SeatMapDuration }, AvailabilityResult>(functions, "booking_seatMapAvailability");
const quoteFn = httpsCallable<{ resourceId: string; dates: string[]; duration: SeatMapDuration; addOnIds: string[] }, QuoteResult>(functions, "booking_seatMapQuote");
const beginFn = httpsCallable<Record<string, unknown>, BeginResult>(functions, "booking_seatMapBeginCheckout");

const DURATIONS: Array<{ value: SeatMapDuration; label: string; hint: string }> = [
  { value: "morning", label: "Morning", hint: "8–12" },
  { value: "afternoon", label: "Afternoon", hint: "1–5" },
  { value: "day", label: "Full day", hint: "8–5" },
];

function usd(cents: number) {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
}

function dateKey(d: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return parts;
}

/** Next open weekdays (Mon–Fri), facility time. */
function upcomingDays(count: number): Array<{ key: string; weekday: string; day: string; month: string }> {
  const out: Array<{ key: string; weekday: string; day: string; month: string }> = [];
  const today = dateKey(new Date());
  const [y, m, d] = today.split("-").map(Number);
  for (let offset = 0; out.length < count && offset < 30; offset += 1) {
    const date = new Date(Date.UTC(y, m - 1, d + offset, 12));
    const dow = date.getUTCDay();
    if (dow === 0 || dow === 6) continue;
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

function seatTitle(tier: SeatMapTierLook, item: SeatMapElement) {
  return item.kind === "room" ? tier.name : `${tier.name} seat`;
}

export default function SeatMapBookingV2() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<SeatMapSettingsDoc>(() => defaultSeatMapSettings());
  const [layout, setLayout] = useState<SeatMapLayoutDoc>(() => currentSeatMapLayout());
  const days = useMemo(() => upcomingDays(10), []);
  // Start on the first day a full day can still be booked (after 8 AM, today is too late).
  const [dates, setDates] = useState<string[]>(() => {
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date()));
    const first = days.find((day) => day.key !== dateKey(new Date()) || hour < 8);
    return first ? [first.key] : [];
  });
  const [duration, setDuration] = useState<SeatMapDuration>("day");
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

  useEffect(() => {
    let cancelled = false;
    void loadActiveSeatMap().then((state) => {
      if (cancelled) return;
      setSettings(state.settings);
      setLayout(state.layout);
    });
    return () => { cancelled = true; };
  }, []);

  // Availability for the chosen days. In a PR preview (no backend) every seat shows open.
  useEffect(() => {
    if (!dates.length) {
      setAvailability(null);
      return;
    }
    let cancelled = false;
    setMapError("");
    availabilityFn({ dates, duration })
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
  }, [dates, duration]);

  const stateFor = useCallback((item: SeatMapElement): SeatState => {
    if (item.staffOnly) return "staff";
    if (selected?.id === item.id) return "selected";
    if (!item.resourceId) return "hidden";
    if (item.resourceId === "mode-conference" && duration === "day") return "unavailable";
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
    seats: layout.elements.filter((item) => item.resourceId).map((item) => ({ resourceId: item.resourceId, tierId: item.tierId })),
  }), [layout, settings]);

  // Server quote once a seat is tapped. Preview builds show the same math locally.
  useEffect(() => {
    if (!selected?.resourceId || !dates.length) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    setQuoting(true);
    setQuoteError("");
    const request = { resourceId: selected.resourceId, dates, duration, addOnIds };
    const local = (): QuoteResult => {
      const price = priceSeatMapBooking({ ...request, config: pricingConfig });
      const lines = seatMapReceiptLines(price);
      return { price, lines, membershipName: null, includedHoursApplied: 0, membershipSavingsCents: 0, accountCreditAppliedCents: 0, totalCents: sumReceiptLines(lines) };
    };
    const run = preview ? Promise.resolve(local()) : quoteFn(request).then((result) => result.data);
    run
      .then((data) => { if (!cancelled) setQuote(data); })
      .catch((caught) => {
        if (cancelled) return;
        setQuote(null);
        setQuoteError(errorText(caught, "We couldn't price this seat. Try again."));
      })
      .finally(() => { if (!cancelled) setQuoting(false); });
    return () => { cancelled = true; };
  }, [selected, dates, duration, addOnIds, preview, pricingConfig]);

  function toggleDay(key: string) {
    setStep("seat");
    setDates((current) => {
      if (current.includes(key)) return current.filter((item) => item !== key);
      if (current.length >= SEAT_MAP_MAX_DAYS) return current;
      return [...current, key].sort();
    });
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

  const tiersOnMap = settings.tiers.filter((tier) =>
    layout.elements.some((item) => item.tierId === tier.id && item.resourceId && !item.staffOnly));

  const panel = selected ? (
    <SeatPanel
      key={selected.id}
      item={selected}
      settings={settings}
      dates={dates}
      duration={duration}
      addOns={activeAddOns}
      addOnIds={addOnIds}
      onAddOns={setAddOnIds}
      quote={quote}
      quoting={quoting}
      quoteError={quoteError}
      preview={preview}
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
      <div className="bg-[#F5F6F8]">
        <div className="mx-auto max-w-[1360px] px-4 pb-32 pt-8 sm:px-6 lg:pb-12">
          <h1 className="font-display text-[34px] font-semibold leading-tight text-[#101D4B] sm:text-[40px]">Pick your seat</h1>

          {/* 1. When */}
          <section aria-labelledby="when-label" className="mt-5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
            <h2 id="when-label" className="sr-only">Days and time</h2>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Days. Choose one or more.">
              {days.map((day) => {
                const on = dates.includes(day.key);
                return (
                  <button
                    key={day.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day.key)}
                    className={`flex min-h-[60px] min-w-[56px] shrink-0 flex-col items-center justify-center rounded-xl border text-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B] focus-visible:ring-offset-2 active:scale-[0.97] ${
                      on ? "border-[#101D4B] bg-[#101D4B] text-white" : "border-slate-200 bg-white text-slate-800 hover:border-slate-400"
                    }`}
                  >
                    <span className={`text-[11px] font-semibold uppercase tracking-wide ${on ? "text-white/75" : "text-slate-500"}`}>{day.weekday}</span>
                    <span className="text-lg font-semibold leading-none">{day.day}</span>
                    <span className="sr-only">{day.month}</span>
                  </button>
                );
              })}
            </div>
            <div role="radiogroup" aria-label="Time" className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {DURATIONS.map((option) => {
                const on = duration === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => { setDuration(option.value); setStep("seat"); }}
                    className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-2 text-[15px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#101D4B] ${
                      on ? "bg-white font-semibold text-[#101D4B] shadow-sm" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>{option.label}</span>
                    <span className={`text-xs ${on ? "text-slate-500" : "text-slate-500"}`}>{option.hint}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
            {/* 2. Map */}
            <section aria-label="Seat map" className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
              <div className="overflow-x-auto">
                <div className="min-w-[820px] p-3 lg:min-w-0">
                  <SeatMapCanvas
                    layout={layout}
                    tiers={settings.tiers}
                    mode="book"
                    stateFor={stateFor}
                    onSelect={choose}
                    labelFor={(item, state) => {
                      const tier = tierOf(settings, item);
                      const hint = item.resourceId ? SEAT_LOCATION_HINTS[item.resourceId] : undefined;
                      const status = state === "unavailable" ? "taken" : state === "selected" ? "selected" : "open";
                      return [seatTitle(tier, item), hint, status].filter(Boolean).join(", ");
                    }}
                    title="Floor plan. Tap a seat."
                  />
                </div>
              </div>
              <p className="border-t border-slate-100 px-4 pt-2 text-xs text-slate-500 lg:hidden" aria-hidden="true">Swipe the map to see the whole space →</p>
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
  const hint = item.resourceId ? SEAT_LOCATION_HINTS[item.resourceId] : undefined;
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
  const daysLabel = dates.length === 1 ? "1 day" : `${dates.length} days`;
  const durationLabel = DURATIONS.find((option) => option.value === duration)?.label || "";

  return (
    <div className="p-5" data-testid="seat-panel-content" data-resource-id={item.resourceId}>
      <div className="flex items-start gap-3">
        <TierSwatch tier={tier} size={36} />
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
                    <span className="text-sm text-slate-600">+{usd(duration === "day" ? addOn.dayCents : addOn.halfDayCents)}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}

      {/* Price: exactly the Stripe Checkout lines */}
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

