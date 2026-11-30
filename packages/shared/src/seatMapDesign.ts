/**
 * Seat-map layouts (CI-23): the airline-style booking map and the Admin
 * designer share this model.
 *
 * Storage, all additive and inside siteSettings (public read, admin write):
 *   siteSettings/seatMap                  active layout id, tier looks,
 *                                         amenity list, add-ons, high-demand
 *                                         premiums
 *   siteSettings/seatMapLayout__{id}      one named layout
 *
 * Prices never live here. Tier base prices are the decided ladder in the
 * booking functions (seatMapPricing.ts). A layout only says which tier each
 * seat is, which amenities it has, and where everything sits.
 */

export const SEAT_MAP_SETTINGS_DOC = "seatMap";
export const SEAT_MAP_LAYOUT_DOC_PREFIX = "seatMapLayout__";
export const CURRENT_SEAT_MAP_LAYOUT_ID = "current-2026-11";
export const REARRANGED_SEAT_MAP_LAYOUT_ID = "rearranged-2026-11-30";
export const REARRANGED_SEAT_MAP_LAYOUT_NAME = "Rearranged (Nov 30)";

export type SeatMapTierKey = "basic" | "window" | "equipped" | "private" | "conference";
export const SEAT_MAP_TIER_KEYS: readonly SeatMapTierKey[] = ["basic", "window", "equipped", "private", "conference"];
export const SEAT_MAP_DESK_TIER_KEYS: readonly SeatMapTierKey[] = ["basic", "window", "equipped"];

export type SeatMapSymbol = "circle" | "diamond" | "star" | "square" | "hexagon";
export const SEAT_MAP_SYMBOLS: readonly SeatMapSymbol[] = ["circle", "diamond", "star", "square", "hexagon"];

export type SeatMapTierLook = {
  id: SeatMapTierKey;
  name: string;
  /** Hex color for the seat on the map. Never the only cue: each tier also has a symbol. */
  color: string;
  symbol: SeatMapSymbol;
};

export const DEFAULT_SEAT_MAP_TIER_LOOKS: SeatMapTierLook[] = [
  { id: "basic", name: "Basic", color: "#64748B", symbol: "circle" },
  { id: "window", name: "Window sit-stand", color: "#0F766E", symbol: "diamond" },
  { id: "equipped", name: "Equipped", color: "#B45309", symbol: "star" },
  { id: "private", name: "Private office", color: "#4338CA", symbol: "square" },
  { id: "conference", name: "Conference room", color: "#334155", symbol: "hexagon" },
];

/** Icons the designer offers for amenities. Rendered with lucide in the web app. */
export const SEAT_MAP_AMENITY_ICONS = [
  "plug",
  "sun",
  "arrow-up-down",
  "monitor",
  "cable",
  "columns-2",
  "door-closed",
  "tv",
  "presentation",
  "users",
  "coffee",
  "lamp-desk",
  "wifi",
  "lock",
] as const;
export type SeatMapAmenityIcon = (typeof SEAT_MAP_AMENITY_ICONS)[number];

export type SeatMapAmenity = {
  id: string;
  name: string;
  icon: SeatMapAmenityIcon;
};

export const DEFAULT_SEAT_MAP_AMENITIES: SeatMapAmenity[] = [
  { id: "power", name: "Power at the seat", icon: "plug" },
  { id: "window", name: "Window light", icon: "sun" },
  { id: "sit-stand", name: "Sit-stand desk", icon: "arrow-up-down" },
  { id: "monitor", name: "Curved monitor", icon: "monitor" },
  { id: "dock", name: "Laptop dock", icon: "cable" },
  { id: "divider", name: "Privacy divider", icon: "columns-2" },
  { id: "door", name: "Closing door", icon: "door-closed" },
  { id: "display", name: "TV display", icon: "tv" },
  { id: "whiteboard", name: "Whiteboard", icon: "presentation" },
  { id: "seats-8", name: "Seats 8", icon: "users" },
];

export type SeatMapElementKind =
  | "zone"
  | "wall"
  | "window"
  | "door"
  | "desk"
  | "table"
  | "divider"
  | "fixture"
  | "label"
  | "seat"
  | "room";

export const SEAT_MAP_ELEMENT_KINDS: readonly SeatMapElementKind[] = [
  "zone", "wall", "window", "door", "desk", "table", "divider", "fixture", "label", "seat", "room",
];

/** Kinds a visitor can book. */
export const SEAT_MAP_BOOKABLE_KINDS: readonly SeatMapElementKind[] = ["seat", "room"];

export type SeatMapElement = {
  id: string;
  kind: SeatMapElementKind;
  /** Top-left corner and size in plan units, before rotation. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Degrees clockwise around the element's center. */
  rotation: number;
  /** Admin-only name (never shown to visitors for seats), or text for labels and zones. */
  label?: string;
  /** Where the seat is, in words visitors see (screen readers, list view), e.g. "Window pod, left". */
  hint?: string;
  /** Booking resource for seats and rooms, e.g. seat-3, private-office, mode-conference. */
  resourceId?: string;
  tierId?: SeatMapTierKey;
  amenityIds?: string[];
  /** Shown on the map, never bookable (reception). */
  staffOnly?: boolean;
  /** fixture: sofa | kitchen | printer | restroom | plant. room: area | table. zone: floor | porch. */
  variant?: string;
};

export type SeatMapCanvas = { x: number; y: number; width: number; height: number };

export type SeatMapLayoutDoc = {
  kind: "seatMapLayout";
  id: string;
  name: string;
  canvas: SeatMapCanvas;
  elements: SeatMapElement[];
  updatedAt?: number;
  updatedBy?: string;
  /** Layout this one was copied from, if any. */
  basedOn?: string;
};

export type SeatMapAddOnDoc = {
  id: string;
  name: string;
  halfDayCents: number;
  dayCents: number;
  active: boolean;
};

export type SeatMapPremiumDoc = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  tierIds?: SeatMapTierKey[];
  kind: "flat" | "percent";
  amountCents?: number;
  percent?: number;
  active: boolean;
};

export type SeatMapSettingsDoc = {
  activeLayoutId: string;
  layoutIds: string[];
  layoutNames: Record<string, string>;
  tiers: SeatMapTierLook[];
  amenities: SeatMapAmenity[];
  addOns: SeatMapAddOnDoc[];
  demandPremiums: SeatMapPremiumDoc[];
  updatedAt?: number;
};

export const DEFAULT_SEAT_MAP_CANVAS: SeatMapCanvas = { x: -60, y: -60, width: 960, height: 600 };

const el = (
  id: string,
  kind: SeatMapElementKind,
  x: number,
  y: number,
  w: number,
  h: number,
  extra: Partial<SeatMapElement> = {},
): SeatMapElement => ({ id, kind, x, y, w, h, rotation: 0, ...extra });

/**
 * The space as it is set up today (the built-in architectural plan of the
 * Carrollton space, 42' x 25'), saved as a named layout so the designer has a
 * real baseline. Coordinates match ArchitecturalFloorPlan.tsx.
 */
export function currentSeatMapLayout(): SeatMapLayoutDoc {
  const elements: SeatMapElement[] = [
    // Floor
    el("floor-main", "zone", 10, 10, 510, 480, { variant: "floor" }),
    el("floor-right", "zone", 528, 10, 302, 400, { variant: "floor" }),
    el("floor-right-low", "zone", 528, 410, 140, 80, { variant: "floor" }),
    el("restrooms", "zone", 168, 10, 352, 128, { variant: "service", label: "Restrooms" }),
    el("porch", "zone", 678, 418, 160, 80, { variant: "porch", label: "Entry" }),
    // Exterior walls
    el("wall-n1", "wall", 0, 0, 725, 10),
    el("wall-n2", "wall", 783, 0, 57, 10),
    el("wall-w1", "wall", 0, 10, 10, 205),
    el("wall-w2", "wall", 0, 275, 10, 225),
    el("wall-s", "wall", 10, 490, 668, 10),
    el("wall-porch-w", "wall", 668, 410, 10, 80),
    el("wall-porch-n1", "wall", 678, 410, 48, 10),
    el("wall-porch-n2", "wall", 784, 410, 56, 10),
    el("wall-e", "wall", 830, 10, 10, 400),
    // Interior partitions
    el("part-1", "wall", 165, 10, 6, 68, { variant: "partition" }),
    el("part-2", "wall", 342, 10, 10, 128, { variant: "partition" }),
    el("part-3", "wall", 520, 10, 8, 66, { variant: "partition" }),
    el("part-4", "wall", 520, 130, 8, 35, { variant: "partition" }),
    el("part-5", "wall", 165, 134, 355, 6, { variant: "partition" }),
    el("part-6", "wall", 520, 225, 8, 265, { variant: "partition" }),
    // Windows
    el("win-1", "window", 86, 488, 66, 15),
    el("win-2", "window", 326, 488, 64, 15),
    el("win-3", "window", 565, 488, 68, 15),
    el("win-4", "window", 828, 265, 15, 74, { rotation: 0, variant: "vertical" }),
    // Doors (hinge at the top-left of the box, leaf along the top edge)
    el("door-west", "door", -58, 215, 58, 58, { rotation: 0, variant: "out-west" }),
    el("door-north", "door", 725, -56, 56, 56, { rotation: 90 }),
    el("door-front", "door", 728, 420, 56, 56, { rotation: 180 }),
    el("door-connect", "door", 528, 165, 58, 58),
    el("door-wc-1", "door", 168, 78, 56, 56, { rotation: 270 }),
    el("door-wc-2", "door", 466, 76, 54, 54, { rotation: 180 }),
    // Kitchenette and restroom fixtures
    el("kitchen", "fixture", 16, 15, 142, 46, { variant: "kitchen", label: "Kitchenette" }),
    el("wc-1", "fixture", 300, 26, 42, 96, { variant: "restroom" }),
    el("wc-2", "fixture", 352, 26, 42, 96, { variant: "restroom" }),
    el("printer", "fixture", 456, 246, 56, 56, { variant: "printer", label: "Print" }),
    // Lounge (right room, not bookable)
    el("lounge-sofa", "fixture", 538, 270, 52, 196, { variant: "sofa", label: "Lounge" }),
    el("tv", "fixture", 642, 15, 74, 8, { variant: "tv" }),
    // Conference table: booked as the conference room (main room, half-day slots)
    el("conference", "room", 178, 160, 180, 58, {
      variant: "table",
      resourceId: "mode-conference",
      tierId: "conference",
      label: "Conference table",
      amenityIds: ["display", "seats-8", "power"],
    }),
    // Table-end seats
    el("seat-1", "seat", 146, 172, 34, 34, { rotation: 270, resourceId: "seat-1", hint: "Table, left end", tierId: "basic", label: "D1", amenityIds: ["power"] }),
    el("seat-2", "seat", 356, 172, 34, 34, { rotation: 90, resourceId: "seat-2", hint: "Table, right end", tierId: "basic", label: "D2", amenityIds: ["power"] }),
    // Window desks with dividers
    el("desk-3", "desk", 158, 428, 82, 54),
    el("desk-4", "desk", 250, 428, 82, 54),
    el("desk-5", "desk", 342, 428, 82, 54),
    el("desk-6", "desk", 434, 428, 82, 54),
    el("divider-1", "divider", 244, 354, 4, 130),
    el("divider-2", "divider", 336, 354, 4, 130),
    el("divider-3", "divider", 428, 354, 4, 130),
    el("seat-3", "seat", 182, 394, 34, 34, { resourceId: "seat-3", hint: "Window row, far left", tierId: "window", label: "D3", amenityIds: ["window", "sit-stand", "divider", "power"] }),
    el("seat-4", "seat", 274, 394, 34, 34, { resourceId: "seat-4", hint: "Window row, left of center", tierId: "window", label: "D4", amenityIds: ["window", "sit-stand", "divider", "power"] }),
    el("seat-5", "seat", 366, 394, 34, 34, { resourceId: "seat-5", hint: "Window row, right of center", tierId: "equipped", label: "D5", amenityIds: ["window", "sit-stand", "monitor", "dock", "divider", "power"] }),
    el("seat-6", "seat", 458, 394, 34, 34, { resourceId: "seat-6", hint: "Window row, far right", tierId: "equipped", label: "D6", amenityIds: ["window", "sit-stand", "monitor", "dock", "divider", "power"] }),
    // Reception (staff only)
    el("reception-a", "desk", 16, 288, 94, 36, { variant: "reception" }),
    el("reception-b", "desk", 74, 324, 36, 94, { variant: "reception" }),
    el("seat-7", "seat", 27, 339, 34, 34, { rotation: 270, resourceId: "seat-7", label: "D7", staffOnly: true }),
    // Private office
    el("private-office", "room", 628, 36, 198, 368, {
      variant: "area",
      resourceId: "private-office",
      tierId: "private",
      label: "Private office",
      amenityIds: ["door", "sit-stand", "power", "window"],
    }),
    el("office-desk-a", "desk", 668, 152, 44, 164, { variant: "office" }),
    el("office-desk-b", "desk", 712, 272, 102, 44, { variant: "office" }),
  ];
  return {
    kind: "seatMapLayout",
    id: CURRENT_SEAT_MAP_LAYOUT_ID,
    name: "Current setup (Nov 2026)",
    canvas: { ...DEFAULT_SEAT_MAP_CANVAS },
    elements,
  };
}

/**
 * Jonathan's rearranged floor plan (his reference file, Nov 30, 2026), as a
 * second named layout. Coordinates are his plan's units (viewBox 0 0 980 540);
 * the desk-setup arrangement:
 *   - conference table moved up under the wall TV, one seat at each end
 *     (Basic: the shared conference table; the table itself stays bookable
 *     as the conference room, half-day slots)
 *   - three window pods: one on the left behind a divider, two back to back
 *     on the right with a divider between them (Window sit-stand, and the
 *     right-hand window pod is Equipped: sit-stand plus curved monitor and dock)
 *   - the west L-desk becomes a bookable corner desk; a dashed staff pod sits
 *     above the left window pod (staff only)
 *   - lounge at the west side of the right room, executive L-desk in the
 *     private office
 * Not active unless an admin makes it active in /admin/seat-map.
 */
export function rearrangedSeatMapLayout(): SeatMapLayoutDoc {
  const elements: SeatMapElement[] = [
    // Floor
    el("floor-main", "zone", 85, 68, 535, 422, { variant: "floor" }),
    el("floor-right", "zone", 628, 68, 315, 344, { variant: "floor" }),
    el("floor-right-low", "zone", 628, 412, 150, 78, { variant: "floor" }),
    el("restrooms", "zone", 253, 68, 367, 106, { variant: "service", label: "Restrooms" }),
    el("porch", "zone", 786, 420, 162, 78, { variant: "porch", label: "Entry" }),
    // Exterior walls
    el("wall-n1", "wall", 85, 58, 740, 10),
    el("wall-n2", "wall", 885, 58, 58, 10),
    el("wall-w1", "wall", 85, 68, 10, 182),
    el("wall-w2", "wall", 85, 309, 10, 191),
    el("wall-s", "wall", 95, 490, 683, 10),
    el("wall-porch-w", "wall", 774, 412, 10, 78),
    el("wall-porch-n1", "wall", 784, 412, 43, 10),
    el("wall-porch-n2", "wall", 885, 412, 58, 10),
    el("wall-e", "wall", 933, 68, 10, 344),
    // Interior partitions
    el("part-1", "wall", 250, 68, 6, 46, { variant: "partition" }),
    el("part-2", "wall", 432, 68, 10, 106, { variant: "partition" }),
    el("part-3", "wall", 620, 68, 8, 44, { variant: "partition" }),
    el("part-4", "wall", 620, 166, 8, 39, { variant: "partition" }),
    el("part-5", "wall", 250, 170, 370, 6, { variant: "partition" }),
    el("part-6", "wall", 620, 263, 8, 227, { variant: "partition" }),
    // Windows
    el("win-1", "window", 196, 488, 78, 15),
    el("win-2", "window", 408, 488, 78, 15),
    el("win-3", "window", 554, 488, 78, 15),
    el("win-4", "window", 682, 488, 74, 15),
    el("win-5", "window", 931, 290, 15, 76, { variant: "vertical" }),
    // Doors (hinge at the top-left of the box before rotation)
    el("door-west", "door", 26, 250, 59, 59, { rotation: 90 }),
    el("door-north", "door", 825, 12, 56, 56, { rotation: 270 }),
    el("door-front", "door", 829, 364, 56, 56, { rotation: 180 }),
    el("door-connect", "door", 628, 205, 58, 58),
    el("door-wc-1", "door", 253, 114, 56, 56, { rotation: 270 }),
    el("door-wc-2", "door", 566, 112, 54, 54, { rotation: 180 }),
    // Kitchenette, restrooms, displays
    el("kitchen", "fixture", 101, 73, 147, 43, { variant: "kitchen", label: "Kitchenette" }),
    el("wc-1", "fixture", 387, 84, 42, 80, { variant: "restroom" }),
    el("wc-2", "fixture", 445, 84, 42, 80, { variant: "restroom" }),
    el("tv-conference", "fixture", 274, 181, 160, 5, { variant: "tv" }),
    el("tv-office", "fixture", 742, 73, 74, 5, { variant: "tv" }),
    el("credenza", "desk", 638, 73, 82, 22, { variant: "office" }),
    el("printer", "fixture", 554, 282, 56, 56, { variant: "printer", label: "Print" }),
    // Lounge (west side of the right room, not bookable)
    el("lounge-chair-1", "fixture", 636, 286, 34, 34, { variant: "end-table" }),
    el("lounge-sofa", "fixture", 636, 328, 52, 104, { variant: "sofa", label: "Lounge" }),
    el("lounge-chair-2", "fixture", 636, 438, 34, 34, { variant: "end-table" }),
    // Conference table under the wall TV: booked as the conference room
    el("conference", "room", 355, 196, 154, 56, {
      variant: "table",
      resourceId: "mode-conference",
      tierId: "conference",
      label: "Conference table",
      amenityIds: ["display", "power"],
    }),
    // Basic: the shared conference table, one seat at each end
    el("seat-1", "seat", 318, 207, 34, 34, { rotation: 270, resourceId: "seat-1", hint: "Conference table, left end", tierId: "basic", label: "D1", amenityIds: ["power", "display"] }),
    el("seat-2", "seat", 512, 207, 34, 34, { rotation: 90, resourceId: "seat-2", hint: "Conference table, right end", tierId: "basic", label: "D2", amenityIds: ["power", "display"] }),
    // Corner L-desk by the west door
    el("ldesk-a", "desk", 100, 318, 98, 36, { variant: "reception" }),
    el("ldesk-b", "desk", 100, 354, 36, 84, { variant: "reception" }),
    el("seat-6", "seat", 137, 359, 34, 34, { rotation: 90, resourceId: "seat-6", hint: "Corner L-desk by the side door", tierId: "basic", label: "D6", amenityIds: ["power"] }),
    // Staff pod (dashed in the plan), above the left window pod
    el("staff-pod", "desk", 271, 354, 82, 48),
    el("seat-7", "seat", 295, 329, 34, 34, { resourceId: "seat-7", label: "Staff", staffOnly: true }),
    // Window pods and dividers
    el("pod-left", "desk", 269, 414, 58, 68),
    el("pod-center", "desk", 486, 416, 58, 68),
    el("pod-right", "desk", 544, 416, 58, 68),
    el("divider-1", "divider", 261, 351, 4, 130),
    el("divider-2", "divider", 291, 394, 130, 4),
    el("divider-3", "divider", 544, 359, 4, 130),
    el("seat-3", "seat", 321, 431, 34, 34, { rotation: 90, resourceId: "seat-3", hint: "Window pod, left", tierId: "window", label: "D3", amenityIds: ["window", "sit-stand", "divider", "power"] }),
    el("seat-4", "seat", 459, 435, 34, 34, { rotation: 270, resourceId: "seat-4", hint: "Window pod, center", tierId: "window", label: "D4", amenityIds: ["window", "sit-stand", "divider", "power"] }),
    el("seat-5", "seat", 595, 435, 34, 34, { rotation: 90, resourceId: "seat-5", hint: "Window pod, right", tierId: "equipped", label: "D5", amenityIds: ["window", "sit-stand", "monitor", "dock", "divider", "power"] }),
    // Private office: executive L-desk
    el("private-office", "room", 704, 80, 224, 326, {
      variant: "area",
      resourceId: "private-office",
      tierId: "private",
      label: "Private office",
      amenityIds: ["door", "display", "power", "window"],
    }),
    el("office-desk-a", "desk", 768, 196, 44, 110, { variant: "office" }),
    el("office-desk-b", "desk", 768, 306, 148, 42, { variant: "office" }),
  ];
  return {
    kind: "seatMapLayout",
    id: REARRANGED_SEAT_MAP_LAYOUT_ID,
    name: REARRANGED_SEAT_MAP_LAYOUT_NAME,
    canvas: { x: 0, y: 0, width: 980, height: 540 },
    elements,
    basedOn: CURRENT_SEAT_MAP_LAYOUT_ID,
  };
}

/** Layouts that ship with the app. Saving one writes it to Firestore like any other. */
export const BUILTIN_SEAT_MAP_LAYOUT_IDS: readonly string[] = [CURRENT_SEAT_MAP_LAYOUT_ID, REARRANGED_SEAT_MAP_LAYOUT_ID];

export function builtinSeatMapLayout(layoutId: string): SeatMapLayoutDoc | null {
  if (layoutId === CURRENT_SEAT_MAP_LAYOUT_ID) return currentSeatMapLayout();
  if (layoutId === REARRANGED_SEAT_MAP_LAYOUT_ID) return rearrangedSeatMapLayout();
  return null;
}

export function defaultSeatMapSettings(): SeatMapSettingsDoc {
  return {
    activeLayoutId: CURRENT_SEAT_MAP_LAYOUT_ID,
    layoutIds: [CURRENT_SEAT_MAP_LAYOUT_ID],
    layoutNames: { [CURRENT_SEAT_MAP_LAYOUT_ID]: "Current setup (Nov 2026)", [REARRANGED_SEAT_MAP_LAYOUT_ID]: REARRANGED_SEAT_MAP_LAYOUT_NAME },
    tiers: DEFAULT_SEAT_MAP_TIER_LOOKS.map((tier) => ({ ...tier })),
    amenities: DEFAULT_SEAT_MAP_AMENITIES.map((amenity) => ({ ...amenity })),
    addOns: [],
    demandPremiums: [],
  };
}

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isSeatMapLayoutId(value: unknown): value is string {
  return typeof value === "string" && ID_RE.test(value);
}

function num(value: unknown, fallback: number, min = -5000, max = 5000): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

function str(value: unknown, max = 80): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed || undefined;
}

/** Firestore rejects undefined values; drop them before every write. */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => stripUndefined(item)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (item !== undefined) out[key] = stripUndefined(item);
    }
    return out as T;
  }
  return value;
}

export function normalizeSeatMapElement(raw: unknown, index = 0): SeatMapElement | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = SEAT_MAP_ELEMENT_KINDS.includes(r.kind as SeatMapElementKind) ? (r.kind as SeatMapElementKind) : null;
  if (!kind) return null;
  const tierId = SEAT_MAP_TIER_KEYS.includes(r.tierId as SeatMapTierKey) ? (r.tierId as SeatMapTierKey) : undefined;
  const amenityIds = Array.isArray(r.amenityIds)
    ? Array.from(new Set(r.amenityIds.filter((id): id is string => typeof id === "string" && ID_RE.test(id)))).slice(0, 20)
    : undefined;
  const rotation = ((num(r.rotation, 0, -3600, 3600) % 360) + 360) % 360;
  return stripUndefined({
    id: isSeatMapLayoutId(r.id) ? r.id : `el-${index}`,
    kind,
    x: num(r.x, 0),
    y: num(r.y, 0),
    w: num(r.w, 40, 2, 2000),
    h: num(r.h, 40, 2, 2000),
    rotation,
    label: str(r.label),
    hint: str(r.hint, 60),
    resourceId: str(r.resourceId, 60),
    tierId,
    amenityIds,
    staffOnly: r.staffOnly === true ? true : undefined,
    variant: str(r.variant, 30),
  });
}

export function normalizeSeatMapLayout(raw: unknown, fallbackId = "layout"): SeatMapLayoutDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const canvasRaw = (r.canvas && typeof r.canvas === "object" ? r.canvas : {}) as Record<string, unknown>;
  const elements = (Array.isArray(r.elements) ? r.elements : [])
    .map((item, index) => normalizeSeatMapElement(item, index))
    .filter((item): item is SeatMapElement => Boolean(item))
    .slice(0, 400);
  return stripUndefined({
    kind: "seatMapLayout" as const,
    id: isSeatMapLayoutId(r.id) ? r.id : fallbackId,
    name: str(r.name) || "Untitled layout",
    canvas: {
      x: num(canvasRaw.x, DEFAULT_SEAT_MAP_CANVAS.x),
      y: num(canvasRaw.y, DEFAULT_SEAT_MAP_CANVAS.y),
      width: num(canvasRaw.width, DEFAULT_SEAT_MAP_CANVAS.width, 100, 5000),
      height: num(canvasRaw.height, DEFAULT_SEAT_MAP_CANVAS.height, 100, 5000),
    },
    elements,
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : undefined,
    updatedBy: str(r.updatedBy, 120),
    basedOn: isSeatMapLayoutId(r.basedOn) ? r.basedOn : undefined,
  });
}

export function normalizeSeatMapSettings(raw: unknown): SeatMapSettingsDoc {
  const defaults = defaultSeatMapSettings();
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const tiersRaw = Array.isArray(r.tiers) ? (r.tiers as Array<Record<string, unknown>>) : [];
  const tiers = defaults.tiers.map((tier) => {
    const saved = tiersRaw.find((item) => item && item.id === tier.id);
    if (!saved) return tier;
    return {
      id: tier.id,
      name: str(saved.name, 40) || tier.name,
      color: typeof saved.color === "string" && COLOR_RE.test(saved.color) ? saved.color : tier.color,
      symbol: SEAT_MAP_SYMBOLS.includes(saved.symbol as SeatMapSymbol) ? (saved.symbol as SeatMapSymbol) : tier.symbol,
    };
  });
  const amenities = Array.isArray(r.amenities)
    ? (r.amenities as Array<Record<string, unknown>>)
        .filter((item) => item && isSeatMapLayoutId(item.id) && str(item.name, 40))
        .map((item) => ({
          id: item.id as string,
          name: str(item.name, 40) as string,
          icon: SEAT_MAP_AMENITY_ICONS.includes(item.icon as SeatMapAmenityIcon) ? (item.icon as SeatMapAmenityIcon) : "plug",
        }))
        .slice(0, 40)
    : defaults.amenities;
  const layoutIds = Array.isArray(r.layoutIds)
    ? Array.from(new Set((r.layoutIds as unknown[]).filter(isSeatMapLayoutId))).slice(0, 30)
    : defaults.layoutIds;
  const namesRaw = (r.layoutNames && typeof r.layoutNames === "object" ? r.layoutNames : {}) as Record<string, unknown>;
  const layoutNames: Record<string, string> = {};
  for (const id of layoutIds) layoutNames[id] = str(namesRaw[id]) || defaults.layoutNames[id] || id;
  const activeLayoutId = isSeatMapLayoutId(r.activeLayoutId) ? r.activeLayoutId : defaults.activeLayoutId;
  return {
    activeLayoutId,
    layoutIds: layoutIds.length ? layoutIds : defaults.layoutIds,
    layoutNames,
    tiers,
    amenities,
    addOns: Array.isArray(r.addOns) ? (r.addOns as SeatMapAddOnDoc[]) : [],
    demandPremiums: Array.isArray(r.demandPremiums) ? (r.demandPremiums as SeatMapPremiumDoc[]) : [],
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : undefined,
  };
}

export function seatMapLayoutDocId(layoutId: string): string {
  return `${SEAT_MAP_LAYOUT_DOC_PREFIX}${layoutId}`;
}

/** Make a layout id from a name: lowercase, dashes, plus a short suffix. */
export function newSeatMapLayoutId(name: string, now = Date.now()): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "layout";
  return `${slug}-${now.toString(36)}`;
}

/** Bookable elements (seats and rooms) of a layout, in reading order. */
export function bookableSeatMapElements(layout: SeatMapLayoutDoc): SeatMapElement[] {
  return layout.elements
    .filter((item) => SEAT_MAP_BOOKABLE_KINDS.includes(item.kind) && item.resourceId)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
