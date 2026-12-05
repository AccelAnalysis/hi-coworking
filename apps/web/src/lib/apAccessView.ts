/**
 * My Hi no longer shows Accel Procurement. The server access flow stays in
 * apps/functions/src/apAccess. This view only reports that the card is hidden.
 */
export type ApAccessCardState = { kind: "hidden" };

export function apAccessCardState(input?: { apAccess?: unknown; membershipActive?: boolean }): ApAccessCardState {
  void input;
  return { kind: "hidden" };
}
