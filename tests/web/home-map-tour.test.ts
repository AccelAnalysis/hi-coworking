import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CARROLLTON_PIN_ZOOM,
  HI_MAP_PLACE,
  HOME_MAP_LANDMARKS,
  HOME_MAP_STOPS,
  HOME_MAP_TIMING,
  visibleLandmarkIds,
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

  it("hides a pin that would cover Hi or another pin", () => {
    const hi = { x: 100, y: 100 };
    const ids = visibleLandmarkIds([
      { id: "food-lion", x: 20, y: 20, group: 1 },
      { id: "on-hi", x: 108, y: 104, group: 2 },
      { id: "stacked", x: 24, y: 28, group: 1 },
      { id: "dollar-general", x: 180, y: 160, group: 2 },
    ], hi, 30);
    expect(ids).toEqual(["food-lion", "dollar-general"]);
  });
});

describe("home map camera", () => {
  it("loops county, Carrollton, then Hi, and reveals pins only after the Carrollton zoom", () => {
    expect(HOME_MAP_STOPS).toEqual(["county", "carrollton", "hi"]);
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
    expect(mapSource).not.toContain("text-field");
    expect(mapSource).not.toContain("Carrollton Baptist");
  });
});
