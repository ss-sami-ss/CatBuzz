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

function CatList({ paged, cats, selectedId, select, live, groupedCount }: {
  paged: boolean;
  cats: SampleCat[];
  selectedId: string | null;
  select: (id: string) => void;
  live: boolean;
  groupedCount: number;
}) {
  const [page,setPage]=useState(0);
  const pages=paged?Math.ceil(cats.length/3):1;
  const index=Math.min(page,pages-1);
  const visible=paged?cats.slice(index*3,index*3+3):cats;
  return (
    <section className={styles.listPanel} aria-labelledby="cat-results">
      <div className={styles.listHeader}>
        <h3 id="cat-results">{live ? "گربه‌های این محدوده" : "گربه‌های نمونه"}</h3>
        <span role="status">{cats.length.toLocaleString("fa-IR")} نتیجه</span>
      </div>
      {cats.length === 0 ? <p className={styles.empty}>{groupedCount > 0
        ? "برای بررسی دقیق‌تر، یک گروه را روی نقشه انتخاب کنید."
        : "موردی پیدا نشد. جست‌وجو یا فیلتر را تغییر دهید."}</p> : (
        <div className={styles.pager}>
          {pages>1 && <nav aria-label="صفحه‌های گربه‌ها">
            {Array.from({length:pages},(_,i)=><button key={i} type="button"
              aria-label={"صفحهٔ "+(i+1).toLocaleString("fa-IR")} aria-current={index===i?"page":undefined}
              onClick={()=>setPage(i)}/>)}
          </nav>}
        <ul className={styles.list}>
          {visible.map((cat) => (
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
        </ul></div>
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

  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=<button type="button" className={styles.filterTrigger} data-floating={view==="map"}
    aria-haspopup="dialog" data-active={!!query||!!need} onClick={()=>dialog.current?.showModal()}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>
    </svg>فیلتر</button>;
  const popup=<dialog ref={dialog} className={styles.filterDialog} aria-label="فیلتر نقشه"
    onClick={event=>{if(event.target===event.currentTarget)dialog.current?.close();}}>
    <div>
      <header><strong>فیلتر نقشه</strong><button type="button" aria-label="بستن فیلتر" onClick={()=>dialog.current?.close()}>×</button></header>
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
        {!compact && <div className={styles.viewSwitch} role="group" aria-label="نمای نمایش">
          <Button variant={view === "map" ? "primary" : "secondary"} aria-pressed={view === "map"} onClick={() => dispatch({ type: "view", value: "map" })}>نقشه و فهرست</Button>
          <Button variant={view === "list" ? "primary" : "secondary"} aria-pressed={view === "list"} onClick={() => dispatch({ type: "view", value: "list" })}>فقط فهرست</Button>
        </div>}
      </div>
      <Button onClick={()=>dialog.current?.close()}>نمایش نتایج</Button>
    </div>
  </dialog>;

  if (compact) return <>
    {popup}
    <CatMap filterButton={trigger} tehran compact vets={vets} cats={cats} clusters={clusters} selectedId={selectedId} select={select}
      applyBounds={applyBounds} allowLocation live={live} />
    <div className={styles.mapNote}>
      <span role="status">{!live ? "گربه‌های نمونهٔ آزمایشی" : !current ? "در حال دریافت نشان‌ها…" :
        current.items === null ? "دریافت نشان‌ها ممکن نشد." : !current.items.length ? "در این محدوده گربه‌ای ثبت نشده است." : "موقعیت تقریبی گربه‌های ثبت‌شده"}</span>
      {live && current?.items === null && <button onClick={()=>retryMap(n=>n+1)}>تلاش دوباره</button>}

    </div>
  </>;
  return (
    <>
      <div className={styles.intro} id="discover">
        <h2>گربه‌های محله</h2>
        {!live && <p>این صفحه با داده و موقعیت‌های آزمایشی نمایش داده می‌شود.</p>}
      </div>
      {popup}
      {view==="list" && trigger}
      <div className={styles.results} data-view={view}>
        {view === "map" && <CatMap filterButton={trigger} tehran vets={vets} cats={cats} clusters={clusters} selectedId={selectedId} select={select} applyBounds={applyBounds} restoreCamera={restoreCamera} saveCamera={saveCamera} allowLocation live={live} />}
        {live && !current ? <p role="status">در حال دریافت گربه‌های ثبت‌شده…</p>
          : live && current?.items === null ? <div><p role="alert">دریافت اطلاعات نقشه انجام نشد.</p>
            <Button onClick={() => retryMap((value) => value + 1)}>تلاش دوباره</Button></div>
          : <div>
            {live && groupedCount > 0 && <p role="status">{groupedCount.toLocaleString("fa-IR")} گربه در نقاط گروه‌بندی‌شدهٔ این محدوده ثبت شده‌اند.</p>}
            <CatList key={JSON.stringify([query,need,live,view,bounds])} paged={view==="map"} cats={cats} selectedId={selectedId} select={select} live={live} groupedCount={groupedCount} />
          </div>}
      </div>
    </>
  );
}
