"use client";

import Link from "next/link";
import { useEffect, useReducer, type ReactNode } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import { MissionMetrics, VerifiedMissionActivity } from "@/shared/contracts/missions";
import { api, Failure } from "../caregivers/data";
import styles from "./mission-insights.module.css";

type State<T> = { attempt: number } & (
  { phase: "loading" | "signIn" | "denied" | "error" } | { phase: "ready"; data: T }
);
type Intent<T> = { type: "retry" | "signIn" | "denied" | "error" } | { type: "ready"; data: T };

function reduce<T>(state: State<T>, intent: Intent<T>): State<T> {
  switch (intent.type) {
    case "retry": return { phase: "loading", attempt: state.attempt + 1 };
    case "ready": return { phase: "ready", attempt: state.attempt, data: intent.data };
    case "signIn": case "denied": case "error": return { phase: intent.type, attempt: state.attempt };
  }
}

function DataPanel<T>({ endpoint, schema, denied, children }: {
  endpoint: string; schema: z.ZodType<T>; denied: string; children: (data: T) => ReactNode;
}) {
  const [state, dispatch] = useReducer(reduce<T>, { phase: "loading", attempt: 0 });
  useEffect(() => {
    const abort = new AbortController();
    void api<unknown>(endpoint, { signal: abort.signal }).then((data) => schema.parse(data)).then((data) => {
      if (!abort.signal.aborted) dispatch({ type: "ready", data });
    }, (error: unknown) => {
      if (abort.signal.aborted) return;
      const status = error instanceof Failure ? error.status : null;
      dispatch({ type: status === 401 ? "signIn" : status === 403 ? "denied" : "error" });
    });
    return () => abort.abort();
  }, [endpoint, schema, state.attempt]);

  switch (state.phase) {
    case "loading": return <p role="status">در حال دریافت اطلاعات…</p>;
    case "signIn": return <p role="status">برای مشاهدهٔ این صفحه، <Link href="/account">وارد حساب کاربری شوید</Link>.</p>;
    case "denied": return <p role="status">{denied}</p>;
    case "error": return <div className={styles.notice}>
      <p role="alert">دریافت اطلاعات انجام نشد.</p>
      <Button variant="secondary" onClick={() => dispatch({ type: "retry" })}>تلاش دوباره</Button>
    </div>;
    case "ready": return children(state.data);
  }
}

const activitySchema = z.array(VerifiedMissionActivity);
const missionNames = { transport: "جابه‌جایی", feeding: "غذا و آب", vet_visit: "ویزیت دامپزشکی",
  trapping: "زنده‌گیری", foster: "نگهداری موقت", medication: "دارورسانی", other: "سایر مأموریت‌ها" };
const date = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "Asia/Tehran" });
const number = new Intl.NumberFormat("fa-IR");

export function VerifiedActivityView() {
  return <DataPanel endpoint="me/activity" schema={activitySchema} denied="این سابقه برای حساب فعال در دسترس است.">
    {(rows) => rows.length ? <RecordsTable label="فعالیت‌های تأییدشده" columns={["مأموریت","تاریخ تأیید","ساعت تهران","وضعیت"]}
      rows={rows.map((row,index)=>({id:`${row.type}-${row.verifiedAt}-${index}`,cells:[
        <strong>{missionNames[row.type]}</strong>,
        <time dateTime={row.verifiedAt}>{recordDate.format(new Date(row.verifiedAt))}</time>,
        <time dateTime={row.verifiedAt}>{recordTime.format(new Date(row.verifiedAt))}</time>,
        "پایان تأیید شده توسط مسئول مأموریت",
      ]}))}/> : <p>هنوز مأموریت تأییدشده‌ای در سابقهٔ شما ثبت نشده است.</p>}
  </DataPanel>;
}

export function MissionMetricsView() {
  return <DataPanel endpoint="missions/metrics" schema={MissionMetrics} denied="شاخص‌های مأموریت برای بازبین‌های مجاز در دسترس‌اند.">
    {(data) => <>
      <p className={styles.period}>
        از <time dateTime={data.windowStart}>{date.format(new Date(data.windowStart))}</time>
        {" تا "}<time dateTime={data.windowEnd}>{date.format(new Date(data.windowEnd))}</time>
      </p>
      {data.missions === 0 ? <p>در این بازه مأموریتی برای گزارش وجود ندارد.</p> : <div className={styles.dashboard}>
        <section aria-labelledby="mission-progress">
          <h2 id="mission-progress">وضعیت مأموریت‌ها</h2>
          <dl>
            <dt>کل مأموریت‌ها</dt><dd>{number.format(data.missions)}</dd>
            <dt>دارای پذیرش</dt><dd>{number.format(data.respondedMissions)}</dd>
            <dt>تکمیل‌شده</dt><dd>{number.format(data.completedMissions)}</dd>
            <dt>میانگین زمان تا اولین پذیرش</dt>
            <dd>{data.meanResponseSeconds === null ? "هنوز پذیرشی ثبت نشده" : `${number.format(data.meanResponseSeconds)} ثانیه`}</dd>
          </dl>
        </section>
        <section aria-labelledby="mission-coverage">
          <h2 id="mission-coverage">پوشش منطقه‌ای</h2>
          {data.areasWithMissions ? <dl>
            <dt>محدوده‌های دارای مأموریت</dt><dd>{number.format(data.areasWithMissions)}</dd>
            <dt>محدوده‌های دارای مأموریت تکمیل‌شده</dt><dd>{number.format(data.areasWithCompletedMissions)}</dd>
          </dl> : <p>برای مأموریت‌های این بازه محدوده ثبت نشده است.</p>}
        </section>
      </div>}
    </>}
  </DataPanel>;
}
