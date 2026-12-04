"use client";

import Link from "next/link";
import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";
import { AP_ACCESS_COPY, AP_APP_URL, AP_CONSENT_TEXT, AP_CONSENT_VERSION, apAccessCardState } from "@/lib/apAccessView";

const consent = httpsCallable<{ agree: boolean; consentVersion: string }, { ok: boolean }>(functions, "apAccess_consent");

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101D4B]";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-[#101D4B] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#3A4675] disabled:opacity-60";

/** Accel Procurement Growth for new members. Shares nothing until the member agrees. Sends no email. */
export function ApAccessCard({ apAccess, membershipActive }: { apAccess?: unknown; membershipActive: boolean }) {
  const state = apAccessCardState({ apAccess, membershipActive });
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (state.kind === "hidden") return null;

  return (
    <section
      aria-labelledby="ap-access-title"
      className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-[#C5CADB]"
      data-testid="ap-access"
      data-state={state.kind}
    >
      <h2 id="ap-access-title" className="font-display font-semibold text-[#101D4B]">
        {AP_ACCESS_COPY.title}
      </h2>
      {state.kind === "offer" ? (
        <>
          <p className="mt-2 text-sm leading-6 text-slate-600">{AP_ACCESS_COPY.offer}</p>
          <label className="mt-3 flex min-h-11 items-start gap-3 text-sm leading-6 text-slate-700">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0 accent-[#101D4B]"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              data-testid="ap-access-consent"
            />
            <span>{AP_CONSENT_TEXT}</span>
          </label>
          {error ? <p className="mt-2 text-sm text-red-700" role="alert">{error}</p> : null}
          <button
            type="button"
            className={`mt-3 ${PRIMARY} ${FOCUS_RING}`}
            disabled={!agreed || pending}
            onClick={() => {
              setPending(true);
              setError("");
              consent({ agree: true, consentVersion: AP_CONSENT_VERSION })
                .catch(() => setError(AP_ACCESS_COPY.error))
                .finally(() => setPending(false));
            }}
          >
            {pending ? "Sharing…" : "Share my details"}
          </button>
        </>
      ) : null}
      {state.kind === "pending" ? <p className="mt-2 text-sm leading-6 text-slate-600">{AP_ACCESS_COPY.pending}</p> : null}
      {state.kind === "ready" ? (
        <>
          <p className="mt-2 text-sm leading-6 text-slate-600">{AP_ACCESS_COPY.ready}</p>
          <a href={AP_APP_URL} target="_blank" rel="noreferrer" className={`mt-3 ${PRIMARY} ${FOCUS_RING}`}>
            Open Accel Procurement
          </a>
        </>
      ) : null}
      {state.kind === "existing" ? (
        <>
          <p className="mt-2 text-sm leading-6 text-slate-600">{AP_ACCESS_COPY.existing}</p>
          <Link href="/contact" className={`mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[#101D4B] underline underline-offset-4 ${FOCUS_RING}`}>
            Contact us
          </Link>
        </>
      ) : null}
    </section>
  );
}
