"use client";

import { apAccessCardState } from "@/lib/apAccessView";

/** Memberships no longer include Accel Procurement, so My Hi shows nothing here. */
export function ApAccessCard({ apAccess, membershipActive }: { apAccess?: unknown; membershipActive: boolean }) {
  apAccessCardState({ apAccess, membershipActive });
  return null;
}
