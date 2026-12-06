"use client";

import { useEffect, useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { accessDenied, messageApi, type PrivateMessage } from "./message-data";
import { ReportMessage } from "./report-message";
import { SendImage } from "./send-image";
import styles from "./messages.module.css";

type State = {
  rows: PrivateMessage[]; phase: "loading" | "ready" | "denied"; connected: boolean; syncError: boolean;
  attempt: number; body: string; sendKey: string | null; pending: boolean; ownBlock: boolean; error: string;
};
type Intent =
  | { type: "rows"; rows: PrivateMessage[] }
  | { type: "connection"; connected: boolean }
  | { type: "denied"; ownBlock: boolean }
  | { type: "draft"; body: string }
  | { type: "send"; key: string }
  | { type: "failed"; error: string }
  | { type: "sent" | "syncError" | "retry" | "block" };

const initial: State = {
  rows: [], phase: "loading", connected: false, syncError: false, attempt: 0,
  body: "", sendKey: null, pending: false, ownBlock: false, error: "",
};

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "rows": {
      const rows = new Map(state.rows.map((row) => [row.id, row]));
      for (const row of intent.rows) rows.set(row.id, row);
      return { ...state, rows: [...rows.values()], phase: "ready", syncError: false };
    }
    case "connection": return { ...state, connected: intent.connected };
    case "denied": return { ...initial, phase: "denied", ownBlock: intent.ownBlock, attempt: state.attempt };
    case "draft": return { ...state, body: intent.body, sendKey: null, error: "" };
    case "send": return { ...state, pending: true, sendKey: intent.key, error: "" };
    case "failed": return { ...state, pending: false, error: intent.error };
    case "sent": return { ...state, pending: false, body: "", sendKey: null };
    case "syncError": return { ...state, syncError: true };
    case "retry": return { ...state, phase: "loading", syncError: false, pending: false, error: "", attempt: state.attempt + 1 };
    case "block": return { ...state, pending: true, error: "" };
  }
}

const time = new Intl.DateTimeFormat("fa-IR", { timeStyle: "short", timeZone: "Asia/Tehran" });

export function MessageRoom({ id, viewer, realtimeUrl }: { id: string; viewer: string; realtimeUrl: string | null }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const refresh = useRef<() => void>(null);
  const cancelSync = useRef<() => void>(null);
  const { attempt } = state;

  useEffect(() => {
    const abort = new AbortController();
    let socket: WebSocket | undefined;
    let cursor: string | null = null;
    let busy = false;
    let again = false;
    let denied = false;

    async function sync() {
      if (abort.signal.aborted || denied) return;
      if (busy) { again = true; return; }
      busy = true;
      try {
        do {
          again = false;
          const { data, meta } = await messageApi.list(id, cursor, abort.signal);
          if (abort.signal.aborted) return;
          dispatch({ type: "rows", rows: data });
          cursor = meta.nextCursor ?? cursor;
          again ||= data.length === 50 && Boolean(meta.nextCursor);
        } while (again);
      } catch (error) {
        if (abort.signal.aborted) return;
        if (!accessDenied(error)) { dispatch({ type: "syncError" }); return; }
        denied = true;
        dispatch({ type: "denied", ownBlock: false });
        socket?.close();
        const inbox = await messageApi.inbox(abort.signal).catch(() => null);
        if (!abort.signal.aborted) dispatch({ type: "denied", ownBlock: inbox?.data.some((row) => row.id === id && row.blocked) ?? false });
      } finally { busy = false; }
    }

    function connect() {
      if (!realtimeUrl || denied || abort.signal.aborted || (socket && socket.readyState < WebSocket.CLOSING)) return;
      try {
        socket = new WebSocket(new URL("/realtime/conversations/" + id, realtimeUrl));
        socket.onopen = () => {
          if (!abort.signal.aborted && !denied) dispatch({ type: "connection", connected: true });
          void sync();
        };
        socket.onmessage = () => { void sync(); };
        socket.onclose = () => {
          if (abort.signal.aborted || denied) return;
          dispatch({ type: "connection", connected: false });
          void sync();
        };
      } catch { dispatch({ type: "connection", connected: false }); }
    }

    refresh.current = () => { void sync(); };
    cancelSync.current = () => { abort.abort(); socket?.close(); };
    connect();
    void sync();
    const timer = window.setInterval(() => { connect(); void sync(); }, 5_000);
    return () => {
      abort.abort();
      socket?.close();
      window.clearInterval(timer);
      refresh.current = null;
      cancelSync.current = null;
    };
  }, [attempt, id, realtimeUrl]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = state.body.trim();
    if (state.pending || !body) return;
    const key = state.sendKey ?? crypto.randomUUID();
    dispatch({ type: "send", key });
    try {
      await messageApi.send(id, body, key);
      dispatch({ type: "sent" });
      refresh.current?.();
    } catch (error) {
      if (accessDenied(error)) refresh.current?.();
      dispatch({ type: "failed", error: "ارسال پیام تأیید نشد. دوباره تلاش کنید." });
    }
  }

  async function block(blocked: boolean) {
    if (state.pending) return;
    dispatch({ type: "block" });
    try {
      await messageApi.block(id, blocked);
      if (blocked) {
        cancelSync.current?.();
        dispatch({ type: "denied", ownBlock: true });
      } else dispatch({ type: "retry" });
    } catch (error) {
      if (accessDenied(error)) refresh.current?.();
      dispatch({ type: "failed", error: "تغییر وضعیت مسدودسازی انجام نشد. دوباره تلاش کنید." });
    }
  }

  if (state.phase === "denied") return <section className={styles.panel} aria-label="وضعیت گفتگو">
    <p role="status">{state.ownBlock ? "این گفتگو را مسدود کرده‌اید." : "این گفتگو در دسترس نیست."}</p>
    {state.ownBlock && <Button disabled={state.pending} onClick={() => void block(false)}>رفع مسدودسازی</Button>}
    {!state.ownBlock && <Button onClick={() => dispatch({ type: "retry" })}>بررسی دوباره</Button>}
    {state.error && <p role="alert">{state.error}</p>}
  </section>;

  return <section className={styles.panel} aria-label="پیام‌های گفتگو">
    {state.syncError && <div role="alert">دریافت پیام‌های تازه ممکن نشد. <Button onClick={() => refresh.current?.()}>تلاش دوباره</Button></div>}
    {state.phase === "loading"
      ? (!state.syncError && <p role="status">در حال دریافت پیام‌ها…</p>)
      : <>
        <div className={styles.toolbar}>
          <p role="status">{state.connected ? "اتصال زنده برقرار است" : realtimeUrl ? "در حال اتصال دوباره" : "بررسی دوره‌ای پیام‌های تازه"}</p>
          <details className={styles.safety}>
            <summary>مدیریت گفتگو</summary>
            <p>مسدودسازی، خواندن و ارسال پیام را برای هر دو طرف متوقف می‌کند.</p>
            <Button variant="secondary" disabled={state.pending} onClick={() => void block(true)}>مسدود کردن گفتگو</Button>
          </details>
        </div>
        {!state.rows.length && <p>هنوز پیامی در این گفتگو نیست.</p>}
        <ol className={styles.thread} role="log" aria-label="تاریخچهٔ پیام‌ها">
          {state.rows.map((row) => <li key={row.id} data-own={row.authorId === viewer}>
            <div><strong><bdi>{row.authorId === viewer ? "شما" : row.username ?? "کاربر CatBuzz"}</bdi></strong>
              <time dateTime={row.createdAt}>{time.format(new Date(row.createdAt))}</time></div>
            {row.body && <p dir="auto">{row.body}</p>}
            {row.hasImage && <a href={messageApi.imageUrl(id, row.id)} download="catbuzz-photo.jpg">دریافت تصویر پیام</a>}
            {row.authorId !== viewer && <ReportMessage id={id} messageId={row.id} />}
          </li>)}
        </ol>
        <form className={styles.composer} onSubmit={send}>
          <label htmlFor="private-message-body">پیام شما</label>
          <textarea id="private-message-body" dir="auto" rows={3} maxLength={2000} value={state.body} disabled={state.pending}
            onChange={(event) => dispatch({ type: "draft", body: event.target.value })} />
          <Button type="submit" disabled={state.pending || !state.body.trim()}>
            {state.pending && state.sendKey ? "در حال ارسال…" : state.sendKey ? "تلاش دوباره برای ارسال" : "ارسال پیام"}
          </Button>
        </form>
        <SendImage id={id} refresh={refresh} />
      </>}
    {state.error && <p role="alert">{state.error}</p>}
  </section>;
}
