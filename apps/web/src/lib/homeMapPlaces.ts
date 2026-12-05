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

/** Flat Hi close-up, then a pitched stop about half a zoom closer (scale ×1.5). */
export const HI_ZOOM = 16.3;
export const HI_3D_ZOOM = 16.9;
export const HI_3D_PITCH = 58;
export const HI_3D_BEARING = -28;

export const HOME_MAP_STOPS = ["county", "carrollton", "hi", "hi3d"] as const;
export type HomeMapStop = (typeof HOME_MAP_STOPS)[number];

/** Hold, then the flight into this stop. County's first flight is instant. */
export const HOME_MAP_TIMING: Record<HomeMapStop, { holdMs: number; flightMs: number }> = {
  county: { holdMs: 2200, flightMs: 3800 },
  carrollton: { holdMs: 2600, flightMs: 3400 },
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
  anchorX: number;
  anchorY: number;
  pinX: number;
  pinY: number;
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
};

const PIN_W = 22;
const PIN_H = 30;
const LABEL_GAP = 8;

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 6,
): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

function pinBox(x: number, y: number) {
  return { x: x - PIN_W / 2, y: y - PIN_H, w: PIN_W, h: PIN_H };
}

function hiBox(hi: { x: number; y: number }) {
  return { x: hi.x - 18, y: hi.y - 46, w: 36, h: 46 };
}

/**
 * Keep every landmark. Group 1 names sit to the left of the pin and Group 2
 * names sit to the right. A pin that would cover Hi (24 Seven is only about
 * 116 m away) moves off on a leader instead of being hidden.
 */
export function placeLandmarkCallouts(
  points: readonly ScreenPoint[],
  hi: { x: number; y: number },
  frame: { width: number; height: number },
): PlacedCallout[] {
  const hiArea = hiBox(hi);
  const placed: PlacedCallout[] = [];
  const ordered = [...points].sort((a, b) => distance(b, hi) - distance(a, hi));

  for (const point of ordered) {
    const dir = point.id === "24-seven-storage"
      ? { x: 1, y: 0.42 }
      : point.group === 1
        ? { x: -0.35, y: -1 }
        : { x: 0.85, y: 0.55 };
    const len = Math.hypot(dir.x, dir.y) || 1;
    const ux = dir.x / len;
    const uy = dir.y / len;
    let pinX = point.x;
    let pinY = point.y;
    const minPush = point.id === "24-seven-storage" && distance(point, hi) < 88 ? 76 : 0;
    const blocked = () => overlaps(pinBox(pinX, pinY), hiArea, 10)
      || placed.some((other) => overlaps(pinBox(pinX, pinY), pinBox(other.pinX, other.pinY), 8));
    let step = minPush;
    if (step > 0) {
      pinX = point.x + ux * step;
      pinY = point.y + uy * step;
    }
    while (blocked() && step < 160) {
      step += 4;
      pinX = point.x + ux * step;
      pinY = point.y + uy * step;
    }

    const w = point.labelW;
    const h = point.labelH;
    const preferLeft = point.group === 1;
    const candidates: { x: number; y: number }[] = [];
    const baseY = pinY - PIN_H * 0.55 - h / 2;
    for (const left of preferLeft ? [true, false] : [false, true]) {
      const x = left ? pinX - PIN_W / 2 - LABEL_GAP - w : pinX + PIN_W / 2 + LABEL_GAP;
      candidates.push({ x, y: baseY });
      for (let n = 1; n <= 18; n += 1) {
        candidates.push({ x, y: baseY - n * 12 });
        candidates.push({ x, y: baseY + n * 12 });
      }
    }

    const control = { x: 0, y: frame.height - 80, w: 68, h: 80 };
    const chosen = candidates.find((spot) => {
      const label = { x: spot.x, y: spot.y, w, h };
      if (spot.x < 4 || spot.y < 4 || spot.x + w > frame.width - 4 || spot.y + h > frame.height - 4) return false;
      if (overlaps(label, hiArea, 8)) return false;
      if (overlaps(label, control, 4)) return false;
      if (overlaps(label, pinBox(pinX, pinY), 2)) return false;
      if (placed.some((other) => overlaps(label, { x: other.labelX, y: other.labelY, w: other.labelW, h: other.labelH }, 6))) return false;
      if (placed.some((other) => overlaps(label, pinBox(other.pinX, other.pinY), 4))) return false;
      return true;
    }) ?? candidates[0];

    placed.push({
      id: point.id,
      anchorX: point.x,
      anchorY: point.y,
      pinX,
      pinY,
      labelX: chosen.x,
      labelY: chosen.y,
      labelW: w,
      labelH: h,
    });
  }

  return placed;
}
