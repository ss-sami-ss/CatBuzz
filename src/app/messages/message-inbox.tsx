"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer } from "react";
import { Button } from "@/components/ui/button";
import { accessDenied, messageApi, type Conversation } from "./message-data";
import styles from "./messages.module.css";

type State = { rows: Conversation[]; phase: "loading" | "ready" | "denied" | "error"; pending: boolean; error: string; attempt: number };
type Intent = { type: "ready"; rows: Conversation[] } | { type: "denied" | "error" | "retry" | "start" } | { type: "failed"; error: string };
const initial: State = { rows: [], phase: "loading", pending: false, error: "", attempt: 0 };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "ready": return { ...state, phase: "ready", rows: intent.rows };
    case "denied": case "error": return { ...state, phase: intent.type, rows: [] };
    case "retry": return { ...state, phase: "loading", attempt: state.attempt + 1 };
    case "start": return { ...state, pending: true, error: "" };
    case "failed": return { ...state, pending: false, error: intent.error };
  }
}

export function MessageInbox({ recipient }: { recipient?: string }) {
  const router = useRouter();
  const [state, dispatch] = useReducer(reduce, initial);
  useEffect(() => {
    const abort = new AbortController();
    void messageApi.inbox(abort.signal).then(({ data }) => {
      if (!abort.signal.aborted) dispatch({ type: "ready", rows: data });
    }, (error: unknown) => {
      if (!abort.signal.aborted) dispatch({ type: accessDenied(error) ? "denied" : "error" });
    });
    return () => abort.abort();
  }, [state.attempt]);

  async function start() {
    if (!recipient || state.pending) return;
    dispatch({ type: "start" });
    try {
      const { data } = await messageApi.start(recipient);
      router.replace("/messages/" + data.id);
    } catch (error) {
      dispatch({ type: "failed", error: accessDenied(error) ? "این گفتگو در دسترس نیست." : "گفتگو باز نشد. دوباره تلاش کنید." });
    }
  }

  if (state.phase === "loading") return <p role="status">در حال دریافت گفتگوها…</p>;
  if (state.phase === "denied") return <p>برای دیدن پیام‌ها، <Link href="/account">وارد حساب فعال شوید</Link>.</p>;
  if (state.phase === "error") return <><p role="alert">دریافت گفتگوها ممکن نشد.</p><Button onClick={() => dispatch({ type: "retry" })}>تلاش دوباره</Button></>;
  return <section className={styles.panel} aria-label="گفتگوهای خصوصی">
    {recipient && <div>
      <Button disabled={state.pending} onClick={() => void start()}>{state.pending ? "در حال باز کردن گفتگو…" : "باز کردن گفتگوی خصوصی"}</Button>
      {state.error && <p role="alert">{state.error}</p>}
    </div>}
    {state.rows.length ? <ul className={styles.inbox}>
      {state.rows.map((row) => <li key={row.id}>
        <Link href={`/messages/${row.id}`}><bdi>{row.username ?? "کاربر CatBuzz"}</bdi>{row.blocked && <span>مسدودشده</span>}</Link>
      </li>)}
    </ul> : <p>هنوز گفتگوی خصوصی ندارید. می‌توانید از کنار پیام یک عضو در گروه، گفتگو را شروع کنید.</p>}
  </section>;
}
