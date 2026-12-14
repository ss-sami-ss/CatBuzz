"use client";

import type {ReadinessProfile} from "@/shared/contracts/adoption";
import {useState} from "react";
import {AdTools} from "./ad-tools";
import Link from "next/link";
import { useEffect, useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message, write } from "./data";
import styles from "../cats/cats.module.css";
import board from "./adoption-board.module.css";

type Listing = { id: string; catId: string; catName: string | null; kind: "permanent" | "foster"; description: string | null };
type Readiness = { profile?:ReadinessProfile | null; permanent: boolean; foster: boolean; fromDate: string | null; toDate: string | null };
type Kind = "" | "permanent" | "foster";
type Result<T> = { kind: "loading" } | { kind: "ready"; value: T } | { kind: "error"; text: string };
type State = { listings: Result<Listing[]>; readiness: Result<Readiness> | { kind: "guest" | "forbidden" }; selected: Kind; saving: boolean; feedback: string; failed: boolean; revision: number };
type Intent = { type: "listings"; result: State["listings"] } | { type: "readiness"; result: State["readiness"] }
  | { type: "select"; value: Kind } | { type: "save" } | { type: "saved"; value: Readiness } | { type: "failure"; text: string } | { type: "retry" };
const initial: State = { listings: { kind: "loading" }, readiness: { kind: "loading" }, selected: "", saving: false, feedback: "", failed: false, revision: 0 };
const selectedKind = (value: Readiness): Kind => value.foster ? "foster" : value.permanent ? "permanent" : "";

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "listings": return { ...state, listings: intent.result };
    case "readiness": return { ...state, readiness: intent.result, selected: intent.result.kind === "ready" ? selectedKind(intent.result.value) : "" };
    case "select": return { ...state, selected: intent.value, feedback: "", failed: false };
    case "save": return { ...state, saving: true, feedback: "", failed: false };
    case "saved": return { ...state, saving: false, readiness: { kind: "ready", value: intent.value },
      selected: selectedKind(intent.value), feedback: selectedKind(intent.value) ? "آمادگی شما ذخیره شد." : "آمادگی شما لغو شد." };
    case "failure": return { ...state, saving: false, feedback: intent.text, failed: true };
    case "retry": return { ...initial, revision: state.revision + 1 };
  }
}

export function AdoptionBoard({ personal=false }:{personal?:boolean}) {
  const [editing,setEditing]=useState(false);
  const [formKey,reset]=useState(0);
  const [state, dispatch] = useReducer(reduce, initial);
  const { listings, readiness } = state;
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    if (!personal) void api<Listing[]>("adoption-listings", options).then(
      (value) => dispatch({ type: "listings", result: { kind: "ready", value } }),
      (error: unknown) => {
        if (!options.signal.aborted) dispatch({ type: "listings", result: { kind: "error", text: message(error) } });
      },
    );
    if (personal) void api<Readiness>("me/adoption-readiness", options).then(
      (value) => dispatch({ type: "readiness", result: { kind: "ready", value } }),
      (error: unknown) => {
        if (options.signal.aborted) return;
        const result = error instanceof Failure && error.status === 401 ? { kind: "guest" } as const
          : error instanceof Failure && error.status === 403 ? { kind: "forbidden" } as const
          : { kind: "error", text: message(error) } as const;
        dispatch({ type: "readiness", result });
      },
    );
    return () => controller.abort();
  }, [state.revision,personal]);

  async function update(input: Readiness) {
    if (state.saving) return;
    dispatch({ type: "save" });
    try {
      const value = await api<Readiness>("me/adoption-readiness", write("PUT", input));
      dispatch({ type: "saved", value });
      setEditing(false); reset(n=>n+1);
    } catch (error) {
      dispatch({ type: "failure", text: message(error) });
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const foster = state.selected === "foster";
    const fromDate = foster ? String(data.get("fromDate") || "") : null;
    const toDate = foster ? String(data.get("toDate") || "") : null;
    if (fromDate && toDate && fromDate > toDate) {
      dispatch({ type: "failure", text: "تاریخ پایان باید هم‌زمان با تاریخ شروع یا بعد از آن باشد." });
      return;
    }
    const text=(key:string)=>String(data.get(key)??"").trim();
    void update({ permanent: state.selected === "permanent", foster, fromDate, toDate,
      profile:{city:text("city"),district:text("district"),capacity:Number(data.get("capacity")),
        experience:text("experience"),conditions:text("conditions"),published:data.has("published")} });
  }

  return <>
    {!personal && <section aria-labelledby="adoption-listings-title">
      <h2 id="adoption-listings-title">گربه‌های نیازمند سرپرست</h2>
      {listings.kind === "loading" && <p role="status">در حال دریافت آگهی‌ها…</p>}
      {listings.kind === "error" && <><p role="alert">{listings.text}</p><Button onClick={() => dispatch({ type: "retry" })}>دوباره دریافت آگهی‌ها</Button></>}
      {listings.kind === "ready" && (listings.value.length > 0
        ? <div className={styles.grid}>{listings.value.map((listing) => <article key={listing.id} className={styles.card}>
          <h3>{listing.catName || "گربهٔ بی‌نام"}</h3>
          <span>{listing.kind === "permanent" ? "سرپرستی دائم" : "خانهٔ موقت"}</span>
          {listing.description && <p style={{ overflowWrap: "anywhere" }}>{listing.description}</p>}
          <Link href={`/cats/${listing.catId}#adoption-title`} aria-label={`پرونده و درخواست سرپرستی ${listing.catName || "گربهٔ بی‌نام"}`}>پرونده و درخواست سرپرستی</Link>
        </article>)}</div>
        : <p>در حال حاضر آگهی فعالی وجود ندارد.</p>)}
    </section>}
    {personal && <section className={board.readiness} aria-labelledby="adoption-readiness-title">
      <h2 id="adoption-readiness-title">اعلام آمادگی برای سرپرستی</h2>
      {readiness.kind === "loading" && <p role="status">در حال دریافت وضعیت آمادگی…</p>}
      {readiness.kind === "guest" && <p><Link href="/account">وارد حساب CatBuzz شوید</Link> تا آمادگی‌تان را ثبت کنید.</p>}
      {readiness.kind === "forbidden" && <p>ثبت آمادگی به حساب فعال نیاز دارد.</p>}
      {readiness.kind === "error" && <><p role="alert">{readiness.text}</p><Button onClick={() => dispatch({ type: "retry" })}>دوباره دریافت وضعیت آمادگی</Button></>}
      {readiness.kind==="ready" && selectedKind(readiness.value) && <>
        <h3>آگهی من</h3>
        <article className={board.saved}>
          <div><strong>{readiness.value.foster?"نگهداری موقت":"سرپرستی دائم"} · {readiness.value.profile?.published?"عمومی":"خصوصی"}</strong>
            <p>{readiness.value.profile?.city} {readiness.value.profile?.district} {readiness.value.profile && " · ظرفیت "+readiness.value.profile.capacity}</p>
            {readiness.value.foster && <p>{readiness.value.fromDate} تا {readiness.value.toDate}</p>}
          </div>
          <AdTools busy={state.saving} edit={()=>{setEditing(true);document.getElementById("care-form")?.scrollIntoView({block:"nearest"});}}
            remove={()=>void update({permanent:false,foster:false,fromDate:null,toDate:null})}/>
        </article>
      </>}
      {readiness.kind === "ready" && <form id="care-form" key={formKey} className={`${styles.form} ${board.form}`} onSubmit={save} aria-label="اعلام آمادگی برای سرپرستی">
        <fieldset disabled={state.saving}>
          <label>نوع نگهداری
            <select name="kind" required value={state.selected} onChange={(event) => dispatch({
              type: "select", value: event.currentTarget.value === "foster" ? "foster" : "permanent",
            })}>
              <option value="" disabled>انتخاب کنید</option>
              <option value="permanent">دائمی</option>
              <option value="foster">موقت</option>
            </select>
          </label>
          {state.selected === "foster" && <div className={board.dates}>
            <label>از تاریخ<input name="fromDate" type="date" required defaultValue={readiness.value.fromDate ?? ""} /></label>
            <label>تا تاریخ<input name="toDate" type="date" required defaultValue={readiness.value.toDate ?? ""} /></label>
          </div>}
          <div className={board.dates}>
            <label>شهر<input name="city" required minLength={2} maxLength={80} defaultValue={readiness.value.profile?.city}/></label>
            <label>محله<input name="district" required minLength={2} maxLength={80} defaultValue={readiness.value.profile?.district}/></label>
          </div>
          <label>ظرفیت نگهداری هم‌زمان<input name="capacity" type="number" min="1" max="10" required defaultValue={readiness.value.profile?.capacity??1}/></label>
          <label>تجربهٔ نگهداری<textarea name="experience" required minLength={2} maxLength={350} defaultValue={readiness.value.profile?.experience} placeholder="مثلاً اولین تجربه‌ام است"/></label>
          <label>شرایط خانه و محدودیت‌ها<textarea name="conditions" required minLength={2} maxLength={500} defaultValue={readiness.value.profile?.conditions} placeholder="حیوانات دیگر، ایمنی پنجره‌ها، امکان جداسازی و مراقبت ویژه"/></label>
          <label><span><input type="checkbox" name="published" defaultChecked={readiness.value.profile?.published}/> نام کاربری و اطلاعات این فرم در فهرست عمومی سرپرستی نمایش داده شود.</span></label>
          <small>شماره یا نشانی دقیق ننویسید. هماهنگی از طریق پیام خصوصی انجام می‌شود.</small>
        </fieldset>
        <div className={styles.coords}>
          <Button type="submit" disabled={state.saving}>{state.saving ? "در حال ذخیره…" : selectedKind(readiness.value) ? "ذخیرهٔ تغییرات" : "ذخیرهٔ آمادگی"}</Button>
          {editing && <Button type="button" variant="secondary" onClick={()=>{setEditing(false);reset(n=>n+1);dispatch({type:"select",value:selectedKind(readiness.value)});}}>انصراف از ویرایش</Button>}
        </div>
        <p className={state.failed ? styles.error : board.feedback} role={state.failed ? "alert" : "status"}>{state.feedback}</p>
      </form>}
    </section>}
  </>;
}
