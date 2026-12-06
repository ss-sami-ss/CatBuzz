"use client";

import { useReducer, type FormEvent, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { validatePhotos } from "../cats/new/cat-data";
import { messageApi } from "./message-data";
import styles from "./messages.module.css";

type State = { key: string | null; pending: boolean; error: string };
type Intent = { type: "send"; key: string } | { type: "error"; message: string } | { type: "reset" };
const initial: State = { key: null, pending: false, error: "" };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "send": return { key: intent.key, pending: true, error: "" };
    case "error": return { ...state, pending: false, error: intent.message };
    case "reset": return initial;
  }
}

export function SendImage({ id, refresh }: { id: string; refresh: RefObject<(() => void) | null> }) {
  const [state, dispatch] = useReducer(reduce, initial);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.pending) return;
    const form = event.currentTarget;
    const file = new FormData(form).get("image");
    if (!(file instanceof File)) return;
    try { validatePhotos([file]); }
    catch {
      dispatch({ type: "error", message: "عکس JPEG، PNG یا WebP با اندازهٔ حداکثر ۸ مگابایت انتخاب کنید." });
      return;
    }
    const key = state.key ?? crypto.randomUUID();
    dispatch({ type: "send", key });
    try {
      await messageApi.sendImage(id, file, key);
      form.reset();
      dispatch({ type: "reset" });
    } catch {
      dispatch({ type: "error", message: "ارسال تصویر تأیید نشد. دوباره تلاش کنید." });
    } finally { refresh.current?.(); }
  }

  return <details className={styles.safety}>
    <summary>افزودن تصویر</summary>
    <form className={styles.composer} onSubmit={send}>
      <label>عکس پیام<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required disabled={state.pending}
        onChange={() => dispatch({ type: "reset" })} /></label>
      <Button type="submit" variant="secondary" disabled={state.pending}>
        {state.pending ? "در حال ارسال تصویر…" : state.key ? "تلاش دوباره برای ارسال تصویر" : "ارسال تصویر"}
      </Button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  </details>;
}
