/**
 * Which booking screen a /book or /spaces link opens. Desks always get
 * "Pick your seat"; meeting-room links (?resource=mode-…) keep the
 * Date / Start / End flow for evening and Saturday requests (CI-25).
 */
export function isMeetingRoomRequest(search: string): boolean {
  const resource = new URLSearchParams(search).get("resource") || "";
  return resource.startsWith("mode-");
}
