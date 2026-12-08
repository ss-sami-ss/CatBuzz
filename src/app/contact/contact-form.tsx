"use client";

import { useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { api, message, write } from "../caregivers/data";
import styles from "../account/account.module.css";

type Status = { kind: "idle" | "sending" | "saved" } | { kind: "failed"; error: string };

export function ContactForm() {
  const [status, dispatch] = useReducer((_state: Status, next: Status) => next, { kind: "idle" });
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status.kind === "sending") return;
    const form = event.currentTarget;
    const data = new FormData(form);
    dispatch({ kind: "sending" });
    try {
      await api("contact", write("POST", { email: data.get("email"), message: data.get("message") }));
      form.reset();
      dispatch({ kind: "saved" });
    } catch (error) {
      dispatch({ kind: "failed", error: message(error) });
    }
  }
  return <form className={styles.panel} aria-label="فرم تماس" onSubmit={send} aria-busy={status.kind === "sending"}>
    <TextField label="ایمیل شما" name="email" type="email" autoComplete="email" maxLength={254} dir="ltr" required />
    <label className={styles.choice}>پیام شما<textarea name="message" rows={6} minLength={5} maxLength={3000} required /></label>
    <Button type="submit" disabled={status.kind === "sending"}>{status.kind === "sending" ? "در حال ثبت…" : "ثبت پیام"}</Button>
    {status.kind === "saved" && <p role="status">پیام شما در CatBuzz ثبت شد.</p>}
    {status.kind === "failed" && <p role="alert" className={styles.error}>{status.error}</p>}
  </form>;
}
