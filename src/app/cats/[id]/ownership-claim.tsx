"use client";

import Link from "next/link";
import { useReducer, useRef, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, message, value, write } from "../../caregivers/data";
import { uploadPhoto, validatePhotos } from "../new/cat-data";
import styles from "../cats.module.css";

type Receipt = { id: string; version: number };
type State = { status: "idle" | "sending" | "saved" | "withdrawing" | "withdrawn"; receipt?: Receipt; hasProof?: boolean; error?: string };
type Intent = { type: "sending" | "withdrawing" | "withdrawn" }
  | { type: "saved"; receipt: Receipt; hasProof: boolean } | { type: "failed"; error: string };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "saved": return { status: "saved", receipt: intent.receipt, hasProof: intent.hasProof };
    case "failed": return { ...state, status: state.receipt ? "saved" : "idle", error: intent.error };
    case "sending":
    case "withdrawing":
    case "withdrawn": return { ...state, status: intent.type, error: undefined };
  }
}

export function OwnershipClaim({ catId, active }: { catId: string; active: boolean }) {
  const [state, dispatch] = useReducer(reduce, { status: "idle" });
  const busy = useRef(false);
  const uploads = useRef(new WeakMap<File, string>());
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const proof = (form.elements.namedItem("proof") as HTMLInputElement).files?.[0];
    busy.current = true;
    dispatch({ type: "sending" });
    try {
      if (proof) validatePhotos([proof]);
      let proofMediaId: string | undefined;
      if (proof) {
        proofMediaId = uploads.current.get(proof) ?? await uploadPhoto(proof);
        uploads.current.set(proof, proofMediaId);
      }
      const receipt = await api<Receipt>("ownership-claims", write("POST", { catId, note: value(fields, "note").trim(), proofMediaId }));
      form.reset();
      dispatch({ type: "saved", receipt, hasProof: Boolean(proofMediaId) });
    } catch (error) {
      dispatch({ type: "failed", error: error instanceof Error ? error.message : message(error) });
    } finally { busy.current = false; }
  }

  async function withdraw(receipt: Receipt) {
    if (busy.current) return;
    busy.current = true;
    dispatch({ type: "withdrawing" });
    try {
      await api("ownership-claims/" + receipt.id + "/decision", write("POST", { version: receipt.version, decision: "withdraw" }));
      dispatch({ type: "withdrawn" });
    } catch (error) {
      dispatch({ type: "failed", error: message(error) });
    } finally { busy.current = false; }
  }

  return <section aria-labelledby="ownership-claim-title">
    <h2 id="ownership-claim-title">ادعای مالکیت</h2>
    {!active ? <Link href="/account">برای ثبت ادعای مالکیت وارد حساب فعال شوید</Link> :
      state.receipt ? <>
        <p role="status">{state.status === "withdrawn" ? "ادعا پس گرفته شد." : "ادعا برای بررسی ثبت شد."}</p>
        {state.hasProof && <a href={`/api/v1/ownership-claims/${state.receipt.id}/proof`}>مشاهدهٔ مدرک خصوصی</a>}
        {state.status !== "withdrawn" && <Button variant="secondary" disabled={state.status === "withdrawing"}
          onClick={() => { if (state.receipt) void withdraw(state.receipt); }}>پس گرفتن ادعا</Button>}
      </> : <form className={styles.form} aria-label="ثبت ادعای مالکیت" onSubmit={(event) => void submit(event)}>
        <fieldset disabled={state.status === "sending"}>
          <label>شرح خصوصی ادعا <textarea name="note" minLength={2} maxLength={1000} rows={3} required /></label>
          <label>تصویر مدرک خصوصی (اختیاری) <input name="proof" type="file" accept="image/jpeg,image/png,image/webp" /></label>
          <Button type="submit">{state.status === "sending" ? "در حال ثبت ادعا…" : "ثبت ادعا"}</Button>
        </fieldset>
      </form>}
    {state.error && <p role="alert">{state.error}</p>}
  </section>;
}
