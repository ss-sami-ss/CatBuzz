"use client";

import { useEffect, useReducer, useRef, type FormEvent } from "react";
import type { z } from "zod";
import type { PlacementFollowupUpdate } from "@/shared/contracts/placement-care";
import { Button } from "@/components/ui/button";
import { api, Failure, message, value, write } from "../../data";
import { dateFormat } from "../../../cats/labels";
import styles from "../../../cats/cats.module.css";

const states = { proposed: "منتظر رضایت سرپرست", agreed: "مورد توافق", revoked: "لغو شده", completed: "تکمیل شده" };
const outcomes = { stable: "وضعیت پایدار", needs_followup: "نیازمند پیگیری بیشتر" };
const tehranDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });
type Update = z.infer<typeof PlacementFollowupUpdate>;
type Row = { id: string; version: number; scheduledDate: string; status: keyof typeof states;
  outcome: keyof typeof outcomes | null; note: string | null };
type State = { rows: Row[] | null; revision: number; day: string; pending: boolean; denied: boolean; error: string; notice: string };
type Intent = { type: "loaded"; rows: Row[]; day: string } | { type: "failed"; error: string; denied: boolean }
  | { type: "saved"; notice: string } | { type: "pending" | "refresh" };
const initial: State = { rows: null, revision: 0, day: "", pending: false, denied: false, error: "", notice: "" };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows, day: intent.day };
    case "failed": return { ...state, error: intent.error, denied: intent.denied, pending: false, rows: intent.denied ? null : state.rows };
    case "saved": return { ...initial, revision: state.revision + 1, notice: intent.notice };
    case "pending": return { ...state, pending: true, error: "", notice: "" };
    case "refresh": return { ...initial, revision: state.revision + 1 };
  }
}

export function Followups({ path, role, active }: { path: string; role: "requester" | "caregiver"; active: boolean }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const submission = useRef<AbortController | null>(null);
  const endpoint = path + "/followups";
  function fail(error: unknown) {
    dispatch({ type: "failed", error: message(error), denied: error instanceof Failure && [401, 403, 404].includes(error.status) });
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Row[]>(endpoint, { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows, day: tehranDay.format(new Date()) }); },
      (error: unknown) => { if (!controller.signal.aborted) fail(error); },
    );
    return () => { controller.abort(); submission.current?.abort(); };
  }, [endpoint, state.revision]);

  async function save(suffix: string, options: RequestInit, notice: string) {
    if (submission.current) return;
    const controller = new AbortController();
    submission.current = controller;
    dispatch({ type: "pending" });
    try {
      await api(endpoint + suffix, { ...options, signal: controller.signal });
      if (!controller.signal.aborted) dispatch({ type: "saved", notice });
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally { submission.current = null; }
  }
  function update(row: Row, input: Update, notice: string) {
    void save("/" + row.id, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }, notice);
  }
  function complete(event: FormEvent<HTMLFormElement>, row: Row) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const outcome = value(fields, "outcome");
    if (outcome !== "stable" && outcome !== "needs_followup") return;
    update(row, { action: "complete", version: row.version, outcome, note: value(fields, "note").trim() || undefined }, "نتیجهٔ پیگیری ثبت شد.");
  }

  return <section aria-labelledby="followups-title">
    <h2 id="followups-title">پیگیری پس از واگذاری</h2>
    {!state.rows && !state.error && <p role="status">در حال دریافت پیگیری‌ها…</p>}
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error && <p role="alert">{state.denied ? "دسترسی به پیگیری‌های این سرپرستی ممکن نیست." : state.error}</p>}
    {(state.rows || state.error) && <Button variant="secondary" disabled={state.pending}
      onClick={() => dispatch({ type: "refresh" })}>به‌روزرسانی پیگیری‌ها</Button>}
    {state.rows && <>
      {active && role === "requester" && <form className={styles.form} aria-label="پیشنهاد تاریخ پیگیری" onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void save("", write("POST", { scheduledDate: value(fields, "scheduledDate") }), "تاریخ پیگیری پیشنهاد شد.");
      }}>
        <fieldset disabled={state.pending}>
          <label>تاریخ پیگیری به وقت تهران <input name="scheduledDate" type="date" min={state.day} required /></label>
          <Button type="submit">پیشنهاد تاریخ</Button>
        </fieldset>
      </form>}
      {state.rows.length === 0 ? <p>هنوز پیگیری‌ای ثبت نشده است.</p> :
        <ul className={styles.fundingList}>{state.rows.map((row) => <li key={row.id} className={styles.card}>
          <time dateTime={row.scheduledDate}>{dateFormat.format(new Date(row.scheduledDate))}</time>
          <strong>{states[row.status]}</strong>
          {row.outcome && <span>{outcomes[row.outcome]}</span>}
          {row.note && <p dir="auto">{row.note}</p>}
          {active && (row.status === "proposed" || row.status === "agreed") && <div className={styles.nav}>
            {role === "caregiver" && row.status === "proposed" && <Button disabled={state.pending}
              onClick={() => update(row, { action: "agree", version: row.version }, "رضایت شما ثبت شد.")}>موافقت با پیگیری</Button>}
            <Button variant="secondary" disabled={state.pending}
              onClick={() => update(row, { action: "revoke", version: row.version }, "پیگیری لغو شد.")}>لغو پیگیری</Button>
          </div>}
          {active && role === "caregiver" && row.status === "agreed" && (row.scheduledDate > state.day ?
            <p>پس از رسیدن موعد می‌توانید نتیجه را ثبت کنید.</p> :
            <form className={styles.form} aria-label="ثبت نتیجهٔ پیگیری" onSubmit={(event) => complete(event, row)}>
              <fieldset disabled={state.pending}>
                <label>نتیجه <select name="outcome"><option value="stable">{outcomes.stable}</option>
                  <option value="needs_followup">{outcomes.needs_followup}</option></select></label>
                <label>یادداشت خصوصی (اختیاری) <textarea name="note" rows={3} maxLength={1000} /></label>
                <Button type="submit">ثبت نتیجه</Button>
              </fieldset>
            </form>)}
        </li>)}</ul>}
    </>}
  </section>;
}
