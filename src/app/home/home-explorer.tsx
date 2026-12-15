"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { loadPublicMap, mapSearch, type MapItem } from "./map-data";
import { sampleBounds } from "./map-style";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import type { MapClinic } from "@/shared/contracts/clinics";
import { CatMap, type MapCamera } from "./cat-map";
import { filterCats, initialModel, needLabels, reduceDiscovery, type Bounds, type Need, type SampleCat } from "./discovery";
import styles from "./home.module.css";

const filters = Object.entries(needLabels) as [Need, string][];
const dateFormat = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "Asia/Tehran" });

function CatList({ cats, selectedId, select, live, groupedCount }: {
  cats: SampleCat[];
  selectedId: string | null;
  select: (id: string) => void;
  live: boolean;
  groupedCount: number;
}) {
  return (
    <section className={styles.listPanel} aria-labelledby="cat-results">
      <div className={styles.listHeader}>
        <h3 id="cat-results">{live ? "گربه‌های این محدوده" : "گربه‌های نمونه"}</h3>
        <span role="status">{cats.length.toLocaleString("fa-IR")} نتیجه</span>
      </div>
      {cats.length === 0 ? <p className={styles.empty}>{groupedCount > 0
        ? "برای بررسی دقیق‌تر، یک گروه را روی نقشه انتخاب کنید."
        : "موردی پیدا نشد. جست‌وجو یا فیلتر را تغییر دهید."}</p> : (
        <ul className={styles.list}>
          {cats.map((cat) => (
            <li key={cat.id}>
              <button className={styles.card} aria-pressed={cat.id === selectedId} type="button" onClick={() => select(cat.id)}>
                <span className={styles.cardTop}>
                  <strong><span className={styles.avatar} aria-hidden="true">✿</span>{cat.name ?? "بی‌نام"}</strong>
                  {cat.area && <span>{cat.area}</span>}
                </span>
                <span className={styles.needs}>
                  {cat.needs.map((need) => <span key={need} data-urgent={need === "urgent"}>{needLabels[need]}</span>)}
                </span>
                <span className={styles.seen}>{live ? "آخرین مشاهده" : "آخرین مشاهدهٔ نمونه"} <time dateTime={cat.lastSeenAt}>{dateFormat.format(new Date(cat.lastSeenAt))}</time></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function HomeExplorer({ vets, compact = false }: { vets: MapClinic[] | null; compact?: boolean }) {
  const [model, dispatch] = useReducer(reduceDiscovery, initialModel);
  const cameraMemory = useRef<MapCamera | null>(null);
  const restoreCamera = useCallback(() => cameraMemory.current, []);
  const saveCamera = useCallback((camera: MapCamera) => { cameraMemory.current = camera; }, []);
  const [live, setLive] = useState(compact);
  const [retry, retryMap] = useState(0);
  const [result, setResult] = useState<{ key: string; items: MapItem[] | null }>();
  const { query, need, bounds, zoom, selectedId, view } = model;
  const search = live ? mapSearch(bounds ?? [...sampleBounds[0], ...sampleBounds[1]], need, bounds ? zoom : initialModel.zoom) : null;
  const key = search + ":" + retry;
  useEffect(() => {
    if (!search) return;
    const controller = new AbortController();
    void loadPublicMap(search, controller.signal).then(
      (items) => { if (!controller.signal.aborted) setResult({ key, items }); },
      () => { if (!controller.signal.aborted) setResult({ key, items: null }); },
    );
    return () => controller.abort();
  }, [search, key]);
  const current = result?.key === key ? result : undefined;
  const fixtures = useMemo(() => filterCats({ ...initialModel, query, need, bounds }), [query, need, bounds]);
  const cats = useMemo(() => live ? (current?.items ?? []).flatMap((item) => item.kind === "cat"
    && (item.name ?? "").includes(query.trim()) ? [{ ...item, area: "" }] : []) : fixtures, [current, fixtures, live, query]);
  const clusters = useMemo(() => current?.items?.filter((item) => item.kind === "cluster") ?? [], [current]);
  const groupedCount = clusters.reduce((total, item) => total + item.count, 0);
  const select = useCallback((id: string) => dispatch({ type: "select", id }), []);
  const applyBounds = useCallback((value: Bounds, zoom: number) => dispatch({ type: "area", value, zoom }), []);

  if (compact) return <>
    <CatMap tehran compact vets={vets} cats={cats} clusters={clusters} selectedId={selectedId} select={select}
      applyBounds={applyBounds} allowLocation live={live} />
    <div className={styles.mapNote}>
      <span role="status">{!live ? "گربه‌های نمونهٔ آزمایشی" : !current ? "در حال دریافت نشان‌ها…" :
        current.items === null ? "دریافت نشان‌ها ممکن نشد." : !current.items.length ? "در این محدوده گربه‌ای ثبت نشده است." : "موقعیت تقریبی گربه‌های ثبت‌شده"}</span>
      {live && current?.items === null && <button onClick={()=>retryMap(n=>n+1)}>تلاش دوباره</button>}
      {process.env.NODE_ENV==="development" && <button onClick={()=>setLive(v=>!v)}>{live?"دیدن نمونه‌ها":"بازگشت به داده‌های واقعی"}</button>}
    </div>
  </>;
  return (
    <>
      <div className={styles.intro} id="discover">
        <h2>گربه‌های محله</h2>
        {!live && <p>این صفحه با داده و موقعیت‌های آزمایشی نمایش داده می‌شود.</p>}
      </div>
      <div className={styles.controls}>
        <Button variant="secondary" aria-pressed={live} onClick={() => {
          retryMap((value) => value + 1);
          dispatch({ type: "query", value: "" });
          setLive(!live);
        }}>{live ? "نمایش دادهٔ نمونه" : "نمایش گربه‌های ثبت‌شده"}</Button>
        <TextField
          label={live ? "جست‌وجوی نام گربه" : "جست‌وجوی گربه یا محله"}
          name="cat-search"
          type="search"
          value={query}
          placeholder={live ? undefined : "مثلاً فاطمی"}
          onChange={(event) => dispatch({ type: "query", value: event.target.value, keepBounds: live })}
        />
        <div className={styles.filters} role="group" aria-label="فیلتر نیاز گربه‌ها">
          <Button variant={need === null ? "primary" : "secondary"} aria-pressed={need === null} onClick={() => dispatch({ type: "need", value: null })}>همه</Button>
          {filters.map(([value, label]) => (
            <Button key={value} variant={need === value ? "primary" : "secondary"} aria-pressed={need === value} onClick={() => dispatch({ type: "need", value })}>{label}</Button>
          ))}
          {bounds && <Button variant="ghost" onClick={() => dispatch({ type: "area", value: null })}>پاک کردن محدوده</Button>}
        </div>
        <div className={styles.viewSwitch} role="group" aria-label="نمای نمایش">
          <Button variant={view === "map" ? "primary" : "secondary"} aria-pressed={view === "map"} onClick={() => dispatch({ type: "view", value: "map" })}>نقشه و فهرست</Button>
          <Button variant={view === "list" ? "primary" : "secondary"} aria-pressed={view === "list"} onClick={() => dispatch({ type: "view", value: "list" })}>فقط فهرست</Button>
        </div>
      </div>
      <div className={styles.results} data-view={view}>
        {view === "map" && <CatMap tehran vets={vets} cats={cats} clusters={clusters} selectedId={selectedId} select={select} applyBounds={applyBounds} restoreCamera={restoreCamera} saveCamera={saveCamera} allowLocation live={live} />}
        {live && !current ? <p role="status">در حال دریافت گربه‌های ثبت‌شده…</p>
          : live && current?.items === null ? <div><p role="alert">دریافت اطلاعات نقشه انجام نشد.</p>
            <Button onClick={() => retryMap((value) => value + 1)}>تلاش دوباره</Button></div>
          : <div>
            {live && groupedCount > 0 && <p role="status">{groupedCount.toLocaleString("fa-IR")} گربه در نقاط گروه‌بندی‌شدهٔ این محدوده ثبت شده‌اند.</p>}
            <CatList cats={cats} selectedId={selectedId} select={select} live={live} groupedCount={groupedCount} />
          </div>}
      </div>
    </>
  );
}
