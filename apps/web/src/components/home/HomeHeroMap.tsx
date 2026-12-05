"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ISLE_OF_WIGHT_RING } from "@/lib/homeHeroGeometry";
import {
  CARROLLTON_PIN_ZOOM,
  HI_MAP_PLACE,
  HOME_MAP_LANDMARKS,
  HOME_MAP_STOPS,
  HOME_MAP_TIMING,
  placesBounds,
  visibleLandmarkIds,
  type HomeMapStop,
} from "@/lib/homeMapPlaces";

/** OpenFreeMap Light. Glyphs and tiles come from that style document. */
export const OPENFREEMAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Turbopack rewrites the library URL, so the default worker path 404s and vector tiles never draw. */
const MAPLIBRE_WORKER_URL = "/vendor/maplibre-gl-worker.mjs";

const HI: [number, number] = [HI_MAP_PLACE.lng, HI_MAP_PLACE.lat];
const HI_ZOOM = 16.3;
const GROUP_TWO_DELAY_MS = 480;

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

function landmarkMarker(place: (typeof HOME_MAP_LANDMARKS)[number]): { root: HTMLDivElement; button: HTMLButtonElement; label: HTMLSpanElement } {
  const root = document.createElement("div");
  root.className = "home-landmark";
  root.dataset.place = place.id;
  root.dataset.group = String(place.group);
  root.style.zIndex = "1";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "home-landmark-pin";
  button.dataset.place = place.id;
  button.dataset.group = String(place.group);
  button.setAttribute("aria-label", place.ariaLabel);
  button.setAttribute("aria-expanded", "false");
  button.style.width = "22px";
  button.style.height = "30px";
  button.style.padding = "0";
  button.style.border = "0";
  button.style.background = "transparent";
  button.style.cursor = "pointer";
  button.style.position = "relative";
  button.style.display = "block";
  button.innerHTML = TEARDROP;

  const label = document.createElement("span");
  label.className = "home-landmark-label";
  label.textContent = place.name;
  label.style.position = "absolute";
  label.style.left = "50%";
  label.style.top = "100%";
  label.style.transform = "translateX(-50%)";
  label.style.marginTop = "3px";
  label.style.padding = "2px 7px";
  label.style.borderRadius = "999px";
  label.style.background = "#ffffff";
  label.style.color = "#101D4B";
  label.style.border = "1px solid #C5CADB";
  label.style.fontFamily = 'var(--font-dm-sans), "DM Sans", sans-serif';
  label.style.fontSize = "12px";
  label.style.fontWeight = "600";
  label.style.lineHeight = "1.25";
  label.style.whiteSpace = "nowrap";
  label.style.boxShadow = "0 1px 2px rgba(16, 29, 75, 0.18)";
  label.style.pointerEvents = "none";
  label.style.display = "none";
  label.style.zIndex = "2";
  button.appendChild(label);
  root.appendChild(button);
  return { root, button, label };
}

function framePadding(): maplibregl.PaddingOptions {
  // Bottom-left keeps the +/- control off the basemap "Hampton" label.
  return { top: 16, right: 16, bottom: 54, left: 52 };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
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
    const landmarks = HOME_MAP_LANDMARKS.map((place) => {
      const parts = landmarkMarker(place);
      const marker = new maplibregl.Marker({ element: parts.root, anchor: "bottom" }).setLngLat([place.lng, place.lat]).addTo(map);
      return { place, ...parts, marker };
    });

    const carrolltonBounds = new maplibregl.LngLatBounds(
      placesBounds([HI_MAP_PLACE, ...HOME_MAP_LANDMARKS])[0],
      placesBounds([HI_MAP_PLACE, ...HOME_MAP_LANDMARKS])[1],
    );
    const county = countyBounds();

    let generation = 0;
    let index = 0;
    let firstCounty = true;
    let ready = false;
    let onScreen = true;
    let interacting = false;
    let pinsWanted = false;
    let group2Ready = false;
    let resumeTimer = 0;
    let groupTimer = 0;
    const openLabels = new Set<string>();

    const reduced = () => motionQuery.matches;

    function setLabel(placeId: string, open: boolean) {
      const found = landmarks.find((item) => item.place.id === placeId);
      if (!found) return;
      if (open) openLabels.add(placeId);
      else openLabels.delete(placeId);
      found.label.style.display = open ? "block" : "none";
      found.button.setAttribute("aria-expanded", open ? "true" : "false");
    }

    function closeLabels(except?: string) {
      for (const id of [...openLabels]) {
        if (id !== except) setLabel(id, false);
      }
    }

    function placeLabel(item: (typeof landmarks)[number], point: { x: number; y: number }) {
      const width = container.clientWidth;
      const height = container.clientHeight;
      item.label.style.top = "";
      item.label.style.bottom = "";
      item.label.style.marginTop = "";
      item.label.style.marginBottom = "";
      item.label.style.left = "50%";
      item.label.style.right = "";
      item.label.style.transform = "translateX(-50%)";
      if (point.y > height - 56) {
        item.label.style.top = "auto";
        item.label.style.bottom = "100%";
        item.label.style.marginBottom = "3px";
      } else {
        item.label.style.top = "100%";
        item.label.style.marginTop = "3px";
      }
      if (point.x < 88) {
        item.label.style.left = "0";
        item.label.style.transform = "none";
      } else if (point.x > width - 88) {
        item.label.style.left = "auto";
        item.label.style.right = "0";
        item.label.style.transform = "none";
      }
    }

    function layoutPins() {
      if (!map.isStyleLoaded()) return;
      const hiPx = map.project(HI);
      const zoom = map.getZoom();
      const show = reduced() || (pinsWanted && zoom >= CARROLLTON_PIN_ZOOM);
      const points = landmarks.map((item) => {
        const projected = map.project([item.place.lng, item.place.lat]);
        return { id: item.place.id, x: projected.x, y: projected.y, group: item.place.group };
      });
      const visible = new Set(show ? visibleLandmarkIds(points, hiPx) : []);
      for (const item of landmarks) {
        const point = points.find((entry) => entry.id === item.place.id)!;
        const groupOk = item.place.group === 1 || group2Ready || reduced();
        const on = visible.has(item.place.id) && groupOk;
        item.root.style.visibility = on ? "visible" : "hidden";
        item.root.style.pointerEvents = on ? "auto" : "none";
        item.button.tabIndex = on ? 0 : -1;
        if (!on) setLabel(item.place.id, false);
        else placeLabel(item, point);
      }
    }

    function revealGroupTwo() {
      window.clearTimeout(groupTimer);
      group2Ready = false;
      groupTimer = window.setTimeout(() => {
        group2Ready = true;
        layoutPins();
      }, reduced() ? 0 : GROUP_TWO_DELAY_MS);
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
        const padding = framePadding();
        if (stop === "county") {
          map.fitBounds(county, { padding, duration, animate: duration > 0, essential: false });
        } else if (stop === "carrollton") {
          map.fitBounds(carrolltonBounds, { padding, duration, animate: duration > 0, essential: false });
        } else {
          map.easeTo({ center: HI, zoom: HI_ZOOM, duration, easing: easeInOut, essential: false });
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
        pinsWanted = stop !== "county";
        if (stop === "carrollton") revealGroupTwo();
        if (stop === "county") group2Ready = false;
        layoutPins();
        await fly(stop, duration, gen);
        if (gen !== generation || reduced() || !onScreen || document.hidden || interacting) return;
        layoutPins();
        await wait(timing.holdMs, gen);
        if (gen !== generation || reduced() || !onScreen || document.hidden || interacting) return;
        index = (index + 1) % HOME_MAP_STOPS.length;
      }
    }

    function showStatic() {
      generation += 1;
      map.stop();
      pinsWanted = true;
      group2Ready = true;
      container.dataset.motion = "static";
      container.dataset.paused = "no";
      map.fitBounds(carrolltonBounds, { padding: framePadding(), animate: false, duration: 0 });
      layoutPins();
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
        if (openLabels.size > 0) {
          queueResume();
          return;
        }
        startLoop();
      }, 1400);
    }

    for (const item of landmarks) {
      item.button.addEventListener("click", (event) => {
        event.stopPropagation();
        const open = !openLabels.has(item.place.id);
        closeLabels();
        setLabel(item.place.id, open);
        pauseForInteraction();
        if (!open && document.activeElement !== item.button) queueResume();
      });
      item.button.addEventListener("pointerenter", () => {
        if (coarse) return;
        closeLabels(item.place.id);
        setLabel(item.place.id, true);
      });
      item.button.addEventListener("pointerleave", () => {
        if (coarse) return;
        setLabel(item.place.id, false);
      });
      item.button.addEventListener("focus", () => {
        closeLabels(item.place.id);
        setLabel(item.place.id, true);
        pauseForInteraction();
      });
      item.button.addEventListener("blur", () => {
        setLabel(item.place.id, false);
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
      layoutPins();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(node);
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
      resize();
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
      ready = true;
      if (reduced()) showStatic();
      else {
        map.fitBounds(county, { padding: framePadding(), animate: false, duration: 0 });
        pinsWanted = false;
        layoutPins();
        startLoop();
      }
    });

    return () => {
      generation += 1;
      window.clearTimeout(resumeTimer);
      window.clearTimeout(groupTimer);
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
      <div className="relative h-64 w-full overflow-hidden rounded-2xl border border-[#C5CADB] bg-[#eef0f6] md:h-80">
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
