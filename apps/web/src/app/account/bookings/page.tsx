"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { httpsCallable } from "firebase/functions";
import { doc, getDoc } from "firebase/firestore";
import {
  ArrowRight,
  ChevronRight,
  Calendar,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  ReceiptText,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MY_HI_BOOKINGS_ID } from "@/lib/myHiNav";
import { BillingPortalButton } from "@/components/BillingPortalButton";
import { MembershipRefundNotice, type LastRefund } from "@/components/MembershipRefundNotice";
import { BookingManagementCard } from "@/components/BookingManagementCard";
import { FrontDeskCard } from "@/components/kiosk/FrontDeskCard";
import { MembershipWelcomeBanner } from "@/components/MembershipWelcomeBanner";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/lib/authContext";
import { db, functions } from "@/lib/firebase";
import { getUserBookingsFromFirestore } from "@/lib/firestore";
import {
  compMembershipEnded,
  compMembershipLabel,
  isCompMembership,
  membershipEndsLabel,
  membershipSummary,
  showBillingPortal,
  welcomeBannerCopy,
} from "@/lib/membershipCopy";
import { MEMBERSHIP_TIERS, type Booking } from "@hi/shared";
import { AccessCodeBlock } from "@/components/sayhi/AccessCodeBlock";
import { AccessCodeStack } from "@/components/sayhi/AccessCodeStack";
import type { AccessGrantSummary } from "@/lib/accessCodeView";
import { SAYHI_FLOW, SAYHI_PREVIEW_DEMO, VIRTUAL_ADDRESS } from "@/lib/sayhiFlags";
import { BillingAddressCard } from "@/components/sayhi/BillingAddressCard";
import { ApAccessCard } from "@/components/sayhi/ApAccessCard";
import { readBillingAddress, type BillingAddress } from "@/lib/billingAddressView";
import { demoData, demoKind, isEmailPreview, type DemoKind } from "@/lib/sayhiDemo";
import dynamic from "next/dynamic";
import { isBusinessProfileComplete } from "../../../../../functions/src/providers/businessProfile";

// Private preview only. The check reads process.env directly so the bundler
// drops the import (and the draft email copy) from production builds.
const SayHiEmailPreviews =
  process.env.NEXT_PUBLIC_SAYHI_PREVIEW_DEMO === "true"
    ? dynamic(() => import("@/components/sayhi/SayHiEmailPreviews"), { ssr: false })
    : () => null;

const FACILITY_TIME_ZONE = "America/New_York";

const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101D4B]";

/** Hi Navy primary button (white text, 44pt minimum target). */
const PRIMARY_BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#101D4B] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#3A4675]";

/** The query string, read without a hydration mismatch in the static export. */
function useLocationSearch() {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("popstate", onChange);
      return () => window.removeEventListener("popstate", onChange);
    },
    () => window.location.search,
    () => "",
  );
}

type ManagedBooking = Omit<Booking, "paymentMethod"> & {
  totalCents?: number;
  subtotalCents?: number;
  accountCreditAppliedCents?: number;
  includedHoursApplied?: number;
  paymentId?: string;
  paymentMethod?: string;
};


const getAccessGrants = httpsCallable<
  Record<string, never>,
  { grants: AccessGrantSummary[] }
>(functions, "access_getMyGrants");

function dateLabel(timestamp: number, long = false) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: FACILITY_TIME_ZONE,
    ...(long
      ? { weekday: "long", month: "long", day: "numeric" }
      : { month: "short", day: "numeric", year: "numeric" }),
  }).format(new Date(timestamp));
}

function timeLabel(timestamp: number) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: FACILITY_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function money(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export default function AccountBookingsPage() {
  const search = useLocationSearch();
  // Private preview only: sample data without signing in. The flag is never
  // set for production builds, so this branch is compiled out there.
  if (SAYHI_PREVIEW_DEMO && isEmailPreview(search)) return <SayHiEmailPreviews />;
  const demo = SAYHI_PREVIEW_DEMO ? demoKind(search) : null;
  if (demo) return <AccountBookingsContent demo={demo} />;
  return (
    <RequireAuth>
      <AccountBookingsContent />
    </RequireAuth>
  );
}

function AccountBookingsContent({ demo = null }: { demo?: DemoKind | null }) {
  const auth = useAuth();
  const search = useLocationSearch();
  const [demoNow] = useState(() => (demo ? Date.now() : 0));
  const sample = demo ? demoData(demo, demoNow) : null;
  const user = sample ? null : auth.user;
  const userDoc = (sample ? sample.userDoc : auth.userDoc) as typeof auth.userDoc;
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [loadedBookings, setBookings] = useState<ManagedBooking[]>([]);
  const [loadedGrants, setAccessGrants] = useState<AccessGrantSummary[]>([]);
  const [bookingsLoading, setLoading] = useState(true);
  const [grantsLoading, setAccessLoading] = useState(true);
  const bookings = sample ? (sample.bookings as unknown as ManagedBooking[]) : loadedBookings;
  const accessGrants = sample ? sample.grants : loadedGrants;
  const loading = sample ? false : bookingsLoading;
  const accessLoading = sample ? false : grantsLoading;
  const [now, setNow] = useState(0);
  const [loadedBillingAddress, setBillingAddress] = useState<BillingAddress | null>(null);
  const billingAddress = sample ? sample.billingAddress : loadedBillingAddress;
  // Renter screening: existing members are asked (never forced) to finish
  // the business profile on /preferences. Sign-in is never blocked.
  const [businessProfileMissing, setBusinessProfileMissing] = useState(false);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);

  // SayHi billing-address readback: the server copies it from Stripe
  // Checkout into the member's own accountDetails doc.
  useEffect(() => {
    if (!SAYHI_FLOW || !user) return;
    let active = true;
    getDoc(doc(db, "accountDetails", user.uid))
      .then((snap) => {
        if (!active) return;
        setBillingAddress(readBillingAddress(snap.data()?.billingAddress));
        setBusinessProfileMissing(!isBusinessProfileComplete(snap.data()));
      })
      .catch(() => {
        if (active) setBillingAddress(null);
      });
    return () => {
      active = false;
    };
  }, [user]);


  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("upgrade") === "cancelled") {
      setUpgradeNotice("The full-day upgrade checkout was cancelled. Your original booking is unchanged.");
      return;
    }
    const upgradeId = params.get("upgradeId");
    if (!upgradeId || params.get("upgrade") !== "success") return;
    let storedSecret: string | undefined;
    try {
      const stored = window.sessionStorage.getItem("hi-coworking-booking-upgrade");
      if (stored) {
        const parsed = JSON.parse(stored) as { upgradeId?: string; upgradeSecret?: string };
        if (parsed.upgradeId === upgradeId) storedSecret = parsed.upgradeSecret;
      }
    } catch {
      storedSecret = undefined;
    }
    const finalize = httpsCallable<{ upgradeId: string; upgradeSecret?: string }, { success: boolean }>(
      functions,
      "booking_finalizeUpgrade",
    );
    void finalize({ upgradeId, upgradeSecret: storedSecret })
      .then(() => {
        window.sessionStorage.removeItem("hi-coworking-booking-upgrade");
        setUpgradeNotice("Your booking is now a full day, 8:00 AM–5:00 PM.");
        if (user) {
          getUserBookingsFromFirestore(user.uid)
            .then((records) => setBookings(records as ManagedBooking[]))
            .catch(() => undefined);
        }
      })
      .catch((error) => {
        console.error(error);
        setUpgradeNotice("Payment was received, but the full-day update is still settling. Refresh this page in a moment.");
      });
  }, [search, user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    getUserBookingsFromFirestore(user.uid)
      .then((records) => {
        if (active) setBookings(records as ManagedBooking[]);
      })
      .catch((error) => {
        console.error("Failed to load bookings", error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setAccessLoading(true);
    getAccessGrants({})
      .then((result) => {
        if (active) setAccessGrants(result.data.grants);
      })
      .catch((error) => {
        console.error("Failed to load access grants", error);
      })
      .finally(() => {
        if (active) setAccessLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const upcomingBookings = useMemo(
    () => bookings
      .filter((booking) => booking.status === "CONFIRMED" && booking.end > now)
      .sort((a, b) => a.start - b.start),
    [bookings, now],
  );
  const recentBookings = useMemo(
    () => bookings
      .filter((booking) => booking.status !== "CONFIRMED" || booking.end <= now)
      .sort((a, b) => b.start - a.start)
      .slice(0, 8),
    [bookings, now],
  );
  const accessByBooking = useMemo(
    () => new Map(
      accessGrants.map((grant) => [grant.bookingId, grant]),
    ),
    [accessGrants],
  );

  const userWithCredit = userDoc as (typeof userDoc & {
    accountCreditCents?: number;
  });
  const membershipTier = MEMBERSHIP_TIERS.find(
    (tier) => tier.id === userDoc?.plan,
  );
  const membershipFields = userDoc as (typeof userDoc & {
    membershipSource?: unknown;
    compEndsAt?: unknown;
  }) | null | undefined;
  const compMembership = isCompMembership(membershipFields);
  const membershipActive = (
    (
      userDoc?.membershipStatus === "active"
      || userDoc?.membershipStatus === "trial"
    )
    // An admin-granted complimentary membership ends on its end date.
    && !compMembershipEnded(membershipFields, now)
  );
  // Past-due members still have a Stripe subscription and need the portal
  // to fix their payment method. Complimentary members have no Stripe
  // billing, so the portal button is hidden for them.
  const hasBillingAccount = membershipActive
    ? showBillingPortal(membershipFields)
    : !compMembership && userDoc?.membershipStatus === "pastDue";
  const membershipEnds = membershipActive
    ? compMembership
      ? compMembershipLabel(membershipFields as { compEndsAt?: unknown })
      : membershipEndsLabel(userDoc as { cancelAtPeriodEnd?: unknown; cancelAt?: unknown })
    : null;
  // Invoice failures flag pastDue on an active membership (access continues
  // while Stripe retries), so prompt the member to fix their card.
  const paymentRetrying = membershipActive
    && !compMembership
    && (userDoc as { pastDue?: unknown } | null | undefined)?.pastDue === true;
  const accountCreditCents = Math.max(
    0,
    Number(userWithCredit?.accountCreditCents || 0),
  );

  const returnParams = useMemo(() => new URLSearchParams(search), [search]);
  const showWelcome = returnParams.get("payment") === "success" && !welcomeDismissed;
  // Guest pass and conference room customers land here right after paying.
  const justBooked = returnParams.get("booked") === "1" && !welcomeDismissed;
  const firstName = (sample?.displayName ?? auth.user?.displayName ?? "").split(" ")[0];
  const welcomeCopy = welcomeBannerCopy({
    membershipActive,
    activeTier: membershipTier,
    returnedTier: MEMBERSHIP_TIERS.find((tier) => tier.id === returnParams.get("plan")),
  });
  const dismissWelcome = useCallback(() => {
    setWelcomeDismissed(true);
    // Drop the Checkout return parameters so a refresh doesn't show it again.
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-slate-600">
              SayHi
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-[#101D4B]">
              {firstName ? `Hi, ${firstName}` : "Your space at Hi Coworking"}
            </h1>
            <p className="mt-2 max-w-2xl text-slate-600">
              Your bookings, the access code for each one, and your plan, all
              in one place.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={`#${MY_HI_BOOKINGS_ID}`}
              className={`inline-flex min-h-11 items-center justify-center rounded-full px-5 py-3 text-sm font-semibold text-slate-900 ring-1 ring-slate-300 transition hover:bg-slate-100 ${FOCUS_RING}`}
            >
              Your bookings
            </a>
            <Link
              href="/book"
              className={`${PRIMARY_BUTTON} ${FOCUS_RING}`}
            >
              Book again
            </Link>
          </div>
        </div>

        {businessProfileMissing && !sample ? (
          <Link
            href="/preferences#business"
            data-testid="business-profile-prompt"
            className={`mb-8 flex min-h-11 items-center gap-4 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 transition-colors hover:bg-slate-50 ${FOCUS_RING}`}
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-[#101D4B]">Finish your business profile</span>
              <span className="mt-0.5 block text-sm text-slate-600">Add your business details before your next visit.</span>
            </span>
            <ChevronRight className="ml-auto h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
          </Link>
        ) : null}

        {upgradeNotice ? (
          <div className="mb-6 rounded-2xl bg-[#EEF0F6] px-4 py-3 text-sm text-[#101D4B]" role="status" data-testid="upgrade-notice">
            {upgradeNotice}
          </div>
        ) : null}

        {showWelcome && (
          <MembershipWelcomeBanner copy={welcomeCopy} onDismiss={dismissWelcome} />
        )}

        {justBooked && !showWelcome && (
          <section
            aria-labelledby="sayhi-booked-title"
            className="mb-8 rounded-2xl bg-[#EEF0F6] p-5 ring-1 ring-[#C5CADB] sm:p-6"
          >
            <div role="status" aria-live="polite">
              <h2 id="sayhi-booked-title" className="font-display text-xl font-semibold text-[#101D4B]">
                You&apos;re booked. Welcome to Hi Coworking.
              </h2>
              <p className="mt-1 text-sm leading-6 text-[#3A4675]">
                Here&apos;s what happens next.
              </p>
            </div>
            <ol className="mt-4 grid gap-3 text-sm leading-6 text-[#101D4B] sm:grid-cols-3">
              <li className="rounded-xl bg-white p-4 ring-1 ring-[#C5CADB]"><span className="font-semibold">1. Your code.</span> Your access code for each booking is on this page.</li>
              <li className="rounded-xl bg-white p-4 ring-1 ring-[#C5CADB]"><span className="font-semibold">2. Let yourself in.</span> Enter the code on the door keypad. That checks you in.</li>
              <li className="rounded-xl bg-white p-4 ring-1 ring-[#C5CADB]"><span className="font-semibold">3. Check out.</span> Use the front-desk iPad when you leave.</li>
            </ol>
            <button
              type="button"
              onClick={dismissWelcome}
              className={`mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-[#101D4B] underline underline-offset-4 ${FOCUS_RING}`}
            >
              Got it
            </button>
          </section>
        )}

        <AccessCodeStack
          bookings={upcomingBookings}
          accessByBooking={accessByBooking}
          loading={accessLoading}
          now={now}
        />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <section
            id={MY_HI_BOOKINGS_ID}
            aria-labelledby="my-hi-bookings-heading"
            className="scroll-mt-24 space-y-5"
          >
            <h2
              id="my-hi-bookings-heading"
              className="flex items-center gap-2 text-sm font-semibold text-slate-900"
            >
              <Calendar aria-hidden="true" className="h-4 w-4" />
              Your upcoming bookings
            </h2>

            {loading ? (
              <div className="flex min-h-40 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
                <Loader2 aria-hidden="true" className="h-6 w-6 text-slate-400 motion-safe:animate-spin" />
                <span className="sr-only">Loading your bookings…</span>
              </div>
            ) : upcomingBookings.length ? (
              upcomingBookings.map((booking, index) => {
                const access = accessByBooking.get(booking.id);
                return (
                  <article
                    key={booking.id}
                    className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      {index === 0 ? "Next booking" : "Upcoming"}
                    </p>
                    <h2 className="mt-2 text-xl font-bold text-slate-900">
                      {booking.resourceName}
                    </h2>
                    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-slate-400" />
                        {dateLabel(booking.start, true)}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <Clock className="h-4 w-4 text-slate-400" />
                        {timeLabel(booking.start)}–{timeLabel(booking.end)}
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-slate-400" />
                        Carrollton, VA
                      </span>
                    </div>

                    <AccessCodeBlock access={access} loading={accessLoading} now={now} />

                    <BookingManagementCard
                      bookingId={booking.id}
                      resourceId={booking.resourceId}
                      resourceName={booking.resourceName}
                      start={booking.start}
                      end={booking.end}
                      amountChargedCents={
                        booking.totalCents
                        ?? Math.round(Number(booking.totalPrice || 0) * 100)
                      }
                      subtotalCents={
                        booking.subtotalCents
                        ?? booking.totalCents
                        ?? Math.round(Number(booking.totalPrice || 0) * 100)
                      }
                      accountCreditAppliedCents={
                        booking.accountCreditAppliedCents || 0
                      }
                      paymentMethod={booking.paymentMethod || "STRIPE"}
                    />
                  </article>
                );
              })
            ) : (
              <div className="rounded-2xl bg-white py-12 text-center shadow-sm ring-1 ring-slate-200">
                <p className="font-medium text-slate-900">
                  No visits booked yet.
                </p>
                <p className="mx-auto mt-1 max-w-md px-4 text-sm text-slate-600">
                  Pick a date to see the open hours for a coworking desk or the
                  meeting room, with live availability.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    href="/book"
                    className={`${PRIMARY_BUTTON} ${FOCUS_RING}`}
                  >
                    Book a desk
                  </Link>
                </div>
                <div className="mx-auto mt-6 max-w-sm rounded-xl bg-[#EEF0F6] p-4 text-left">
                  <Link
                    href="/book"
                    className={`inline-flex min-h-11 items-center gap-2 font-semibold text-[#101D4B] underline underline-offset-4 ${FOCUS_RING}`}
                  >
                    Try a guest pass
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  <p className="text-sm text-[#3A4675]">
                    Book an hour at a desk and work here today.
                  </p>
                </div>
              </div>
            )}

            {recentBookings.length > 0 && (
              <div className="pt-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ReceiptText className="h-4 w-4" />
                  Recent booking history
                </div>
                <div className="mt-3 divide-y divide-slate-200 rounded-2xl bg-white px-5 shadow-sm ring-1 ring-slate-200">
                  {recentBookings.map((booking) => (
                    <div
                      key={booking.id}
                      className="flex flex-col justify-between gap-2 py-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {booking.resourceName}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          {dateLabel(booking.start)} · {timeLabel(booking.start)}–
                          {timeLabel(booking.end)}
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-sm font-medium text-slate-800">
                          {money(
                            booking.totalCents
                            ?? Math.round(Number(booking.totalPrice || 0) * 100),
                          )}
                        </p>
                        <p className="text-xs capitalize text-slate-500">
                          {booking.status.toLowerCase()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <aside className="space-y-6">
            <div className="rounded-2xl bg-[#101D4B] p-6 text-white shadow-sm">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#C5CADB]">
                <CreditCard className="h-4 w-4" />
                Membership
              </div>
              <p className="mt-4 text-xl font-bold">
                {membershipActive
                  ? membershipTier?.name ?? "Active membership"
                  : userDoc?.membershipStatus === "pastDue"
                    ? "Payment needed"
                    : "No active membership"}
              </p>
              {membershipEnds ? (
                <p className="mt-1 text-sm font-semibold text-amber-200">
                  {membershipEnds}
                </p>
              ) : null}
              {SAYHI_FLOW && membershipEnds && !compMembership ? (
                <p className="mt-1 text-sm leading-6 text-slate-200" data-testid="sayhi-membership-end-note">
                  Bookings after that date will be cancelled automatically,
                  along with their access codes.
                </p>
              ) : null}
              {paymentRetrying ? (
                <p className="mt-1 text-sm font-semibold text-amber-200">
                  Your last payment didn&apos;t go through. Update your payment
                  method to keep your membership.
                </p>
              ) : null}
              {membershipActive && membershipTier ? (
                <p className="mt-2 text-sm leading-6 text-slate-200">
                  {membershipSummary(membershipTier)}
                </p>
              ) : userDoc?.membershipStatus === "pastDue" ? (
                <p className="mt-2 text-sm leading-6 text-slate-200">
                  Your last membership payment didn&apos;t go through. Update
                  your payment method to keep your membership.
                </p>
              ) : (
                <p className="mt-2 text-sm leading-6 text-slate-200">
                  Book as a guest anytime, or choose a membership that fits how
                  often you work here.
                </p>
              )}
              <MembershipRefundNotice
                refund={(userDoc as { lastRefund?: LastRefund } | null | undefined)?.lastRefund}
                now={now}
              />
              {hasBillingAccount ? <BillingPortalButton /> : null}
              <Link
                href="/pricing"
                className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-white underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Compare plans
              </Link>
            </div>

            {!membershipActive ? (
              <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#C5CADB]" data-testid="sayhi-upgrade">
                <h2 className="flex items-center gap-2 font-semibold text-[#101D4B]">
                  <Sparkles aria-hidden="true" className="h-4 w-4" />
                  Working here often?
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Member and Plus plans include desk hours every month and a lower
                  rate for extra time.
                  {VIRTUAL_ADDRESS ? " You can also add a virtual business address." : ""}
                </p>
                <Link href="/pricing" className={`mt-3 ${PRIMARY_BUTTON} ${FOCUS_RING}`}>
                  See membership plans
                </Link>
              </div>
            ) : null}

            <ApAccessCard
              apAccess={(userDoc as { apAccess?: unknown } | null | undefined)?.apAccess}
              membershipActive={membershipActive && !compMembership}
            />

            {SAYHI_FLOW ? (
              <BillingAddressCard address={billingAddress} canManageBilling={hasBillingAccount} />
            ) : null}

            <FrontDeskCard demoSummary={sample?.kioskSummary ?? null} />

            <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <h2 className="font-semibold text-slate-900">
                Need help?
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                We&apos;re here for anything about access, payments, bookings,
                or your membership.
              </p>
              <Link
                href="/contact"
                className={`mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-slate-900 underline underline-offset-4 ${FOCUS_RING}`}
              >
                Contact us
              </Link>
            </div>

            <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-sm font-medium text-slate-600">
                Account credit
              </h2>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {money(accountCreditCents)}
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Credit from a cancelled booking is applied automatically to
                your next booking.
                {membershipActive && membershipTier && membershipTier.includedHoursPerMonth > 0
                  ? " Eligible cancellations also restore included hours automatically."
                  : ""}
              </p>
            </div>
          </aside>
        </div>
      </main>
    </AppShell>
  );
}
