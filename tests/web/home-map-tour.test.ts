import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CARROLLTON_PIN_ZOOM,
  HI_3D_PITCH,
  HI_3D_ZOOM,
  HI_MAP_PLACE,
  HI_ZOOM,
  HOME_MAP_LANDMARKS,
  HOME_MAP_STOPS,
  HOME_MAP_TIMING,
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

  it("keeps all six names on screen and shifts 24 Seven off the Hi pin", () => {
    const hi = { x: 420, y: 260 };
    const placed = placeLandmarkCallouts([
      { id: "food-lion", x: 180, y: 40, group: 1, labelW: 86, labelH: 24 },
      { id: "major-league-builders", x: 140, y: 110, group: 1, labelW: 168, labelH: 24 },
      { id: "bubba-n-franks", x: 300, y: 170, group: 1, labelW: 128, labelH: 24 },
      { id: "hazelwood-bridge", x: 620, y: 430, group: 2, labelW: 138, labelH: 24 },
      { id: "dollar-general", x: 500, y: 340, group: 2, labelW: 118, labelH: 24 },
      { id: "24-seven-storage", x: 428, y: 268, group: 2, labelW: 136, labelH: 24 },
    ], hi, { width: 860, height: 520 });
    expect(placed.map((item) => item.id).sort()).toEqual([
      "24-seven-storage",
      "bubba-n-franks",
      "dollar-general",
      "food-lion",
      "hazelwood-bridge",
      "major-league-builders",
    ]);
    const storage = placed.find((item) => item.id === "24-seven-storage")!;
    expect(Math.hypot(storage.pinX - hi.x, storage.pinY - hi.y)).toBeGreaterThan(60);
    expect(Math.hypot(storage.pinX - storage.anchorX, storage.pinY - storage.anchorY)).toBeGreaterThan(60);
    const food = placed.find((item) => item.id === "food-lion")!;
    expect(food.labelX + food.labelW).toBeLessThan(food.pinX);
    const general = placed.find((item) => item.id === "dollar-general")!;
    expect(general.labelX).toBeGreaterThan(general.pinX);
    for (const item of placed) {
      const label = { x: item.labelX, y: item.labelY, w: item.labelW, h: item.labelH };
      const hiBox = { x: hi.x - 18, y: hi.y - 46, w: 36, h: 46 };
      const gap = 4;
      const hitsHi = label.x < hiBox.x + hiBox.w + gap && label.x + label.w + gap > hiBox.x
        && label.y < hiBox.y + hiBox.h + gap && label.y + label.h + gap > hiBox.y;
      expect(hitsHi).toBe(false);
    }
  });
});

describe("home map camera", () => {
  it("loops county, Carrollton, Hi, then a closer pitched view", () => {
    expect(HOME_MAP_STOPS).toEqual(["county", "carrollton", "hi", "hi3d"]);
    expect(HI_3D_ZOOM - HI_ZOOM).toBeCloseTo(0.6, 5);
    expect(HI_3D_PITCH).toBeGreaterThanOrEqual(55);
    expect(HI_3D_PITCH).toBeLessThanOrEqual(60);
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
    expect(mapSource).toContain("fill-extrusion");
    expect(mapSource).toContain("HI_3D_PITCH");
    expect(mapSource).not.toContain("text-field");
    const css = readFileSync("apps/web/src/app/globals.css", "utf8");
    expect(css).toContain("-webkit-backdrop-filter: blur(10px)");
    expect(css).toContain("backdrop-filter: blur(10px)");
    expect(css).toContain("background-color: #ffffff");
    const home = readFileSync("apps/web/src/app/HomePage.tsx", "utf8");
    expect(home).toContain("max-w-7xl");
    expect(home).toContain("lg:grid-cols-2");
    expect(mapSource).toContain("lg:h-[560px]");
    expect(mapSource).not.toContain("Carrollton Baptist");
  });
});
