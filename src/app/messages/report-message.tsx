"use client";

import { useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { messageApi } from "./message-data";
import styles from "./messages.module.css";

type Status = "idle" | "pending" | "sent" | "error";

export function ReportMessage({ id, messageId }: { id: string; messageId: string }) {
  const [status, dispatch] = useReducer((_: Status, next: Status) => next, "idle");

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "pending") return;
    const data = new FormData(event.currentTarget);
    dispatch("pending");
    try {
      await messageApi.report(id, messageId, String(data.get("category")), String(data.get("description")));
      dispatch("sent");
    } catch { dispatch("error"); }
  }

  if (status === "sent") return <p role="status">گزارش ثبت شد.</p>;
  return <details className={styles.safety}>
    <summary>گزارش پیام</summary>
    <form className={styles.composer} onSubmit={report}>
      <label>دلیل گزارش<select name="category" required defaultValue="">
        <option value="" disabled>انتخاب کنید</option>
        <option value="abuse">آزار</option><option value="privacy">نقض حریم خصوصی</option>
        <option value="spam">هرزنامه</option><option value="other">سایر موارد</option>
      </select></label>
      <label>توضیح<textarea name="description" required minLength={5} maxLength={1000} rows={2} /></label>
      <Button size="sm" type="submit" disabled={status === "pending"}>{status === "pending" ? "در حال ثبت…" : "ثبت گزارش"}</Button>
      {status === "error" && <p role="alert">گزارش ثبت نشد. دوباره تلاش کنید.</p>}
    </form>
  </details>;
}
