"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { RecordsTable } from "@/components/ui/records-table";
import type { PublicCaregiverSummary } from "@/shared/contracts/caregivers";
import { api, apiPage, Failure, message, value, write } from "./data";
import styles from "../cats/cats.module.css";
import type { Bounds } from "../home/discovery";
import { OwnStays } from "./own-stays";

const CaregiverMap = dynamic(() => import("./caregiver-map").then((module) => module.CaregiverMap), {
  loading: () => <p role="status">در حال آماده‌سازی نقشه…</p>,
});

function searchParams(form: HTMLFormElement) {
  const query = new URLSearchParams();
  for (const [name, input] of new FormData(form)) if (String(input).trim()) query.set(name, String(input).trim());
  return query;
}

type Cat = { id: string; name: string | null; custody: "street" | "owned" };
type Profile = { version: number; status: string; serviceKinds: string[]; modes: string[]; publicCellId: string; publicAreaLabel: string;
  capacity: number; pricingType: string; priceMinor: number | null; currency: string | null; priceUnit: string | null;
  homeConditions: { otherPets?: boolean; children?: boolean; postOpCare?: boolean; medication?: string[] };
  availability: { fromDate: string | null; toDate: string | null; weeklyPattern: number[] | null; isClosed: boolean }[] };
type PlacementRequest = { id: string; kind: string; fromDate: string; toDate: string; status: string; version: number; placementId: string | null; canDecide: boolean };
type Account = { cats: Cat[]; profile: Profile | null; requests: PlacementRequest[] };
type State = { query: string; cursor: string | null; next: string | null; loadingMore: boolean; results: PublicCaregiverSummary[] | null; account: Account | null; gate: number;
  pending: boolean; searchError: string; accountError: string; notice: string; revision: number };
type Intent = { type: "query"; query: string } | { type: "results"; rows: PublicCaregiverSummary[]; next: string | null } |
  { type: "more"; cursor: string } |
  { type: "account"; account: Account } | { type: "gate"; status: number } |
  { type: "error"; area: "searchError" | "accountError" | "notice"; text: string } | { type: "pending" } | { type: "saved"; text: string };
const initial: State = { query: "", cursor: null, next: null, loadingMore: false, results: null, account: null, gate: 0, pending: false, searchError: "", accountError: "", notice: "", revision: 0 };
function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "query": return { ...state, query: intent.query, cursor: null, next: null, loadingMore: false, results: null, searchError: "", revision: state.revision + 1 };
    case "results": return { ...state, next: intent.next, loadingMore: false, searchError: "", results: state.cursor ? [...(state.results ?? []), ...intent.rows] : intent.rows };
    case "more": return { ...state, cursor: intent.cursor, next: null, loadingMore: true };
    case "account": return { ...state, account: intent.account, accountError: "", pending: false };
    case "gate": return { ...state, gate: intent.status, pending: false };
    case "error": return { ...state, [intent.area]: intent.text, pending: false,
      loadingMore: intent.area === "searchError" ? false : state.loadingMore };
    case "pending": return { ...state, pending: true, notice: "" };
    case "saved": return { ...state, cursor: null, revision: state.revision + 1, notice: intent.text };
  }
}
const kindLabels: Record<string, string> = { foster: "خانهٔ موقت گربهٔ خیابانی", sitting: "نگهداری گربهٔ خانگی" };
const modeLabels: Record<string, string> = { host_home: "خانهٔ نگهدارنده", home_visit: "سر زدن به خانهٔ گربه" };
const statusLabels: Record<string, string> = { pending: "در انتظار پاسخ", accepted: "پذیرفته شده", declined: "رد شده",
  cancelled: "لغو شده", expired: "منقضی شده", draft: "پیش‌نویس", pending_review: "در انتظار بررسی محتوا",
  published: "منتشر شده", rejected: "رد شده", suspended: "تعلیق شده" };
const days = [[6, "شنبه"], [7, "یکشنبه"], [1, "دوشنبه"], [2, "سه‌شنبه"], [3, "چهارشنبه"], [4, "پنجشنبه"], [5, "جمعه"]] as const;

function ProfileEditor({ profile, disabled, submit }: {
  profile: Profile | null; disabled: boolean; submit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const home = profile?.homeConditions;
  return <form className={styles.form} onSubmit={submit} aria-label="پروفایل نگهدارنده">
    <fieldset><legend>خدمت و محل</legend>
      {Object.entries(kindLabels).map(([kind, label]) => <label key={kind}><span><input type="checkbox" name="kind" value={kind} defaultChecked={profile?.serviceKinds.includes(kind)} /> {label}</span></label>)}
      {Object.entries(modeLabels).map(([mode, label]) => <label key={mode}><span><input type="checkbox" name="mode" value={mode} defaultChecked={profile?.modes.includes(mode)} /> {label}</span></label>)}
      <label>کد محدودهٔ تقریبی <input name="area" dir="ltr" placeholder="g0.01:5138:3569" defaultValue={profile?.publicCellId} required /></label>
      <label>نام محله <input name="label" maxLength={80} defaultValue={profile?.publicAreaLabel} required /></label>
      <label>ظرفیت هم‌زمان <input name="capacity" type="number" min={1} max={10} defaultValue={profile?.capacity ?? 1} required /></label>
    </fieldset>
    <fieldset><legend>هزینهٔ اعلام‌شده</legend>
      <label>نوع هزینه <select name="pricing" defaultValue={profile?.pricingType ?? "free"}><option value="free">رایگان</option><option value="paid">دارای هزینه</option></select></label>
      <label>مبلغ به ریال برای خدمت پولی <input name="price" type="number" min={1} max={2147483647} defaultValue={profile?.priceMinor ?? undefined} /></label>
      <label>واحد هزینه <select name="unit" defaultValue={profile?.priceUnit ?? "per_day"}><option value="per_day">روز</option><option value="per_visit">سر زدن</option></select></label>
    </fieldset>
    <fieldset><legend>شرایط نگهداری</legend>
      <label><span><input name="otherPets" type="checkbox" defaultChecked={home?.otherPets} /> حیوان دیگری در خانه هست</span></label>
      <label><span><input name="children" type="checkbox" defaultChecked={home?.children} /> کودک در خانه هست</span></label>
      <label><span><input name="postOpCare" type="checkbox" defaultChecked={home?.postOpCare} /> مراقبت بعد از عمل را می‌پذیرم</span></label>
      {([["oral", "داروی خوراکی"], ["injection", "داروی تزریقی"], ["topical", "داروی موضعی"]] as const).map(([kind, label]) =>
        <label key={kind}><span><input name="medication" value={kind} type="checkbox" defaultChecked={home?.medication?.includes(kind)} /> {label}</span></label>)}
    </fieldset>
    <Button type="submit" disabled={disabled}>ذخیرهٔ پروفایل</Button>
  </form>;
}

export function CaregiverDirectory({ personal=false }:{personal?:boolean}) {
  const [state, dispatch] = useReducer(reduce, initial);
  const [showMap, setShowMap] = useState(false);
  const searchForm = useRef<HTMLFormElement>(null);
  const keys = useRef(new Map<string, string>());
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    if (personal) return;
    const query = new URLSearchParams(state.query);
    if (state.cursor) query.set("cursor", state.cursor);
    void apiPage<PublicCaregiverSummary[]>("caregivers?" + query, options).then(
      ({ data, meta }) => { if (!controller.signal.aborted) dispatch({ type: "results", rows: data, next: meta?.nextCursor ?? null }); },
      (error: unknown) => { if (!controller.signal.aborted) dispatch({ type: "error", area: "searchError", text: message(error) }); },
    );
    return () => controller.abort();
  }, [state.query, state.cursor, state.revision, personal]);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([api<Cat[]>("me/placement-cats", options), api<Profile | null>("me/caregiver-profile", options),
      api<PlacementRequest[]>("placement-requests", options)]).then(([cats, profile, requests]) => {
      if (!controller.signal.aborted) dispatch({ type: "account", account: { cats, profile, requests } });
    }, (error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof Failure && [401, 403].includes(error.status)) dispatch({ type: "gate", status: error.status });
      else dispatch({ type: "error", area: "accountError", text: message(error) });
    });
    return () => controller.abort();
  }, [state.revision]);

  async function mutate(path: string, method: "POST" | "PUT", body: object, confirmation: string, retrySafe = false) {
    const operation = path + JSON.stringify(body);
    if (retrySafe && !keys.current.has(operation)) keys.current.set(operation, crypto.randomUUID());
    dispatch({ type: "pending" });
    try {
      await api(path, write(method, body, keys.current.get(operation)));
      keys.current.delete(operation);
      dispatch({ type: "saved", text: confirmation });
    } catch (error) { dispatch({ type: "error", area: "notice", text: message(error) }); }
  }
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchParams(event.currentTarget);
    const bbox = new URLSearchParams(state.query).get("bbox");
    if (showMap && bbox && !query.has("area")) query.set("bbox", bbox);
    dispatch({ type: "query", query: query.toString() });
  }
  function searchViewport(bounds: Bounds) {
    if (!searchForm.current) return;
    const query = searchParams(searchForm.current);
    const area = searchForm.current.elements.namedItem("area");
    if (area instanceof HTMLInputElement) area.value = "";
    query.delete("area");
    query.set("bbox", bounds.join(","));
    dispatch({ type: "query", query: query.toString() });
  }
  function toggleMap() {
    setShowMap(!showMap);
    const query = new URLSearchParams(state.query);
    if (showMap && query.has("bbox")) {
      query.delete("bbox");
      dispatch({ type: "query", query: query.toString() });
    }
  }
  const profile = state.account?.profile;
  const weekdays = profile?.availability.flatMap((window) => Array.isArray(window.weeklyPattern) ? window.weeklyPattern : []) ?? [];
  const windows = profile?.availability.filter((window) => window.fromDate && window.toDate)
    .map((window) => [window.fromDate, window.toDate, window.isClosed ? "بسته" : "باز"].join(" ")) ?? [];

  return <>
    {state.notice && <p role="status">{state.notice}</p>}
    {!personal && <section aria-labelledby="caregiver-search">
      <h2 id="caregiver-search">جست‌وجوی نگهدارنده</h2>
      <form ref={searchForm} className={styles.form} onSubmit={search} aria-label="جست‌وجوی نگهدارنده">
        <label>کد محدودهٔ تقریبی <input name="area" dir="ltr" placeholder="g0.01:5138:3569" /></label>
        <label>نوع نگهداری <select name="kind"><option value="">همه</option>
          {Object.entries(kindLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></label>
        <div className={styles.coords}><label>از تاریخ <input name="from" type="date" /></label><label>تا تاریخ <input name="to" type="date" /></label></div>
        <Button type="submit">جست‌وجو</Button>
      </form>
      <Button variant="secondary" aria-expanded={showMap} onClick={toggleMap}>{showMap ? "بستن نقشه" : "جست‌وجو روی نقشه"}</Button>
      {showMap && <CaregiverMap rows={state.results} applyBounds={searchViewport} />}
      {state.searchError ? <><p role="alert">{state.searchError}</p>
        <Button variant="secondary" onClick={() => dispatch({ type: "query", query: state.query })}>تلاش دوباره</Button></> :
        state.results === null ? <p role="status">در حال بارگذاری نگهدارندگان…</p> :
        state.results.length ? <ul className={styles.fundingList}>{state.results.map((row) => <li key={row.id} className={styles.card}>
          <strong><Link href={"/caregivers/" + row.id}><bdi>{row.username}</bdi></Link></strong><span>{row.publicArea.label}</span>
          <span>{row.pricing.type === "free" ? "رایگان" : new Intl.NumberFormat("fa-IR").format(row.pricing.priceMinor) + " " + row.pricing.currency}</span>
          <span>{row.trust.averageRating === null ? "هنوز میانگین امتیاز نمایش داده نمی‌شود." : "امتیاز کاربران " + row.trust.averageRating}</span>
          {state.account && <details><summary>درخواست نگهداری</summary>
            <form className={styles.form} onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void mutate("placement-requests", "POST", { caregiverId: row.id, catIds: fields.getAll("cat"),
                kind: value(fields, "kind"), mode: value(fields, "mode"), from: value(fields, "from"), to: value(fields, "to"),
                note: value(fields, "note") }, "درخواست ثبت شد.", true);
            }}>
              {state.account.cats.length ? <fieldset><legend>پروندهٔ گربه‌ها</legend>{state.account.cats.map((cat) =>
                <label key={cat.id}><span><input type="checkbox" name="cat" value={cat.id} /> {cat.name ?? "گربهٔ بی‌نام"} ({cat.custody === "owned" ? "خانگی" : "خیابانی"})</span></label>)}</fieldset>
                : <p>پروندهٔ قابل انتخاب ندارید.</p>}
              <label>نوع نگهداری <select name="kind">{row.serviceKinds.map((kind) => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}</select></label>
              <label>شیوه <select name="mode">{row.modes.map((mode) => <option key={mode} value={mode}>{modeLabels[mode]}</option>)}</select></label>
              <div className={styles.coords}><label>از تاریخ <input name="from" type="date" required /></label><label>تا تاریخ <input name="to" type="date" required /></label></div>
              <label>یادداشت خصوصی <textarea name="note" maxLength={1000} rows={2} /></label>
              <Button disabled={state.pending || !state.account.cats.length} type="submit">ثبت درخواست نگهداری</Button>
            </form>
          </details>}
        </li>)}</ul> : <p>نگهدارنده‌ای با این شرایط پیدا نشد.</p>}
      {state.loadingMore && <p role="status">در حال بارگذاری نگهدارندگان بیشتر…</p>}
      {state.next && !state.searchError && <Button variant="secondary" onClick={() => {
        if (state.next) dispatch({ type: "more", cursor: state.next });
      }}>نگهدارندگان بیشتر</Button>}
    </section>}
    {state.gate === 401 ? <p>برای ثبت درخواست یا پروفایل <Link href="/account">وارد حساب کاربری شوید</Link>.</p> :
      state.gate === 403 ? <p role="alert">این عملیات به حساب فعال نیاز دارد.</p> :
      state.accountError ? <p role="alert">{state.accountError} <Button onClick={() => dispatch({ type: "query", query: state.query })}>تلاش دوباره</Button></p> :
      !state.account ? <p role="status">در حال دریافت اطلاعات حساب…</p> : personal && <>
      <OwnStays revision={state.revision} />
      <section aria-labelledby="own-requests">
        <h2 id="own-requests">درخواست‌های من</h2>
        {state.account.requests.length ? <RecordsTable label="درخواست‌های نگهداری" columns={["نوع درخواست", "شروع", "پایان", "وضعیت", "پیگیری"]}
          rows={state.account.requests.map(row => ({ id: row.id, cells: [
          <strong>{kindLabels[row.kind]}</strong>, <time dateTime={row.fromDate}>{row.fromDate}</time>,
          <time dateTime={row.toDate}>{row.toDate}</time>, statusLabels[row.status], <>
          {row.placementId && <Link href={"/caregivers/stays/" + row.placementId}>جزئیات نگهداری</Link>}
          {row.canDecide && <form onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const decision = value(fields, "decision");
            void mutate("placement-requests/" + row.id + "/decision", "POST", { version: row.version, decision,
              ...(decision === "decline" ? { declineReason: value(fields, "reason") } : {}) }, "تصمیم ثبت شد.", true);
          }} className={styles.form}>
            <label>تصمیم <select name="decision"><option value="accept">پذیرش</option><option value="decline">رد درخواست</option></select></label>
            <label>دلیل خصوصی برای رد <input name="reason" maxLength={500} /></label>
            <Button type="submit" disabled={state.pending}>ثبت تصمیم</Button>
          </form>}
          {["pending", "accepted"].includes(row.status) && <form className={styles.form} onSubmit={(event) => {
            event.preventDefault();
            void mutate("placement-requests/" + row.id + "/cancel", "POST", { version: row.version,
              reason: value(new FormData(event.currentTarget), "reason") }, "درخواست لغو شد.");
          }}><label>دلیل انصراف <input name="reason" required minLength={2} maxLength={500} /></label>
            <Button variant="secondary" type="submit" disabled={state.pending}>لغو درخواست پیش از تحویل</Button></form>}
        </>] }))}/> : <p>هنوز درخواستی ندارید.</p>}
      </section>
      <details>
        <summary>پروفایل و زمان‌های نگهداری {profile && "‌(" + statusLabels[profile.status] + ")"}</summary>
        <ProfileEditor key={profile?.version ?? "new"} profile={profile ?? null} disabled={state.pending} submit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const pricing = value(fields, "pricing") === "paid" ? { type: "paid", priceMinor: Number(value(fields, "price")),
            currency: "IRR", unit: value(fields, "unit") } : { type: "free" };
          void mutate("me/caregiver-profile", "PUT", { version: profile?.version, serviceKinds: fields.getAll("kind"),
            modes: fields.getAll("mode"), publicCellId: value(fields, "area"), publicAreaLabel: value(fields, "label"),
            capacity: Number(value(fields, "capacity")), pricing, home: { otherPets: fields.has("otherPets"),
              children: fields.has("children"), postOpCare: fields.has("postOpCare"), medication: fields.getAll("medication") } }, "پروفایل ذخیره شد.");
        }} />
        {profile?.status === "draft" && <Button disabled={state.pending} onClick={() => void mutate("me/caregiver-profile/submit", "POST",
          { version: profile.version }, "پروفایل برای بررسی محتوا ارسال شد.")}>ارسال برای بررسی محتوا</Button>}
        {profile && <form key={profile.version} className={styles.form} aria-label="دسترس‌پذیری" onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const saved = value(data, "windows").split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
            .map((line) => { const [from, to, status] = line.split(/\s+/); return { from, to, closed: status === "بسته" }; });
          void mutate("me/caregiver-profile/availability", "PUT", { version: profile.version, weekdays: data.getAll("weekday").map(Number), windows: saved },
            "زمان‌های دسترس‌پذیری ذخیره شدند.");
        }}>
          <fieldset><legend>روزهای هفتگی به وقت تهران</legend>{days.map(([number, label]) => <label key={number}><span>
            <input name="weekday" type="checkbox" value={number} defaultChecked={weekdays.includes(number)} /> {label}</span></label>)}</fieldset>
          <label>استثناهای تاریخ‌دار <textarea name="windows" dir="ltr" rows={3} defaultValue={windows.join("\n")} /></label>
          <p>هر خط شامل تاریخ آغاز، تاریخ پایان و واژهٔ باز یا بسته است. تاریخ‌ها با قالب YYYY-MM-DD وارد شوند.</p>
          <Button type="submit" disabled={state.pending}>ذخیرهٔ دسترس‌پذیری</Button>
        </form>}
      </details>
    </>}
  </>;
}
