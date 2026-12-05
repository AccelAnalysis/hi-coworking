import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CARROLLTON_PIN_ZOOM,
  HI_3D_PITCH,
  HI_3D_ZOOM_DELTA,
  HI_MAP_PLACE,
  HI_ZOOM,
  HOME_MAP_LANDMARKS,
  HOME_MAP_STOPS,
  HOME_MAP_TIMING,
  carrolltonPadding,
  placeLandmarkCallouts,
} from "../../apps/web/src/lib/homeMapPlaces";

const mapSource = readFileSync("apps/web/src/components/home/HomeHeroMap.tsx", "utf8");

describe("home map landmarks", () => {
  it("keeps Jonathan's south-side coordinates and puts the other three north of Hi", () => {
    const byId = Object.fromEntries(HOME_MAP_LANDMARKS.map((place) => [place.id, place]));
    expect(byId["hazelwood-bridge"]).toMatchObject({ lat: 36.9133, lng: -76.502851, group: 2 });
    expect(byId["dollar-general"]).toMatchObject({ lat: 36.924428, lng: -76.516646, group: 2 });
    expect(byId["24-seven-storage"]).toMatchObject({ lat: 36.928139, lng: -76.520029, group: 2 });
    for (const id of ["food-lion", "major-league-builders", "bubba-n-franks"]) {
      expect(byId[id].group).toBe(1);
      expect(byId[id].lat).toBeGreaterThan(HI_MAP_PLACE.lat);
      expect(byId[id].lng).toBeLessThan(-76.52);
      expect(byId[id].lng).toBeGreaterThan(-76.55);
    }
    expect(HOME_MAP_LANDMARKS.filter((place) => place.group === 1)).toHaveLength(3);
    expect(HOME_MAP_LANDMARKS.filter((place) => place.group === 2)).toHaveLength(3);
  });

  it("keeps every pin on its coordinate and names on a fixed side", () => {
    const hi = { x: 420, y: 260 };
    const points = [
      { id: "food-lion", x: 180, y: 70, group: 1 as const, labelW: 86, labelH: 24 },
      { id: "major-league-builders", x: 250, y: 140, group: 1 as const, labelW: 168, labelH: 24 },
      { id: "bubba-n-franks", x: 280, y: 200, group: 1 as const, labelW: 128, labelH: 24 },
      { id: "hazelwood-bridge", x: 640, y: 460, group: 2 as const, labelW: 138, labelH: 24 },
      { id: "dollar-general", x: 520, y: 340, group: 2 as const, labelW: 118, labelH: 24 },
      { id: "24-seven-storage", x: 436, y: 278, group: 2 as const, labelW: 136, labelH: 24 },
      { id: "off-screen", x: -40, y: 200, group: 1 as const, labelW: 80, labelH: 24 },
    ];
    const placed = placeLandmarkCallouts(points, hi, { width: 860, height: 520 });
    expect(placed.find((item) => item.id === "off-screen")?.visible).toBe(false);
    const shown = placed.filter((item) => item.visible && item.labelVisible);
    expect(shown.map((item) => item.id)).toEqual(expect.arrayContaining([
      "food-lion",
      "major-league-builders",
      "bubba-n-franks",
      "hazelwood-bridge",
      "dollar-general",
      "24-seven-storage",
    ]));
    for (const item of shown) {
      const source = points.find((point) => point.id === item.id)!;
      expect(item.x).toBe(source.x);
      expect(item.y).toBe(source.y);
      if (source.group === 1) expect(item.labelX + item.labelW).toBeLessThanOrEqual(item.x + 4);
      else expect(item.labelX).toBeGreaterThanOrEqual(item.x - 4);
      expect(item.labelX).toBeGreaterThanOrEqual(0);
      expect(item.labelY).toBeGreaterThanOrEqual(0);
      expect(item.labelX + item.labelW).toBeLessThanOrEqual(860);
      expect(item.labelY + item.labelH).toBeLessThanOrEqual(520);
    }
    const boxes = shown.map((item) => ({ x: item.labelX, y: item.labelY, w: item.labelW, h: item.labelH, id: item.id }));
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        const hit = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect(hit, `${a.id} overlaps ${b.id}`).toBe(false);
      }
    }
  });

  it("hides a name that cannot sit beside its pin, and hides 24 Seven under Hi", () => {
    const edge = placeLandmarkCallouts([
      { id: "hazelwood-bridge", x: 300, y: 180, group: 2, labelW: 140, labelH: 24 },
    ], { x: 40, y: 40 }, { width: 320, height: 220 });
    expect(edge[0].visible).toBe(true);
    expect(edge[0].labelVisible).toBe(false);
    expect(edge[0].x).toBe(300);

    const buried = placeLandmarkCallouts([
      { id: "24-seven-storage", x: 108, y: 106, group: 2, labelW: 120, labelH: 24 },
    ], { x: 100, y: 100 }, { width: 400, height: 320 });
    expect(buried[0].visible).toBe(false);
    expect(buried[0].labelVisible).toBe(false);
  });
});

function mercY(lat: number) {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}

/** Approximate MapLibre fitBounds for the Carrollton padding used by the tile. */
function carrolltonScreen(width: number, height: number) {
  const pad = carrolltonPadding(width, height);
  const places = [HI_MAP_PLACE, ...HOME_MAP_LANDMARKS];
  const xs = places.map((place) => (place.lng + 180) / 360);
  const ys = places.map((place) => mercY(place.lat));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const world = 512;
  const scale = Math.min((width - pad.left - pad.right) / ((maxX - minX) * world), (height - pad.top - pad.bottom) / ((maxY - minY) * world));
  const centerX = ((minX + maxX) / 2) * world * scale;
  const centerY = ((minY + maxY) / 2) * world * scale;
  const project = (lng: number, lat: number) => ({
    x: ((lng + 180) / 360) * world * scale - centerX + width / 2,
    y: mercY(lat) * world * scale - centerY + height / 2,
  });
  return project;
}

describe("Carrollton framing", () => {
  const widths = [
    ["phone", 356, 256],
    ["desktop", 614, 560],
  ] as const;

  it.each(widths)("shows all six names without overlaps on %s", (_name, width, height) => {
    const project = carrolltonScreen(width, height);
    const hi = project(HI_MAP_PLACE.lng, HI_MAP_PLACE.lat);
    const points = HOME_MAP_LANDMARKS.map((place) => {
      const spot = project(place.lng, place.lat);
      const labelW = Math.min(124, place.name.length * 7.4 + 16);
      return { id: place.id, x: spot.x, y: spot.y, group: place.group, labelW, labelH: 24 };
    });
    const placed = placeLandmarkCallouts(points, hi, { width, height });
    const boxes = placed.filter((item) => item.labelVisible).map((item) => ({ id: item.id, x: item.labelX, y: item.labelY, w: item.labelW, h: item.labelH }));
    expect(boxes.length).toBeGreaterThanOrEqual(width >= 520 ? 5 : 3);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        const hit = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect(hit, `${a.id} overlaps ${b.id}`).toBe(false);
      }
      expect(boxes[i].x).toBeGreaterThanOrEqual(0);
      expect(boxes[i].y).toBeGreaterThanOrEqual(0);
      expect(boxes[i].x + boxes[i].w).toBeLessThanOrEqual(width);
      expect(boxes[i].y + boxes[i].h).toBeLessThanOrEqual(height);
    }
  });
});

describe("home map camera", () => {
  it("loops county, Carrollton, Hi, then a closer pitched view", () => {
    expect(HOME_MAP_STOPS).toEqual(["county", "carrollton", "hi", "hi3d"]);
    expect(HI_3D_ZOOM_DELTA).toBeCloseTo(Math.log2(1.5), 5);
    expect(mapSource).toContain("map.getZoom() + HI_3D_ZOOM_DELTA");
    expect(mapSource).toContain("document.fonts.ready");
    expect(HI_3D_PITCH).toBeGreaterThanOrEqual(55);
    expect(HI_3D_PITCH).toBeLessThanOrEqual(60);
    expect(HOME_MAP_TIMING.carrollton.holdMs).toBe(3000);
    expect(HOME_MAP_TIMING.county.flightMs).toBeGreaterThan(0);
    expect(CARROLLTON_PIN_ZOOM).toBeGreaterThan(10);
    expect(mapSource).toContain("prefers-reduced-motion: reduce");
    expect(mapSource).toContain("IntersectionObserver");
    expect(mapSource).toContain("visibilitychange");
    expect(mapSource).toContain('scrollZoom: false');
    expect(mapSource).toContain('"bottom-left"');
    expect(mapSource).toContain("hi_map_marker.svg");
    expect(mapSource).toContain('fill="#101D4B"');
    expect(mapSource).toContain("home-landmark-pin");
    expect(mapSource).toContain('addEventListener("focus"');
    expect(mapSource).toMatch(/addEventListener\("focus", \(\) => \{[\s\S]*pauseForInteraction\(\)/);
    expect(mapSource).toMatch(/addEventListener\("blur", \(\) => \{[\s\S]*queueResume\(\)/);
    expect(mapSource).toContain("fitCarrollton");
    expect(mapSource).toContain("carrolltonPadding");
    expect(mapSource).toContain("fitPhoneHi");
    expect(mapSource).toContain("fill-extrusion");
    expect(mapSource).toContain("HI_3D_PITCH");
    expect(mapSource).not.toContain("text-field");
    expect(mapSource).not.toContain("home-landmark-leader");
    expect(readFileSync("apps/web/src/app/HomePage.tsx", "utf8")).toContain("lg:text-5xl");
    expect(readFileSync("apps/web/src/app/HomePage.tsx", "utf8")).not.toContain("lg:text-7xl");
    const css = readFileSync("apps/web/src/app/globals.css", "utf8");
    expect(css).toContain("white-space: nowrap");
    expect(css).not.toContain("max-width: 9em");
    expect(css).toContain("-webkit-backdrop-filter: blur(14px) saturate(160%)");
    expect(css).toContain("backdrop-filter: blur(14px) saturate(160%)");
    expect(css).toContain("rgba(214, 220, 238, 0.4)");
    expect(css).toContain("inset 0 1px 0 rgba(255, 255, 255, 0.7)");
    expect(css).toContain("background-color: #ffffff");
    expect(css).toContain("animation: home-landmark-label-in 450ms ease-out both");
    expect(css).toContain("@keyframes home-landmark-label-in");
    expect(css).toMatch(/\.home-landmark-label \{[^}]*opacity: 1;/);
    expect(mapSource).toContain("animationDelay");
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.is-shown \.home-landmark-label \{\s*animation: none;/);
    const home = readFileSync("apps/web/src/app/HomePage.tsx", "utf8");
    expect(home).toContain("max-w-7xl");
    expect(home).toContain("lg:grid-cols-2");
    expect(mapSource).toContain("lg:h-[560px]");
    expect(mapSource).not.toContain("Carrollton Baptist");
  });
});
