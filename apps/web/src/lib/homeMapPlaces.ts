import { PUBLIC_MAP_LATITUDE, PUBLIC_MAP_LONGITUDE } from "@/lib/publicSite";

/**
 * Home-map landmarks. Group 1 is the north side of Hi on Carrollton Blvd
 * (Nominatim / OpenStreetMap, Dec 5 2026). Group 2 is the south side;
 * those coordinates are Jonathan's and must not be moved.
 */
export type HomeMapPlace = {
  id: string;
  name: string;
  /** Spoken name when the visible label is shortened. */
  ariaLabel: string;
  lat: number;
  lng: number;
  group: 1 | 2;
};

export const HI_MAP_PLACE = {
  id: "hi",
  name: "Hi Coworking",
  lat: PUBLIC_MAP_LATITUDE,
  lng: PUBLIC_MAP_LONGITUDE,
} as const;

export const HOME_MAP_LANDMARKS: readonly HomeMapPlace[] = [
  {
    id: "food-lion",
    name: "Food Lion",
    ariaLabel: "Food Lion, 13478 Carrollton Boulevard",
    lat: 36.953807,
    lng: -76.5320809,
    group: 1,
  },
  {
    id: "major-league-builders",
    name: "Major League Builders",
    ariaLabel: "Major League Builders, 14170 Carrollton Boulevard",
    lat: 36.9446904,
    lng: -76.5381767,
    group: 1,
  },
  {
    id: "bubba-n-franks",
    name: "Bubba N Frank's",
    ariaLabel: "Bubba N Frank's, 15149 Carrollton Boulevard",
    lat: 36.9334804,
    lng: -76.5259505,
    group: 1,
  },
  {
    id: "hazelwood-bridge",
    name: "Hazelwood Bridge",
    ariaLabel: "Sidney Bertram Hazelwood Sr Bridge",
    lat: 36.9133,
    lng: -76.502851,
    group: 2,
  },
  {
    id: "dollar-general",
    name: "Dollar General",
    ariaLabel: "Dollar General, 15575 Carrollton Boulevard",
    lat: 36.924428,
    lng: -76.516646,
    group: 2,
  },
  {
    id: "24-seven-storage",
    name: "24 Seven Storage",
    ariaLabel: "24 Seven Storage",
    lat: 36.928139,
    lng: -76.520029,
    group: 2,
  },
];

/** Landmark pins stay hidden until the camera has closed in on Carrollton. */
export const CARROLLTON_PIN_ZOOM = 11.2;

/** Desktop Hi close-up. Phone uses fitBounds and reads the zoom back. */
export const HI_ZOOM = 16.3;
/** Pitched view is 1.5× the Hi stop's scale, so the camera tightens instead of pulling back. */
export const HI_3D_ZOOM_DELTA = Math.log2(1.5);
export const HI_3D_PITCH = 58;
export const HI_3D_BEARING = -42;

export const HOME_MAP_STOPS = ["county", "carrollton", "hi", "hi3d"] as const;
export type HomeMapStop = (typeof HOME_MAP_STOPS)[number];

/** Hold, then the flight into this stop. County's first flight is instant. */
export const HOME_MAP_TIMING: Record<HomeMapStop, { holdMs: number; flightMs: number }> = {
  county: { holdMs: 2200, flightMs: 3800 },
  carrollton: { holdMs: 3000, flightMs: 3400 },
  hi: { holdMs: 2000, flightMs: 2800 },
  hi3d: { holdMs: 2600, flightMs: 3200 },
};

export function placesBounds(places: readonly { lat: number; lng: number }[]): [[number, number], [number, number]] {
  let west = 180;
  let east = -180;
  let south = 90;
  let north = -90;
  for (const place of places) {
    west = Math.min(west, place.lng);
    east = Math.max(east, place.lng);
    south = Math.min(south, place.lat);
    north = Math.max(north, place.lat);
  }
  return [[west, south], [east, north]];
}

export type ScreenPoint = {
  id: string;
  x: number;
  y: number;
  group: 1 | 2;
  labelW: number;
  labelH: number;
};

export type PlacedCallout = {
  id: string;
  /** Screen point of the pin tip. Always the true coordinate. */
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
  /** False when the pin itself should not be drawn. */
  visible: boolean;
  /** False when the name cannot sit beside the pin inside the tile. */
  labelVisible: boolean;
};

/** Hide 24 Seven when its pin would sit under the Hi marker. */
export const HI_PIN_CLEARANCE_PX = 24;

/** Landmarks that must be inside the Carrollton frame, besides Hi. 24 Seven is optional there. */
export const CARROLLTON_FRAME_IDS = [
  "food-lion",
  "major-league-builders",
  "bubba-n-franks",
  "hazelwood-bridge",
  "dollar-general",
] as const;

/**
 * Padding so a single-line name can sit beside the outermost pin.
 * Left is the widest Group 1 pill plus clearance; right is the same for Group 2.
 */
export function carrolltonPadding(
  width: number,
  height: number,
  labels?: { group1: number; group2: number },
): { top: number; right: number; bottom: number; left: number } {
  const group1 = Math.max(72, labels?.group1 ?? 150);
  const group2 = Math.max(72, labels?.group2 ?? 130);
  const left = Math.ceil(group1 + 16 + PIN_CLEARANCE);
  const right = Math.ceil(group2 + 16 + PIN_CLEARANCE);
  const top = 48;
  const bottom = 48;
  const minContent = 36;
  const maxLeft = Math.max(24, width - minContent - 24);
  const usedLeft = Math.min(left, maxLeft);
  const usedRight = Math.min(right, Math.max(24, width - usedLeft - minContent));
  return {
    top: Math.min(top, Math.max(16, Math.floor(height * 0.3))),
    bottom: Math.min(bottom, Math.max(16, Math.floor(height * 0.3))),
    left: usedLeft,
    right: usedRight,
  };
}

/** Space from the coordinate to the outer edge of a pill (pin half + gap). */
const PIN_CLEARANCE = 20;

const PIN_W = 22;
const PIN_H = 30;
const LABEL_GAP = 8;
const EDGE = 4;

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 4,
): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

function pinHead(x: number, y: number) {
  return { x: x - PIN_W / 2, y: y - PIN_H, w: PIN_W, h: PIN_H };
}

function hiArea(hi: { x: number; y: number }) {
  return { x: hi.x - 20, y: hi.y - 48, w: 40, h: 50 };
}

function pinOnScreen(x: number, y: number, frame: { width: number; height: number }): boolean {
  return x >= EDGE && x <= frame.width - EDGE && y >= PIN_H && y <= frame.height - EDGE;
}

const MAX_NUDGE = 120;

function insideFrame(box: { x: number; y: number; w: number; h: number }, frame: { width: number; height: number }): boolean {
  return box.x >= EDGE && box.y >= EDGE && box.x + box.w <= frame.width - EDGE && box.y + box.h <= frame.height - EDGE;
}

/**
 * Pins stay on their coordinates. Group 1 names sit to the left and Group 2
 * names sit to the right. A name that cannot sit beside its pin is hidden
 * instead of being clamped to a tile edge.
 */
export function placeLandmarkCallouts(
  points: readonly ScreenPoint[],
  hi: { x: number; y: number },
  frame: { width: number; height: number },
): PlacedCallout[] {
  const blocked = hiArea(hi);
  const control = { x: 0, y: Math.max(0, frame.height - 78), w: 68, h: 78 };
  const drafts: { point: ScreenPoint; labelX: number; labelY: number; labelVisible: boolean }[] = [];
  const visible = points.filter((point) => {
    if (!pinOnScreen(point.x, point.y, frame)) return false;
    if (point.id === "24-seven-storage" && Math.hypot(point.x - hi.x, point.y - hi.y) < HI_PIN_CLEARANCE_PX) return false;
    return true;
  });
  const ordered = [...visible].sort((a, b) => a.y - b.y || a.x - b.x);

  for (const point of ordered) {
    const extra = point.id === "24-seven-storage" ? 28 : 0;
    const onLeft = point.group === 1;
    const x = onLeft
      ? point.x - PIN_W / 2 - LABEL_GAP - point.labelW
      : point.x + PIN_W / 2 + LABEL_GAP + extra;
    const baseY = point.y - PIN_H * 0.62 - point.labelH / 2;

    const hits = (yy: number) => {
      const box = { x, y: yy, w: point.labelW, h: point.labelH };
      if (!insideFrame(box, frame)) return true;
      if (overlaps(box, blocked, 8)) return true;
      if (overlaps(box, control, 4)) return true;
      if (overlaps(box, pinHead(point.x, point.y), 2)) return true;
      return drafts.some((other) => other.labelVisible && (overlaps(box, {
        x: other.labelX,
        y: other.labelY,
        w: other.point.labelW,
        h: other.point.labelH,
      }, 6) || overlaps(box, pinHead(other.point.x, other.point.y), 2)));
    };

    let y = baseY;
    let labelVisible = !hits(y);
    if (!labelVisible) {
      for (let step = 1; step <= MAX_NUDGE / 6; step += 1) {
        const down = baseY + step * 6;
        const up = baseY - step * 6;
        if (!hits(down)) {
          y = down;
          labelVisible = true;
          break;
        }
        if (!hits(up)) {
          y = up;
          labelVisible = true;
          break;
        }
      }
    }

    drafts.push({ point, labelX: x, labelY: y, labelVisible });
  }

  return points.map((point) => {
    const found = drafts.find((item) => item.point.id === point.id);
    if (!found) {
      return {
        id: point.id,
        x: point.x,
        y: point.y,
        labelX: point.x,
        labelY: point.y,
        labelW: point.labelW,
        labelH: point.labelH,
        visible: false,
        labelVisible: false,
      };
    }
    return {
      id: point.id,
      x: point.x,
      y: point.y,
      labelX: found.labelX,
      labelY: found.labelY,
      labelW: point.labelW,
      labelH: point.labelH,
      visible: true,
      labelVisible: found.labelVisible,
    };
  });
}
