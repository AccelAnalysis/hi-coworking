"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { HiLogo } from "@/components/HiLogo";
import { PUBLIC_MAP_LATITUDE, PUBLIC_MAP_LONGITUDE } from "@/lib/publicSite";
import {
  BRIDGE_TO_CARROLLTON,
  CARROLLTON_FROM_SOUTH,
  ISLE_OF_WIGHT_RING,
} from "@/lib/homeHeroGeometry";

/** OpenFreeMap Light. Glyphs and tiles come from that style document. */
export const OPENFREEMAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Turbopack rewrites the library URL, so the default worker path 404s and vector tiles never draw. */
const MAPLIBRE_WORKER_URL = "/vendor/maplibre-gl-worker.mjs";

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
type HeroCaption = "none" | "tagline" | "wordmark";

const FADE_MS = 700;
const TAGLINE_HOLD_MS = 2800;
const WORDMARK_HOLD_MS = 1600;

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
  const glyph = document.createElement("div");
  glyph.className = "hi-hero-pin-glyph hi-hero-pin-drop";
  const dot = document.createElement("span");
  dot.style.cssText = "display:block;width:12px;height:12px;margin:0 auto;border-radius:999px;background:#fff;border:2px solid #101D4B;box-shadow:0 1px 3px rgba(16,29,75,.4)";
  const label = document.createElement("span");
  label.textContent = name;
  label.style.cssText = "display:block;max-width:9.5rem;margin-top:3px;padding:1px 5px;border-radius:999px;background:rgba(255,255,255,.92);color:#101D4B;font-family:var(--font-dm-sans),DM Sans,Arial,sans-serif;font-size:10px;font-weight:650;line-height:1.25;text-align:center";
  glyph.append(dot, label);
  root.append(glyph);
  return root;
}

/** Open band under the nav and above the H1 card. The pin tip is the marker anchor, so it has to sit at the bottom of that band. */
function heroPinLayout(): { height: number; bottomPadding: number } | null {
  const header = document.querySelector("header");
  const nav = document.querySelector("nav");
  const card = document.querySelector("header h1")?.closest(".rounded-3xl");
  if (!(header instanceof HTMLElement) || !(nav instanceof HTMLElement) || !(card instanceof HTMLElement)) return null;
  const headerBox = header.getBoundingClientRect();
  const navBox = nav.getBoundingClientRect();
  const cardBox = card.getBoundingClientRect();
  const margin = 24;
  const top = Math.max(navBox.bottom, headerBox.top) + margin;
  const bottom = Math.min(cardBox.top, window.innerHeight) - margin;
  const height = Math.round(Math.max(160, bottom - top));
  const tipInMap = bottom - headerBox.top;
  const bottomPadding = Math.max(0, Math.round(headerBox.height - 2 * tipInMap));
  return { height, bottomPadding };
}

function pinImage(root: ParentNode | null | undefined): HTMLImageElement | null {
  const img = root?.querySelector("img");
  return img instanceof HTMLImageElement ? img : null;
}

function setPinFilled(root: ParentNode | null | undefined, filled: boolean) {
  const img = pinImage(root);
  if (!img) return;
  if (!filled) {
    img.classList.remove("hi-hero-pin-fill");
    return;
  }
  const nav = document.querySelector("nav");
  const card = document.querySelector("header h1")?.closest(".rounded-3xl");
  const margin = 28;
  let height = 240;
  if (nav instanceof HTMLElement && card instanceof HTMLElement) {
    const tip = img.getBoundingClientRect().bottom;
    const navBottom = nav.getBoundingClientRect().bottom;
    const cardTop = card.getBoundingClientRect().top;
    const lowestTip = Math.min(tip, cardTop - margin);
    height = Math.max(160, Math.round(lowestTip - navBottom - margin));
  }
  img.style.setProperty("--hi-hero-pin-max", `${height}px`);
  img.classList.add("hi-hero-pin-fill");
}

function setPinHidden(root: ParentNode | null | undefined, hidden: boolean) {
  pinImage(root)?.classList.toggle("hi-hero-pin-concealed", hidden);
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

/** MapLibre's compact mode still opens the <details> and adds maplibregl-compact-show on first layout. Close it so the control loads as the "i". */
function collapseAttribution(map: maplibregl.Map) {
  const attrib = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
  if (!(attrib instanceof HTMLElement)) return;
  attrib.classList.add("maplibregl-compact");
  attrib.classList.remove("maplibregl-compact-show");
  if (attrib instanceof HTMLDetailsElement) attrib.open = false;
  attrib.removeAttribute("open");
}

function fitMap(node: HTMLElement, map: maplibregl.Map) {
  const parent = node.parentElement;
  if (parent && node.clientHeight < 8 && parent.clientHeight > 0) {
    node.style.width = `${parent.clientWidth}px`;
    node.style.height = `${parent.clientHeight}px`;
  }
  map.resize();
}

export function HomeHeroMap() {
  const ref = useRef<HTMLDivElement>(null);
  const [caption, setCaption] = useState<HeroCaption>("none");

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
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
    mountMapLibre(node, tour);

    return () => {
      stopped = true;
      window.clearTimeout(resumeTimer);
      setCaption("none");
      cleanups.forEach((fn) => fn());
    };
  }, []);

  return (
    <div className="absolute inset-0 h-full w-full">
      <div
        ref={ref}
        className="hi-hero-map h-full w-full"
        style={{ height: "100%", width: "100%" }}
        data-testid="home-hero-map"
        role="img"
        aria-label="Map of Isle of Wight County with Hi Coworking in Carrollton"
      />
      <HeroCaptions caption={caption} />
    </div>
  );
}

function HeroCaptions({ caption }: { caption: HeroCaption }) {
  const place = "pointer-events-none absolute left-1/2 top-[16%] z-20 -translate-x-1/2 transition-opacity duration-700";
  return (
    <div className="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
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

type Tour = {
  reduced: boolean;
  sleep: (ms: number) => Promise<void>;
  hold: () => void;
  release: () => void;
  cleanups: Array<() => void>;
  isStopped: () => boolean;
  setCaption: (caption: HeroCaption) => void;
};

/** Tagline on the filled pin, then the pin's Hi leaves, then the lockup, then the lockup leaves as the county zoom starts. */
async function playCloseCaptions(tour: Tour, hi: HTMLElement) {
  tour.setCaption("tagline");
  await tour.sleep(FADE_MS + TAGLINE_HOLD_MS);
  if (tour.isStopped()) return;
  tour.setCaption("none");
  await tour.sleep(FADE_MS);
  if (tour.isStopped()) return;
  setPinHidden(hi, true);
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

function mountMapLibre(node: HTMLElement, tour: Tour) {
  maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);
  const map = new maplibregl.Map({
    container: node,
    style: OPENFREEMAP_LIGHT_STYLE,
    center: COUNTY,
    zoom: 9.15,
    pitch: 0,
    bearing: 0,
    maxPitch: 85,
    attributionControl: { compact: true },
    canvasContextAttributes: { antialias: true },
  });
  map.dragRotate.enable();
  map.touchZoomRotate.enable();
  tour.cleanups.push(() => map.remove());
  const resize = () => {
    if (tour.isStopped()) return;
    fitMap(node, map);
  };
  requestAnimationFrame(() => {
    resize();
    requestAnimationFrame(resize);
  });
  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(node);
  if (node.parentElement) resizeObserver.observe(node.parentElement);
  tour.cleanups.push(() => resizeObserver.disconnect());
  const collapse = () => collapseAttribution(map);
  collapse();
  requestAnimationFrame(collapse);
  for (const delay of [0, 50, 400, 1200]) {
    const timer = window.setTimeout(collapse, delay);
    tour.cleanups.push(() => window.clearTimeout(timer));
  }
  bindPointerPause(node, tour);
  for (const event of ["dragstart", "zoomstart", "rotatestart", "pitchstart"] as const) {
    map.on(event, tour.hold);
  }
  for (const event of ["dragend", "zoomend", "rotateend", "pitchend"] as const) {
    map.on(event, tour.release);
  }
  map.on("load", () => {
    resize();
    collapseAttribution(map);
  });
  map.on("error", (event) => {
    if (map.loaded() || node.parentElement?.querySelector("[data-hero-map-error]")) return;
    const message = event.error instanceof Error ? event.error.message : "";
    if (!/webgl|style/i.test(message)) return;
    const note = document.createElement("p");
    note.dataset.heroMapError = "true";
    note.className = "absolute left-4 top-24 z-[2] max-w-sm rounded-2xl bg-white/95 px-4 py-3 text-sm text-[#101D4B] shadow-lg";
    note.textContent = `Map could not draw. ${message}`;
    node.parentElement?.append(note);
  });

  const hi = hiElement();
  const hiMarker = new maplibregl.Marker({ element: hi, anchor: "bottom" }).setLngLat(HI).addTo(map);
  const landmarks: maplibregl.Marker[] = [];

  const fly = (center: LngLat, zoom: number, pitch: number, bearing: number, duration: number, bottomPadding = 0) => new Promise<void>((resolve) => {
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
    map.flyTo({
      center,
      zoom,
      pitch,
      bearing,
      duration,
      essential: true,
      padding: { top: 0, right: 0, bottom: bottomPadding, left: 0 },
    });
    window.setTimeout(finish, duration + 500);
  });

  map.on("load", () => {
    collapseAttribution(map);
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
      paint: { "line-color": "#101D4B", "line-width": 4, "line-opacity": 0 },
    });
    if (!map.getLayer("hi-buildings-3d")) {
      map.addLayer({
        id: "hi-buildings-3d",
        type: "fill-extrusion",
        source: "openmaptiles",
        "source-layer": "building",
        minzoom: 15,
        paint: {
          "fill-extrusion-color": "#d5d5d0",
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 0],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.6,
        },
      });
    }
    if (!tour.reduced) void runTour(map, hi, hiMarker, landmarks, fly, tour);
  });
}

async function runTour(
  map: maplibregl.Map,
  hi: HTMLDivElement,
  hiMarker: maplibregl.Marker,
  landmarks: maplibregl.Marker[],
  fly: (center: LngLat, zoom: number, pitch: number, bearing: number, duration: number, bottomPadding?: number) => Promise<void>,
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
    setPinHidden(hi, false);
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
      const marker = new maplibregl.Marker({ element: landmarkElement(place.name), anchor: "bottom" })
        .setLngLat([place.lng, place.lat])
        .addTo(map);
      landmarks.push(marker);
      await tour.sleep(340);
    }
    hi.querySelector("img")?.classList.add("hi-hero-pin-pulse");
    await tour.sleep(1000);
    hi.querySelector("img")?.classList.remove("hi-hero-pin-pulse");
    const layout = heroPinLayout();
    const pad = layout?.bottomPadding ?? 0;
    await fly(HI, 14.6, 60, -18, 1800, pad);
    setPinFilled(hi, true);
    await fly(HI, 18.6, 64, -8, 2000, pad);
    await playCloseCaptions(tour, hi);
    if (tour.isStopped()) return;
    tour.setCaption("none");
    setPinHidden(hi, false);
    setPinFilled(hi, false);
    await fly(COUNTY, 9.15, 0, 0, 2400, 0);
  }
}
