"use client";

import Link from "next/link";
import { useEffect, useReducer, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { failureMessage, groupApi, type Group } from "./group-data";
import styles from "./groups.module.css";

type State = { groups: Group[]; loading: boolean; saving: boolean; error: string; scope: string; local: boolean; attempt: number };
type Intent =
  | { type: "loaded"; groups: Group[] }
  | { type: "error"; error: string }
  | { type: "scope"; value: string }
  | { type: "local"; value: boolean }
  | { type: "save" | "retry" };
const initial: State = { groups: [], loading: true, saving: false, error: "", scope: "", local: false, attempt: 0 };
function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, groups: intent.groups, loading: false };
    case "error": return { ...state, error: intent.error, saving: false, loading: false };
    case "scope": return { ...state, scope: intent.value, loading: true, error: "" };
    case "local": return { ...state, local: intent.value };
    case "save": return { ...state, saving: true, error: "" };
    case "retry": return { ...state, loading: true, error: "", attempt: state.attempt + 1 };
  }
}

export function GroupDirectory() {
  const [state, dispatch] = useReducer(reduce, initial);
  const router = useRouter();
  useEffect(() => {
    const controller = new AbortController();
    void groupApi.list(state.scope, controller.signal).then(({ data }) => dispatch({ type: "loaded", groups: data }), (error: unknown) => {
      if (!controller.signal.aborted) dispatch({ type: "error", error: failureMessage(error) });
    });
    return () => controller.abort();
  }, [state.attempt, state.scope]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    dispatch({ type: "save" });
    const fields = new FormData(event.currentTarget);
    try {
      const { data } = await groupApi.create({
        name: fields.get("name"), description: fields.get("description"), scope: fields.get("scope"),
        visibility: fields.get("visibility"), ...(state.local ? { areaCellId: fields.get("areaCellId") } : {}),
      });
      router.push("/groups/" + data.id);
    } catch (error) { dispatch({ type: "error", error: failureMessage(error) }); }
  }

  return <>
    <header className={styles.heading}><h1>گروه‌ها</h1><p>با همسایه‌ها و داوطلبان برای مراقبت از گربه‌ها هماهنگ شوید.</p></header>
    <div className={styles.directory}>
      <section aria-label="فهرست گروه‌ها">
        <label className={styles.field}>محدودهٔ گروه
          <select value={state.scope} onChange={(event) => dispatch({ type: "scope", value: event.target.value })}>
            <option value="">همهٔ گروه‌ها</option><option value="public">عمومی</option><option value="local">محلی</option>
          </select>
        </label>
        {state.loading ? <p role="status"><Skeleton height="3rem" /> در حال بارگذاری گروه‌ها…</p> :
          state.groups.length ? <ul className={styles.groups}>{state.groups.map((group) => <li key={group.id}>
            <Link href={"/groups/" + group.id}>
              <strong>{group.name}</strong><span>{group.scope === "local" ? "محلی" : "عمومی"}</span>
              {group.description && <p>{group.description}</p>}
            </Link>
          </li>)}</ul> : !state.error && <p>گروهی برای نمایش وجود ندارد.</p>}
        {state.error && <><p role="alert">{state.error}</p><Button variant="secondary" onClick={() => dispatch({ type: "retry" })}>تلاش دوباره</Button></>}
      </section>
      <form className={styles.panel} onSubmit={create} aria-label="ایجاد گروه">
        <h2>ایجاد گروه</h2>
        <label className={styles.field}>نام گروه<input name="name" required minLength={2} maxLength={80} /></label>
        <label className={styles.field}>توضیح گروه<textarea name="description" maxLength={500} rows={3} /></label>
        <label className={styles.field}>نوع گروه
          <select name="scope" onChange={(event) => dispatch({ type: "local", value: event.target.value === "local" })}>
            <option value="public">عمومی</option><option value="local">محلی</option>
          </select>
        </label>
        {state.local && <label className={styles.field}>شناسهٔ محدودهٔ عمومی<input name="areaCellId" dir="ltr" placeholder="g0.01:5138:3569" required /></label>}
        <label className={styles.field}>شیوهٔ عضویت
          <select name="visibility"><option value="open">آزاد</option><option value="request">با درخواست</option></select>
        </label>
        <Button type="submit" disabled={state.saving}>ایجاد گروه</Button>
      </form>
    </div>
  </>;
}
