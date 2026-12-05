/**
 * Which booking screen a /book or /spaces link opens. Desks always get
 * "Pick your seat"; meeting links (?resource=mode-conference or
 * private-office) keep the Date / Start / End flow.
 */
export function isMeetingRoomRequest(search: string): boolean {
  const resource = new URLSearchParams(search).get("resource") || "";
  return resource.startsWith("mode-") || resource === "private-office" || resource === "meetings";
}
