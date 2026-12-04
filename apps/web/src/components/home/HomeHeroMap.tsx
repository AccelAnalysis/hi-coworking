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

const FADE_MS = 1400;
const TAGLINE_HOLD_MS = 5600;
const WORDMARK_HOLD_MS = 3200;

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
  glyph.style.position = "relative";
  const dot = document.createElement("span");
  dot.style.cssText = "display:block;width:8px;height:8px;border-radius:999px;background:#101D4B";
  const label = document.createElement("span");
  label.className = "hi-hero-pin-label";
  label.textContent = name;
  label.style.cssText = "position:absolute;left:50%;top:calc(100% + 2px);transform:translateX(-50%);max-width:9.5rem;padding:0;background:none;color:#101D4B;font-family:var(--font-dm-sans),DM Sans,Arial,sans-serif;font-size:11px;font-weight:600;line-height:1.25;text-align:center;white-space:normal;text-shadow:0 0 2px #fff, 0 1px 2px rgba(255,255,255,.95)";
  glyph.append(dot, label);
  root.append(glyph);
  return root;
}

type Box = { left: number; top: number; right: number; bottom: number };

function boxesHit(a: Box, b: Box) {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

function outsideAmount(box: Box, bounds: Box) {
  return Math.max(0, bounds.left - box.left)
    + Math.max(0, bounds.top - box.top)
    + Math.max(0, box.right - bounds.right)
    + Math.max(0, box.bottom - bounds.bottom);
}

/** Place each name beside its own dot, inside the map, with a gap from the small Hi pin. */
function nudgeLandmarkLabels(map: maplibregl.Map, hi: HTMLElement, markers: maplibregl.Marker[]) {
  const mapBox = map.getContainer().getBoundingClientRect();
  const pinEl = hi.querySelector(".hi-hero-pin-small");
  if (!(pinEl instanceof HTMLElement)) return;
  const pin = pinEl.getBoundingClientRect();
  const gap = 12;
  const pinBox = { left: pin.left - gap, top: pin.top - gap, right: pin.right + gap, bottom: pin.bottom + gap };
  const inset = 8;
  const bounds = {
    left: mapBox.left + inset,
    top: mapBox.top + inset,
    right: mapBox.right - inset,
    bottom: mapBox.bottom - inset,
  };
  const pinCx = pin.left + pin.width / 2;
  const pinCy = pin.top + pin.height / 2;
  const dirs: Array<[number, number]> = [
    [1, 0], [-1, 0], [0, -1], [0, 1],
    [1, -1], [-1, -1], [1, 1], [-1, 1],
  ];
  const placed: Box[] = [];
  for (const marker of markers) {
    const root = marker.getElement();
    const label = root.querySelector(".hi-hero-pin-label");
    if (!(label instanceof HTMLElement)) continue;
    label.style.position = "absolute";
    label.style.maxWidth = "9.5rem";
    label.style.width = "max-content";
    label.style.whiteSpace = "normal";
    label.style.right = "auto";
    label.style.bottom = "auto";
    label.style.transform = "none";
    label.style.left = "0px";
    label.style.top = "0px";
    const lw = label.offsetWidth;
    const lh = label.offsetHeight;
    const dot = root.getBoundingClientRect();
    const awayX = Math.sign((dot.left + dot.width / 2) - pinCx) || 1;
    const awayY = Math.sign((dot.top + dot.height / 2) - pinCy) || -1;
    const ordered = [...dirs].sort((a, b) => (b[0] * awayX + b[1] * awayY) - (a[0] * awayX + a[1] * awayY));
    let chosen: { left: number; top: number } | null = null;
    let bestScore = Infinity;
    let bestPos = { left: 10, top: 12 };
    for (const dist of [10, 22, 36, 52, 72, 96, 128, 168]) {
      for (const [dx, dy] of ordered) {
        let left = 4 - lw / 2;
        let top = 4 - lh / 2;
        if (dx > 0) left = 8 + dist;
        else if (dx < 0) left = -dist - lw;
        if (dy > 0) top = 8 + dist;
        else if (dy < 0) top = -dist - lh;
        const rect = { left: dot.left + left, top: dot.top + top, right: dot.left + left + lw, bottom: dot.top + top + lh };
        const outside = outsideAmount(rect, bounds);
        const hit = boxesHit(rect, pinBox) || placed.some((other) => boxesHit(rect, other));
        if (!hit && outside === 0) {
          chosen = { left, top };
          placed.push(rect);
          break;
        }
        const score = (hit ? 100000 : 0) + outside * 20 + dist;
        if (score < bestScore) {
          bestScore = score;
          bestPos = { left, top };
        }
      }
      if (chosen) break;
    }
    const pos = chosen ?? bestPos;
    if (!chosen) {
      placed.push({
        left: dot.left + pos.left,
        top: dot.top + pos.top,
        right: dot.left + pos.left + lw,
        bottom: dot.top + pos.top + lh,
      });
    }
    label.style.left = `${pos.left}px`;
    label.style.top = `${pos.top}px`;
    label.style.textAlign = pos.left < 0 ? "right" : "left";
  }
}

/** Navy speech-bubble mark. The tail tip is the lower-left of the viewBox. */
const MARK_W = 866;
const MARK_H = 834;
const TAIL_X = 8.22 / MARK_W;
const TAIL_Y = 830.43 / MARK_H;

type MapPad = { top: number; right: number; bottom: number; left: number };
const NO_PAD: MapPad = { top: 0, right: 0, bottom: 0, left: 0 };

/** Fit the whole bubble, tail included, in the map under the nav. The camera focal point is the tail. */
function heroPinLayout(): { height: number; width: number; padding: MapPad } | null {
  const header = document.querySelector("header");
  if (!(header instanceof HTMLElement)) return null;
  const nav = document.querySelector("nav");
  const headerBox = header.getBoundingClientRect();
  const navBottom = nav instanceof HTMLElement ? nav.getBoundingClientRect().bottom : 0;
  const margin = 18;
  const visibleTop = Math.max(headerBox.top, navBottom) + margin;
  const visibleBottom = Math.min(headerBox.bottom, window.innerHeight) - margin;
  const visibleLeft = margin;
  const gapH = visibleBottom - visibleTop;
  const gapW = window.innerWidth - margin * 2;
  if (gapH < 120 || gapW < 80) return null;
  const height = Math.round(Math.min(gapH, gapW * (MARK_H / MARK_W)));
  const width = height * (MARK_W / MARK_H);
  const bubbleLeft = visibleLeft + (gapW - width) / 2;
  const bubbleTop = visibleTop + (gapH - height) / 2;
  const tailX = bubbleLeft + TAIL_X * width;
  const tailY = bubbleTop + TAIL_Y * height;
  const tipX = tailX - headerBox.left;
  const tipY = tailY - headerBox.top;
  const yDelta = Math.round(2 * tipY - headerBox.height);
  const xDelta = Math.round(2 * tipX - headerBox.width);
  return {
    height,
    width,
    padding: {
      top: Math.max(0, yDelta),
      bottom: Math.max(0, -yDelta),
      left: Math.max(0, xDelta),
      right: Math.max(0, -xDelta),
    },
  };
}

function setPinFilled(root: HTMLElement | null | undefined, filled: boolean) {
  if (!root) return;
  const brand = root.querySelector(".hi-hero-pin-brand");
  if (!(brand instanceof HTMLImageElement)) return;
  if (!filled) {
    root.classList.remove("is-filled");
    return;
  }
  const layout = heroPinLayout();
  const height = layout?.height ?? 240;
  const width = height * (MARK_W / MARK_H);
  brand.style.setProperty("max-width", "none", "important");
  brand.style.setProperty("max-height", "none", "important");
  brand.style.setProperty("width", `${width}px`, "important");
  brand.style.setProperty("height", `${height}px`, "important");
  brand.style.setProperty("transform-origin", `${TAIL_X * 100}% ${TAIL_Y * 100}%`);
  // Tail sits on the bottom-center of the small pin, which is the marker anchor.
  brand.style.left = `${24 - TAIL_X * width}px`;
  brand.style.top = `${61 - TAIL_Y * height}px`;
  root.classList.add("is-filled");
}

function setPinHidden(root: HTMLElement | null | undefined, hidden: boolean) {
  root?.classList.toggle("hi-hero-pin-concealed", hidden);
}

function hiElement(): HTMLDivElement {
  const root = document.createElement("div");
  root.className = "hi-hero-pin-root";
  const small = document.createElement("img");
  small.src = "/images/hi_map_marker.svg";
  small.alt = "";
  small.width = 48;
  small.height = 61;
  small.className = "hi-hero-pin-glyph hi-hero-pin-small";
  small.draggable = false;
  const brand = document.createElement("img");
  brand.src = "/brand/hi-coworking/hi-coworking-mark.svg";
  brand.alt = "";
  brand.className = "hi-hero-pin-brand";
  brand.draggable = false;
  root.append(small, brand);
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
  const place = "pointer-events-none absolute left-1/2 top-[16%] z-20 -translate-x-1/2 transition-opacity duration-[1400ms]";
  return (
    <div className="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
      <p
        data-testid="hero-tagline-overlay"
        className={`${place} hi-hero-tagline text-center font-display text-5xl font-semibold leading-[1.05] tracking-tight text-[#101D4B] md:text-7xl ${caption === "tagline" ? "opacity-100" : "opacity-0"}`}
      >
        Big ideas.<br />
        <span className="text-slate-400">Intimate space.</span>
      </p>
      <div
        data-testid="hero-wordmark-overlay"
        className={`${place} ${caption === "wordmark" ? "opacity-100" : "opacity-0"}`}
      >
        <div className="hi-hero-wordmark origin-center scale-[2.25]">
          <HiLogo tone="light" size={32} withWordmark />
        </div>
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

/** Filled pin is already held on screen. Fade it at that size, then the tagline and lockup, and wait until the lockup is gone. */
async function playCloseCaptions(tour: Tour, hi: HTMLElement) {
  setPinHidden(hi, true);
  await tour.sleep(FADE_MS + 200);
  if (tour.isStopped()) return;
  setPinFilled(hi, false);
  tour.setCaption("tagline");
  await tour.sleep(FADE_MS + TAGLINE_HOLD_MS);
  if (tour.isStopped()) return;
  tour.setCaption("none");
  await tour.sleep(FADE_MS);
  if (tour.isStopped()) return;
  tour.setCaption("wordmark");
  await tour.sleep(FADE_MS + WORDMARK_HOLD_MS);
  if (tour.isStopped()) return;
  tour.setCaption("none");
  await tour.sleep(FADE_MS + 200);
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

  const fly = (center: LngLat, zoom: number, pitch: number, bearing: number, duration: number, padding: MapPad = NO_PAD) => new Promise<void>((resolve) => {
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
      padding,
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
  fly: (center: LngLat, zoom: number, pitch: number, bearing: number, duration: number, padding?: MapPad) => Promise<void>,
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
    await fly(COUNTY, 9.15, 0, 0, 3200);
    showRoads(0.95);
    await tour.sleep(3000);
    await fly(HI, 13.05, 0, 0, 4400);
    for (const place of LANDMARKS) {
      if (tour.isStopped()) return;
      const marker = new maplibregl.Marker({ element: landmarkElement(place.name), anchor: "center" })
        .setLngLat([place.lng, place.lat])
        .addTo(map);
      landmarks.push(marker);
      nudgeLandmarkLabels(map, hi, landmarks);
      await tour.sleep(680);
    }
    nudgeLandmarkLabels(map, hi, landmarks);
    hi.querySelector("img")?.classList.add("hi-hero-pin-pulse");
    await tour.sleep(2000);
    hi.querySelector("img")?.classList.remove("hi-hero-pin-pulse");
    clearLandmarks();
    const layout = heroPinLayout();
    const pad = layout?.padding ?? NO_PAD;
    await fly(HI, 14.6, 60, -18, 3600, pad);
    setPinFilled(hi, true);
    await fly(HI, 18.6, 64, -8, 4000, pad);
    await tour.sleep(2000);
    await playCloseCaptions(tour, hi);
    if (tour.isStopped()) return;
    setPinHidden(hi, false);
    await fly(COUNTY, 9.15, 0, 0, 4800);
  }
}
