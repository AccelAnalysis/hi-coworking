"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { PUBLIC_MAP_LATITUDE, PUBLIC_MAP_LONGITUDE } from "@/lib/publicSite";
import { ISLE_OF_WIGHT_RING } from "@/lib/homeHeroGeometry";

/** OpenFreeMap Light. Glyphs and tiles come from that style document. */
export const OPENFREEMAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Turbopack rewrites the library URL, so the default worker path 404s and vector tiles never draw. */
const MAPLIBRE_WORKER_URL = "/vendor/maplibre-gl-worker.mjs";

const HI: [number, number] = [PUBLIC_MAP_LONGITUDE, PUBLIC_MAP_LATITUDE];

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

function pinElement(): HTMLDivElement {
  const img = document.createElement("img");
  img.src = "/images/hi_map_marker.svg";
  img.alt = "";
  img.width = 32;
  img.height = 41;
  img.draggable = false;
  img.style.display = "block";
  img.style.width = "32px";
  img.style.height = "41px";
  img.style.maxWidth = "none";
  return img;
}

/** Contained map under the home actions. Touch swipes scroll the page. */
export function HomeHeroMap() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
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
    node.dataset.dragPan = coarse ? "off" : "on";
    node.dataset.scrollZoom = "off";
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const canvas = map.getCanvas();
    canvas.style.touchAction = "pan-y";
    node.style.touchAction = "pan-y";

    const marker = new maplibregl.Marker({ element: pinElement(), anchor: "bottom" }).setLngLat(HI).addTo(map);
    const resize = () => map.resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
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
      const bounds = new maplibregl.LngLatBounds(ISLE_OF_WIGHT_RING[0], ISLE_OF_WIGHT_RING[0]);
      for (const point of ISLE_OF_WIGHT_RING) bounds.extend(point);
      map.fitBounds(bounds, { padding: 16, animate: false });
    });

    return () => {
      observer.disconnect();
      marker.remove();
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
