"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ISLE_OF_WIGHT_RING } from "@/lib/homeHeroGeometry";
import {
  CARROLLTON_FRAME_IDS,
  carrolltonPadding,
  HI_3D_BEARING,
  HI_3D_PITCH,
  HI_3D_ZOOM_DELTA,
  HI_MAP_PLACE,
  HI_ZOOM,
  HOME_MAP_LANDMARKS,
  HOME_MAP_STOPS,
  HOME_MAP_TIMING,
  placeLandmarkCallouts,
  placesBounds,
  type HomeMapStop,
} from "@/lib/homeMapPlaces";

/** OpenFreeMap Light. Glyphs and tiles come from that style document. */
export const OPENFREEMAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Turbopack rewrites the library URL, so the default worker path 404s and vector tiles never draw. */
const MAPLIBRE_WORKER_URL = "/vendor/maplibre-gl-worker.mjs";

const HI: [number, number] = [HI_MAP_PLACE.lng, HI_MAP_PLACE.lat];

const TEARDROP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="22" height="30" aria-hidden="true" focusable="false" style="display:block;width:22px;height:30px;max-width:none">
  <path fill="#101D4B" d="M12 1.2C6.1 1.2 1.4 5.9 1.4 11.8 1.4 19.6 12 34.6 12 34.6s10.6-15 10.6-22.8C22.6 5.9 17.9 1.2 12 1.2z"/>
  <circle cx="12" cy="11.6" r="4.1" fill="#ffffff"/>
</svg>`;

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

function countyBounds(): maplibregl.LngLatBounds {
  const bounds = new maplibregl.LngLatBounds(ISLE_OF_WIGHT_RING[0], ISLE_OF_WIGHT_RING[0]);
  for (const point of ISLE_OF_WIGHT_RING) bounds.extend(point);
  return bounds;
}

function pinElement(): HTMLImageElement {
  const img = document.createElement("img");
  img.src = "/images/hi_map_marker.svg";
  img.alt = "Hi Coworking";
  img.width = 32;
  img.height = 41;
  img.draggable = false;
  img.style.display = "block";
  img.style.width = "32px";
  img.style.height = "41px";
  img.style.maxWidth = "none";
  img.style.position = "relative";
  img.style.zIndex = "5";
  return img;
}

function landmarkMarker(place: (typeof HOME_MAP_LANDMARKS)[number], index: number): {
  root: HTMLDivElement;
  motion: HTMLDivElement;
  button: HTMLButtonElement;
  label: HTMLSpanElement;
} {
  const root = document.createElement("div");
  root.className = "home-landmark";
  root.dataset.place = place.id;
  root.dataset.group = String(place.group);
  root.style.width = "0";
  root.style.height = "0";
  root.style.overflow = "visible";
  root.style.zIndex = "1";
  root.style.visibility = "hidden";

  const motion = document.createElement("div");
  motion.className = "home-landmark-motion";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "home-landmark-pin";
  button.dataset.place = place.id;
  button.dataset.group = String(place.group);
  button.setAttribute("aria-label", place.ariaLabel);
  button.style.position = "absolute";
  button.style.left = "-11px";
  button.style.top = "-30px";
  button.style.width = "22px";
  button.style.height = "30px";
  button.style.padding = "0";
  button.style.border = "0";
  button.style.background = "transparent";
  button.style.cursor = "pointer";
  button.style.transitionDelay = `${index * 80}ms`;
  button.innerHTML = TEARDROP;

  const label = document.createElement("span");
  label.className = "home-landmark-label";
  label.textContent = place.name;
  label.style.transitionDelay = `${index * 80 + 80}ms`;
  motion.style.transitionDelay = `${index * 80}ms`;
  motion.append(button, label);
  root.appendChild(motion);
  return { root, motion, button, label };
}

function countyPadding(): maplibregl.PaddingOptions {
  // Bottom-left keeps the +/- control off the basemap "Hampton" label.
  return { top: 16, right: 16, bottom: 54, left: 52 };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

/** OpenFreeMap positron includes an OpenMapTiles `building` fill. Extrude it for the pitched stop. */
function addBuildingExtrusions(map: maplibregl.Map) {
  if (map.getLayer("hi-buildings-3d")) return;
  const layers = map.getStyle().layers ?? [];
  const building = layers.find((layer) => layer.type === "fill" && layer["source-layer"] === "building" && "source" in layer && layer.source);
  if (!building || !("source" in building) || !building.source) return;
  const before = layers.find((layer) => layer.type === "symbol")?.id;
  map.addLayer({
    id: "hi-buildings-3d",
    type: "fill-extrusion",
    source: building.source,
    "source-layer": "building",
    minzoom: 13,
    paint: {
      "fill-extrusion-color": "#e6e9f2",
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], ["get", "height"], 6],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0],
      "fill-extrusion-opacity": 0.88,
    },
  }, before);
}

/** Contained map under the home actions. Touch swipes and the wheel scroll the page. */
export function HomeHeroMap() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const container: HTMLDivElement = node;
    const coarse = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);
    const map = new maplibregl.Map({
      container: node,
      style: OPENFREEMAP_LIGHT_STYLE,
      center: HI,
      zoom: 11,
      attributionControl: false,
      scrollZoom: false,
      dragPan: !coarse,
      dragRotate: false,
      pitchWithRotate: false,
      touchZoomRotate: false,
      touchPitch: false,
      doubleClickZoom: !coarse,
      keyboard: !coarse,
      cooperativeGestures: false,
    });
    container.dataset.dragPan = coarse ? "off" : "on";
    container.dataset.scrollZoom = "off";
    container.dataset.controls = "bottom-left";
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-left");
    const canvas = map.getCanvas();
    canvas.style.touchAction = "pan-y";
    container.style.touchAction = "pan-y";

    const hiMarker = new maplibregl.Marker({ element: pinElement(), anchor: "bottom" }).setLngLat(HI).addTo(map);
    const landmarks = HOME_MAP_LANDMARKS.map((place, index) => {
      const parts = landmarkMarker(place, index);
      const marker = new maplibregl.Marker({ element: parts.root, anchor: "bottom" }).setLngLat([place.lng, place.lat]).addTo(map);
      return { place, ...parts, marker };
    });

    const carrolltonPlaces = [
      HI_MAP_PLACE,
      ...HOME_MAP_LANDMARKS.filter((place) => (CARROLLTON_FRAME_IDS as readonly string[]).includes(place.id)),
    ];
    const carrolltonBounds = new maplibregl.LngLatBounds(
      placesBounds(carrolltonPlaces)[0],
      placesBounds(carrolltonPlaces)[1],
    );
    const phoneHiBounds = new maplibregl.LngLatBounds(HI, HI);
    phoneHiBounds.extend([-76.520029, 36.928139]);
    const county = countyBounds();

    let generation = 0;
    let index = 0;
    let firstCounty = true;
    let ready = false;
    let onScreen = true;
    let interacting = false;
    let pinsWanted = false;
    let fadingOut = false;
    let fontsReady = false;
    let settledStop: HomeMapStop | "static" | null = null;
    let resumeTimer = 0;
    let hideTimer = 0;

    const reduced = () => motionQuery.matches;

    function labelWidth(label: HTMLSpanElement, group: 1 | 2): number {
      const measured = Math.ceil(label.scrollWidth || label.getBoundingClientRect().width || 0);
      if (measured > 8) return measured;
      return group === 1 ? 168 : 140;
    }

    function layoutPins() {
      if (!map.isStyleLoaded()) return;
      const zoom = map.getZoom();
      container.dataset.zoom = zoom.toFixed(2);
      container.dataset.pitch = String(Math.round(map.getPitch()));
      const show = pinsWanted || reduced();
      if (!show) {
        for (const item of landmarks) {
          item.root.classList.remove("is-shown");
          item.root.style.pointerEvents = "none";
          item.button.tabIndex = -1;
          if (!fadingOut) {
            item.root.style.visibility = "hidden";
            item.label.style.visibility = "hidden";
          }
        }
        return;
      }
      const hiPx = map.project(HI);
      const points = landmarks.map((item) => {
        const projected = map.project([item.place.lng, item.place.lat]);
        return {
          id: item.place.id,
          x: projected.x,
          y: projected.y,
          group: item.place.group,
          labelW: labelWidth(item.label, item.place.group),
          labelH: Math.max(20, Math.ceil(item.label.offsetHeight || 22)),
        };
      });
      const placed = new Map(placeLandmarkCallouts(points, hiPx, {
        width: container.clientWidth,
        height: container.clientHeight,
      }).map((item) => [item.id, item]));
      for (const item of landmarks) {
        const spot = placed.get(item.place.id);
        const on = Boolean(spot?.visible);
        item.root.style.visibility = on ? "visible" : "hidden";
        item.root.style.pointerEvents = on ? "auto" : "none";
        item.button.tabIndex = on ? 0 : -1;
        if (!on) item.root.classList.remove("is-shown");
        item.label.style.visibility = on && spot?.labelVisible ? "visible" : "hidden";
        if (!on || !spot?.labelVisible) continue;
        item.label.style.left = `${spot.labelX - spot.x}px`;
        item.label.style.top = `${spot.labelY - spot.y}px`;
        item.root.classList.add("is-shown");
      }
      const frame = container.getBoundingClientRect();
      for (const item of landmarks) {
        if (item.label.style.visibility !== "visible") continue;
        const box = item.label.getBoundingClientRect();
        const clipped = box.left < frame.left - 0.5 || box.top < frame.top - 0.5
          || box.right > frame.right + 0.5 || box.bottom > frame.bottom + 0.5;
        if (clipped) item.label.style.visibility = "hidden";
      }
    }

    function measuredCarrolltonPadding() {
      let group1 = 0;
      let group2 = 0;
      for (const item of landmarks) {
        const width = labelWidth(item.label, item.place.group);
        if (item.place.group === 1) group1 = Math.max(group1, width);
        else if (item.place.id !== "24-seven-storage") group2 = Math.max(group2, width);
      }
      return carrolltonPadding(container.clientWidth, container.clientHeight, { group1, group2 });
    }

    function hideLandmarks() {
      pinsWanted = false;
      fadingOut = !reduced();
      window.clearTimeout(hideTimer);
      for (const item of landmarks) item.root.classList.remove("is-shown");
      hideTimer = window.setTimeout(() => {
        fadingOut = false;
        if (!pinsWanted) layoutPins();
      }, reduced() ? 0 : 300);
    }

    function revealLandmarks() {
      window.clearTimeout(hideTimer);
      fadingOut = false;
      pinsWanted = true;
      layoutPins();
    }

    function fitCarrollton(duration: number) {
      map.fitBounds(carrolltonBounds, {
        padding: measuredCarrolltonPadding(),
        duration,
        pitch: 0,
        bearing: 0,
        animate: duration > 0,
        essential: true,
      });
    }

    function fitPhoneHi(duration: number) {
      const storage = landmarks.find((item) => item.place.id === "24-seven-storage");
      const labelW = storage ? labelWidth(storage.label, 2) : 120;
      map.fitBounds(phoneHiBounds, {
        padding: { top: 64, bottom: 44, left: 36, right: labelW + 28 },
        duration,
        pitch: 0,
        bearing: 0,
        maxZoom: 17,
        animate: duration > 0,
        essential: true,
      });
    }

    function fly(stop: HomeMapStop, duration: number, gen: number): Promise<void> {
      return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          map.off("moveend", finish);
          map.off("idle", finish);
          resolve();
        };
        const padding = countyPadding();
        if (stop === "county") {
          map.fitBounds(county, { padding, duration, pitch: 0, bearing: 0, animate: duration > 0, essential: false });
        } else if (stop === "carrollton") {
          fitCarrollton(duration);
        } else if (stop === "hi") {
          if (container.clientWidth < 520) fitPhoneHi(duration);
          else map.easeTo({ center: HI, zoom: HI_ZOOM, pitch: 0, bearing: 0, duration, easing: easeInOut, essential: false });
        } else {
          map.easeTo({
            center: map.getCenter(),
            zoom: map.getZoom() + HI_3D_ZOOM_DELTA,
            pitch: HI_3D_PITCH,
            bearing: HI_3D_BEARING,
            duration,
            easing: easeInOut,
            essential: false,
          });
        }
        if (duration === 0) map.once("idle", finish);
        else map.once("moveend", finish);
        window.setTimeout(() => {
          if (gen === generation) finish();
        }, duration + 500);
      });
    }

    function wait(ms: number, gen: number): Promise<void> {
      return new Promise((resolve) => {
        window.setTimeout(() => {
          if (gen === generation) resolve();
        }, ms);
      });
    }

    async function run(gen: number) {
      container.dataset.motion = "loop";
      while (gen === generation) {
        if (reduced() || !onScreen || document.hidden || interacting) return;
        const stop = HOME_MAP_STOPS[index];
        const timing = HOME_MAP_TIMING[stop];
        const duration = firstCounty && stop === "county" ? 0 : timing.flightMs;
        firstCounty = false;
        settledStop = null;
        if (stop !== "hi") hideLandmarks();
        await fly(stop, duration, gen);
        settledStop = stop;
        if (gen !== generation || reduced() || !onScreen || document.hidden || interacting) return;
        if (stop === "carrollton") {
          map.stop();
          fitCarrollton(0);
          await wait(60, gen);
          if (gen !== generation) return;
          revealLandmarks();
        } else if (stop === "hi") {
          layoutPins();
        }
        await wait(timing.holdMs, gen);
        if (gen !== generation || reduced() || !onScreen || document.hidden || interacting) return;
        index = (index + 1) % HOME_MAP_STOPS.length;
      }
    }

    function showStatic() {
      generation += 1;
      map.stop();
      settledStop = "static";
      container.dataset.motion = "static";
      container.dataset.paused = "no";
      fitCarrollton(0);
      map.once("idle", () => revealLandmarks());
    }

    function startLoop() {
      if (!ready) return;
      if (reduced()) {
        showStatic();
        return;
      }
      if (!onScreen || document.hidden || interacting) return;
      container.dataset.paused = "no";
      const gen = ++generation;
      void run(gen);
    }

    function pauseForInteraction() {
      interacting = true;
      container.dataset.paused = "yes";
      generation += 1;
      window.clearTimeout(resumeTimer);
      map.stop();
    }

    function queueResume() {
      window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(() => {
        interacting = false;
        startLoop();
      }, 1400);
    }

    for (const item of landmarks) {
      item.button.addEventListener("click", (event) => {
        event.stopPropagation();
        pauseForInteraction();
      });
      item.button.addEventListener("focus", () => {
        pauseForInteraction();
      });
      item.button.addEventListener("blur", () => {
        queueResume();
      });
    }

    const userEvent = (event: maplibregl.MapLibreEvent) => Boolean(event.originalEvent);

    map.on("dragstart", (event) => {
      if (userEvent(event)) pauseForInteraction();
    });
    map.on("zoomstart", (event) => {
      if (userEvent(event)) pauseForInteraction();
    });
    map.on("dragend", (event) => {
      if (userEvent(event)) queueResume();
    });
    map.on("zoomend", (event) => {
      if (userEvent(event)) queueResume();
    });
    map.on("move", () => layoutPins());

    container.addEventListener("click", (event) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".maplibregl-ctrl")) return;
      pauseForInteraction();
      queueResume();
    });

    container.addEventListener("touchstart", (event) => {
      if ((event.target as HTMLElement | null)?.closest(".home-landmark")) return;
      pauseForInteraction();
    }, { passive: true });
    container.addEventListener("touchend", () => queueResume(), { passive: true });
    container.addEventListener("touchcancel", () => queueResume(), { passive: true });

    const resize = () => {
      map.resize();
      if (!fontsReady || !map.isStyleLoaded()) return;
      const refitCarrollton = reduced() || settledStop === "static" || settledStop === "carrollton";
      const refitPhoneHi = settledStop === "hi" && container.clientWidth < 520;
      if (refitCarrollton) {
        fitCarrollton(0);
        map.once("idle", () => layoutPins());
      } else if (refitPhoneHi) {
        fitPhoneHi(0);
        map.once("idle", () => layoutPins());
      } else {
        layoutPins();
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    window.addEventListener("orientationchange", resize);
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (!onScreen) {
        generation += 1;
        map.stop();
        container.dataset.paused = "yes";
        return;
      }
      if (!interacting) startLoop();
    }, { threshold: 0.2 });
    visibility.observe(node);

    const onVisibility = () => {
      if (document.hidden) {
        generation += 1;
        map.stop();
        container.dataset.paused = "yes";
        return;
      }
      if (!interacting) startLoop();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const onMotion = () => {
      if (reduced()) showStatic();
      else startLoop();
    };
    motionQuery.addEventListener("change", onMotion);

    map.on("load", () => {
      map.resize();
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
      addBuildingExtrusions(map);
      void document.fonts.ready.then(() => {
        fontsReady = true;
        ready = true;
        if (reduced()) showStatic();
        else {
          map.fitBounds(county, { padding: countyPadding(), animate: false, duration: 0 });
          pinsWanted = false;
          layoutPins();
          startLoop();
        }
      });
    });

    return () => {
      generation += 1;
      window.clearTimeout(resumeTimer);
      window.clearTimeout(hideTimer);
      window.removeEventListener("orientationchange", resize);
      observer.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motionQuery.removeEventListener("change", onMotion);
      hiMarker.remove();
      for (const item of landmarks) item.marker.remove();
      map.remove();
    };
  }, []);

  return (
    <div data-testid="home-map-tile">
      <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-[#C5CADB] bg-[#eef0f6] md:h-80 lg:h-[560px]">
        <div ref={ref} className="hi-map-tile absolute inset-0 h-full w-full" />
      </div>
      <p className="mt-2 text-xs text-slate-500">
        <a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noreferrer">© OpenStreetMap</a>
        {" · "}
        <a href="https://openfreemap.org" className="underline" target="_blank" rel="noreferrer">OpenFreeMap</a>
      </p>
    </div>
  );
}
