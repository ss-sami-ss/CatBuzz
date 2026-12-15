import { searchTehranCats,type CatHit } from "./map-data";
import {needLabels,type Need} from "./discovery";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as LibreMap, GeoJSONSource } from "maplibre-gl";
import { landmarks } from "./tehran-landmarks";
import laneIndex from "./tehran-lane-index.json";
import styles from "./tehran.module.css";

type Place = [name: string, lng: number, lat: number, kind: number];
const thresholds = [10, 13, 14, 16];
const zooms = [14, 15, 16, 17];
const kinds = ["محله", "خیابان اصلی", "خیابان", "معبر محلی"];

function normalize(text: string) {
  return text.replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/آ/g, "ا")
    .replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[\s‌ـ\u064B-\u065F]+/g, "");
}

function indexPlaces(rows: Place[]) {
  const areas: Place[] = [];
  const cells = new Map<number, Place[]>();
  const entries = rows.map(place => {
    if (place[3] === 0) areas.push(place);
    else {
      const cell = Math.floor(place[1] * 100) * 10000 + Math.floor(place[2] * 100);
      if (!cells.has(cell)) cells.set(cell, []);
      cells.get(cell)!.push(place);
    }
    return { place, key: normalize(place[0]) };
  });
  return { areas, cells, entries };
}

function nearby(place: Place, areas: Place[]) {
  let closest = "", distance = Infinity;
  for (const [name, lng, lat] of areas) {
    const d = ((place[1] - lng) * .81) ** 2 + (place[2] - lat) ** 2;
    if (d < distance) { distance = d; closest = name; }
  }
  return closest;
}

export function TehranPlaces({ map, slot,need,onCat }: { need:Need|null;onCat:(hit:CatHit)=>void;map: LibreMap; slot: HTMLElement }) {
  const [index, setIndex] = useState<ReturnType<typeof indexPlaces>>();
  const [failed, setFailed] = useState(false);
  const [lanesFailed, setLanesFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Place>();
  const labels = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void fetch("/tehran-places.json", { signal }).then(async response => {
      if (!response.ok) throw new Error();
      const rows = await response.json() as Place[];
      for(const site of landmarks)rows.unshift([site.name,site.lng,site.lat,0]);
      rows.unshift(["برج آزادی",51.33722,35.69972,0]);
      if (!signal.aborted) setIndex(indexPlaces(rows));
    }).catch(() => { if (!signal.aborted) setFailed(true); });
    let version = 0;
    let loaded = "";
    async function lanes() {
      if (map.getZoom() < 14) return;
      const bounds = map.getBounds();
      const keys = laneIndex.filter(key => {
        const [x, y] = key.split("-").map(Number);
        return x! <= bounds.getEast()*20 && x!+1 >= bounds.getWest()*20
          && y! <= bounds.getNorth()*20 && y!+1 >= bounds.getSouth()*20;
      });
      const request = ++version;
      if (keys.join() === loaded) return;
      try {
        const parts = await Promise.all(keys.map(async key => {
          const response = await fetch("/tehran-lanes/" + key + ".json", { signal });
          if (!response.ok) throw new Error();
          return await response.json() as number[][][];
        }));
        if (signal.aborted || request !== version) return;
        const data = { type: "MultiLineString" as const, coordinates: parts.flat() };
        setLanesFailed(false);
        loaded = keys.join();
        const source = map.getSource<GeoJSONSource>("lanes");
        if (source) { source.setData(data); return; }
        map.addSource("lanes", { type: "geojson", data });
        map.addLayer({ id: "lanes", type: "line", source: "lanes", minzoom: 14,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 14, 1.3, 17, 9] }
        }, "street-edge");
      } catch { if (!signal.aborted && request === version) setLanesFailed(true); }
    }
    void lanes();
    map.on("moveend", lanes);
    return () => { controller.abort(); map.off("moveend", lanes); };
  }, [map]);

  useEffect(() => {
    if (!index || !labels.current) return;
    const host = labels.current;
    function draw() {
      if (!index) return;
      const bounds = map.getBounds();
      const zoom = map.getZoom();
      const width = host.clientWidth, height = host.clientHeight;
      const occupied = Array.from(map.getContainer().querySelectorAll<HTMLElement>("[data-point]:not([hidden])"), pin => {
        const { x, y } = map.project([Number(pin.dataset.lng), Number(pin.dataset.lat)]);
        return { x, y: pin.dataset.point === "vet" ? y - pin.offsetHeight / 2 : y, half: 21 };
      });
      const names = new Set<string>();
      const fragment = document.createDocumentFragment();
      function placeLabel(place: Place, focus = false) {
        const [name, lng, lat, kind] = place;
        if (names.has(name) || !bounds.contains([lng, lat])) return;
        const { x, y } = map.project([lng, lat]);
        const half = 12 + name.length * (kind ? 3.7 : 4.8);
        if(!focus && !map.getContainer().hasAttribute("data-simple")){
          if(kind && zoom<13.5)return;
          for(const site of landmarks){
            if(zoom<site.min)continue;
            const anchor=map.project([site.lng,site.lat]);
            if(Math.abs(x-anchor.x)<half+54 && Math.abs(y-anchor.y+(site.icon==="milad"?62:0))<87)return;
          }
        }
        if (x < half || x > width - half || y < 25 || y > height - 26) return;
        if (!focus && ((y < 150 && x-half < 55) || (y < 68 && x+half > width-125))) return;
        if (!focus && occupied.some(p => Math.abs(x-p.x) < half+p.half+14 && Math.abs(y-p.y) < 34)) return;
        names.add(name);
        occupied.push({ x, y, half });
        const label = document.createElement("span");
        label.textContent = name;
        label.dataset.kind = String(kind);
        label.toggleAttribute("data-focus", focus);
        label.style.left = x + "px";
        label.style.top = y + "px";
        fragment.append(label);
      }
      if (selected && (map.getContainer().hasAttribute("data-simple") || !landmarks.some(l=>l.name===selected[0]))) placeLabel([...selected], true);
      const groups = thresholds.map(() => [] as Place[]);
      groups[0] = index.areas.slice();
      if (zoom >= 13) {
        for (let x = Math.floor(bounds.getWest() * 100); x <= bounds.getEast() * 100; x++) {
          for (let y = Math.floor(bounds.getSouth() * 100); y <= bounds.getNorth() * 100; y++) {
            for (const row of index.cells.get(x * 10000 + y) ?? []) groups[row[3]]!.push(row);
          }
        }
      }
      groups.forEach((group, kind) => {
        if (zoom < thresholds[kind]!) return;
        for (const place of group) {
          if (names.size >= Math.ceil(width * height / (zoom < 14 ? (host.hasAttribute("data-simple") ? 56000 : 180000) : 23500))) break;
          placeLabel(place);
        }
      });
      host.replaceChildren(fragment);
    }
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
    };
    draw();
    map.on("move", schedule);
    map.on("moveend", schedule);
    map.on("resize", schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(map.getContainer(), { subtree: true, childList: true, attributeFilter: ["hidden"] });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      map.off("move", schedule);
      map.off("moveend", schedule);
      map.off("resize", schedule);
    };
  }, [index, map, selected]);

  const matches = useMemo(() => {
    if (!index || !normalize(query)) return [];
    const term = normalize(query.replace(/^(کوچه|خیابان|محله)\s+/, ""));
    if (!term) return [];
    const hits = index.entries.filter(row => row.key.includes(term));
    const score = (s: string) => s === term ? 0 : s.startsWith(term) ? 1 : 2;
    hits.sort((a, b) => score(a.key) - score(b.key));
    return hits.slice(0, 8).map(({ place }) => ({
      place, detail: landmarks.some(l=>l.name===place[0])?"نشان تهران":place[3] ? kinds[place[3]] + " · نزدیک " + nearby(place, index.areas) : "محله",
    }));
  }, [index, query]);

  const name=query.trim();
  const [found,setFound]=useState<{name:string;need:Need|null;hits:CatHit[]|null}>();
  useEffect(()=>{
    if(!normalize(name))return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      void searchTehranCats(name,need,controller.signal).then(hits=>{
        if(!controller.signal.aborted)setFound({name,need,hits});
      },()=>{if(!controller.signal.aborted)setFound({name,need,hits:null});});
    },280);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[name,need]);
  const result=found?.name===name && found.need===need ? found.hits : undefined;
  const cats=(result??[]).filter(hit=>normalize(hit.name??"").includes(normalize(name)))
    .sort((a,b)=>Number(normalize(b.name??"")===normalize(name))-Number(normalize(a.name??"")===normalize(name))).slice(0,6);
  function chooseCat(hit:CatHit){
    setSelected(undefined);
    setQuery("");
    onCat(hit);
  }

  function choose(place: Place) {
    setSelected(place);
    setQuery("");
    map.easeTo({ center: [place[1], place[2]], zoom: zooms[place[3]], duration: document.documentElement.dataset.detail==="simple"?0:650 });
  }

  return <>
    <div className={styles.placeLabels} ref={labels} aria-hidden="true" />
    {createPortal(<form className={styles.placeSearch} role="search" aria-label="جست‌وجوی مکان در تهران"
      onSubmit={event => { event.preventDefault(); if(cats[0] && (!matches[0] || normalize(cats[0].name??"")===normalize(query))) chooseCat(cats[0]); else if (matches[0]) choose(matches[0].place); }}>
      <input type="search" aria-label="جست‌وجوی مکان در تهران" placeholder="نام گربه، محله، خیابان یا کوچه" maxLength={80}
        disabled={!index && !failed} value={query} onChange={e => { setQuery(e.target.value); setSelected(undefined); }}
        onKeyDown={e => { if (e.key === "Escape") setQuery(""); }} />
      <button type="submit" disabled={!matches.length && !cats.length}>جست‌وجو</button>
      {failed ? <small role="alert">نام مکان‌ها دریافت نشد.</small> : !index ? <small role="status">در حال دریافت نام‌ها…</small>
        : normalize(name) && result && !cats.length && !matches.length ? <small role="status">گربه یا مکانی پیدا نشد. نام کوتاه‌تری بنویسید.</small> : null}
      {lanesFailed && <small role="alert">مسیر کوچه‌ها دریافت نشد.</small>}
      {normalize(name) && result===null && <small role="alert">جست‌وجوی گربه‌ها در دسترس نیست.</small>}
      {normalize(name) && result===undefined && <small role="status">در حال جست‌وجوی گربه‌ها…</small>}
      {(cats.length>0 || matches.length>0) && <ul>
        {cats.map(hit=><li key={hit.id}><button type="button" onClick={()=>chooseCat(hit)}>
          {hit.name}<small>{hit.sample?"گربهٔ نمونه":"گربه"} · {hit.needs.map(n=>needLabels[n]).join("، ")}</small>
        </button></li>)}
        {matches.map(({ place, detail }) =>
        <li key={place.join("-")}><button type="button" onClick={() => choose(place)}>
          {place[0]} <small>{detail}</small>
        </button></li>)}</ul>}
      {selected && <button className={styles.clearPlace} type="button" onClick={() => setSelected(undefined)}>حذف نشان {selected[0]} ×</button>}
    </form>, slot)}
  </>;
}
