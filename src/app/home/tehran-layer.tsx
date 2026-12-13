import { useEffect, useState } from "react";
import type { Map as LibreMap, Marker as LibreMarker } from "maplibre-gl";
import vets from "./tehran-vets.json";
import styles from "./tehran.module.css";

export function TehranLayer({ map, Marker }: { map: LibreMap; Marker: typeof LibreMarker }) {
  const [selected, select] = useState("");
  useEffect(() => {
    const pins = vets.map(({ name, lng, lat }) => {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.title = name;
      pin.setAttribute("aria-label", name);
      pin.className = styles.vet!;
      pin.textContent = "✚";
      pin.onclick = () => select(name);
      return new Marker({ element: pin }).setLngLat([lng, lat]).addTo(map);
    });
    const resize = () => map.getContainer().toggleAttribute("data-overview", map.getZoom() < 11);
    resize();
    map.on("zoomend", resize);
    return () => {
      map.off("zoomend", resize);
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
    <div className={styles.sky} aria-hidden="true">
      <i /><i /><i />
      {[0, 1, 2].map(n => <svg key={n} viewBox="0 0 32 14">
        <path d="M1 2 Q11 1 16 12 Q21 1 31 2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>)}
    </div>
    <div className={styles.toolbar}>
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
