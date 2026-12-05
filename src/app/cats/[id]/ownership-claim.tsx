"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message, value, write } from "../../caregivers/data";
import { uploadPhoto, validatePhotos } from "../new/cat-data";
import styles from "../cats.module.css";

const labels = { open: "در انتظار بررسی", reviewing: "در حال بررسی", approved: "تأیید شده", rejected: "رد شده", withdrawn: "پس‌گرفته‌شده" };
type Receipt = { id: string; version: number; status: keyof typeof labels };
type Claim = Receipt & { hasProof: boolean };
type State = { rows: Claim[] | null; pending: boolean; revision: number; notice?: string; error?: string; denied?: boolean };
type Intent = { type: "pending" | "refresh" } | { type: "loaded"; rows: Claim[] }
  | { type: "saved"; notice: string } | { type: "failed"; error: string; denied: boolean };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows };
    case "saved": return { rows: null, pending: false, revision: state.revision + 1, notice: intent.notice };
    case "failed": return { ...state, rows: intent.denied ? null : state.rows, pending: false, error: intent.error, denied: intent.denied };
    case "refresh": return { rows: null, pending: false, revision: state.revision + 1 };
    case "pending": return { ...state, pending: true, error: undefined, notice: undefined };
  }
}

export function OwnershipClaim({ catId, active }: { catId: string; active: boolean }) {
  const [state, dispatch] = useReducer(reduce, { rows: null, pending: false, revision: 0 });
  const busy = useRef(false);
  const uploads = useRef(new WeakMap<File, string>());
  function fail(error: unknown) {
    dispatch({ type: "failed", error: error instanceof Error ? error.message : message(error),
      denied: error instanceof Failure && [401, 403].includes(error.status) });
  }
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void api<Claim[]>("ownership-claims?catId=" + encodeURIComponent(catId), { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows }); },
      (error: unknown) => { if (!controller.signal.aborted) fail(error); },
    );
    return () => controller.abort();
  }, [active, catId, state.revision]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const proof = (form.elements.namedItem("proof") as HTMLInputElement).files?.[0];
    busy.current = true;
    dispatch({ type: "pending" });
    try {
      if (proof) validatePhotos([proof]);
      let proofMediaId: string | undefined;
      if (proof) {
        proofMediaId = uploads.current.get(proof) ?? await uploadPhoto(proof);
        uploads.current.set(proof, proofMediaId);
      }
      await api("ownership-claims", write("POST", { catId, note: value(fields, "note").trim(), proofMediaId }));
      form.reset();
      dispatch({ type: "saved", notice: "ادعا برای بررسی ثبت شد." });
    } catch (error) {
      fail(error);
    } finally { busy.current = false; }
  }

  async function withdraw(receipt: Receipt) {
    if (busy.current) return;
    busy.current = true;
    dispatch({ type: "pending" });
    try {
      await api("ownership-claims/" + receipt.id + "/decision", write("POST", { version: receipt.version, decision: "withdraw" }));
      dispatch({ type: "saved", notice: "ادعا پس گرفته شد." });
    } catch (error) {
      fail(error);
    } finally { busy.current = false; }
  }

  const open = state.rows?.some(({ status }) => status === "open" || status === "reviewing");
  return <section aria-labelledby="ownership-claim-title">
    <h2 id="ownership-claim-title">ادعای مالکیت</h2>
    {!active || state.denied ? <Link href="/account">برای ثبت ادعای مالکیت وارد حساب فعال شوید</Link> : <>
      {state.notice && <p role="status">{state.notice}</p>}
      {!state.rows && !state.error && <p role="status">در حال دریافت ادعاهای شما…</p>}
      {Boolean(state.rows?.length) && <ul className={styles.fundingList}>{state.rows?.map((row) =>
        <li key={row.id} className={styles.card}>
          <strong>{labels[row.status]}</strong>
          {row.hasProof && <a href={`/api/v1/ownership-claims/${row.id}/proof`}>مشاهدهٔ مدرک خصوصی</a>}
          {(row.status === "open" || row.status === "reviewing") && <Button variant="secondary" disabled={state.pending}
            onClick={() => void withdraw(row)}>پس گرفتن ادعا</Button>}
        </li>)}</ul>}
      {state.rows && !open && <form className={styles.form} aria-label="ثبت ادعای مالکیت" onSubmit={(event) => void submit(event)}>
        <fieldset disabled={state.pending}>
          <label>شرح خصوصی ادعا <textarea name="note" minLength={2} maxLength={1000} rows={3} required /></label>
          <label>تصویر مدرک خصوصی (اختیاری) <input name="proof" type="file" accept="image/jpeg,image/png,image/webp" /></label>
          <Button type="submit">{state.pending ? "در حال ثبت ادعا…" : "ثبت ادعا"}</Button>
        </fieldset>
      </form>}
      {(open || state.error) && <Button variant="secondary" disabled={state.pending}
        onClick={() => dispatch({ type: "refresh" })}>به‌روزرسانی وضعیت ادعا</Button>}
    </>}
    {state.error && <p role="alert">{state.error}</p>}
  </section>;
}
