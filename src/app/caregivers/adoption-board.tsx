"use client";

import Link from "next/link";
import { useEffect, useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message, write } from "./data";
import styles from "../cats/cats.module.css";

type Listing = { id: string; catId: string; catName: string | null; kind: "permanent" | "foster"; description: string | null };
type Readiness = { permanent: boolean; foster: boolean };
type Result<T> = { kind: "loading" } | { kind: "ready"; value: T } | { kind: "error"; text: string };
type State = { listings: Result<Listing[]>; readiness: Result<Readiness> | { kind: "guest" | "forbidden" }; saving: boolean; feedback: string; failed: boolean; revision: number };
type Intent = { type: "listings"; result: State["listings"] } | { type: "readiness"; result: State["readiness"] }
  | { type: "save" } | { type: "saved"; value: Readiness } | { type: "failure"; text: string } | { type: "retry" };
const initial: State = { listings: { kind: "loading" }, readiness: { kind: "loading" }, saving: false, feedback: "", failed: false, revision: 0 };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "listings": return { ...state, listings: intent.result };
    case "readiness": return { ...state, readiness: intent.result };
    case "save": return { ...state, saving: true, feedback: "", failed: false };
    case "saved": return { ...state, saving: false, readiness: { kind: "ready", value: intent.value }, feedback: "آمادگی شما به‌روزرسانی شد." };
    case "failure": return { ...state, saving: false, feedback: intent.text, failed: true };
    case "retry": return { ...initial, revision: state.revision + 1 };
  }
}

export function AdoptionBoard() {
  const [state, dispatch] = useReducer(reduce, initial);
  const { listings, readiness } = state;
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void api<Listing[]>("adoption-listings", options).then(
      (value) => dispatch({ type: "listings", result: { kind: "ready", value } }),
      (error: unknown) => {
        if (!options.signal.aborted) dispatch({ type: "listings", result: { kind: "error", text: message(error) } });
      },
    );
    void api<Readiness>("me/adoption-readiness", options).then(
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
  }, [state.revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.saving) return;
    const form = new FormData(event.currentTarget);
    dispatch({ type: "save" });
    try {
      const value = await api<Readiness>("me/adoption-readiness", write("PUT", {
        permanent: form.has("permanent"), foster: form.has("foster"),
      }));
      dispatch({ type: "saved", value });
    } catch (error) {
      dispatch({ type: "failure", text: message(error) });
    }
  }

  return <>
    <section aria-labelledby="adoption-listings-title">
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
    </section>
    <section aria-labelledby="adoption-readiness-title">
      <h2 id="adoption-readiness-title">اعلام آمادگی برای سرپرستی</h2>
      {readiness.kind === "loading" && <p role="status">در حال دریافت وضعیت آمادگی…</p>}
      {readiness.kind === "guest" && <p><Link href="/account">وارد حساب CatBuzz شوید</Link> تا آمادگی‌تان را ثبت کنید.</p>}
      {readiness.kind === "forbidden" && <p>ثبت آمادگی به حساب فعال نیاز دارد.</p>}
      {readiness.kind === "error" && <><p role="alert">{readiness.text}</p><Button onClick={() => dispatch({ type: "retry" })}>دوباره دریافت وضعیت آمادگی</Button></>}
      {readiness.kind === "ready" && <form className={styles.form} onSubmit={save} aria-label="اعلام آمادگی برای سرپرستی">
        <p>آمادگی در حساب شما ذخیره می‌شود. برای پذیرش یک گربه از پروندهٔ همان گربه درخواست بدهید. برای لغو آمادگی، تیک گزینه‌ها را بردارید و ذخیره کنید.</p>
        <fieldset disabled={state.saving}>
          <legend>نوع سرپرستی</legend>
          <label><span><input type="checkbox" name="permanent" defaultChecked={readiness.value.permanent} /> سرپرستی دائم</span></label>
          <label><span><input type="checkbox" name="foster" defaultChecked={readiness.value.foster} /> خانهٔ موقت</span></label>
        </fieldset>
        <Button type="submit" disabled={state.saving}>{state.saving ? "در حال ذخیره…" : "ذخیرهٔ آمادگی"}</Button>
        <p role={state.failed ? "alert" : "status"}>{state.feedback}</p>
      </form>}
    </section>
  </>;
}
