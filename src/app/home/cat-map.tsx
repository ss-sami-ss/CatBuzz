"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Map as LibreMap, Marker as LibreMarker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Button } from "@/components/ui/button";
import type { Bounds, SampleCat } from "./discovery";
import type { MapItem } from "./map-data";
import { homeMapStyle, providerStyle, sampleBounds, sampleCenter } from "./map-style";
import styles from "./home.module.css";

import { TehranLayer } from "./tehran-layer";
import { tehranStyle } from "./tehran-style";

type Cluster = Extract<MapItem, { kind: "cluster" }>;
export type MapCamera = { center: [number, number]; zoom: number; moved: boolean };
const emptyClusters: Cluster[] = [];

function readViewport(map: LibreMap): Bounds {
  const bounds = map.getBounds();
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
}

export function CatMap({ tehran = false, cats, clusters = emptyClusters, selectedId, select, applyBounds, restoreCamera, saveCamera, allowLocation = false, alwaysShowSearch = false, initialBounds = sampleBounds, label = "نقشهٔ گربه‌ها", fallback = "نقشه در دسترس نیست. گربه‌ها را در فهرست ببینید." }: {
  tehran?: boolean;
  cats: Pick<SampleCat, "id" | "center" | "name" | "needs">[];
  clusters?: Cluster[];
  initialBounds?: [[number, number], [number, number]];
  label?: string;
  fallback?: string;
  allowLocation?: boolean;
  alwaysShowSearch?: boolean;
  restoreCamera?: () => MapCamera | null;
  saveCamera?: (camera: MapCamera) => void;
  selectedId: string | null;
  select: (id: string) => void;
  applyBounds: (bounds: Bounds, zoom: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<{ map: LibreMap; Marker: typeof LibreMarker } | null>(null);
  const [error, setError] = useState(false);
  const [moved, setMoved] = useState(false);
  const [location, setLocation] = useState<"idle" | "loading" | "unavailable">("idle");
  const markers = useRef<LibreMarker[]>([]);
  const remember = useCallback((map: LibreMap, hasMoved: boolean) => {
    saveCamera?.({
      center: map.getCenter().toArray(), zoom: map.getZoom(), moved: hasMoved,
    });
    setMoved(hasMoved);
  }, [saveCamera]);

  useEffect(() => {
    let disposed = false;
    let map: LibreMap | undefined;
    const timeout = window.setTimeout(() => setError(true), 12000);
    void import("maplibre-gl").then(({ Map, Marker, NavigationControl, setWorkerUrl }) => {
      if (disposed || !container.current) return;
      const savedCamera = restoreCamera?.();
      setWorkerUrl("/map-engine/maplibre-gl-worker.mjs");
      map = new Map({
        container: container.current,
        style: tehran ? tehranStyle : homeMapStyle,
        pitch: tehran ? 26 : 0,
        center: savedCamera?.center ?? sampleCenter,
        zoom: savedCamera?.zoom ?? 12,
        bounds: savedCamera ? undefined : initialBounds,
        fitBoundsOptions: { padding: 28, animate: false },
        minZoom: tehran ? 8 : 10,
        maxZoom: tehran ? 17 : 16,
        scrollZoom: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        locale: {
          "NavigationControl.ZoomIn": "بزرگ‌نمایی",
          "NavigationControl.ZoomOut": "کوچک‌نمایی",
          "NavigationControl.ResetBearing": "شمال",
          "AttributionControl.ToggleAttribution": "منابع نقشه",
        },
      });
      const instance = map;
      instance.addControl(new NavigationControl({ showCompass: false }), "top-left");
      instance.on("load", () => {
        window.clearTimeout(timeout);
        setMoved(savedCamera?.moved ?? false);
        setEngine({ map: instance, Marker });
        instance.on("moveend", () => remember(instance, true));
      });
      instance.on("error", () => {
        window.clearTimeout(timeout);
        setError(true);
      });
    }).catch(() => {
      window.clearTimeout(timeout);
      if (!disposed) setError(true);
    });

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      map?.remove();
    };
  }, [initialBounds, remember, restoreCamera, tehran]);

  useEffect(() => {
    if (!engine || error) return;
    markers.current = cats.map((cat) => {
      const name = cat.name ?? "بی‌نام";
      const urgent = cat.needs.includes("urgent");
      const button = document.createElement("button");
      button.type = "button";
      button.classList.add(styles.marker!);
      button.dataset.catId = cat.id;
      if (tehran) Object.assign(button.dataset, { point: "cat", lng: cat.center[0], lat: cat.center[1] });
      button.dataset.urgent = String(urgent);
      button.textContent = urgent ? "فوری" : name;
      button.setAttribute("aria-label", urgent ? name + "، فوری" : name);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => select(cat.id));
      return new engine.Marker({ element: button }).setLngLat(cat.center).addTo(engine.map);
    });

    return () => {
      for (const marker of markers.current) marker.remove();
      markers.current = [];
    };
  }, [cats, engine, error, select, tehran]);

  useEffect(() => {
    if (!engine || error) return;
    const groupMarkers = clusters.map(({ center, count }) => {
      const marker = document.createElement("button");
      marker.type = "button";
      if (tehran) Object.assign(marker.dataset, { point: "group", lng: center[0], lat: center[1] });
      marker.className = styles.marker + " " + styles.cluster;
      marker.textContent = count.toLocaleString("fa-IR");
      marker.setAttribute("aria-label", `بررسی محدودهٔ گروه ${marker.textContent} گربه`);
      marker.addEventListener("click", () => {
        const { map } = engine;
        const zoom = Math.min(map.getMaxZoom(), Math.max(13, Math.floor(map.getZoom()) + 2));
        map.jumpTo({ center, zoom });
        map.getCanvas().focus();
        applyBounds(readViewport(map), map.getZoom());
        remember(map, false);
      });
      return new engine.Marker({ element: marker }).setLngLat(center).addTo(engine.map);
    });
    return () => { for (const marker of groupMarkers) marker.remove(); };
  }, [applyBounds, clusters, engine, error, remember, tehran]);

  useEffect(() => {
    for (const marker of markers.current) {
      const button = marker.getElement();
      button.setAttribute("aria-pressed", String(button.dataset.catId === selectedId));
    }
  }, [cats, engine, selectedId]);

  function searchArea() {
    if (!engine) return;
    applyBounds(readViewport(engine.map), engine.map.getZoom());
    remember(engine.map, false);
  }

  function locate() {
    if (!engine || !navigator.geolocation) {
      setLocation("unavailable");
      return;
    }
    setLocation("loading");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (container.current !== engine.map.getContainer()) return;
      const nearby: [number, number] = [Math.round(coords.longitude * 100) / 100, Math.round(coords.latitude * 100) / 100];
      engine.map.jumpTo({ center: nearby, zoom: 14 });
      setLocation("idle");
    }, () => setLocation("unavailable"), { timeout: 7000 });
  }

  return (
    <section aria-label={label} className={styles.mapPanel} data-tehran={tehran || undefined}>
      <div ref={container} className={styles.map} hidden={error} />
      {error ? (
        <p className={styles.mapNotice} role="alert">{fallback}</p>
      ) : !engine ? (
        <p className={styles.mapNotice} role="status">در حال آماده‌سازی نقشه…</p>
      ) : (
        <>
          {tehran && <TehranLayer {...engine} />}
          {!tehran && !providerStyle && <span className={styles.mapLabel}>نقشهٔ شماتیک نمونه</span>}
          {(moved || alwaysShowSearch) && <button type="button" className={styles.searchArea} onClick={searchArea}>جست‌وجو در این محدوده</button>}
          {allowLocation && <div>
            <Button variant="secondary" onClick={locate} disabled={location === "loading"}>نمایش محدودهٔ تقریبی من</Button>
            {location === "loading" && <p role="status">در حال بررسی موقعیت…</p>}
            {location === "unavailable" && <p role="status">موقعیت در دسترس نیست. محدوده را روی نقشه انتخاب کنید یا از فهرست استفاده کنید.</p>}
          </div>}
        </>
      )}
    </section>
  );
}
