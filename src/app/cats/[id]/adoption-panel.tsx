"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, message, value, write } from "../../caregivers/data";
import styles from "../cats.module.css";

const kinds = { permanent: "سرپرستی دائم", foster: "خانهٔ موقت" } as const;
type Listing = { id: string; kind: keyof typeof kinds; description: string | null };
type State = { pending: boolean; message?: string; error?: boolean; submitted: string[] };
type Intent = { type: "pending" } | { type: "success"; message: string; listing?: string } | { type: "failure"; message: string };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "pending": return { ...state, pending: true, message: undefined };
    case "failure": return { ...state, pending: false, error: true, message: intent.message };
    case "success": return { pending: false, message: intent.message,
      submitted: intent.listing ? [...state.submitted, intent.listing] : state.submitted };
  }
}

export function AdoptionPanel({ catId, active, canManage, listings }: {
  catId: string; active: boolean; canManage: boolean; listings: Listing[];
}) {
  const router = useRouter();
  const [state, dispatch] = useReducer(reduce, { pending: false, submitted: [] });
  const busy = useRef(false);
  const available = (Object.keys(kinds) as (keyof typeof kinds)[]).filter((kind) => !listings.some((row) => row.kind === kind));
  async function submit(event: FormEvent<HTMLFormElement>, listing?: string) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    busy.current = true;
    dispatch({ type: "pending" });
    try {
      if (listing) {
        await api(`adoption-listings/${listing}/applications`, write("POST", { note: value(fields, "note").trim() }));
        dispatch({ type: "success", listing, message: "درخواست سرپرستی برای بررسی ثبت شد." });
      } else {
        await api("adoption-listings", write("POST", { catId, kind: value(fields, "kind"), description: value(fields, "description").trim() }));
        dispatch({ type: "success", message: "آگهی منتشر شد." });
        router.refresh();
      }
      form.reset();
    } catch (error) { dispatch({ type: "failure", message: message(error) }); }
    finally { busy.current = false; }
  }
  return <section aria-labelledby="adoption-title">
    <h2 id="adoption-title">سرپرستی و خانهٔ موقت</h2>
    {state.message && <p role={state.error ? "alert" : "status"}>{state.message}</p>}
    {listings.length === 0 && <p>آگهی بازی برای این گربه وجود ندارد.</p>}
    {listings.length > 0 && <ul className={styles.fundingList}>{listings.map((row) =>
      <li key={row.id} className={styles.card}>
        <h3>{kinds[row.kind]}</h3>
        {row.description && <p dir="auto">{row.description}</p>}
        {!active && <Link href="/account">برای درخواست وارد حساب فعال شوید</Link>}
        {active && !canManage && (state.submitted.includes(row.id) ? <p>درخواست شما ثبت شده است.</p> :
          <form className={styles.form} aria-label={`درخواست ${kinds[row.kind]}`} onSubmit={(event) => void submit(event, row.id)}>
            <fieldset disabled={state.pending}>
              <label>یادداشت خصوصی درخواست <textarea name="note" minLength={2} maxLength={1000} rows={3} required /></label>
              <Button type="submit">ارسال درخواست</Button>
            </fieldset>
          </form>)}
      </li>)}</ul>}
    {canManage && available.length > 0 && <form className={styles.form} aria-label="ثبت آگهی سرپرستی" onSubmit={(event) => void submit(event)}>
      <fieldset disabled={state.pending}>
        <label>نوع آگهی <select name="kind">{available.map((kind) => <option key={kind} value={kind}>{kinds[kind]}</option>)}</select></label>
        <label>توضیح عمومی آگهی <textarea name="description" rows={3} maxLength={600} /></label>
        <Button type="submit">ثبت آگهی</Button>
      </fieldset>
    </form>}
    {canManage && listings.length > 0 && <Link href="/operations">بررسی درخواست‌های آگهی</Link>}
  </section>;
}
