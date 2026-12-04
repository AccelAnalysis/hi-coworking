"use client";

import { useEffect, useRef, useState } from "react";
import { HiLogo } from "@/components/HiLogo";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { PUBLIC_MAP_LATITUDE, PUBLIC_MAP_LONGITUDE } from "@/lib/publicSite";
import {
  BRIDGE_TO_CARROLLTON,
  CARROLLTON_FROM_SOUTH,
  ISLE_OF_WIGHT_RING,
} from "@/lib/homeHeroGeometry";

const HI: [number, number] = [PUBLIC_MAP_LONGITUDE, PUBLIC_MAP_LATITUDE];

/** Far to near, north approach then the other approach. Dropped before the 3D close. */
const LANDMARKS: { name: string; lng: number; lat: number }[] = [
  { name: "Carrollton Baptist Church", lng: -76.534405, lat: 36.948230 },
  { name: "Publix", lng: -76.534391, lat: 36.942712 },
  { name: "Carrollton Volunteer Fire Department", lng: -76.531059, lat: 36.934578 },
  { name: "United States Postal Service", lng: -76.528313, lat: 36.933231 },
  { name: "Finley's General Store", lng: -76.522350, lat: 36.930966 },
  { name: "Billboard", lng: -76.521719, lat: 36.930128 },
  { name: "Ebenezer United Methodist Church", lng: -76.498271, lat: 36.910360 },
  { name: "Sidney Bertram Hazelwood Sr Bridge", lng: -76.503871, lat: 36.914122 },
  { name: "Troy Marine", lng: -76.513137, lat: 36.921311 },
  { name: "Dollar General", lng: -76.516646, lat: 36.924428 },
  { name: "Clayton's Auto Parts", lng: -76.518930, lat: 36.926997 },
  { name: "Sherry Vincent - State Farm Insurance Agent", lng: -76.519751, lat: 36.927931 },
  { name: "24 Seven Storage", lng: -76.520029, lat: 36.928139 },
];

type LngLat = [number, number];

function countyCenter(): LngLat {
  let minLng = 180;
  let maxLng = -180;
  let minLat = 90;
  let maxLat = -90;
  for (const [lng, lat] of ISLE_OF_WIGHT_RING) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

const COUNTY = countyCenter();

function lineCollection(lines: LngLat[][]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: lines.map((coordinates) => ({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates },
    })),
  };
}

function countyCollection(): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "Isle of Wight County" },
        geometry: { type: "Polygon", coordinates: [ISLE_OF_WIGHT_RING] },
      },
    ],
  };
}

function landmarkElement(name: string): HTMLDivElement {
  const root = document.createElement("div");
  root.className = "hi-hero-pin-glyph hi-hero-pin-drop";
  const dot = document.createElement("span");
  dot.style.cssText = "display:block;width:12px;height:12px;margin:0 auto;border-radius:999px;background:#fff;border:2px solid #101D4B;box-shadow:0 1px 3px rgba(16,29,75,.4)";
  const label = document.createElement("span");
  label.textContent = name;
  label.style.cssText = "display:block;max-width:9.5rem;margin-top:3px;padding:1px 5px;border-radius:999px;background:rgba(255,255,255,.92);color:#101D4B;font-family:var(--font-dm-sans),DM Sans,Arial,sans-serif;font-size:10px;font-weight:650;line-height:1.25;text-align:center";
  root.append(dot, label);
  return root;
}

function setPinFilled(root: ParentNode | null | undefined, filled: boolean) {
  root?.querySelector("img")?.classList.toggle("hi-hero-pin-fill", filled);
}

function hiElement(): HTMLDivElement {
  const root = document.createElement("div");
  const glyph = document.createElement("img");
  glyph.src = "/images/hi_map_marker.svg";
  glyph.alt = "";
  glyph.width = 48;
  glyph.height = 61;
  glyph.className = "hi-hero-pin-glyph";
  glyph.draggable = false;
  root.append(glyph);
  return root;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HomeHeroMap() {
  const ref = useRef<HTMLDivElement>(null);
  const [caption, setCaption] = useState<HeroCaption>("none");

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
    const reduced = prefersReducedMotion();
    let stopped = false;
    let holding = false;
    let onScreen = true;
    let tabVisible = document.visibilityState !== "hidden";
    let resumeTimer = 0;
    const cleanups: Array<() => void> = [];

    const paused = () => holding || !onScreen || !tabVisible;

    const sleep = (ms: number) => new Promise<void>((resolve) => {
      const step = 80;
      let left = ms;
      const tick = () => {
        if (stopped) {
          resolve();
          return;
        }
        if (paused()) {
          window.setTimeout(tick, step);
          return;
        }
        left -= step;
        if (left <= 0) resolve();
        else window.setTimeout(tick, step);
      };
      tick();
    });

    const hold = () => {
      holding = true;
      window.clearTimeout(resumeTimer);
    };
    const release = () => {
      window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(() => {
        holding = false;
      }, 1600);
    };

    const observer = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
    }, { threshold: 0.2 });
    observer.observe(node);
    cleanups.push(() => observer.disconnect());

    const onVisibility = () => {
      tabVisible = document.visibilityState !== "hidden";
    };
    document.addEventListener("visibilitychange", onVisibility);
    cleanups.push(() => document.removeEventListener("visibilitychange", onVisibility));

    const tour: Tour = {
      reduced,
      sleep,
      hold,
      release,
      cleanups,
      isStopped: () => stopped,
      setCaption,
    };
    if (token) {
      mountMapbox(node, token, tour);
    } else {
      mountLeaflet(node, tour);
    }

    return () => {
      stopped = true;
      window.clearTimeout(resumeTimer);
      setCaption("none");
      cleanups.forEach((fn) => fn());
    };
  }, []);

  return (
    <div className="absolute inset-0">
      <div
        ref={ref}
        className="absolute inset-0"
        data-testid="home-hero-map"
        role="img"
        aria-label="Map of Isle of Wight County with Hi Coworking in Carrollton"
      />
      <HeroCaptions caption={caption} />
    </div>
  );
}

function HeroCaptions({ caption }: { caption: HeroCaption }) {
  const place = "pointer-events-none absolute left-1/2 top-[16%] -translate-x-1/2 transition-opacity duration-700";
  return (
    <div className="pointer-events-none absolute inset-0 z-[1]" aria-hidden="true">
      <p
        data-testid="hero-tagline-overlay"
        className={`${place} w-[min(92vw,40rem)] rounded-3xl bg-white/90 px-6 py-5 text-center font-display text-4xl font-semibold leading-tight text-[#101D4B] shadow-xl shadow-[#101D4B]/10 md:text-6xl ${caption === "tagline" ? "opacity-100" : "opacity-0"}`}
      >
        Big ideas. Intimate space.
      </p>
      <div
        data-testid="hero-wordmark-overlay"
        className={`${place} hi-hero-wordmark ${caption === "wordmark" ? "opacity-100" : "opacity-0"}`}
      >
        <HiLogo tone="light" size={96} withWordmark />
      </div>
    </div>
  );
}

type HeroCaption = "none" | "tagline" | "wordmark";

const FADE_MS = 700;
const TAGLINE_HOLD_MS = 1400;
const WORDMARK_HOLD_MS = 1600;

type Tour = {
  reduced: boolean;
  sleep: (ms: number) => Promise<void>;
  hold: () => void;
  release: () => void;
  cleanups: Array<() => void>;
  isStopped: () => boolean;
  setCaption: (caption: HeroCaption) => void;
};

/** After the marker fills the view: tagline, then the Hi wordmark, then clear it as the county zoom starts. */
async function playCloseCaptions(tour: Tour) {
  tour.setCaption("tagline");
  await tour.sleep(FADE_MS + TAGLINE_HOLD_MS);
  if (tour.isStopped()) return;
  tour.setCaption("none");
  await tour.sleep(FADE_MS);
  if (tour.isStopped()) return;
  tour.setCaption("wordmark");
  await tour.sleep(FADE_MS + WORDMARK_HOLD_MS);
}

function bindPointerPause(target: HTMLElement, tour: Tour) {
  const down = () => tour.hold();
  const up = () => tour.release();
  target.addEventListener("pointerdown", down);
  target.addEventListener("wheel", down, { passive: true });
  window.addEventListener("pointerup", up);
  tour.cleanups.push(() => {
    target.removeEventListener("pointerdown", down);
    target.removeEventListener("wheel", down);
    window.removeEventListener("pointerup", up);
  });
}

function mountMapbox(node: HTMLElement, token: string, tour: Tour) {
  mapboxgl.accessToken = token;
  const map = new mapboxgl.Map({
    container: node,
    style: "mapbox://styles/mapbox/light-v11",
    center: COUNTY,
    zoom: 9.15,
    pitch: 0,
    bearing: 0,
    attributionControl: true,
    antialias: true,
  });
  map.dragRotate.enable();
  map.touchZoomRotate.enable();
  tour.cleanups.push(() => map.remove());
  bindPointerPause(node, tour);
  for (const event of ["dragstart", "zoomstart", "rotatestart", "pitchstart"] as const) {
    map.on(event, tour.hold);
  }
  for (const event of ["dragend", "zoomend", "rotateend", "pitchend"] as const) {
    map.on(event, tour.release);
  }

  const hi = hiElement();
  const hiMarker = new mapboxgl.Marker({ element: hi, anchor: "bottom" }).setLngLat(HI).addTo(map);
  const landmarks: mapboxgl.Marker[] = [];

  const fly = (center: LngLat, zoom: number, pitch: number, bearing: number, duration: number) => new Promise<void>((resolve) => {
    if (tour.isStopped()) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    map.once("moveend", finish);
    map.flyTo({ center, zoom, pitch, bearing, duration, essential: true });
    window.setTimeout(finish, duration + 500);
  });

  map.on("load", () => {
    map.addSource("iow-county", { type: "geojson", data: countyCollection() });
    map.addLayer({
      id: "iow-fill",
      type: "fill",
      source: "iow-county",
      paint: { "fill-color": "#101D4B", "fill-opacity": 0.08 },
    });
    map.addLayer({
      id: "iow-line",
      type: "line",
      source: "iow-county",
      paint: { "line-color": "#101D4B", "line-width": 2 },
    });
    map.addSource("approach-roads", {
      type: "geojson",
      data: lineCollection([BRIDGE_TO_CARROLLTON, CARROLLTON_FROM_SOUTH]),
    });
    map.addLayer({
      id: "approach-roads",
      type: "line",
      source: "approach-roads",
      paint: { "line-color": "#101D4B", "line-width": 4, "line-opacity": tour.reduced ? 0 : 0 },
    });
    if (!map.getLayer("3d-buildings")) {
      map.addLayer({
        id: "3d-buildings",
        source: "composite",
        "source-layer": "building",
        filter: ["==", ["get", "extrude"], "true"],
        type: "fill-extrusion",
        minzoom: 15,
        paint: {
          "fill-extrusion-color": "#c5cadb",
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "min_height"],
          "fill-extrusion-opacity": 0.55,
        },
      });
    }
    if (!tour.reduced) void runMapbox(map, hi, hiMarker, landmarks, fly, tour);
  });
}

async function runMapbox(
  map: mapboxgl.Map,
  hi: HTMLDivElement,
  hiMarker: mapboxgl.Marker,
  landmarks: mapboxgl.Marker[],
  fly: (center: LngLat, zoom: number, pitch: number, bearing: number, duration: number) => Promise<void>,
  tour: Tour,
) {
  const showRoads = (opacity: number) => {
    if (map.getLayer("approach-roads")) map.setPaintProperty("approach-roads", "line-opacity", opacity);
  };
  const clearLandmarks = () => {
    landmarks.forEach((marker) => marker.remove());
    landmarks.length = 0;
  };
  while (!tour.isStopped()) {
    tour.setCaption("none");
    setPinFilled(hi, false);
    clearLandmarks();
    showRoads(0);
    hiMarker.setLngLat(HI);
    await fly(COUNTY, 9.15, 0, 0, 1600);
    showRoads(0.95);
    await tour.sleep(1500);
    await fly(HI, 13.05, 0, 0, 2200);
    for (const place of LANDMARKS) {
      if (tour.isStopped()) return;
      const marker = new mapboxgl.Marker({ element: landmarkElement(place.name), anchor: "bottom" })
        .setLngLat([place.lng, place.lat])
        .addTo(map);
      landmarks.push(marker);
      await tour.sleep(340);
    }
    hi.querySelector("img")?.classList.add("hi-hero-pin-pulse");
    await tour.sleep(1000);
    hi.querySelector("img")?.classList.remove("hi-hero-pin-pulse");
    await fly(HI, 14.6, 60, -18, 1800);
    setPinFilled(hi, true);
    await fly(HI, 18.6, 64, -8, 2000);
    await playCloseCaptions(tour);
    if (tour.isStopped()) return;
    tour.setCaption("none");
    setPinFilled(hi, false);
    await fly(COUNTY, 9.15, 0, 0, 2400);
  }
}

function mountLeaflet(node: HTMLElement, tour: Tour) {
  const map = L.map(node, {
    zoomControl: true,
    attributionControl: true,
    scrollWheelZoom: true,
  }).setView([COUNTY[1], COUNTY[0]], 9.15);
  tour.cleanups.push(() => map.remove());
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
  L.geoJSON(countyCollection() as GeoJSON.GeoJsonObject, {
    style: { color: "#101D4B", weight: 2, fillColor: "#101D4B", fillOpacity: 0.08 },
  }).addTo(map);
  const roads = L.geoJSON(lineCollection([BRIDGE_TO_CARROLLTON, CARROLLTON_FROM_SOUTH]) as GeoJSON.GeoJsonObject, {
    style: { color: "#101D4B", weight: 4, opacity: 0 },
  }).addTo(map);
  const hiIcon = L.divIcon({
    className: "",
    html: hiElement(),
    iconSize: [48, 61],
    iconAnchor: [24, 61],
  });
  const hiMarker = L.marker([HI[1], HI[0]], { icon: hiIcon, zIndexOffset: 1000 }).addTo(map);
  const landmarks: L.Marker[] = [];
  bindPointerPause(node, tour);
  map.on("dragstart zoomstart", tour.hold);
  map.on("dragend zoomend", tour.release);

  const fly = (center: LngLat, zoom: number) => new Promise<void>((resolve) => {
    if (tour.isStopped()) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    map.once("moveend", finish);
    map.flyTo([center[1], center[0]], zoom, { duration: 1.8 });
    window.setTimeout(finish, 2300);
  });

  if (tour.reduced) return;

  const loop = async () => {
    while (!tour.isStopped()) {
      tour.setCaption("none");
      setPinFilled(hiMarker.getElement(), false);
      landmarks.forEach((marker) => marker.remove());
      landmarks.length = 0;
      roads.setStyle({ opacity: 0 });
      await fly(COUNTY, 9.15);
      roads.setStyle({ opacity: 0.95 });
      await tour.sleep(1500);
      await fly(HI, 13.05);
      for (const place of LANDMARKS) {
        if (tour.isStopped()) return;
        const icon = L.divIcon({
          className: "",
          html: landmarkElement(place.name),
          iconSize: [150, 48],
          iconAnchor: [75, 14],
        });
        landmarks.push(L.marker([place.lat, place.lng], { icon }).addTo(map));
        await tour.sleep(340);
      }
      hiMarker.getElement()?.querySelector("img")?.classList.add("hi-hero-pin-pulse");
      await tour.sleep(1000);
      hiMarker.getElement()?.querySelector("img")?.classList.remove("hi-hero-pin-pulse");
      await fly(HI, 16);
      setPinFilled(hiMarker.getElement(), true);
      await fly(HI, 18);
      await playCloseCaptions(tour);
      if (tour.isStopped()) return;
      tour.setCaption("none");
      setPinFilled(hiMarker.getElement(), false);
      await fly(COUNTY, 9.15);
    }
  };
  void loop();
}
