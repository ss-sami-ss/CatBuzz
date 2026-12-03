"use client";

import Link from "next/link";
import { useEffect, useReducer } from "react";
import type { z } from "zod";
import type { PlacementCareInstruction } from "@/shared/contracts/care";
import { Button } from "@/components/ui/button";
import { api, Failure } from "../../data";
import { dateFormat } from "../../../cats/labels";
import styles from "../../../cats/cats.module.css";
import instructionStyles from "./care-instructions.module.css";
import { Medication } from "./medication";

type Instruction = z.infer<typeof PlacementCareInstruction>;
type Result = { status: "loading" | "unavailable" | "error" } | { status: "ready"; items: Instruction[] };
type State = { revision: number; result: Result };
type Intent = { type: "refresh" } | { type: "resolved"; result: Result };

function reduce(state: State, intent: Intent): State {
  return intent.type === "refresh"
    ? { revision: state.revision + 1, result: { status: "loading" } }
    : { ...state, result: intent.result };
}

export function CareInstructions({ path, catIds, canComplete }: { path: string; catIds: string[]; canComplete: boolean }) {
  const [state, dispatch] = useReducer(reduce, { revision: 0, result: { status: "loading" } });
  useEffect(() => {
    const controller = new AbortController();
    const resolve = (result: Result) => {
      if (!controller.signal.aborted) dispatch({ type: "resolved", result });
    };
    void api<Instruction[]>(path + "/care-instructions", { signal: controller.signal }).then(
      (items) => resolve({ status: "ready", items }),
      (error: unknown) => resolve({ status: error instanceof Failure && [401, 403, 404].includes(error.status) ? "unavailable" : "error" }),
    );
    return () => controller.abort();
  }, [path, state.revision]);

  const { result } = state;
  return <section aria-labelledby="care-instructions-title">
    <h2 id="care-instructions-title">دستورهای دامپزشک</h2>
    {result.status === "loading" && <p role="status">در حال دریافت دستورهای مراقبت…</p>}
    {result.status === "unavailable" && <p role="status">دسترسی به دستورهای این نگهداری در حال حاضر ممکن نیست.</p>}
    {result.status === "error" && <p role="alert">دریافت دستورهای مراقبت ناموفق بود.</p>}
    {result.status === "ready" && (result.items.length === 0 ? <p>هنوز دستور مراقبتی ثبت نشده است.</p> :
      <ul className={styles.fundingList}>{result.items.map((item) => {
        const index = catIds.indexOf(item.catId);
        return <li key={item.id} id={"instruction-" + item.id} className={styles.card}>
          <div className={styles.nav}>
            <Link href={"/cats/" + item.catId}>{index < 0 || catIds.length === 1 ? "پروندهٔ گربه" : `پروندهٔ گربهٔ ${(index + 1).toLocaleString("fa-IR")}`}</Link>
            <time dateTime={item.occurredAt}>{dateFormat.format(new Date(item.occurredAt))}</time>
          </div>
          <p dir="auto" className={instructionStyles.note}>{item.note}</p>
        </li>;
      })}</ul>)}
    <Button variant="secondary" disabled={result.status === "loading"} onClick={() => dispatch({ type: "refresh" })}>
      {result.status === "error" ? "تلاش دوباره برای دریافت دستورها" : "به‌روزرسانی دستورها"}
    </Button>
    {result.status === "ready" && result.items.length > 0 &&
      <Medication path={path} canComplete={canComplete} instructionIds={result.items.map(({ id }) => id)} />}
  </section>;
}
