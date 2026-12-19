"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Map as LibreMap, Marker as LibreMarker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { MapClinic } from "@/shared/contracts/clinics";
import { needLabels } from "./discovery";
import { serviceName } from "../clinics/labels";
import type { Bounds, SampleCat } from "./discovery";
import type { CatHit, MapItem } from "./map-data";
import { homeMapStyle, providerStyle, sampleBounds, sampleCenter } from "./map-style";
import styles from "./home.module.css";

import { TehranLayer } from "./tehran-layer";
import { tehranStyle } from "./tehran-style";
import { catColors } from "./tehran-scene";

type Cluster = Extract<MapItem, { kind: "cluster" }>;
export type MapCamera = { center: [number, number]; zoom: number; moved: boolean };
const emptyClusters: Cluster[] = [];

function readViewport(map: LibreMap): Bounds {
  const bounds = map.getBounds();
  return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
}

export function CatMap({ need=null, filterButton, compact = false, tehran = false, vets, live = false, cats, clusters = emptyClusters, selectedId, select, applyBounds, restoreCamera, saveCamera, allowLocation = false, alwaysShowSearch = false, initialBounds = sampleBounds, label = "نقشهٔ گربه‌ها", fallback = "نقشه در دسترس نیست. گربه‌ها را در فهرست ببینید." }: {
  need?: import("./discovery").Need|null;
  filterButton?: React.ReactNode;
  compact?: boolean;
  tehran?: boolean;
  live?: boolean;
  vets?: MapClinic[] | null;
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
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [detail, setDetail] = useState<{ hit?: CatHit; kind: "cat" | "vet" | "group"; id: string } | null>(null);
  const [near, setNear] = useState<[number, number]>();
  const chooseVet = useCallback((id: string) => setDetail(id ? { kind: "vet", id } : null), []);
  const [error, setError] = useState(false);
  const [moved, setMoved] = useState(false);
  const [mapZoom, setMapZoom] = useState(0);
  const [location, setLocation] = useState<"idle" | "loading" | "unavailable">("idle");
  const detailZoom = tehran && mapZoom >= 16;
  const displayedCats = useMemo(() => {
    const sampleGroups = tehran ? clusters.filter(group => group.sampleMembers?.length) : [];
    const samples = sampleGroups.flatMap(group => {
      const members = group.sampleMembers ?? [];
      return (detailZoom ? members : members.slice(0, 1)).map((member, index) => {
        const columns = Math.ceil(Math.sqrt(members.length));
        const row = Math.floor(index / columns);
        const rows = Math.ceil(members.length / columns);
        const rowLength = Math.min(columns, members.length - row * columns);
        const offset: [number, number] = detailZoom
          ? [(index % columns - (rowLength - 1) / 2) * 47, (row - (rows - 1) / 2) * 52]
          : [35, 18];
        return { ...member, center: group.center, offset, sample: true as const };
      });
    });
    return [...cats.map(cat => ({ ...cat, offset: undefined })), ...(detailZoom ? samples : samples.slice(0, 4))];
  }, [cats, clusters, detailZoom, tehran]);
  const colors = useMemo(() => tehran ? catColors(displayedCats) : [], [tehran, displayedCats]);
  const markers = useRef<LibreMarker[]>([]);
  const remember = useCallback((map: LibreMap, hasMoved: boolean) => {
    setMapZoom(map.getZoom());
    saveCamera?.({
      center: map.getCenter().toArray(), zoom: map.getZoom(), moved: hasMoved,
    });
    setMoved(hasMoved);
  }, [saveCamera]);

  useEffect(() => {
    let disposed = false;
    let map: LibreMap | undefined;
    const timeout = window.setTimeout(() => setError(true), tehran ? 45000 : 12000);
    void import("maplibre-gl").then(({ Map, Marker, NavigationControl, setWorkerUrl }) => {
      if (disposed || !container.current) return;
      const savedCamera = restoreCamera?.();
      setWorkerUrl("/map-engine/maplibre-gl-worker.mjs");
      map = new Map({
        container: container.current,
        ...(tehran ? { attributionControl: false as const } : {}),
        style: tehran ? tehranStyle : homeMapStyle,
        pitch: tehran ? 47 : 0,
        center: savedCamera?.center ?? sampleCenter,
        zoom: savedCamera?.zoom ?? 12,
        bounds: savedCamera ? undefined : tehran && initialBounds===sampleBounds ? [[51.368,35.709],[51.426,35.76]] : initialBounds,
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
        if (disposed) return;
        setError(false);
        window.clearTimeout(timeout);
        setMoved(savedCamera?.moved ?? false);
        setMapZoom(instance.getZoom());
        setEngine({ map: instance, Marker });
        instance.on("moveend", () => remember(instance, true));
        instance.on("click", () => setDetail(null));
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
    markers.current = displayedCats.map((cat, index) => {
      const name = cat.name ?? "بی‌نام";
      const urgent = cat.needs.includes("urgent");
      const button = document.createElement("button");
      button.type = "button";
      button.classList.add(styles.marker!);
      button.dataset.catId = cat.id;
      if (tehran) Object.assign(button.dataset, { point: "cat", lng: cat.center[0], lat: cat.center[1] });
      button.dataset.urgent = String(urgent);
      if (tehran) {
        button.style.setProperty("--cat-color", colors[index]!);
        button.addEventListener("pointerenter", event => {
          if (event.pointerType === "mouse" && document.documentElement.dataset.detail!=="simple" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            button.dataset.excited = "";
          }
        });
        const settle = () => { delete button.dataset.excited; };
        button.addEventListener("animationend", settle);
        button.addEventListener("animationcancel", settle);
        const face = document.createElement("span");
        face.className = styles.face!;
        const caption = document.createElement("span");
        caption.className = styles.caption!;
        caption.textContent = name;
        button.title = urgent ? name + " · فوری" : name;
        button.append(face, caption);
      } else button.textContent = urgent ? "فوری" : name;
      button.setAttribute("aria-label", urgent ? name + "، فوری" : name);
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", event => {
        event.stopPropagation();
        select(cat.id);
        if (tehran) setDetail({ kind: "cat", id: cat.id });
      });
      return new engine.Marker({ element: button, offset: cat.offset }).setLngLat(cat.center).addTo(engine.map);
    });

    return () => {
      for (const marker of markers.current) marker.remove();
      markers.current = [];
    };
  }, [displayedCats, colors, engine, error, select, tehran]);

  useEffect(() => {
    if (!engine || error) return;
    const groupMarkers = clusters.filter(group => !detailZoom || !group.sampleMembers?.length).map(({ center, count, cellId, sampleMembers }) => {
      const marker = document.createElement("button");
      marker.type = "button";
      if (tehran) Object.assign(marker.dataset, { point: "group", lng: center[0], lat: center[1] });
      marker.className = styles.marker + " " + styles.cluster;
      marker.textContent = count.toLocaleString("fa-IR");
      marker.setAttribute("aria-label", `بررسی محدودهٔ گروه ${marker.textContent} گربه`);
      marker.title = sampleMembers ? "مشاهدهٔ گربه‌های نمونهٔ این محدوده" : "بررسی گربه‌های این محدوده";
      marker.addEventListener("click", event => {
        event.stopPropagation();
        const { map } = engine;
        if (tehran && map.getZoom() >= map.getMaxZoom()) {
          setDetail({kind:"group",id:cellId});
          return;
        }
        const zoom = Math.min(map.getMaxZoom(), Math.max(13, Math.floor(map.getZoom()) + 2));
        map.jumpTo({ center, zoom });
        map.getCanvas().focus();
        applyBounds(readViewport(map), map.getZoom());
        remember(map, false);
      });
      return new engine.Marker({ element: marker }).setLngLat(center).addTo(engine.map);
    });
    return () => { for (const marker of groupMarkers) marker.remove(); };
  }, [applyBounds, clusters, detailZoom, engine, error, remember, tehran]);

  useEffect(() => {
    for (const marker of markers.current) {
      const button = marker.getElement();
      button.setAttribute("aria-pressed", String(button.dataset.catId === selectedId));
    }
  }, [displayedCats, engine, selectedId]);

  useEffect(() => {
    if (!engine || !near) return;
    const dot = document.createElement("span");
    dot.className = styles.myPosition!;
    dot.title = "موقعیت تقریبی من";
    const marker = new engine.Marker({ element: dot }).setLngLat(near).addTo(engine.map);
    return () => { marker.remove(); };
  }, [engine, near]);

  useEffect(() => {
    if (!engine || !tehran || !live) return;
    const map = engine.map;
    let timer: number | undefined;
    function update() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => applyBounds(readViewport(map), map.getZoom()), 300);
    }
    if (compact) update();
    map.on("moveend", update);
    return () => { window.clearTimeout(timer); map.off("moveend", update); };
  }, [engine, tehran, live, applyBounds, compact]);

  const cat = detail?.kind === "cat" ? detail.hit ?? displayedCats.find(v => v.id === detail.id) : undefined;
  const group = detail?.kind === "group" ? clusters.find(v => v.cellId === detail.id) : undefined;
  const vet = detail?.kind === "vet" ? vets?.find(v => v.id === detail.id) : undefined;

  function searchArea() {
    if (!engine) return;
    applyBounds(readViewport(engine.map), engine.map.getZoom());
    remember(engine.map, false);
  }

  useEffect(() => {
    if (location !== "unavailable") return;
    const timer = window.setTimeout(() => setLocation("idle"), 4500);
    return () => window.clearTimeout(timer);
  }, [location]);

  function locate() {
    if (!engine || !navigator.geolocation) {
      setLocation("unavailable");
      return;
    }
    setLocation("loading");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (container.current !== engine.map.getContainer()) return;
      const nearby: [number, number] = [Math.round(coords.longitude * 100) / 100, Math.round(coords.latitude * 100) / 100];
      setNear(nearby);
      engine.map.jumpTo({ center: nearby, zoom: 14 });
      setLocation("idle");
    }, () => setLocation("unavailable"), { timeout: 7000 });
  }

  return (
    <section aria-label={label} className={styles.mapPanel} data-tehran={tehran || undefined}>
      {tehran && <div ref={setSlot} />}
      <div className={styles.mapStage} onKeyDown={event => { if (event.key === "Escape") setDetail(null); }}>
      {filterButton}
      <div ref={container} className={styles.map} hidden={error} />
      {error ? (
        <p className={styles.mapNotice} role="alert">{fallback}</p>
      ) : !engine ? (
        <p className={styles.mapNotice} role="status">در حال آماده‌سازی نقشه…</p>
      ) : (
        <>
          {tehran && slot && <TehranLayer need={need} onCat={hit=>{
            select(hit.id);
            setDetail({kind:"cat",id:hit.id,hit});
            engine.map.easeTo({center:hit.center,zoom:16,duration:document.documentElement.dataset.detail==="simple"?0:600});
          }} compact={compact} {...engine} slot={slot} vets={vets ?? null}
            selected={vet?.id ?? ""} select={chooseVet} />}
          {tehran && (cat || vet || group) && <aside role="dialog" aria-label="اطلاعات نشان" className={styles.pinInfo}>
            <button type="button" aria-label="بستن اطلاعات نشان" onClick={() => setDetail(null)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20"><path d="M4 4L16 16M4 16L16 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            {group ? <>
              <strong>{group.count.toLocaleString("fa-IR")} گربه در این محدوده</strong>
              {group.sampleMembers ? <>
                <small>دادهٔ آزمایشی · موقعیت تقریبی مشترک</small>
                {group.sampleMembers.map(member=><Link key={member.id} className={styles.groupCat} href={"/cats/"+member.id}>
                  <span>{member.name || "گربهٔ بی‌نام"}</span>
                  <small>{member.needs.map(need=>needLabels[need]).join("، ") || "نیازی ثبت نشده"}</small>
                  <span>مشاهدهٔ پرونده ←</span>
                </Link>)}
              </> : <p>این گربه‌ها موقعیت عمومی مشترکی دارند. محل دقیق آن‌ها نمایش داده نمی‌شود.</p>}
            </> : <>
            {cat ? <span aria-hidden="true" className={styles.face} style={{ backgroundColor: colors[displayedCats.findIndex(item=>item.id===cat.id)] ?? "#f6bd69" }} />
              : <span className={styles.clinicIcon} aria-hidden="true" />}
            <strong>{vet?.name ?? cat?.name ?? "گربهٔ بی‌نام"}</strong>
            {cat && "sample" in cat && !detail?.hit && <Link href={"/cats/"+cat.id}>نمونه · مشاهدهٔ پرونده</Link>}
            {vet?.preview && <small>نمای آزمایشی · تأییدنشده</small>}
            {detail?.hit && <Link href={"/cats/"+detail.hit.id}>{detail.hit.sample?"نمونه · ":""}مشاهدهٔ پرونده</Link>}
            {vet ? <><p>نشانی‌ — {vet.address || "ثبت نشده"}</p>
              <p>خدمات — {vet.services.map(serviceName).join("، ") || "ثبت نشده"}</p></>
              : <p>نیازها — {cat?.needs.map(need => needLabels[need]).join("، ") || "ثبت نشده"}</p>}
            </>}
          </aside>}
          {!tehran && !providerStyle && <span className={styles.mapLabel}>نقشهٔ شماتیک نمونه</span>}
          {!tehran && (moved || alwaysShowSearch) && <button type="button" className={styles.searchArea} onClick={searchArea}>جست‌وجو در این محدوده</button>}
          {allowLocation && <div className={styles.location}>
            <button type="button" aria-label="نمایش محدودهٔ تقریبی من" title="موقعیت من" onClick={locate} disabled={location === "loading"}>
              <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 0v4m0 16v4M0 12h4m16 0h4"/>
              </svg>
            </button>
            {location === "loading" && <p role="status">در حال بررسی موقعیت…</p>}
            {location === "unavailable" && <p role="status">موقعیت در دسترس نیست.
              <button type="button" aria-label="بستن پیام موقعیت" onClick={() => setLocation("idle")}>×</button>
            </p>}
          </div>}
        </>
      )}
      </div>
    </section>
  );
}
