"use client";

import { useEffect, useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message, value, write } from "../caregivers/data";
import styles from "../cats/cats.module.css";

type Option = { placementId: string; instructionId: string; catName: string | null; note: string; fromDate: string; toDate: string | null };
type State = { rows: Option[] | null; choice: string; recurrence: string; revision: number; pending: boolean; error: string; notice: string; denied: boolean };
type Intent = { type: "loaded"; rows: Option[] } | { type: "choose" | "repeat"; value: string }
  | { type: "failure"; error: string; denied: boolean } | { type: "refresh" | "pending" | "saved" };
const initial: State = { rows: null, choice: "", recurrence: "once", revision: 0, pending: false, error: "", notice: "", denied: false };
const keyOf = (item: Option) => item.placementId + "/" + item.instructionId;

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows };
    case "choose": return { ...state, choice: intent.value, recurrence: "once", error: "", notice: "" };
    case "repeat": return { ...state, recurrence: intent.value };
    case "failure": return { ...state, pending: false, error: intent.error, denied: intent.denied, rows: intent.denied ? null : state.rows };
    case "refresh": return { ...initial, revision: state.revision + 1 };
    case "pending": return { ...state, pending: true, error: "", notice: "" };
    case "saved": return { ...state, pending: false, recurrence: "once", notice: "برنامهٔ نوبت‌های دارو ثبت شد." };
  }
}

export function FosterMedication() {
  const [state, dispatch] = useReducer(reduce, initial);
  const submission = useRef<AbortController | null>(null);
  const keys = useRef(new Map<string, string>());
  useEffect(() => {
    const controller = new AbortController();
    void api<Option[]>("me/foster-medication-options", { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows }); },
      (error: unknown) => { if (!controller.signal.aborted) dispatch({ type: "failure", error: message(error),
        denied: error instanceof Failure && [401, 403, 404].includes(error.status) }); },
    );
    return () => { controller.abort(); submission.current?.abort(); };
  }, [state.revision]);

  const selected = state.rows?.find((row) => keyOf(row) === state.choice);
  const maxDate = selected?.toDate ? new Date(Date.parse(selected.toDate) - 86_400_000).toISOString().slice(0, 10) : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || submission.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = { instructionId: selected.instructionId, recurrence: state.recurrence,
      localTime: value(fields, "localTime"), startDate: value(fields, "startDate"),
      ...(state.recurrence !== "once" ? { endDate: value(fields, "endDate") } : {}) };
    const operation = JSON.stringify([selected.placementId, body]);
    const key = keys.current.get(operation) ?? crypto.randomUUID();
    keys.current.set(operation, key);
    const controller = new AbortController();
    submission.current = controller;
    dispatch({ type: "pending" });
    try {
      await api("placements/" + selected.placementId + "/medication", {
        ...write("POST", body, key), signal: controller.signal,
      });
      if (!controller.signal.aborted) { form.reset(); dispatch({ type: "saved" }); }
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: "failure", error: message(error),
        denied: error instanceof Failure && [401, 403, 404].includes(error.status) });
    } finally { submission.current = null; }
  }

  return <section aria-labelledby="foster-medication-title">
    <h2 id="foster-medication-title">زمان‌بندی دارو برای خانهٔ موقت</h2>
    {!state.rows && !state.error && <p role="status">در حال دریافت دستورهای قابل زمان‌بندی…</p>}
    {state.rows?.length === 0 && <p>دستور قابل زمان‌بندی برای نگهداری فعال پیدا نشد.</p>}
    {state.error && <p role="alert">{state.denied ? "دسترسی به دستور یا نگهداری در حال حاضر ممکن نیست." : state.error}</p>}
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error && !state.rows && <Button variant="secondary" onClick={() => dispatch({ type: "refresh" })}>تلاش دوباره</Button>}
    {Boolean(state.rows?.length) && <form className={styles.form} aria-label="تنظیم نوبت دارو" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={state.pending}>
        <label>دستور و نگهداری <select required value={state.choice} onChange={(event) => dispatch({ type: "choose", value: event.target.value })}>
          <option value="">انتخاب دستور</option>
          {state.rows?.map((row, index) => <option key={keyOf(row)} value={keyOf(row)}>
            {row.catName ?? "گربهٔ بی‌نام"} · {row.fromDate} · دستور {(index + 1).toLocaleString("fa-IR")}
          </option>)}
        </select></label>
        {selected && <div key={state.choice} className={styles.form}>
          <p dir="auto">{selected.note}</p>
          <label>تکرار <select value={state.recurrence} onChange={(event) => dispatch({ type: "repeat", value: event.target.value })}>
            <option value="once">یک‌بار</option><option value="daily">روزانه</option><option value="weekly">هفتگی</option>
          </select></label>
          <label>تاریخ شروع <input name="startDate" type="date" min={selected.fromDate} max={maxDate} required /></label>
          {state.recurrence !== "once" && <label>آخرین تاریخ برنامه <input name="endDate" type="date" min={selected.fromDate} max={maxDate} required /></label>}
          <label>ساعت به وقت تهران <input name="localTime" type="time" required /></label>
          <Button type="submit">{state.pending ? "در حال ثبت…" : "ثبت برنامهٔ دارو"}</Button>
        </div>}
      </fieldset>
    </form>}
  </section>;
}
