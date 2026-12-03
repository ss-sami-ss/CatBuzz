"use client";

import { useEffect, useReducer, useRef } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message } from "../../data";
import styles from "../../../cats/cats.module.css";

type Dose = { id: string; instructionId: string; scheduledAt: string; completedAt: string | null;
  status: "scheduled" | "done" | "skipped" | "cancelled"; version: number };
type Receipt = Pick<Dose, "id" | "completedAt" | "status" | "version">;
type State = { revision: number; rows: Dose[] | null; pending: string | null; error: string; denied: boolean; checkedAt: number; notice: string };
type Intent = { type: "refresh" } | { type: "loaded"; rows: Dose[]; at: number } | { type: "submit"; id: string }
  | { type: "done"; receipt: Receipt } | { type: "failed"; error: string; denied: boolean };
const initial: State = { revision: 0, rows: null, pending: null, error: "", denied: false, checkedAt: 0, notice: "" };
const format = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
const labels = { scheduled: "در انتظار", done: "انجام شد", skipped: "رد شد", cancelled: "لغو شد" };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "refresh": return { ...initial, revision: state.revision + 1 };
    case "loaded": return { ...state, rows: intent.rows, checkedAt: intent.at };
    case "submit": return { ...state, pending: intent.id, error: "", notice: "" };
    case "done": return { ...state, pending: null, notice: "انجام نوبت ثبت شد.",
      rows: state.rows?.map((row) => row.id === intent.receipt.id ? { ...row, ...intent.receipt } : row) ?? null };
    case "failed": return { ...state, pending: null, denied: intent.denied, error: intent.error, rows: intent.denied ? null : state.rows };
  }
}

export function Medication({ path, canComplete, instructionIds }: { path: string; canComplete: boolean; instructionIds: string[] }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const saving = useRef<AbortController | null>(null);
  const endpoint = path + "/medication";
  function failure(error: unknown) {
    dispatch({ type: "failed", error: message(error), denied: error instanceof Failure && [401, 403, 404].includes(error.status) });
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Dose[]>(endpoint, { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows, at: Date.now() }); },
      (error: unknown) => { if (!controller.signal.aborted) failure(error); },
    );
    return () => { controller.abort(); saving.current?.abort(); };
  }, [endpoint, state.revision]);

  async function complete(row: Dose) {
    if (saving.current) return;
    const controller = new AbortController();
    saving.current = controller;
    dispatch({ type: "submit", id: row.id });
    try {
      const receipt = await api<Receipt>(endpoint + "/" + row.id, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: row.version }),
        signal: controller.signal,
      });
      if (!controller.signal.aborted) dispatch({ type: "done", receipt });
    } catch (error) {
      if (!controller.signal.aborted) failure(error);
    } finally { saving.current = null; }
  }

  const rows = state.rows?.filter((row) => instructionIds.includes(row.instructionId));
  return <section aria-labelledby="medication-title">
    <h3 id="medication-title">نوبت‌های دارو</h3>
    {state.denied ? <p role="status">دسترسی به نوبت‌های دارو در حال حاضر ممکن نیست.</p> :
      state.error ? <p role="alert">{state.error}</p> :
      !rows ? <p role="status">در حال دریافت نوبت‌ها…</p> : null}
    {state.notice && <p role="status">{state.notice}</p>}
    {rows && (rows.length === 0 ? <p>هنوز نوبتی برای دارو ثبت نشده است.</p> :
      <ul className={styles.fundingList}>{rows.map((row) => <li className={styles.card} key={row.id}>
        <a href={"#instruction-" + row.instructionId}>مشاهدهٔ دستور این نوبت</a>
        <time dateTime={row.scheduledAt}>{format.format(new Date(row.scheduledAt))}</time>
        <span>{labels[row.status]}</span>
        {row.completedAt && <p>زمان ثبت انجام <time dateTime={row.completedAt}>{format.format(new Date(row.completedAt))}</time></p>}
        {canComplete && row.status === "scheduled" && (Date.parse(row.scheduledAt) <= state.checkedAt
          ? <Button disabled={state.pending !== null} onClick={() => void complete(row)}>
            {state.pending === row.id ? "در حال ثبت…" : "ثبت انجام نوبت"}
          </Button> : <p>هنوز موعد نوبت نرسیده است.</p>)}
      </li>)}</ul>)}
    <Button variant="secondary" disabled={state.pending !== null || (!rows && !state.error)}
      onClick={() => dispatch({ type: "refresh" })}>به‌روزرسانی نوبت‌ها</Button>
  </section>;
}
