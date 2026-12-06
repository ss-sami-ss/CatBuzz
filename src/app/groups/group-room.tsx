"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { failureMessage, groupApi, GroupFailure, type Detail, type Member, type Message } from "./group-data";
import styles from "./groups.module.css";

type Draft = { body: string; key: string };
type State = {
  detail: Detail | null; gate: number | null; loading: boolean; pending: boolean; error: string; attempt: number;
  messages: Message[]; chatLoaded: boolean; connected: boolean; draft: string; retryDraft: Draft | null; members: Member[];
};
type Intent =
  | { type: "detail"; detail: Detail }
  | { type: "gate"; status: number }
  | { type: "messages"; rows: Message[] }
  | { type: "members"; rows: Member[] }
  | { type: "connection"; connected: boolean }
  | { type: "error"; error: string }
  | { type: "draft"; body: string }
  | { type: "send"; draft: Draft }
  | { type: "sent" | "recheck" | "action" | "revoked" };
const initial: State = {
  detail: null, gate: null, loading: true, pending: false, error: "", attempt: 0,
  messages: [], chatLoaded: false, connected: false, draft: "", retryDraft: null, members: [],
};

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "detail": return { ...state, detail: intent.detail, loading: false, pending: false, gate: null };
    case "gate": return { ...state, loading: false, pending: false, gate: intent.status, messages: [], members: [] };
    case "messages": {
      const messages = new Map(state.messages.map((row) => [row.id, row]));
      for (const row of intent.rows) messages.set(row.id, row);
      return { ...state, messages: [...messages.values()].slice(-200), chatLoaded: true };
    }
    case "members": return { ...state, members: intent.rows };
    case "connection": return { ...state, connected: intent.connected };
    case "error": return { ...state, loading: false, pending: false, error: intent.error };
    case "draft": return { ...state, draft: intent.body, retryDraft: null };
    case "send": return { ...state, pending: true, retryDraft: intent.draft, error: "" };
    case "sent": return { ...state, pending: false, retryDraft: null, draft: "" };
    case "recheck": return { ...state, attempt: state.attempt + 1, error: "", pending: true };
    case "action": return { ...state, pending: true, error: "" };
    case "revoked": return {
      ...state, detail: state.detail ? { ...state.detail, membership: null } : null, messages: [], members: [],
      draft: "", retryDraft: null, chatLoaded: false, connected: false, pending: false,
    };
  }
}

const timeFormat = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" });
const roleLabels = { admin: "مدیر", moderator: "بازبین", member: "عضو" };

export function GroupRoom({ groupId, viewer, realtimeUrl }: { groupId: string; viewer?: string; realtimeUrl: string | null }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const refreshMessages = useRef<(() => void) | null>(null);
  const role = state.detail?.membership?.role;
  const isMember = state.detail?.membership?.status === "active";
  const canReview = isMember && (role === "admin" || role === "moderator");

  useEffect(() => {
    const abort = new AbortController();
    void groupApi.detail(groupId, abort.signal).then(({ data }) => dispatch({ type: "detail", detail: data }), (error: unknown) => {
      if (abort.signal.aborted) return;
      if (error instanceof GroupFailure && [401, 403, 404].includes(error.status)) dispatch({ type: "gate", status: error.status });
      else dispatch({ type: "error", error: failureMessage(error) });
    });
    return () => abort.abort();
  }, [groupId, state.attempt]);

  useEffect(() => {
    if (!canReview) return;
    const abort = new AbortController();
    void groupApi.members(groupId, abort.signal).then(({ data }) => dispatch({ type: "members", rows: data }), (error: unknown) => {
      if (!abort.signal.aborted) dispatch({ type: "error", error: failureMessage(error) });
    });
    return () => abort.abort();
  }, [canReview, groupId, state.attempt]);

  useEffect(() => {
    if (!isMember) return;
    const abort = new AbortController();
    let cursor: string | null = null;
    let active = false;
    let queued = false;
    let socket: WebSocket | undefined;

    async function sync() {
      if (abort.signal.aborted) return;
      if (active) { queued = true; return; }
      active = true;
      try {
        do {
          queued = false;
          const result = await groupApi.messages(groupId, cursor, abort.signal);
          if (abort.signal.aborted) return;
          dispatch({ type: "messages", rows: result.data });
          cursor = result.meta.nextCursor ?? cursor;
          queued ||= result.data.length === 50;
        } while (queued);
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error instanceof GroupFailure && [401, 403, 404].includes(error.status)) {
          dispatch({ type: "revoked" });
          dispatch({ type: "recheck" });
        } else {
          dispatch({ type: "error", error: failureMessage(error) });
        }
      } finally { active = false; }
    }

    function connect() {
      if (!realtimeUrl || abort.signal.aborted || (socket && socket.readyState < WebSocket.CLOSING)) return;
      try {
        const url = new URL("/realtime/groups/" + groupId, realtimeUrl);
        socket = new WebSocket(url);
        socket.onopen = () => {
          dispatch({ type: "connection", connected: true });
          void sync();
        };
        socket.onmessage = () => { void sync(); };
        socket.onclose = () => {
          if (abort.signal.aborted) return;
          dispatch({ type: "connection", connected: false });
          void sync();
        };
      } catch { dispatch({ type: "connection", connected: false }); }
    }

    refreshMessages.current = () => { void sync(); };
    connect();
    void sync();
    const retry = window.setInterval(() => {
      connect();
      void sync();
    }, 5_000);
    return () => {
      abort.abort();
      socket?.close();
      window.clearInterval(retry);
      refreshMessages.current = null;
    };
  }, [groupId, isMember, realtimeUrl]);

  async function membership(join: boolean) {
    dispatch({ type: "action" });
    try {
      await (join ? groupApi.join(groupId) : groupApi.leave(groupId));
      if (!join) dispatch({ type: "revoked" });
      dispatch({ type: "recheck" });
    } catch (error) { dispatch({ type: "error", error: failureMessage(error) }); }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = state.draft.trim();
    if (!body || state.pending) return;
    const draft = state.retryDraft ?? { body, key: crypto.randomUUID() };
    dispatch({ type: "send", draft });
    try {
      await groupApi.send(groupId, draft.body, draft.key);
      dispatch({ type: "sent" });
      refreshMessages.current?.();
    } catch (error) { dispatch({ type: "error", error: failureMessage(error) }); }
  }

  async function review(id: string, action: string) {
    dispatch({ type: "action" });
    try {
      await groupApi.review(groupId, id, action);
      dispatch({ type: "recheck" });
    } catch (error) { dispatch({ type: "error", error: failureMessage(error) }); }
  }

  if (state.loading) return <p role="status"><Skeleton height="3rem" /> در حال بارگذاری گروه…</p>;
  if (state.gate === 401) return <p>برای ورود به گروه <Link href="/account">وارد حساب کاربری شوید</Link>.</p>;
  if (state.gate) return <p>این گروه در دسترس شما نیست. <Link href="/groups">بازگشت به فهرست گروه‌ها</Link></p>;
  if (!state.detail) return <><p role="alert">{state.error}</p><Button onClick={() => dispatch({ type: "recheck" })}>تلاش دوباره</Button></>;
  const { group, membership: own } = state.detail;

  return <>
    <header className={styles.heading}>
      <h1>{group.name}</h1>{group.description && <p>{group.description}</p>}
    </header>
    <div className={styles.actions}>
      {!own && <Button disabled={state.pending} onClick={() => void membership(true)}>{group.visibility === "open" ? "عضویت در گروه" : "درخواست عضویت"}</Button>}
      {own?.status === "requested" && <p role="status">درخواست عضویت در انتظار بررسی است.</p>}
      {own && own.role !== "admin" && <Button variant="secondary" disabled={state.pending} onClick={() => void membership(false)}>
        {own.status === "requested" ? "لغو درخواست" : "خروج از گروه"}
      </Button>}
      {!isMember && <Button variant="ghost" disabled={state.pending} onClick={() => dispatch({ type: "recheck" })}>بررسی وضعیت عضویت</Button>}
    </div>
    {state.error && <p role="alert">{state.error}</p>}
    {isMember && <div className={canReview ? styles.directory : undefined}>
      <section className={styles.panel} aria-labelledby="chat-title">
        <h2 id="chat-title">گفت‌وگو</h2>
        <span role="status" className={styles.status}>{state.connected ? "متصل" : "در حال بررسی پیام‌های تازه…"}</span>
        {!state.chatLoaded && <p role="status"><Skeleton height="2rem" /> در حال دریافت پیام‌ها…</p>}
        {state.chatLoaded && !state.messages.length && <p>هنوز پیامی در گروه نیست.</p>}
        <ol className={styles.messages} role="log" aria-label="پیام‌های گروه">
          {state.messages.map((message) => <li key={message.id}>
            <strong><bdi>{message.username ?? "عضو گروه"}</bdi></strong>
            <time dateTime={message.createdAt}>{timeFormat.format(new Date(message.createdAt))}</time>
            <p dir="auto">{message.body}</p>
            {viewer && message.authorId !== viewer && <Link
              href={`/messages?recipient=${message.authorId}`} prefetch={false}
              aria-label={`پیام خصوصی به ${message.username ?? "این عضو"}`}>پیام خصوصی</Link>}
          </li>)}
        </ol>
        <form className={styles.field} onSubmit={send}>
          <label className={styles.field}>پیام شما<textarea rows={3} value={state.draft} maxLength={2000} disabled={state.pending}
            onChange={(event) => dispatch({ type: "draft", body: event.target.value })} /></label>
          <Button type="submit" disabled={state.pending || !state.draft.trim()}>{state.retryDraft ? "تلاش دوباره برای ارسال" : "ارسال پیام"}</Button>
        </form>
      </section>
      {canReview && <section className={styles.panel} aria-labelledby="members-title">
        <h2 id="members-title">اعضا و درخواست‌ها</h2>
        <ul className={styles.members}>{state.members.map((member) => <li key={member.id}>
          <strong><bdi>{member.username ?? "عضو گروه"}</bdi></strong>
          <span>{member.status === "requested" ? "در انتظار بررسی" : roleLabels[member.role]}</span>
          {member.role !== "admin" && <div className={styles.actions}>
            {member.status === "requested" ? <>
              <Button size="sm" disabled={state.pending} onClick={() => void review(member.id, "approve")}>پذیرش</Button>
              <Button size="sm" variant="secondary" disabled={state.pending} onClick={() => void review(member.id, "reject")}>رد درخواست</Button>
            </> : (role === "admin" || member.role === "member") && <>
              {role === "admin" && <Button size="sm" variant="secondary" disabled={state.pending}
                onClick={() => void review(member.id, member.role === "member" ? "promote" : "demote")}>
                {member.role === "member" ? "تعیین بازبین" : "لغو نقش بازبین"}
              </Button>}
              {role === "admin" && <Button size="sm" variant="secondary" disabled={state.pending} onClick={() => {
                if (window.confirm("مدیریت گروه به این عضو واگذار شود؟")) void review(member.id, "transfer_admin");
              }}>واگذاری مدیریت</Button>}
              <Button size="sm" variant="secondary" disabled={state.pending} onClick={() => {
                if (window.confirm("این عضو از گروه حذف شود؟")) void review(member.id, "remove");
              }}>حذف عضو</Button>
            </>}
          </div>}
        </li>)}</ul>
      </section>}
    </div>}
  </>;
}
