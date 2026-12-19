"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RecordsTable } from "@/components/ui/records-table";
import { api, Failure, message, value, write } from "../caregivers/data";
import styles from "../cats/cats.module.css";
import { ReviewQueues } from "./review-queues";

type Row = { id: string; version?: number; publicAreaLabel?: string; description?: string; category?: string; publicCellId?: string; capacity?: number; serviceKinds?: string[]; modes?: string[] };
function Queue({ profiles }: { profiles: boolean }) {
  const endpoint = profiles ? "admin/caregiver-profiles" : "admin/placement-complaints";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<Row[]>(endpoint, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setRows(data);
    }, (error: unknown) => {
      if (!controller.signal.aborted) setProblem(error instanceof Failure && [401, 403].includes(error.status)
        ? "این صف به ورود با حساب بازبین مجاز نیاز دارد." : message(error));
    });
    return () => controller.abort();
  }, [endpoint, revision]);
  return <section>
    <h3>{profiles ? "بررسی محتوای پروفایل" : "گزارش‌های تخلف نگهداری"}</h3>
    {problem && <p role="alert">{problem}</p>}
    {notice && <p role="status">{notice}</p>}
    {!rows ? !problem && <p role="status">در حال بارگذاری…</p> : rows.length === 0 ? <p>موردی در صف نیست.</p> :
      <RecordsTable label={profiles ? "بررسی محتوای پروفایل" : "گزارش‌های تخلف نگهداری"}
        columns={[profiles?"پروفایل":"گزارش","تصمیم"]} rows={rows.map(row=>({id:row.id,cells:[
        profiles ? <dl>
          <dt>محدوده</dt><dd>{row.publicAreaLabel} <bdi>{row.publicCellId}</bdi></dd>
          <dt>ظرفیت</dt><dd>{row.capacity}</dd>
          <dt>خدمت</dt><dd>{row.serviceKinds?.map((kind) => kind === "foster" ? "خانهٔ موقت" : "نگهداری خانگی").join("، ")}</dd>
          <dt>شیوه</dt><dd>{row.modes?.map((mode) => mode === "host_home" ? "خانهٔ نگهدارنده" : "سر زدن").join("، ")}</dd>
        </dl> : <><strong>{row.category === "welfare" ? "رفاه گربه" : row.category === "privacy" ? "حریم خصوصی" : "رفتار"}</strong><p>{row.description}</p></>,
        <form className={styles.form} onSubmit={async (event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setBusy(true);
          setProblem("");
          setNotice("");
          try {
            await api(endpoint + "/" + row.id + (profiles ? "/decisions" : "/decision"), write("POST", {
              decision: value(fields, "decision"), reason: value(fields, "reason"), version: row.version,
            }));
            setRows((current) => current?.filter((item) => item.id !== row.id) ?? null);
            setNotice("تصمیم ثبت شد.");
          } catch (error) { setProblem(message(error)); }
          finally { setBusy(false); }
        }}>
          <label>تصمیم <select name="decision">{profiles
            ? <><option value="publish">انتشار محتوا</option><option value="reject">رد محتوا</option></>
            : <><option value="actioned">رسیدگی شد</option><option value="dismissed">رد گزارش</option></>}</select></label>
          <label>دلیل تصمیم <textarea name="reason" minLength={2} maxLength={500} required /></label>
          <Button type="submit" disabled={busy}>ثبت تصمیم</Button>
        </form>,
      ]}))}/>}
    {problem && <Button onClick={() => { setProblem(""); refresh((count) => count + 1); }}>تلاش دوباره</Button>}
  </section>;
}

export default function OperationsPage() {
  return <main className={styles.page}>
    <h1>پنل عملیات</h1>
    <nav className={styles.nav} aria-label="عملیات">
      <Link href="/operations/clinics">بررسی دامپزشکی‌ها</Link>
      <Link href="/account">حساب کاربری</Link>
      <Link href="/missions/review">صف گزارش‌های کمک</Link>
      <Link href="/operations/mission-metrics">شاخص‌های مأموریت</Link>
      <Link href="/operations/education">بازبینی آموزش و خطرها</Link>
    </nav>
    <section aria-labelledby="care-operations">
      <h2 id="care-operations">رسیدگی به نگهداری موقت</h2>
      <Queue profiles /><Queue profiles={false} />
    </section>
    <ReviewQueues />
  </main>;
}
