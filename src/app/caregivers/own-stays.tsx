"use client";

import Link from "next/link";
import { useEffect, useReducer } from "react";
import { Button } from "@/components/ui/button";
import { RecordsTable } from "@/components/ui/records-table";
import { api, Failure, message } from "./data";

const kinds = { permanent: "سرپرستی دائم", foster: "خانهٔ موقت", sitting: "نگهداری گربهٔ خانگی" };
const statuses = { accepted: "در انتظار تحویل", in_care: "در حال نگهداری", ended: "پایان یافته", cancelled: "لغو شده" };
type Row = { id: string; kind: keyof typeof kinds; status: keyof typeof statuses; role: "caregiver" | "requester";
  fromDate: string; toDate: string | null; catNames: string[] };
type State = { revision: number; rows: Row[] | null; error: string };
type Intent = { type: "loaded"; rows: Row[] } | { type: "failed"; error: string } | { type: "retry" };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "loaded": return { ...state, rows: intent.rows };
    case "failed": return { ...state, rows: null, error: intent.error };
    case "retry": return { revision: state.revision + 1, rows: null, error: "" };
  }
}

export function OwnStays({ revision }: { revision: number }) {
  const [state, dispatch] = useReducer(reduce, { revision: 0, rows: null, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    void api<Row[]>("me/placements", { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows }); },
      (error: unknown) => {
        if (!controller.signal.aborted) dispatch({ type: "failed", error: error instanceof Failure && [401, 403].includes(error.status)
          ? "برای مشاهدهٔ نگهداری‌ها به حساب فعال نیاز دارید." : message(error) });
      },
    );
    return () => controller.abort();
  }, [revision, state.revision]);

  return <section aria-labelledby="own-stays-title">
    <h2 id="own-stays-title">نگهداری‌ها و واگذاری‌های من</h2>
    {state.error ? <><p role="alert">{state.error}</p>
      <Button variant="secondary" onClick={() => dispatch({ type: "retry" })}>تلاش دوباره برای دریافت نگهداری‌ها</Button></> :
      !state.rows ? <p role="status">در حال دریافت نگهداری‌ها…</p> :
      state.rows.length === 0 ? <p>هنوز نگهداری یا واگذاری ثبت‌شده‌ای ندارید.</p> :
      <RecordsTable label="نگهداری‌ها و واگذاری‌های من" columns={["نگهداری", "شروع", "پایان", "وضعیت و نقش", "جزئیات"]}
        rows={state.rows.map(row => ({ id: row.id, cells: [
          <strong>{kinds[row.kind]}{row.catNames.length > 0 && <> · {row.catNames.join("، ")}</>}</strong>,
          <time dateTime={row.fromDate}>{row.fromDate}</time>,
          row.toDate ? <time dateTime={row.toDate}>{row.toDate}</time> : "بدون تاریخ پایان",
          <><strong>{statuses[row.status]}</strong><small>{row.role === "caregiver" ? "نگهدارنده یا سرپرست" : "درخواست‌دهنده یا واگذارکننده"}</small></>,
          <Link href={"/caregivers/stays/" + row.id}>جزئیات نگهداری</Link>,
        ] }))}/>}
  </section>;
}
