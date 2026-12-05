"use client";

import { useEffect, useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { dateFormat } from "../cats/labels";
import styles from "../cats/cats.module.css";
import { api, Failure, message, value, write } from "./data";

type Report = { id: string; type: "lost" | "found"; description: string; lastSeenAt: string | null };
type State = { rows: Report[] | null; revision: number; pending: boolean; denied: boolean; error: string; notice: boolean };
type Intent = { type: "loaded"; rows: Report[] } | { type: "failed"; error: string; denied: boolean }
  | { type: "submit" | "saved" | "retry" };
const initial: State = { rows: null, revision: 0, pending: false, denied: false, error: "", notice: false };
const endpoint = "lost-found-reports";
const labels = { lost: "گمشده", found: "پیداشده" };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows };
    case "failed": return { ...state, error: intent.error, denied: intent.denied, pending: false,
      rows: intent.denied ? null : state.rows };
    case "submit": return { ...state, pending: true, error: "", notice: false };
    case "saved": return { ...initial, revision: state.revision + 1, notice: true };
    case "retry": return { ...initial, revision: state.revision + 1 };
  }
}

export function LostFound({ cats }: { cats: { id: string; name: string | null }[] }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const submitting = useRef<AbortController | null>(null);
  function fail(error: unknown) {
    dispatch({ type: "failed", error: message(error), denied: error instanceof Failure && [401, 403].includes(error.status) });
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Report[]>(endpoint, { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows }); },
      (error: unknown) => { if (!controller.signal.aborted) fail(error); },
    );
    return () => { controller.abort(); submitting.current?.abort(); };
  }, [state.revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const seen = value(fields, "lastSeenAt");
    const catId = value(fields, "catId");
    const controller = new AbortController();
    submitting.current = controller;
    dispatch({ type: "submit" });
    try {
      await api(endpoint, { ...write("POST", {
        type: value(fields, "type"), description: value(fields, "description").trim(),
        ...(catId && { catId }), ...(seen && { lastSeenAt: new Date(seen + "+03:30").toISOString() }),
      }), signal: controller.signal });
      if (!controller.signal.aborted) { form.reset(); dispatch({ type: "saved" }); }
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally { submitting.current = null; }
  }

  return <section aria-labelledby="lost-found-title">
    <h2 id="lost-found-title">گربهٔ گمشده یا پیداشده</h2>
    {!state.rows && !state.error && <p role="status">در حال دریافت گزارش‌ها…</p>}
    {state.notice && <p role="status">گزارش ثبت شد.</p>}
    {state.error && <p role="alert">{state.denied ? "دسترسی به گزارش‌ها به حساب فعال نیاز دارد." : state.error}</p>}
    {state.error && !state.rows && <Button variant="secondary" onClick={() => dispatch({ type: "retry" })}>تلاش دوباره</Button>}
    {state.rows && <>
      <form className={styles.form} aria-label="ثبت گزارش گمشده یا پیداشده" onSubmit={(event) => void submit(event)}>
        <fieldset disabled={state.pending}>
          <label>نوع گزارش <select name="type"><option value="lost">گمشده</option><option value="found">پیداشده</option></select></label>
          {cats.length > 0 && <label>پروندهٔ گربه (اختیاری) <select name="catId"><option value="">بدون پرونده</option>
            {cats.map(({ id, name }) => <option key={id} value={id}>{name ?? "گربهٔ بی‌نام"}</option>)}
          </select></label>}
          <label>شرح گزارش <textarea name="description" rows={3} minLength={2} maxLength={800} required /></label>
          <label>زمان آخرین مشاهده به وقت تهران (اختیاری) <input name="lastSeenAt" type="datetime-local" /></label>
          <Button type="submit">{state.pending ? "در حال ثبت گزارش…" : "ثبت گزارش"}</Button>
        </fieldset>
      </form>
      {state.rows.length ? <ul className={styles.fundingList}>{state.rows.map((row) =>
        <li key={row.id} className={styles.card}>
          <strong>{labels[row.type]}</strong><p dir="auto">{row.description}</p>
          {row.lastSeenAt && <p>آخرین مشاهده <time dateTime={row.lastSeenAt}>{dateFormat.format(new Date(row.lastSeenAt))}</time></p>}
        </li>)}</ul> : <p>هنوز گزارشی ثبت نکرده‌اید.</p>}
    </>}
  </section>;
}
