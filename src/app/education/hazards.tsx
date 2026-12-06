"use client";

import Link from "next/link";
import { useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, write } from "../caregivers/data";
import { categories, date, useList, type Hazard } from "./data";
import styles from "./education.module.css";

type Draft = { category: string; description: string; clientReportId: string };
type State = { phase: "idle" | "sending" | "ready" | "denied" | "error"; draft?: Draft };

export function Hazards() {
  const { state, refresh } = useList<Hazard>("hazards");
  const [formState, dispatch] = useReducer((_: State, next: State) => next, { phase: "idle" });
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (formState.phase === "sending") return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const category = String(fields.get("category"));
    const description = String(fields.get("description")).trim();
    const previous = formState.draft;
    const draft = previous?.category === category && previous.description === description
      ? previous : { category, description, clientReportId: crypto.randomUUID() };
    dispatch({ phase: "sending", draft });
    try {
      await api("hazards", write("POST", draft));
      form.reset();
      dispatch({ phase: "ready" });
    } catch (error) {
      dispatch({ phase: error instanceof Failure && [401, 403].includes(error.status) ? "denied" : "error", draft });
    }
  }

  return <section className={styles.section} aria-labelledby="hazards-title">
    <h2 id="hazards-title">خطرهای محیطی منتشرشده</h2>
    {state.phase === "loading" && <p role="status">در حال دریافت گزارش‌ها…</p>}
    {(state.phase === "error" || state.phase === "denied") && <p role="alert">دریافت گزارش‌ها ممکن نشد. <Button onClick={refresh}>تلاش دوباره</Button></p>}
    {state.phase === "ready" && (state.rows.length ? <ul className={styles.list}>
      {state.rows.map((row) => <li className={styles.card} key={row.id}>
        <strong>{categories[row.category]}</strong>
        <p className={styles.body}>{row.summary}</p>
        <span className={styles.meta}>محدودهٔ تقریبی <bdi>{row.cellId}</bdi> · <time dateTime={row.reviewedAt}>{date.format(new Date(row.reviewedAt))}</time></span>
      </li>)}
    </ul> : <p>هنوز گزارشی منتشر نشده است.</p>)}
    <form className={styles.form} onSubmit={send} aria-labelledby="hazard-form">
      <h3 id="hazard-form">ثبت گزارش خطر</h3>
      <p>متن گزارش در اختیار بازبین قرار می‌گیرد. پس از تأیید، خلاصهٔ گزارش و محدودهٔ تقریبی منتشر می‌شود.</p>
      <label>نوع خطر<select name="category" required defaultValue="" disabled={formState.phase === "sending"}>
        <option value="" disabled>انتخاب کنید</option>
        {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>توضیح گزارش<textarea name="description" rows={4} minLength={5} maxLength={2000} required disabled={formState.phase === "sending"} /></label>
      <Button type="submit" disabled={formState.phase === "sending"}>{formState.phase === "sending" ? "در حال ارسال…" : "ارسال برای بازبینی"}</Button>
      {formState.phase === "ready" && <p role="status">گزارش برای بازبینی ثبت شد.</p>}
      {formState.phase === "denied" && <p role="alert">برای ثبت گزارش با <Link href="/account">حساب فعال وارد شوید</Link>.</p>}
      {formState.phase === "error" && <p role="alert">ثبت گزارش تأیید نشد. دوباره تلاش کنید.</p>}
    </form>
  </section>;
}
