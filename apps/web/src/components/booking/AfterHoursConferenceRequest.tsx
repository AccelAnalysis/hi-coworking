"use client";

import { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { Loader2 } from "lucide-react";
import { formatUsdCents, type ConferenceWindow } from "@hi/shared";
import { functions } from "@/lib/firebase";
import { callableErrorMessage } from "@/lib/callableError";

export type AfterHoursSlot = {
  id: string;
  kind: string;
  label: string;
  timeLabel: string;
  start: string;
  end: string;
  available: boolean;
};

type SlotList = { date: string; offered?: boolean; priceCents: number; capacity: number; slots: AfterHoursSlot[] };

const listSlots = httpsCallable<{ date: string }, SlotList>(functions, "booking_listAfterHoursConferenceSlots");
const requestSlot = httpsCallable<
  { date: string; start: string; end: string; name: string; email: string; phone?: string; notes?: string },
  { success: boolean; id: string; status: string; priceCents: number }
>(functions, "booking_requestAfterHoursConference");

/**
 * Evening and Saturday windows for a date, with the server's price and live
 * availability (booking_listAfterHoursConferenceSlots).
 */
export function useAfterHoursConferenceSlots(date: string, enabled: boolean) {
  const [state, setState] = useState<{ date: string; priceCents: number | null; slots: AfterHoursSlot[]; error: string | null; loading: boolean }>({
    date: "",
    priceCents: null,
    slots: [],
    error: null,
    loading: false,
  });

  useEffect(() => {
    if (!enabled || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let cancelled = false;
    setState({ date, priceCents: null, slots: [], error: null, loading: true });
    void listSlots({ date })
      .then((result) => {
        if (!cancelled) {
          setState({ date, priceCents: result.data.priceCents, slots: result.data.slots, error: null, loading: false });
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setState({ date, priceCents: null, slots: [], error: callableErrorMessage(caught, "We could not load evening and weekend times."), loading: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [date, enabled]);

  return state;
}

/** Request form for one evening or weekend meeting window chosen in the time-range picker. */
export function AfterHoursConferenceRequest({
  date,
  window: meetingWindow,
  dateLabel,
  priceCents,
}: {
  date: string;
  window: ConferenceWindow;
  dateLabel: string;
  priceCents: number | null;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    setDone(false);
    setError(null);
  }, [date, meetingWindow.start, meetingWindow.end]);

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      await requestSlot({
        date,
        start: meetingWindow.start,
        end: meetingWindow.end,
        name,
        email,
        phone,
        notes,
      });
      setDone(true);
    } catch (caught) {
      setError(callableErrorMessage(caught, "We could not send that request. Please try another time."));
    } finally {
      setSubmitting(false);
    }
  }

  const field = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base text-slate-950";

  return (
    <div id="after-hours" className="mt-6 rounded-2xl border border-[#C5CADB] bg-white p-5 sm:p-6" data-testid="after-hours-conference-request">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#101D4B]">Meeting room</h3>
          <p className="mt-0.5 text-sm text-slate-600">{dateLabel} · {meetingWindow.timeLabel}</p>
        </div>
        {priceCents != null ? (
          <p className="font-display text-lg font-semibold tabular-nums text-[#101D4B]" data-testid="after-hours-price">
            {formatUsdCents(priceCents)}
          </p>
        ) : null}
      </div>

      {done ? (
        <p className="mt-4 rounded-xl bg-[#EEF0F6] px-4 py-3 text-sm text-[#101D4B]" role="status">
          Request sent. We&apos;ll email {email.trim() || "you"} to confirm {dateLabel}, {meetingWindow.timeLabel}.
        </p>
      ) : (
        <>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Send your details and we&apos;ll email you to confirm. You won&apos;t be charged now.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-[#101D4B]">
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className={field} />
            </label>
            <label className="text-sm font-medium text-[#101D4B]">
              Email
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" className={field} />
            </label>
            <label className="text-sm font-medium text-[#101D4B] sm:col-span-2">
              Phone <span className="font-normal text-slate-500">(optional)</span>
              <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" className={field} />
            </label>
            <label className="text-sm font-medium text-[#101D4B] sm:col-span-2">
              What&apos;s the meeting for? <span className="font-normal text-slate-500">(optional)</span>
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} className={field} />
            </label>
          </div>

          {error ? <p className="mt-3 text-sm text-rose-800" role="alert">{error}</p> : null}

          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting || name.trim().length < 2 || !email.includes("@")}
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#101D4B] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#1B2A63] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[#101D4B] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Send request
          </button>
        </>
      )}
    </div>
  );
}
