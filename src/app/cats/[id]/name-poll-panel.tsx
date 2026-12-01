"use client";

import { useEffect, useReducer, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { api, message, value, write } from "../../caregivers/data";
import { dateFormat } from "../labels";
import styles from "../cats.module.css";

type Poll = {
  id: string; closeAt: string; closed: boolean; chosenOptionId: string | null;
  options: { id: string; name: string; votes?: number }[];
};
type State = { poll: Poll | null; phase: "loading" | "ready" | "error"; busy: boolean; problem: string; notice: string; revision: number };
type Event =
  | { type: "ready"; poll: Poll | null }
  | { type: "failed"; problem: string }
  | { type: "start" }
  | { type: "rejected"; problem: string }
  | { type: "refresh"; notice: string };

function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "ready": return { ...state, poll: event.poll, phase: "ready" };
    case "failed": return { ...state, phase: "error", problem: event.problem };
    case "start": return { ...state, busy: true, problem: "", notice: "" };
    case "rejected": return { ...state, busy: false, problem: event.problem };
    case "refresh": return { ...state, phase: "loading", busy: false, problem: "", notice: event.notice, revision: state.revision + 1 };
  }
}

export function NamePollPanel({ catId, version, canManage, canVote }: {
  catId: string; version: number; canManage: boolean; canVote: boolean;
}) {
  const router = useRouter();
  const [state, dispatch] = useReducer(reduce, {
    poll: null, phase: "loading", busy: false, problem: "", notice: "", revision: 0,
  });
  const path = `cats/${catId}/name-polls`;
  useEffect(() => {
    const controller = new AbortController();
    void api<Poll | null>(path, { signal: controller.signal }).then(
      (poll) => { if (!controller.signal.aborted) dispatch({ type: "ready", poll }); },
      (error: unknown) => { if (!controller.signal.aborted) dispatch({ type: "failed", problem: message(error) }); },
    );
    return () => controller.abort();
  }, [path, state.revision]);

  async function submit(event: FormEvent<HTMLFormElement>, intent: "create" | "vote" | "finalize") {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    dispatch({ type: "start" });
    try {
      if (intent === "create") {
        await api(path, write("POST", {
          names: value(fields, "names").split("\n").map((name) => name.trim()).filter(Boolean),
          closeAt: new Date(value(fields, "closeAt")).toISOString(),
        }));
      } else if (state.poll) {
        const optionId = value(fields, "optionId");
        await api(`name-polls/${state.poll.id}/${intent}`, intent === "vote"
          ? write("PUT", { optionId }) : write("POST", { version, tieOptionId: optionId || undefined }));
        if (intent === "finalize") router.refresh();
      }
      dispatch({ type: "refresh", notice: intent === "vote" ? "رأی ثبت شد." : intent === "create" ? "نظرسنجی باز شد." : "نام برنده ثبت شد." });
    } catch (error) {
      dispatch({ type: "rejected", problem: message(error) });
    }
  }

  const poll = state.poll;
  const best = Math.max(0, ...(poll?.options.map((option) => option.votes ?? 0) ?? []));
  const leaders = poll?.options.filter((option) => option.votes === best) ?? [];
  return <section aria-labelledby="name-poll">
    <h2 id="name-poll">نظرسنجی نام</h2>
    {state.notice && <p role="status">{state.notice}</p>}
    {state.problem && <p role="alert">{state.problem}</p>}
    {state.phase === "loading" && <p role="status">در حال دریافت نظرسنجی…</p>}
    {state.phase === "error" && <Button onClick={() => dispatch({ type: "refresh", notice: "" })}>تلاش دوباره</Button>}
    {state.phase === "ready" && <>
      {!poll && <p>هنوز نظرسنجی‌ای ثبت نشده است.</p>}
      {poll && <>
        <p>مهلت رأی‌دادن <time dateTime={poll.closeAt}>{dateFormat.format(new Date(poll.closeAt))}</time></p>
        <ul>{poll.options.map((option) => <li key={option.id}>
          {option.name}{poll.closed && ` • ${(option.votes ?? 0).toLocaleString("fa-IR")} رأی`}
          {poll.chosenOptionId === option.id && " • نام برنده"}
        </li>)}</ul>
        {!poll.closed && (canVote ? <form className={styles.form} onSubmit={(event) => void submit(event, "vote")}>
          <label>نام پیشنهادی <select name="optionId" required defaultValue="">
            <option value="" disabled>انتخاب کنید</option>
            {poll.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select></label>
          <Button type="submit" disabled={state.busy}>ثبت یا تغییر رأی</Button>
        </form> : <Link href="/account">برای رأی دادن وارد حساب شوید</Link>)}
        {!poll.closed && <Button variant="secondary" disabled={state.busy} onClick={() => dispatch({ type: "refresh", notice: "" })}>به‌روزرسانی وضعیت</Button>}
        {poll.closed && !poll.chosenOptionId && best === 0 && <p>نظرسنجی بدون رأی پایان یافت.</p>}
        {canManage && poll.closed && !poll.chosenOptionId && best > 0 && <form className={styles.form} onSubmit={(event) => void submit(event, "finalize")}>
          {leaders.length > 1 && <label>انتخاب نام از میان گزینه‌های هم‌امتیاز <select name="optionId" required defaultValue="">
            <option value="" disabled>انتخاب کنید</option>
            {leaders.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select></label>}
          <Button type="submit" disabled={state.busy}>اعمال نام برنده</Button>
        </form>}
      </>}
      {canManage && (!poll || (poll.closed && (poll.chosenOptionId || best === 0))) &&
        <form className={styles.form} onSubmit={(event) => void submit(event, "create")}>
          <label>نام‌های پیشنهادی، هر نام در یک خط <textarea name="names" rows={3} maxLength={610} required /></label>
          <label>پایان رأی‌گیری به وقت محلی <input name="closeAt" type="datetime-local" required /></label>
          <Button type="submit" disabled={state.busy}>باز کردن نظرسنجی</Button>
        </form>}
    </>}
  </section>;
}
