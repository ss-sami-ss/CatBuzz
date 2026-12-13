import { useEffect, useState } from "react";
import type { Map as LibreMap, Marker as LibreMarker } from "maplibre-gl";
import vets from "./tehran-vets.json";
import styles from "./tehran.module.css";
import { cities, loadWeather } from "./weather-data";
import { arrangePins, currentSeason, paintScene, seasons } from "./tehran-scene";

const skies = ["صاف", "ابری", "مه‌آلود", "بارانی", "برفی"];

export function TehranLayer({ map, Marker }: { map: LibreMap; Marker: typeof LibreMarker }) {
  const [selected, select] = useState("");
  const [simple, setSimple] = useState(false);
  const [season, setSeason] = useState("");
  const [preview, setPreview] = useState("");
  const [weather, setWeather] = useState("");
  const activeSeason = season === "" ? currentSeason() : Number(season);
  const sky = preview || weather;

  useEffect(() => {
    let alive = true;
    const refresh = () => loadWeather(cities[0]!).then(({ description }) => {
      if (alive) setWeather(description === "رعدوبرق" ? "بارانی" : description);
    }).catch(() => { if (alive) setWeather("ناموجود"); });
    void refresh();
    const timer = window.setInterval(refresh, 900000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    let alive = true;
    void map.loadImage("/canopy.png").then(({ data }) => {
      if (!alive || map.hasImage("foliage")) return;
      map.addImage("foliage", data, { pixelRatio: 2 });
      map.addLayer({ id: "canopy", type: "background", layout: { visibility: map.getContainer().hasAttribute("data-simple") ? "none" : "visible" },
        paint: { "background-pattern": "foliage", "background-opacity": .82 } }, "lake");
    }).catch(() => { /* Solid seasonal colors remain usable offline. */ });
    return () => { alive = false; };
  }, [map]);

  useEffect(() => {
    map.getContainer().toggleAttribute("data-simple", simple);
    paintScene(map, simple, activeSeason);
  }, [map, simple, activeSeason]);
  useEffect(() => {
    const pins = vets.map(({ name, lng, lat }) => {
      const pin = document.createElement("button");
      pin.type = "button";
      Object.assign(pin.dataset, { point: "vet", lng, lat });
      pin.title = name;
      pin.setAttribute("aria-label", name);
      pin.className = styles.vet!;
      pin.textContent = "✚";
      pin.onclick = () => select(name);
      return new Marker({ element: pin }).setLngLat([lng, lat]).addTo(map);
    });
    const ranks = new WeakMap<HTMLElement, number>();
    const resize = () => arrangePins(map, ranks);
    const observer = new MutationObserver(resize);
    observer.observe(map.getContainer(), { subtree: true, childList: true, attributeFilter: ["aria-pressed"] });
    resize();
    map.on("moveend", resize);
    map.on("resize", resize);
    return () => {
      observer.disconnect();
      map.off("moveend", resize);
      map.off("resize", resize);
      pins.forEach(pin => pin.remove());
    };
  }, [map, Marker]);

  useEffect(() => {
    const vet = vets.find(v => v.name === selected);
    if (vet) map.easeTo({ center: [vet.lng, vet.lat], zoom: 14, duration: 650 });
    for (const pin of map.getContainer().getElementsByClassName(styles.vet!)) {
      pin.setAttribute("aria-pressed", String(pin.getAttribute("aria-label") === selected));
    }
  }, [map, selected]);

  return <>
    {!simple && <div className={styles.sky} data-sky={sky} aria-hidden="true">
      <i /><i /><i />
      {[0, 1, 2].map(n => <svg key={n} viewBox="0 0 32 14">
        <path d="M1 2 Q11 1 16 12 Q21 1 31 2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>)}
    </div>}
    <button type="button" className={styles.toggle} aria-pressed={simple} onClick={() => {
      setSimple(!simple);
      map.easeTo({ pitch: simple ? 26 : 0, duration: 300 });
    }}>{simple ? "نمای فصلی" : "نقشهٔ ساده"}</button>
    <div className={styles.toolbar}>
      {!simple && <div className={styles.atmosphere}>
        <select aria-label="فصل نقشه" value={season} onChange={e => setSeason(e.target.value)}>
          <option value="">فصل فعلی · {seasons[currentSeason()]}</option>
          {seasons.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
        <select aria-label="هوای نقشه" value={preview} onChange={e => setPreview(e.target.value)}>
          <option value="">هوای تهران · {weather || "در حال دریافت…"}</option>
          {skies.map(name => <option key={name} value={name}>آزمایشی · {name}</option>)}
        </select>
      </div>}
      <button type="button" onClick={() => {
        select("");
        map.fitBounds([[51.21, 35.61], [51.55, 35.83]], { padding: 36, duration: 700, linear: true });
      }}>نمای تهران</button>
      <select aria-label="دامپزشکی‌های تهران" value={selected} onChange={e => select(e.target.value)}>
        <option value="">۳۰ دامپزشکی تهران</option>
        {vets.map(v => <option key={v.name}>{v.name}</option>)}
      </select>
      <small>موقعیت‌ها از <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · تأییدنشده توسط CatBuzz</small>
    </div>
  </>;
}
