"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signInWithCustomToken } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { CheckCircle2, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { auth, functions } from "@/lib/firebase";

const finalizeCheckout = httpsCallable<
  { holdId: string; holdSecret?: string },
  {
    success: boolean;
    bookingId: string;
    alreadyFinalized?: boolean;
    customToken?: string;
  }
>(functions, "booking_finalizeCheckout");

const finalizeAdminMemberCheckout = httpsCallable<
  { holdId: string; holdSecret: string },
  { success: boolean; bookingId: string; alreadyFinalized?: boolean }
>(functions, "admin_bookingForMemberFinalize");

type State =
  | { kind: "loading" }
  | { kind: "success"; bookingId: string; accountReady: boolean }
  | { kind: "error"; message: string };

/** SayHi, with the one-time "You're booked" welcome and next steps. */
const SAYHI_AFTER_BOOKING = "/my-hi?booked=1#bookings";

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function BookingCompletePage() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const alreadyConfirmed = params.get("bookingId");
    if (alreadyConfirmed) {
      setState({
        kind: "success",
        bookingId: alreadyConfirmed,
        accountReady: Boolean(auth.currentUser),
      });
      return;
    }

    const adminHoldId = params.get("adminHoldId");
    const adminHoldSecret = params.get("adminHoldSecret");
    if (adminHoldId && adminHoldSecret) {
      let cancelled = false;
      async function finalizeAdminBooking() {
        let lastError: unknown;
        for (let attempt = 0; attempt < 6; attempt += 1) {
          try {
            const result = await finalizeAdminMemberCheckout({
              holdId: adminHoldId!,
              holdSecret: adminHoldSecret!,
            });
            if (cancelled) return;
            setState({
              kind: "success",
              bookingId: result.data.bookingId,
              accountReady: Boolean(auth.currentUser),
            });
            return;
          } catch (error) {
            lastError = error;
            if (cancelled) return;
            if (attempt < 5) await sleep(1_500);
          }
        }
        console.error(lastError);
        if (!cancelled) {
          setState({
            kind: "error",
            message:
              "Payment returned, but the member booking is still reconciling. Do not pay again. Hi Coworking can verify the payment and booking hold.",
          });
        }
      }
      void finalizeAdminBooking();
      return () => { cancelled = true; };
    }

    let stored: {
      holdId?: string;
      holdSecret?: string;
      expiresAt?: number;
    } | null = null;
    try {
      const raw = window.localStorage.getItem(
        "hi-coworking-booking-hold",
      );
      stored = raw ? JSON.parse(raw) : null;
    } catch {
      stored = null;
    }

    if (!stored?.holdId || !stored.holdSecret) {
      setState({
        kind: "error",
        message:
          "We could not find the booking hold for this checkout. If you were charged, contact Hi Coworking so the payment can be reconciled before you try again.",
      });
      return;
    }

    // Seat-map bookings (CI-23) hold one booking per day under one payment.
    let groupHoldIds: string[] = [];
    try {
      const rawGroup = window.localStorage.getItem("hi-coworking-seatmap-holds");
      const group = rawGroup ? JSON.parse(rawGroup) as { holdIds?: unknown; holdSecret?: unknown } : null;
      if (group && Array.isArray(group.holdIds) && group.holdSecret === stored.holdSecret && group.holdIds[0] === stored.holdId) {
        groupHoldIds = group.holdIds.filter((id): id is string => typeof id === "string").slice(1);
      }
    } catch {
      groupHoldIds = [];
    }

    let cancelled = false;
    async function finalize() {
      let lastError: unknown;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const result = await finalizeCheckout({
            holdId: stored!.holdId!,
            holdSecret: stored!.holdSecret,
          });
          // Remaining days of a multi-day seat-map booking share the payment.
          for (const holdId of groupHoldIds) {
            await finalizeCheckout({ holdId, holdSecret: stored!.holdSecret });
          }
          if (cancelled) return;

          let accountReady = Boolean(auth.currentUser);
          if (result.data.customToken) {
            try {
              await signInWithCustomToken(
                auth,
                result.data.customToken,
              );
              accountReady = true;
            } catch (signInError) {
              console.error(
                "Booking confirmed but automatic account sign-in failed",
                signInError,
              );
            }
          }

          window.localStorage.removeItem(
            "hi-coworking-booking-hold",
          );
          window.localStorage.removeItem("hi-coworking-seatmap-holds");
          if (accountReady) {
            // Every customer lands on SayHi right after paying (step 7).
            window.location.replace(SAYHI_AFTER_BOOKING);
            return;
          }
          setState({
            kind: "success",
            bookingId: result.data.bookingId,
            accountReady,
          });
          return;
        } catch (error) {
          lastError = error;
          if (cancelled) return;
          if (attempt < 5) await sleep(1_500);
        }
      }

      console.error(lastError);
      if (cancelled) return;
      setState({
        kind: "error",
        message:
          "Payment returned, but confirmation is still pending. Refresh once. If it remains pending, contact Hi Coworking before making another payment.",
      });
    }

    void finalize();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AppShell>
      <main className="mx-auto flex min-h-[65vh] w-full max-w-2xl items-center px-4 py-12 sm:px-6">
        {state.kind === "loading" ? (
          <div className="w-full text-center">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-slate-500" />
            <h1 className="mt-5 text-2xl font-semibold text-slate-950">
              Confirming your booking…
            </h1>
            <p className="mt-2 text-slate-600">
              This takes a few seconds.
            </p>
          </div>
        ) : state.kind === "success" ? (
          <div className="w-full text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <p className="mt-5 text-sm font-medium text-slate-500">
              You’re booked
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
              Your space is confirmed.
            </h1>
            <p className="mx-auto mt-3 max-w-lg text-slate-600">
              Your access code and booking details are on your SayHi page.
            </p>
            {!state.accountReady && (
              <p className="mx-auto mt-4 max-w-lg rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
                Your booking is confirmed. Sign in to see your access code and
                manage your booking. There&apos;s no need to pay again.
              </p>
            )}
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href={SAYHI_AFTER_BOOKING}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#101D4B] px-6 py-3 font-medium text-white hover:bg-[#3A4675]"
              >
                Go to SayHi
              </Link>
              <Link
                href="/spaces"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-slate-300 px-6 py-3 font-medium text-slate-800 hover:bg-slate-50"
              >
                Return to Spaces
              </Link>
            </div>
            <p className="mt-6 text-xs text-slate-400">
              Booking reference: {state.bookingId}
            </p>
          </div>
        ) : (
          <div className="w-full rounded-2xl bg-amber-50 p-6 text-center">
            <h1 className="text-2xl font-semibold text-amber-950">
              We need to verify this checkout.
            </h1>
            <p className="mt-3 leading-7 text-amber-900">
              {state.message}
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/contact"
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-slate-950 px-6 py-3 font-medium text-white"
              >
                Contact Hi Coworking
              </Link>
              <Link
                href="/spaces"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-amber-300 px-6 py-3 font-medium text-amber-950"
              >
                Return to Spaces
              </Link>
            </div>
          </div>
        )}
      </main>
    </AppShell>
  );
}
