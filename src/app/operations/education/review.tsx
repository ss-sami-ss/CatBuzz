"use client";

import { useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { PublishEducation, ReviewHazard } from "@/shared/contracts/education";
import { api, Failure, write } from "../../caregivers/data";
import { categories, topics, useList, type ReviewRow } from "../../education/data";
import styles from "../../education/education.module.css";

type Status = "idle" | "pending" | "done" | "invalid" | "conflict" | "error";
const setStatus = (_: Status, next: Status) => next;

function processError(error: unknown): Status {
  return error instanceof Failure && error.status === 409 ? "conflict" : "error";
}

function ArticlePublisher() {
  const [status, dispatch] = useReducer(setStatus, "idle");
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "pending") return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const input = PublishEducation.safeParse({ ...Object.fromEntries(fields), version: Number(fields.get("version")) });
    if (!input.success) { dispatch("invalid"); return; }
    dispatch("pending");
    try {
      await api("education", write("POST", input.data));
      form.reset();
      dispatch("done");
    } catch (error) { dispatch(processError(error)); }
  }
  return <section className={styles.section} aria-labelledby="publish-article-title">
    <h2 id="publish-article-title">انتشار آموزش بازبینی‌شده</h2>
    <form className={styles.form} onSubmit={publish}>
      <label>شناسهٔ مقاله<input name="slug" dir="ltr" required minLength={2} maxLength={64} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" /></label>
      <label>نسخهٔ فعلی<input type="number" min={0} step={1} name="version" defaultValue={0} required /></label>
      <p>برای مقالهٔ تازه، نسخهٔ فعلی را صفر بگذارید.</p>
      <label>موضوع<select name="topic" required defaultValue="">
        <option value="" disabled>انتخاب کنید</option>
        {Object.entries(topics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>عنوان<input name="title" minLength={5} maxLength={120} required /></label>
      <label>متن آموزش<textarea name="body" rows={6} minLength={5} maxLength={12000} required /></label>
      <Button type="submit" disabled={status === "pending"}>{status === "pending" ? "در حال انتشار…" : "انتشار نسخه"}</Button>
      {status === "done" && <p role="status">نسخهٔ آموزش منتشر شد.</p>}
      {status === "conflict" && <p role="alert">نسخهٔ فعلی تغییر کرده است. شمارهٔ نسخه را بررسی کنید.</p>}
      {status === "invalid" && <p role="alert">شناسه، نسخه و متن آموزش را بررسی کنید.</p>}
      {status === "error" && <p role="alert">انتشار تأیید نشد. دوباره تلاش کنید.</p>}
    </form>
  </section>;
}

function HazardReview({ row, onChange }: { row: ReviewRow; onChange: () => void }) {
  const [status, dispatch] = useReducer(setStatus, "idle");
  async function decide(action: "publish" | "dismiss", fields?: FormData) {
    if (status === "pending") return;
    const input = ReviewHazard.safeParse({ action, version: row.version,
      ...(action === "publish" && { summary: fields?.get("summary"), cellId: fields?.get("cellId") }),
    });
    if (!input.success) { dispatch("invalid"); return; }
    dispatch("pending");
    try {
      await api("admin/hazards/" + row.id, write("POST", input.data));
      onChange();
    } catch (error) { dispatch(processError(error)); }
  }
  return <li className={styles.card}>
    <strong>{categories[row.category]}</strong>
    <p className={styles.body}>{row.description}</p>
    {row.status === "pending" ? <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      void decide("publish", new FormData(event.currentTarget));
    }}>
      <label>خلاصهٔ قابل انتشار<textarea name="summary" required minLength={5} maxLength={400} rows={3}
        aria-describedby={`hazard-note-${row.id}`} /></label>
      <p id={`hazard-note-${row.id}`}>خلاصهٔ عمومی را بدون نام و نشانی دقیق بنویسید.</p>
      <label>شناسهٔ محدودهٔ تقریبی<input dir="ltr" name="cellId" required placeholder="g0.1:513:357" /></label>
      <Button type="submit" disabled={status === "pending"}>انتشار خطر</Button>
      <Button variant="secondary" disabled={status === "pending"} onClick={() => void decide("dismiss")}>رد گزارش</Button>
    </form> : <>
      <p className={styles.body}>{row.summary} <bdi>{row.cellId}</bdi></p>
      <Button variant="secondary" disabled={status === "pending"} onClick={() => void decide("dismiss")}>برداشتن از فهرست عمومی</Button>
    </>}
    {status === "pending" && <p role="status">در حال ثبت تصمیم…</p>}
    {status === "invalid" && <p role="alert">خلاصه و محدودهٔ تقریبی با قالب g0.1 را بررسی کنید.</p>}
    {status === "conflict" && <p role="alert">گزارش تغییر کرده است. فهرست را دوباره دریافت کنید.</p>}
    {status === "error" && <p role="alert">ثبت تصمیم ممکن نشد. مجوز بازبینی را بررسی کنید یا دوباره تلاش کنید.</p>}
  </li>;
}

type QueueState = { published: boolean; notice: boolean };
export function EducationReview() {
  const [queue, setQueue] = useReducer((_: QueueState, next: QueueState) => next, { published: false, notice: false });
  const { state, refresh } = useList<ReviewRow>("admin/hazards?status=" + (queue.published ? "published" : "pending"));
  if (state.phase === "denied") return <p role="status">این بخش برای بازبین‌های مجاز در دسترس است.</p>;
  return <>
    <section className={styles.section} aria-labelledby="hazard-queue-title">
      <h2 id="hazard-queue-title">رسیدگی به گزارش خطر</h2>
      <div className={styles.filters}>
        <label>وضعیت گزارش<select value={queue.published ? "published" : "pending"}
          onChange={(event) => setQueue({ published: event.target.value === "published", notice: false })}>
          <option value="pending">در انتظار بازبینی</option><option value="published">منتشرشده</option>
        </select></label>
        <Button variant="secondary" onClick={refresh}>دریافت دوبارهٔ فهرست</Button>
      </div>
      {queue.notice && <p role="status">تصمیم ثبت شد.</p>}
      {state.phase === "loading" && <p role="status">در حال دریافت گزارش‌ها…</p>}
      {state.phase === "error" && <p role="alert">دریافت گزارش‌ها ممکن نشد.</p>}
      {state.phase === "ready" && (state.rows.length ? <ul className={styles.list}>
        {state.rows.map((row) => <HazardReview key={row.id} row={row} onChange={() => {
          setQueue({ ...queue, notice: true });
          refresh();
        }} />)}
      </ul> : <p>گزارشی با این وضعیت وجود ندارد.</p>)}
    </section>
    {state.phase === "ready" && <ArticlePublisher />}
  </>;
}
