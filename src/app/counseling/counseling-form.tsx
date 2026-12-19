"use client";

import Link from "next/link";
import { useEffect, useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import { Skeleton } from "@/components/ui/skeleton";
import { counselingPolicyVersion } from "@/shared/contracts/counseling";
import styles from "../cats/cats.module.css";

type Row = { id: string; topic: string; status: string; version: number; hasConsent: boolean; createdAt?: string };
type State = { rows: Row[] | null; pending: boolean; message: string; gate: number; refresh: number };
type Intent = { type: "loaded"; rows: Row[] } | { type: "fail"; message: string; gate: number } |
  { type: "start" } | { type: "refresh"; message: string };
const initial: State = { rows: null, pending: false, message: "", gate: 0, refresh: 0 };
function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows, pending: false };
    case "fail": return { ...state, message: intent.message, gate: intent.gate, pending: false };
    case "start": return { ...state, pending: true, message: "" };
    case "refresh": return { ...state, refresh: state.refresh + 1, pending: true, message: intent.message };
  }
}
class Failure extends Error {
  constructor(public status: number, message: string) { super(message); }
}
async function request<T>(path = "", options?: RequestInit) {
  const response = await fetch("/api/v1/counseling-requests" + path, { cache: "no-store", ...options });
  const result = await response.json() as { data: T; error?: { message?: string; fieldErrors?: Record<string, string[]> } };
  if (!response.ok) throw new Failure(response.status, result.error?.fieldErrors?.channel?.[0] ?? result.error?.message ?? "درخواست انجام نشد.");
  return result.data;
}

export function CounselingForm() {
  const [state, dispatch] = useReducer(reduce, initial);
  useEffect(() => {
    const controller = new AbortController();
    void request<Row[]>("", { signal: controller.signal }).then((rows) => {
      if (!controller.signal.aborted) dispatch({ type: "loaded", rows });
    }, (error: unknown) => {
      if (!controller.signal.aborted) dispatch({ type: "fail", message: "درخواست‌ها بارگذاری نشدند.",
        gate: error instanceof Failure ? error.status : 0 });
    });
    return () => controller.abort();
  }, [state.refresh]);

  async function mutate(path: string, body: object, message: string, form?: HTMLFormElement) {
    dispatch({ type: "start" });
    try {
      await request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      form?.reset();
      dispatch({ type: "refresh", message });
    } catch (error) {
      dispatch({ type: "fail", message: error instanceof Failure ? error.message : "ارتباط برقرار نشد.",
        gate: error instanceof Failure && [401, 403].includes(error.status) ? error.status : 0 });
    }
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void mutate("", { topic: fields.get("topic"), description: fields.get("description") }, "درخواست خصوصی ثبت شد.", form);
  }
  if (state.gate === 401) return <p>برای ثبت درخواست <Link href="/account">وارد حساب کاربری شوید</Link>.</p>;
  if (state.gate === 403) return <p role="alert">این بخش برای حساب فعال در دسترس است.</p>;

  return <>
    {state.message && <p role="status">{state.message}</p>}
    {!state.rows ? state.message ? <Button onClick={() => dispatch({ type: "refresh", message: "" })}>تلاش دوباره</Button>
      : <p role="status"><Skeleton height="2rem" /> در حال دریافت درخواست‌ها…</p> : <>
      <form className={styles.form} aria-label="درخواست مشاوره" onSubmit={create}>
        <label>موضوع <input name="topic" minLength={2} maxLength={100} required /></label>
        <label>شرح خصوصی <textarea name="description" rows={4} maxLength={2000} /></label>
        <Button type="submit" disabled={state.pending}>ثبت درخواست</Button>
      </form>
      <h2>درخواست‌های من</h2>
      {state.rows.length ? <RecordsTable label="درخواست‌های مشاوره" columns={["موضوع", "تاریخ ثبت", "ساعت تهران", "وضعیت", "پیگیری"]} rows={state.rows.map((row) => {
        const waiting = row.status === "awaiting_consent" || row.status === "submitted";
        const created = row.createdAt ? new Date(row.createdAt) : null;
        return {id:row.id,cells:[
          <strong>{row.topic}</strong>,
          created && <time dateTime={row.createdAt}>{recordDate.format(created)}</time>,
          created && <time dateTime={row.createdAt}>{recordTime.format(created)}</time>,
          <span>{row.status === "withdrawn" ? "لغو شده" : row.status === "assigned" ? "مشاور تخصیص یافته" :
            row.status === "closed" ? "بسته شده" : row.hasConsent ? "رضایت ثبت شده. در انتظار تخصیص." : "در انتظار رضایت"}</span>, <>
          {waiting && !row.hasConsent && <form className={styles.form} aria-label="رضایت برای تماس مشاور" onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void mutate("/" + row.id + "/consents", { version: row.version, policyVersion: counselingPolicyVersion,
              purpose: "animal_behavior_counseling", channel: fields.get("channel"), accepted: fields.has("consent") },
            "رضایت ثبت شد.");
          }}>
            <label>راه تماس تأییدشده
              <select name="channel" defaultValue="" required><option value="" disabled>انتخاب کنید</option>
                <option value="email">ایمیل</option><option value="phone">تلفن</option></select>
            </label>
            <label><span><input name="consent" type="checkbox" required /> اجازه می‌دهم مشاور تخصیص‌یافته راه تماس انتخابی را فقط برای همین درخواست مشاهده کند.</span></label>
            <Button type="submit" disabled={state.pending}>ثبت رضایت</Button>
          </form>}
          {(waiting || row.status === "assigned") && <div><Button variant="secondary" disabled={state.pending}
            onClick={() => void mutate("/" + row.id + "/revoke-consent", { version: row.version }, "درخواست و دسترسی تماس لغو شد.")}>
            {row.hasConsent ? "لغو رضایت و درخواست" : "لغو درخواست"}
          </Button></div>}
        </>]};
      })}/> : <p>هنوز درخواست مشاوره‌ای ندارید.</p>}
    </>}
  </>;
}
