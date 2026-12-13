"use client";

import { useActionState, useState } from "react";
import type { clinicQueue } from "@/server/clinics/review";
import { clinicStatus } from "../../clinics/labels";
import { Button } from "@/components/ui/button";
import styles from "../../cats/cats.module.css";
import { decide } from "./actions";
import { LocationPicker } from "../../cats/new/location-picker";

type Row = Awaited<ReturnType<typeof clinicQueue>>[number];

function ClinicLocation({ row, busy }: { row: Row; busy: boolean }) {
  const [point, setPoint] = useState({ lat: row.lat, lng: row.lng });
  return <>
    <p>برای اصلاح موقعیت روی نقشه بزنید یا مختصات را وارد کنید.</p>
    <LocationPicker clinic={row} disabled={busy} choose={setPoint} />
    <label>عرض جغرافیایی <input dir="ltr" name="lat" type="number" step="any" required key={"lat"+point.lat} defaultValue={point.lat} /></label>
    <label>طول جغرافیایی <input dir="ltr" name="lng" type="number" step="any" required key={"lng"+point.lng} defaultValue={point.lng} /></label>
    <small>© OpenStreetMap contributors</small>
  </>;
}

const feedback: Record<string,string> = {
  forbidden: "دسترسی مدیر لازم است.", conflict: "این مورد قبلاً تغییر کرده است. صفحه را تازه کنید.",
  invalid: "نام، مختصات تهران، نشانی، خدمات، بررسی موقعیت و رضایت انتشار را بررسی کنید.",
  saved: "تصمیم ثبت شد.", error: "ذخیره انجام نشد. دوباره تلاش کنید.",
};

export function ClinicReview({ rows }: { rows: Awaited<ReturnType<typeof clinicQueue>> }) {
  const [id, setId] = useState(rows[0]?.id ?? "");
  const row = rows.find(v => v.id === id) ?? rows[0];
  const [result, submit, busy] = useActionState(decide, "");
  if (!row) return <p>مرکزی برای بررسی وجود ندارد.</p>;
  return <section className={styles.card}>
    <label>مرکز مورد بررسی <select disabled={busy} value={row.id} onChange={e => setId(e.target.value)}>
      {rows.map(v => <option key={v.id} value={v.id}>{v.name} · {clinicStatus[v.status]}</option>)}
    </select></label>
    {result && <p role={result === "saved" ? "status" : "alert"}>{feedback[result]}</p>}
    <form key={row.id + ":" + row.version} action={submit} className={styles.form}>
      <input type="hidden" name="id" value={row.id} /><input type="hidden" name="version" value={row.version} />
      <label>نام <input name="name" required defaultValue={row.name} /></label>
      <label>نشانی عمومی <textarea name="address" defaultValue={row.address} /></label>
      <label>خدمات با جداکنندهٔ ویرگول <input name="services" defaultValue={row.services.join("، ")} /></label>
      <ClinicLocation row={row} busy={busy} />
      <label><input type="checkbox" name="checked" /> موقعیت و اطلاعات مرکز را بررسی کردم.</label>
      <label><input type="checkbox" name="consent" /> رضایت مرکز برای انتشار مشخصات، موقعیت و اطلاعات تماس ثبت شده است.</label>
      {row.applicant && <label><input type="checkbox" name="manager"/> پس از بررسی جداگانهٔ نمایندگی، دسترسی مدیریت همین مرکز را برای متقاضی تأیید می‌کنم. <bdi>{row.applicant}</bdi></label>}
      <Button disabled={busy} type="submit" name="decision" value="verify">{busy ? "در حال ثبت…" : "تأیید و انتشار روی نقشه"}</Button>
      <Button disabled={busy} type="submit" variant="secondary" name="decision" value="reject">رد و حذف از نقشه</Button>
    </form>
    <small>مراکز پیشنهادی از ثبت کاربران یا OpenStreetMap هستند. اطلاعات ناقص را پیش از تأیید تکمیل کنید.</small>
  </section>;
}
