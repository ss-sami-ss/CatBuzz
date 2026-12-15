"use client";

import Link from "next/link";
import {VisitEvents} from "./visit-alerts";
import { useEffect, useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dayStart, load, RequestFailure, shift, today, weekStart, type Entry, type Notice, type Preferences } from "./agenda-data";
import styles from "./calendar.module.css";

type Inbox = { rows: Notice[]; preferences: Preferences; cursor: string | null };
type State = {
  date: string; view: "day" | "week"; entries: Entry[] | null; inbox: Inbox | null;
  push: NotificationPermission | "unavailable" | null; clock: number; agendaError: boolean; inboxError: boolean; gate: number | null; pending: boolean; note: string; refresh: number;
};
type Intent =
  | { type: "initialize"; date: string; push: State["push"] }
  | { type: "navigate"; date: string; view: State["view"] }
  | { type: "entries"; rows: Entry[]; clock: number }
  | { type: "inbox"; data: Inbox }
  | { type: "more"; rows: Notice[]; cursor: string | null }
  | { type: "read"; id: string; readAt: string }
  | { type: "preferences"; preferences: Preferences }
  | { type: "gate"; status: number }
  | { type: "error"; area: "agendaError" | "inboxError" }
  | { type: "action" | "refresh" | "failure" | "completed" };
const initial: State = {
  push: null, clock: 0, date: "", view: "day", entries: null, inbox: null, gate: null, pending: false,
  agendaError: false, inboxError: false, note: "", refresh: 0,
};
function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "initialize": return { ...state, date: intent.date, push: intent.push };
    case "navigate": return state.date === intent.date && state.view === intent.view ? state : { ...state, date: intent.date, view: intent.view, entries: null, agendaError: false };
    case "entries": return { ...state, entries: intent.rows, clock: intent.clock };
    case "inbox": return { ...state, inbox: intent.data };
    case "more": return state.inbox ? { ...state, pending: false, inbox: { ...state.inbox, rows: [...state.inbox.rows, ...intent.rows], cursor: intent.cursor } } : state;
    case "read": return state.inbox ? { ...state, pending: false, inbox: { ...state.inbox, rows: state.inbox.rows.map((row) =>
      row.id === intent.id ? { ...row, readAt: intent.readAt } : row) } } : state;
    case "preferences": return state.inbox ? { ...state, pending: false, note: "ترجیحات ذخیره شد.", inbox: { ...state.inbox, preferences: intent.preferences } } : state;
    case "gate": return { ...state, gate: intent.status, entries: null, inbox: null, pending: false };
    case "error": return { ...state, [intent.area]: true };
    case "action": return { ...state, pending: true, note: "" };
    case "refresh": return { ...state, refresh: state.refresh + 1, entries: null, inbox: null, agendaError: false, inboxError: false, gate: null };
    case "failure": return { ...state, pending: false, note: "درخواست انجام نشد. دوباره تلاش کنید." };
    case "completed": return { ...state, pending: false, entries: null, refresh: state.refresh + 1, note: "وضعیت نوبت ثبت شد." };
  }
}
const dayLabel = new Intl.DateTimeFormat("fa-IR", { dateStyle: "full", timeZone: "Asia/Tehran" });
const timeLabel = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });
const noticeLabels: Record<string, string> = {
  "occurrence.reminder": "یادآوری نوبت مراقبت",
  "help.reported": "گزارش فوری تازه",
  "help.escalated": "مهلت رسیدگی گزارش فوری گذشته است",
  "help.triaged": "گزارش به مسئول رسیدگی ارجاع شد",
  "help.resolved": "برای گزارش کمک نتیجه ثبت شد",
};

export function Agenda({user}:{user:string|null}) {
  const [state, dispatch] = useReducer(reduce, initial);
  useEffect(() => {
    dispatch({ type: "initialize", date: today(), push: typeof Notification === "undefined" ? "unavailable" : Notification.permission });
  }, []);
  const date = state.date;
  const count = state.view === "day" ? 1 : 7;
  const start = date && (count === 1 ? date : weekStart(date));
  const end = start && shift(start, count);

  function handleLoadFailure(error: unknown, area: "agendaError" | "inboxError") {
    if (error instanceof RequestFailure && (error.status === 401 || error.status === 403)) dispatch({ type: "gate", status: error.status });
    else dispatch({ type: "error", area });
  }

  useEffect(() => {
    if (!start || !end || state.gate !== null) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ from: dayStart(start), to: dayStart(end) });
    void load<Entry[]>("occurrences?" + query, { signal: controller.signal }).then(
      ({ data }) => { if (!controller.signal.aborted) dispatch({ type: "entries", rows: data, clock: Date.now() }); },
      (error: unknown) => { if (!controller.signal.aborted) handleLoadFailure(error, "agendaError"); },
    );
    return () => controller.abort();
  }, [date, start, end, state.refresh, state.gate]);

  useEffect(() => {
    if (state.gate !== null) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([load<Notice[]>("notifications", options), load<Preferences>("notifications/preferences", options)]).then(
      ([notices, preferences]) => { if (!controller.signal.aborted) dispatch({
        type: "inbox", data: { rows: notices.data, cursor: notices.meta?.nextCursor ?? null, preferences: preferences.data },
      }); },
      (error: unknown) => { if (!controller.signal.aborted) handleLoadFailure(error, "inboxError"); },
    );
    return () => controller.abort();
  }, [state.refresh, state.gate]);

  async function action(run: () => Promise<void>) {
    dispatch({ type: "action" });
    try { await run(); } catch (error) {
      if (error instanceof RequestFailure && (error.status === 401 || error.status === 403)) dispatch({ type: "gate", status: error.status });
      else dispatch({ type: "failure" });
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const preferences = { urgent: fields.has("urgent"), quietStart: String(fields.get("quietStart") ?? "") || null,
      quietEnd: String(fields.get("quietEnd") ?? "") || null };
    void action(async () => {
      const { data } = await load<Preferences>("notifications/preferences", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(preferences),
      });
      dispatch({ type: "preferences", preferences: data });
    });
  }

  if (state.gate === 401) return <p>برای دیدن تقویم و اعلان‌ها <Link href="/account">وارد حساب کاربری شوید</Link>.</p>;
  if (state.gate === 403) return <p role="alert">تقویم و اعلان‌ها برای حساب فعال در دسترس است.</p>;
  const move = (days: number) => dispatch({ type: "navigate", date: shift(date, days), view: state.view });
  const refresh = () => dispatch({ type: "refresh" });
  const inbox = state.inbox;
  return <>
    {state.note && <p role="status">{state.note}</p>}
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="agenda-heading">
        <h2 id="agenda-heading">نوبت‌های مراقبت</h2>
        <div className={styles.toolbar}>
          <Button variant="secondary" aria-pressed={count === 1} disabled={!date} onClick={() => dispatch({ type: "navigate", date, view: "day" })}>روز</Button>
          <Button variant="secondary" aria-pressed={count === 7} disabled={!date} onClick={() => dispatch({ type: "navigate", date, view: "week" })}>هفته</Button>
          <Button variant="ghost" disabled={!date} onClick={() => move(-count)}>قبل</Button>
          <Button variant="ghost" disabled={!date} onClick={() => dispatch({ type: "navigate", date: today(), view: state.view })}>امروز</Button>
          <Button variant="ghost" disabled={!date} onClick={() => move(count)}>بعد</Button>
        </div>
        {start && <p aria-live="polite">{dayLabel.format(new Date(dayStart(start)))}{count === 7 && " تا " + dayLabel.format(new Date(dayStart(shift(start, 6))))}</p>}
        {state.agendaError ? <p role="alert">نوبت‌ها بارگذاری نشدند. <Button onClick={refresh}>تلاش دوباره</Button></p> :
          state.entries === null ? <p role="status"><Skeleton height="2rem" /> در حال بارگذاری نوبت‌ها…</p> :
          state.entries.length === 0 ? <p>در این بازه نوبتی ثبت نشده است.</p> :
          <ul>{state.entries.map((entry) => {
            const overdue = entry.status === "scheduled" && Date.parse(entry.scheduledAt) <= state.clock;
            const status = overdue ? "عقب‌افتاده" : { scheduled: "زمان‌بندی‌شده", done: "انجام‌شده", skipped: "رد شده",
              missed: "از دست رفته", cancelled: "لغو شده" }[entry.status];
            return <li key={entry.id}><div><strong>{entry.title}</strong><br />
              <time dateTime={entry.scheduledAt}>{timeLabel.format(new Date(entry.scheduledAt))}</time><br />
              <span className={overdue ? styles.overdue : undefined}>{status}</span></div>
              {overdue && entry.canComplete && <Button disabled={state.pending} onClick={() => void action(async () => {
                await load("occurrences/" + entry.id, { method: "PATCH", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ version: entry.version, status: "done" }) });
                dispatch({ type: "completed" });
              })}>ثبت انجام</Button>}
            </li>;
          })}</ul>}
      </section>
      <section className={styles.panel} aria-labelledby="inbox-heading">
        <h2 id="inbox-heading">مرکز اعلان‌ها</h2>
        {user&&start&&end&&<VisitEvents user={user} start={dayStart(start)} end={dayStart(end)}/>}
        {state.inboxError ? <p role="alert">اعلان‌ها بارگذاری نشدند. <Button onClick={refresh}>تلاش دوباره</Button></p> :
          !inbox ? <p role="status"><Skeleton height="2rem" /> در حال بارگذاری اعلان‌ها…</p> : <>
            {inbox.rows.length === 0 ? <p>هنوز اعلانی ندارید.</p> : <ul>{inbox.rows.map((notice) => <li key={notice.id}>
              <div><strong>{noticeLabels[notice.eventType] ?? (notice.eventType.startsWith("mission.") ? "به‌روزرسانی مأموریت" : "اعلان CatBuzz")}</strong><br />
                <time dateTime={notice.createdAt}>{timeLabel.format(new Date(notice.createdAt))}</time></div>
              {notice.readAt ? <span>خوانده شده</span> : <Button variant="secondary" disabled={state.pending} onClick={() => void action(async () => {
                const { data } = await load<{ id: string; readAt: string }>("notifications/" + notice.id + "/read", { method: "PATCH" });
                dispatch({ type: "read", ...data });
              })}>خواندم</Button>}
            </li>)}</ul>}
            {inbox.cursor && <Button variant="ghost" disabled={state.pending} onClick={() => void action(async () => {
              const { data, meta } = await load<Notice[]>("notifications?cursor=" + encodeURIComponent(inbox.cursor!));
              dispatch({ type: "more", rows: data, cursor: meta?.nextCursor ?? null });
            })}>اعلان‌های بیشتر</Button>}
            <form className={styles.preferences} onSubmit={save} aria-label="ترجیحات اعلان">
              <h3>ترجیحات اعلان</h3>
              <label><input name="urgent" type="checkbox" defaultChecked={inbox.preferences.urgent} /> اعلان‌های فوری برای مسئولان مجاز</label>
              <label>شروع ساعات سکوت <input name="quietStart" type="time" defaultValue={inbox.preferences.quietStart ?? ""} /></label>
              <label>پایان ساعات سکوت <input name="quietEnd" type="time" defaultValue={inbox.preferences.quietEnd ?? ""} /></label>
              <p>ساعات سکوت به وقت تهران برای یادآوری نوبت است. برای غیرفعال کردن، هر دو ساعت را خالی بگذارید.</p>
              <Button type="submit" disabled={state.pending}>ذخیرهٔ ترجیحات</Button>
            </form>
          </>}
        <p>برای یادآوری نسخه، اعلان این دستگاه را در بخش دارو فعال کنید.
          {state.push && " وضعیت مجوز مرورگر " + {
            denied: "رد شده", granted: "مجاز", default: "هنوز تعیین نشده", unavailable: "در دسترس نیست",
          }[state.push] + "."}
        </p>
      </section>
    </div>
  </>;
}
