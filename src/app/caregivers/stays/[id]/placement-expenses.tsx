"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message, value, write } from "../../data";
import { uploadPhoto, validatePhotos } from "../../../cats/new/cat-data";
import { dateFormat } from "../../../cats/labels";
import styles from "../../../cats/cats.module.css";

type Cat = { id: string; name: string | null };
type Expense = { id: string; catId: string | null; amountMinor: number; currency: string; category: string;
  incurredAt: string; reviewStatus: "pending" | "approved" | "rejected"; originalUrl: string | null; invoiceUrl: string | null };
type State = { rows: Expense[] | null; revision: number; pending: boolean; denied: boolean; error: string; notice: string };
type Intent = { type: "loaded"; rows: Expense[] } | { type: "error"; error: string; denied: boolean }
  | { type: "pending" | "saved" | "refresh" };
const initial: State = { rows: null, revision: 0, pending: false, denied: false, error: "", notice: "" };
const statuses = { pending: "در انتظار بازبینی", approved: "تأیید شده", rejected: "رد شده" };
const number = new Intl.NumberFormat("fa-IR");

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows, pending: false };
    case "error": return { ...state, pending: false, denied: intent.denied, error: intent.error, rows: intent.denied ? null : state.rows };
    case "pending": return { ...state, pending: true, error: "", notice: "" };
    case "refresh": return { ...initial, revision: state.revision + 1 };
    case "saved": return { ...initial, revision: state.revision + 1, notice: "هزینه برای بازبینی ثبت شد." };
  }
}

export function PlacementExpenses({ id, cats }: { id: string; cats: Cat[] }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const request = useRef<AbortController | null>(null);
  const uploads = useRef(new WeakMap<File, string>());
  const retry = useRef<{ payload: string; key: string } | null>(null);
  const endpoint = `placements/${id}/expenses`;
  function fail(error: unknown) {
    dispatch({ type: "error", error: error instanceof Error ? error.message : message(error),
      denied: error instanceof Failure && [401, 403, 404].includes(error.status) });
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Expense[]>(endpoint, { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows }); },
      (error: unknown) => { if (!controller.signal.aborted) fail(error); },
    );
    return () => { controller.abort(); request.current?.abort(); };
  }, [endpoint, state.revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const original = (form.elements.namedItem("original") as HTMLInputElement).files?.[0];
    const redacted = (form.elements.namedItem("redacted") as HTMLInputElement).files?.[0];
    if (!original) return;
    const controller = new AbortController();
    request.current = controller;
    dispatch({ type: "pending" });
    async function upload(file: File) {
      controller.signal.throwIfAborted();
      const id = uploads.current.get(file) ?? await uploadPhoto(file);
      uploads.current.set(file, id);
      return id;
    }
    try {
      validatePhotos(redacted ? [original, redacted] : [original]);
      const incurredAt = new Date(value(fields, "incurredAt") + "+03:30").toISOString();
      const body = {
        targetKind: "placement", targetId: id, catId: value(fields, "catId"),
        amountMinor: Number(value(fields, "amount")), currency: "IRR", category: value(fields, "category"),
        incurredAt, originalInvoiceMediaId: await upload(original), ...(redacted && { redactedInvoiceMediaId: await upload(redacted) }),
      };
      const payload = JSON.stringify(body);
      if (retry.current?.payload !== payload) retry.current = { payload, key: crypto.randomUUID() };
      await api("expenses", { ...write("POST", body, retry.current.key), signal: controller.signal });
      if (!controller.signal.aborted) {
        form.reset();
        retry.current = null;
        dispatch({ type: "saved" });
      }
    } catch (error) {
      if (!controller.signal.aborted) fail(error);
    } finally { request.current = null; }
  }

  const label = (id: string) => {
    const index = cats.findIndex((cat) => cat.id === id);
    return index < 0 ? "پروندهٔ گربه" : cats[index]!.name ?? `گربهٔ ${number.format(index + 1)}`;
  };
  return <section aria-labelledby="placement-expenses-title">
    <h2 id="placement-expenses-title">هزینه‌های خانهٔ موقت</h2>
    {!state.rows && !state.error && <p role="status">در حال دریافت هزینه‌ها…</p>}
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error && <p role="alert">{state.denied ? "دسترسی به هزینه‌های این نگهداری در حال حاضر ممکن نیست." : state.error}</p>}
    {state.error && !state.rows && <Button variant="secondary" onClick={() => dispatch({ type: "refresh" })}>تلاش دوباره برای دریافت هزینه‌ها</Button>}
    {state.rows && <>
      {state.rows.length ? <ul className={styles.fundingList}>{state.rows.map((row) => <li className={styles.card} key={row.id}>
        <strong>{row.category} · {number.format(row.amountMinor)} {row.currency === "IRR" ? "ریال" : row.currency}</strong>
        <time dateTime={row.incurredAt}>{dateFormat.format(new Date(row.incurredAt))}</time>
        {row.catId && <Link href={"/cats/" + row.catId}>{label(row.catId)}</Link>}
        <span>{statuses[row.reviewStatus]}</span>
        {row.originalUrl && <a href={row.originalUrl}>اصل فاکتور خصوصی</a>}
        {row.invoiceUrl && <a href={row.invoiceUrl}>نسخهٔ پوشانده‌شدهٔ فاکتور</a>}
      </li>)}</ul> : <p>هنوز هزینه‌ای ثبت نشده است.</p>}
      {cats.length > 0 && <form className={styles.form} aria-label="ثبت هزینهٔ نگهداری" onSubmit={(event) => void submit(event)}>
        <fieldset disabled={state.pending}>
          <label>گربه <select name="catId" required defaultValue={cats.length === 1 ? cats[0]!.id : ""}>
            <option value="">انتخاب گربه</option>
            {cats.map(({ id }) => <option key={id} value={id}>{label(id)}</option>)}
          </select></label>
          <label>عنوان هزینه <input name="category" required minLength={2} maxLength={100} /></label>
          <label>مبلغ به ریال <input name="amount" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} required /></label>
          <label>زمان هزینه به وقت تهران <input name="incurredAt" type="datetime-local" required /></label>
          <label>اصل فاکتور خصوصی <input name="original" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
          <label>نسخهٔ پوشانده‌شده برای انتشار پس از تأیید (اختیاری) <input name="redacted" type="file" accept="image/jpeg,image/png,image/webp" /></label>
          <Button type="submit">{state.pending ? "در حال ثبت هزینه…" : "ثبت هزینه"}</Button>
        </fieldset>
      </form>}
    </>}
  </section>;
}
