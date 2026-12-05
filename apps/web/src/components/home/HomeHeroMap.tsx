"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ISLE_OF_WIGHT_RING } from "@/lib/homeHeroGeometry";
import {
  CARROLLTON_PIN_ZOOM,
  HI_3D_BEARING,
  HI_3D_PITCH,
  HI_3D_ZOOM,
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

function landmarkMarker(place: (typeof HOME_MAP_LANDMARKS)[number]): {
  root: HTMLDivElement;
  button: HTMLButtonElement;
  label: HTMLSpanElement;
  leader: SVGLineElement;
} {
  const root = document.createElement("div");
  root.className = "home-landmark";
  root.dataset.place = place.id;
  root.dataset.group = String(place.group);
  root.style.position = "absolute";
  root.style.width = "0";
  root.style.height = "0";
  root.style.overflow = "visible";
  root.style.zIndex = "1";

  const leaderSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  leaderSvg.setAttribute("class", "home-landmark-leader");
  leaderSvg.style.position = "absolute";
  leaderSvg.style.left = "0";
  leaderSvg.style.top = "0";
  leaderSvg.style.overflow = "visible";
  leaderSvg.style.pointerEvents = "none";
  const leader = document.createElementNS("http://www.w3.org/2000/svg", "line");
  leader.setAttribute("x1", "0");
  leader.setAttribute("y1", "0");
  leader.setAttribute("stroke", "#101D4B");
  leader.setAttribute("stroke-width", "1.25");
  leaderSvg.appendChild(leader);
  const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  dot.setAttribute("cx", "0");
  dot.setAttribute("cy", "0");
  dot.setAttribute("r", "2.4");
  dot.setAttribute("fill", "#101D4B");
  leaderSvg.appendChild(dot);
  root.appendChild(leaderSvg);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "home-landmark-pin";
  button.dataset.place = place.id;
  button.dataset.group = String(place.group);
  button.setAttribute("aria-label", place.ariaLabel);
  button.style.position = "absolute";
  button.style.width = "22px";
  button.style.height = "30px";
  button.style.padding = "0";
  button.style.border = "0";
  button.style.background = "transparent";
  button.style.cursor = "pointer";
  button.innerHTML = TEARDROP;

  const label = document.createElement("span");
  label.className = "home-landmark-label";
  label.textContent = place.name;
  root.appendChild(button);
  root.appendChild(label);
  return { root, button, label, leader };
}

function framePadding(): maplibregl.PaddingOptions {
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
    minzoom: 15,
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
    const landmarks = HOME_MAP_LANDMARKS.map((place) => {
      const parts = landmarkMarker(place);
      const marker = new maplibregl.Marker({ element: parts.root, anchor: "center" }).setLngLat([place.lng, place.lat]).addTo(map);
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
    let resumeTimer = 0;

    const reduced = () => motionQuery.matches;

    function layoutPins() {
      if (!map.isStyleLoaded()) return;
      const hiPx = map.project(HI);
      const zoom = map.getZoom();
      const show = reduced() || (pinsWanted && zoom >= CARROLLTON_PIN_ZOOM);
      const points = landmarks.map((item) => {
        const projected = map.project([item.place.lng, item.place.lat]);
        const width = Math.max(72, item.label.offsetWidth || 96);
        const height = Math.max(22, item.label.offsetHeight || 24);
        return {
          id: item.place.id,
          x: projected.x,
          y: projected.y,
          group: item.place.group,
          labelW: width,
          labelH: height,
        };
      });
      const placed = new Map(placeLandmarkCallouts(points, hiPx, {
        width: container.clientWidth,
        height: container.clientHeight,
      }).map((item) => [item.id, item]));
      for (const item of landmarks) {
        const spot = placed.get(item.place.id);
        item.root.style.visibility = show && spot ? "visible" : "hidden";
        item.root.style.pointerEvents = show ? "auto" : "none";
        item.button.tabIndex = show ? 0 : -1;
        if (!spot) continue;
        const dx = spot.pinX - spot.anchorX;
        const dy = spot.pinY - spot.anchorY;
        item.button.style.left = `${dx - 11}px`;
        item.button.style.top = `${dy - 30}px`;
        item.label.style.left = `${spot.labelX - spot.anchorX}px`;
        item.label.style.top = `${spot.labelY - spot.anchorY}px`;
        item.leader.setAttribute("x2", String(dx));
        item.leader.setAttribute("y2", String(dy));
        const leaderSvg = item.leader.parentElement as SVGSVGElement | null;
        if (leaderSvg) leaderSvg.style.visibility = Math.hypot(dx, dy) > 8 ? "visible" : "hidden";
      }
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
          map.fitBounds(county, { padding, duration, pitch: 0, bearing: 0, animate: duration > 0, essential: false });
        } else if (stop === "carrollton") {
          map.fitBounds(carrolltonBounds, { padding, duration, pitch: 0, bearing: 0, animate: duration > 0, essential: false });
        } else if (stop === "hi") {
          map.easeTo({ center: HI, zoom: HI_ZOOM, pitch: 0, bearing: 0, duration, easing: easeInOut, essential: false });
        } else {
          map.easeTo({
            center: HI,
            zoom: HI_3D_ZOOM,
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
        pinsWanted = stop !== "county";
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
      container.dataset.motion = "static";
      container.dataset.paused = "no";
      map.fitBounds(carrolltonBounds, { padding: framePadding(), pitch: 0, bearing: 0, animate: false, duration: 0 });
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
      addBuildingExtrusions(map);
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
