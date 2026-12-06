"use client";

import { useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { date, number, topics, useList, type Article } from "./data";
import styles from "./education.module.css";

export function EducationLibrary() {
  const [query, search] = useReducer((_: string, next: string) => next, "");
  const { state, refresh } = useList<Article>("education" + query);

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    for (const key of ["q", "topic"]) {
      const value = String(fields.get(key) ?? "").trim();
      if (value) params.set(key, value);
    }
    const next = params.size ? "?" + params : "";
    if (next === query) refresh();
    else search(next);
  }

  return <section className={styles.section} aria-labelledby="education-title">
    <h2 id="education-title">راهنمای مراقبت</h2>
    <form className={styles.filters} onSubmit={find}>
      <label>جست‌وجوی آموزش<input type="search" name="q" maxLength={80} /></label>
      <label>موضوع<select name="topic"><option value="">همهٔ موضوع‌ها</option>
        {Object.entries(topics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <Button type="submit">جست‌وجو</Button>
    </form>
    {state.phase === "loading" && <p role="status">در حال دریافت آموزش‌ها…</p>}
    {(state.phase === "error" || state.phase === "denied") && <p role="alert">دریافت آموزش‌ها ممکن نشد. <Button onClick={refresh}>تلاش دوباره</Button></p>}
    {state.phase === "ready" && (state.rows.length ? <ul className={styles.list}>
      {state.rows.map((row) => <li key={row.slug}>
        <details className={styles.article}>
          <summary><strong>{row.title}</strong><span>{topics[row.topic]}</span></summary>
          <p className={styles.body}>{row.body}</p>
          <p className={styles.meta}>
            نسخهٔ {number.format(row.version)} · بازبینی <time dateTime={row.reviewedAt}>{date.format(new Date(row.reviewedAt))}</time>
            {row.reviewerName && <> · <bdi>{row.reviewerName}</bdi></>}
          </p>
        </details>
      </li>)}
    </ul> : <p role="status">{query ? "آموزشی مطابق جست‌وجوی شما پیدا نشد." : "هنوز آموزشی منتشر نشده است."}</p>)}
  </section>;
}
