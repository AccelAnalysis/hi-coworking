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

export const HOME_MAP_STOPS = ["county", "carrollton", "hi"] as const;
export type HomeMapStop = (typeof HOME_MAP_STOPS)[number];

/** Hold, then the flight into this stop. County's first flight is instant. */
export const HOME_MAP_TIMING: Record<HomeMapStop, { holdMs: number; flightMs: number }> = {
  county: { holdMs: 2200, flightMs: 3800 },
  carrollton: { holdMs: 2600, flightMs: 3400 },
  hi: { holdMs: 2400, flightMs: 3000 },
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

export type ScreenPoint = { id: string; x: number; y: number; group: 1 | 2 };

/** Drop a pin that would sit on the Hi pin or on a pin already kept. */
export function visibleLandmarkIds(points: readonly ScreenPoint[], hi: { x: number; y: number }, minDistance = 30): string[] {
  const kept: ScreenPoint[] = [];
  for (const point of points) {
    if (distance(point, hi) < minDistance) continue;
    if (kept.some((other) => distance(point, other) < minDistance)) continue;
    kept.push(point);
  }
  return kept.map((point) => point.id);
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}
