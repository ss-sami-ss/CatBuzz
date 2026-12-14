import { useEffect, useState } from "react";
import type { Map as LibreMap, Marker as LibreMarker } from "maplibre-gl";
import type { MapClinic } from "@/shared/contracts/clinics";
import styles from "./tehran.module.css";
import { cities, loadWeather } from "./weather-data";
import { MapWeather } from "./map-weather";
import { TehranCinema } from "./tehran-cinema";
import { TehranLandmarks } from "./tehran-landmarks";
import { TehranPlaces } from "./tehran-places";
import { arrangePins, currentSeason, paintScene, seasons } from "./tehran-scene";

const skies = ["صاف", "ابری", "مه‌آلود", "بارانی", "برفی"];

const empty: MapClinic[] = [];

export function TehranLayer({ map, Marker, slot, selected, select, vets: locations }: {
  map: LibreMap; Marker: typeof LibreMarker; slot: HTMLElement; selected: string;
  select: (id: string) => void; vets: MapClinic[] | null;
}) {
  const vets = locations ?? empty;
  const [simple, setSimple] = useState(false);
  const [season, setSeason] = useState("");
  const [preview, setPreview] = useState("");
  const [weather, setWeather] = useState<{ description: string; intensity: number; temperature?: number }>({ description: "", intensity: 0 });
  const [strength, setStrength] = useState(.5);
  const [today, setToday] = useState(currentSeason);
  const activeSeason = season === "" ? today : Number(season);
  const sky = preview || weather.description;
  const surfaceSeason = sky === "برفی" ? 3 : activeSeason;
  const texture = surfaceSeason === 3 ? "frost" : surfaceSeason === 2 ? "fall" : "canopy";

  useEffect(() => {
    let alive = true;
    const refresh = () => loadWeather(cities[0]!).then(({ description, intensity, temperature }) => {
      if (alive) setWeather({ description: description === "رعدوبرق" ? "بارانی" : description, intensity, temperature });
    }).catch(() => { if (alive) setWeather({ description: "ناموجود", intensity: 0 }); });
    void refresh();
    const timer = window.setInterval(() => { setToday(currentSeason()); void refresh(); }, 900000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!map.hasImage(texture)) {
        const { data } = await map.loadImage("/" + texture + ".png");
        if (!alive) return;
        map.addImage(texture, data, { pixelRatio: 2 });
      }
      if (map.getLayer("canopy")) map.setPaintProperty("canopy", "fill-pattern", texture);
      else map.addLayer({ id: "canopy", type: "fill", source: "tehran", filter: ["==", "kind", "park"],
        layout: { visibility: map.getContainer().hasAttribute("data-simple") ? "none" : "visible" },
        paint: { "fill-pattern": texture, "fill-opacity": .96 } }, "lake");
    }
    void load().catch(() => { /* Keep seasonal land colors when the texture is unavailable. */ });
    return () => { alive = false; };
  }, [map, texture]);

  useEffect(() => {
    map.getContainer().toggleAttribute("data-simple", simple);
    paintScene(map, simple, surfaceSeason);
  }, [map, simple, surfaceSeason]);
  useEffect(() => {
    const pins = vets.map(({ id, name, lng, lat, preview }) => {
      const pin = document.createElement("button");
      pin.type = "button";
      Object.assign(pin.dataset, { point: "vet", lng, lat });
      pin.title = preview ? name + " · تأییدنشده" : name;
      pin.setAttribute("aria-label", name);
      pin.className = styles.vet!;
      pin.dataset.id = id;
      pin.onclick = event => { event.stopPropagation(); select(id); };
      return new Marker({ element: pin, anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);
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
  }, [map, Marker, select, vets, simple]);

  useEffect(() => {
    const vet = vets.find(v => v.id === selected);
    if (vet) map.easeTo({ center: [vet.lng, vet.lat], zoom: 14, duration: 650 });
    for (const pin of map.getContainer().getElementsByClassName(styles.vet!)) {
      pin.setAttribute("aria-pressed", String(pin.getAttribute("data-id") === selected));
    }
  }, [map, selected, vets]);

  return <>
    {!simple && <><TehranCinema map={map} season={surfaceSeason}/><TehranLandmarks map={map} Pin={Marker}/></>}
    {!simple && <MapWeather map={map} sky={sky} intensity={preview ? strength : weather.intensity} />}
    <TehranPlaces map={map} slot={slot} />
    <button type="button" className={styles.toggle} aria-pressed={simple} onClick={() => {
      setSimple(!simple);
      map.easeTo({ pitch: simple ? 47 : 0, duration: 300 });
    }}>{simple ? "نمای فصلی" : "نقشهٔ ساده"}</button>
    <div className={styles.toolbar}>
      <small>تهران · {seasons[today]} · {weather.description || "در حال دریافت هوا…"}
        {weather.temperature !== undefined && " · " + weather.temperature.toLocaleString("fa-IR") + " درجه"}</small>
      {!simple && <div className={styles.atmosphere}>
        <small>پیش‌نمایش آزمایشی فصل و بارش</small>
        <select aria-label="فصل نقشه" value={season} onChange={e => setSeason(e.target.value)}>
          <option value="">فصل فعلی · {seasons[currentSeason()]}</option>
          {seasons.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
        <select aria-label="هوای نقشه" value={preview} onChange={e => setPreview(e.target.value)}>
          <option value="">هوای تهران · {weather.description || "در حال دریافت…"}</option>
          {skies.map(name => <option key={name} value={name}>آزمایشی · {name}</option>)}
        </select>
        {(preview === "برفی" || preview === "بارانی") && <label className={styles.strength}>
          شدت بارش
          <input type="range" min="0.05" max="1" step="0.05" value={strength} onChange={e => setStrength(e.target.valueAsNumber)} />
          {strength < .35 ? "ملایم" : strength < .7 ? "متوسط" : "شدید"}
        </label>}
      </div>}
      <button type="button" onClick={() => {
        select("");
        map.fitBounds([[51.21, 35.61], [51.55, 35.83]], { padding: 36, duration: 700, linear: true });
      }}>نمای تهران</button>
      <select aria-label="دامپزشکی‌های تهران" value={selected} onChange={e => select(e.target.value)}>
        <option value="">{!locations ? "خطا در دریافت دامپزشکی‌ها" : vets.length ? vets.length.toLocaleString("fa-IR") + " دامپزشکی" : "بدون مرکز مجاز برای نمایش"}</option>
        {vets.map(v => <option key={v.id} value={v.id}>{v.name}{v.preview ? " · تأییدنشده" : ""}</option>)}
      </select>
      {vets.some(v => v.preview) && <small>نمای آزمایشی شامل مراکز تأییدنشده است.</small>}
      <small>موقعیت‌ها از <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · ارتفاع از <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen Terrain Tiles / SRTM</a></small>
    </div>
  </>;
}
