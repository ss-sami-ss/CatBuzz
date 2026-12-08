"use client";

import Link from "next/link";
import { useEffect, useReducer, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, Failure, message, value, write } from "../../data";
import { uploadPhoto, validatePhotos } from "../../../cats/new/cat-data";
import styles from "../../../cats/cats.module.css";
import { CareInstructions } from "./care-instructions";
import { PlacementExpenses } from "./placement-expenses";
import { Followups } from "./followups";

type StayData = { status: string; version: number; role: "caregiver" | "requester"; mode: string; kind: string; catIds: string[];
  handoverWindow?: "early" | "expired" | "open" | null;
  endOutcome?: EndOutcome | null;
  endConfirmations?: { mine: EndOutcome | null; other: EndOutcome | null; mineDestination?: string | null; otherDestination?: string | null };
  transferDestinations?: { id: string; fromDate: string; toDate: string }[];
  transferPlacementId?: string | null;
  cats?: { id: string; name: string | null }[];
  fromDate: string; toDate: string; caregiverHandoverAt: string | null; requesterHandoverAt: string | null };
type Contact = { address: string | null; phone: string | null };
type Report = { id: string; reportDate: string; note: string | null; photoUrls: string[]; checklist: Record<string, boolean> };
type State = { payload: { stay: StayData; contact: Contact | null; reports: Report[] } | null; pending: boolean; notice: string; error: string; gate: number; revision: number; loadedRevision: number };
type Intent = { type: "ready"; data: NonNullable<State["payload"]>; revision: number } | { type: "failure"; error: string; gate?: number; revision?: number } |
  { type: "pending" } | { type: "refresh"; notice: string };
const initial: State = { payload: null, pending: false, notice: "", error: "", gate: 0, revision: 0, loadedRevision: -1 };
function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "ready": return intent.revision !== state.revision ? state
      : { ...state, payload: intent.data, pending: false, loadedRevision: intent.revision, gate: 0 };
    case "failure": return intent.revision !== undefined && intent.revision !== state.revision ? state
      : { ...state, pending: false, error: intent.error, gate: intent.gate ?? 0 };
    case "pending": return { ...state, pending: true, error: "", notice: "" };
    case "refresh": return { ...state, pending: true, error: "", notice: intent.notice, revision: state.revision + 1 };
  }
}
const statusLabels: Record<string, string> = { accepted: "پذیرفته شده", in_care: "در حال نگهداری", ended: "پایان یافته", cancelled: "لغو شده" };
const endLabels = { returned: "بازگشت", transferred: "انتقال", adopted: "سرپرستی دائم", terminated_early: "پایان زودهنگام" };
type EndOutcome = keyof typeof endLabels;

function EndForm({ stay, pending, submit, refresh }: {
  stay: StayData; pending: boolean; submit: (body: object) => void; refresh: () => void;
}) {
  const { mine, other, mineDestination, otherDestination } = stay.endConfirmations ?? { mine: null, other: null };
  const destinations = stay.transferDestinations ?? [];
  const preferred = other ?? mine ?? "returned";
  const [outcome, setOutcome] = useState<string>(preferred === "transferred" && !destinations.length ? "returned" : preferred);
  const preferredDestination = otherDestination ?? mineDestination;
  return <section aria-labelledby="end-title">
    <h2 id="end-title">پایان نگهداری</h2>
    {mine && <p>تأیید شما {endLabels[mine]} است.</p>}
    {other && <p>تأیید طرف مقابل {endLabels[other]} است.</p>}
    {mine && !other && <p>منتظر تأیید طرف مقابل است.</p>}
    {mine && other && mine !== other && <p>انتخاب دو طرف متفاوت است. برای پایان، هر دو باید یک نتیجه را تأیید کنند.</p>}
    {mine === "transferred" && other === "transferred" && mineDestination !== otherDestination &&
      <p>مقصدهای انتخابی متفاوت‌اند. هر دو طرف باید یک خانهٔ موقت را تأیید کنند.</p>}
    <form className={styles.form} aria-label="تأیید پایان نگهداری" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      submit({ version: stay.version, outcome, reason: outcome === "terminated_early" ? value(fields, "reason") : undefined,
        destinationId: outcome === "transferred" ? value(fields, "destinationId") : undefined });
    }}>
      <label>نتیجهٔ نگهداری <select name="outcome" value={outcome} onChange={(event) => setOutcome(event.target.value)}>
        {Object.entries(endLabels).filter(([key]) => key !== "transferred" || destinations.length > 0)
          .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      {stay.kind === "foster" && destinations.length === 0 && <p>برای ثبت انتقال، ابتدا یک خانهٔ موقت دیگر برای همین گربه‌ها باید پذیرفته شود.</p>}
      {outcome === "transferred" && <label>خانهٔ موقت مقصد <select name="destinationId" required
        defaultValue={destinations.some(({ id }) => id === preferredDestination) ? preferredDestination ?? "" : ""}>
        <option value="">انتخاب مقصد</option>
        {destinations.map(({ id, fromDate, toDate }) => <option key={id} value={id}>{fromDate} تا {toDate}</option>)}
      </select></label>}
      {outcome === "terminated_early" && <label>دلیل خصوصی پایان زودهنگام <select name="reason" required defaultValue="">
        <option value="">انتخاب دلیل</option><option value="welfare">رفاه گربه</option><option value="availability">تغییر امکان نگهداری</option>
        <option value="mutual_agreement">توافق دو طرف</option><option value="other">سایر دلایل</option>
      </select></label>}
      <div className={styles.nav}>
        <Button type="submit" disabled={pending}>تأیید پایان نگهداری</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={refresh}>به‌روزرسانی وضعیت پایان</Button>
      </div>
    </form>
  </section>;
}
const checks = [["food", "غذا"], ["water", "آب"], ["litter", "دستشویی"], ["medication", "دارو"]] as const;

export function Stay({ id }: { id: string }) {
  const [state, dispatch] = useReducer(reduce, initial);
  const path = "placements/" + id;
  const revision = state.revision;
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([api<StayData>(path, options), api<Report[]>(path + "/reports", options),
      api<Contact>(path + "/contact", options).catch((error: unknown) => {
        if (error instanceof Failure && error.status === 404) return null;
        throw error;
      })]).then(([stay, reports, contact]) => {
      if (!controller.signal.aborted) dispatch({ type: "ready", data: { stay, reports, contact }, revision });
    }, (error: unknown) => {
      if (!controller.signal.aborted) dispatch({ type: "failure", error: message(error), gate: error instanceof Failure ? error.status : 0, revision });
    });
    return () => controller.abort();
  }, [path, revision]);

  async function act(run: () => Promise<unknown>, notice: string) {
    dispatch({ type: "pending" });
    try { await run(); dispatch({ type: "refresh", notice }); } catch (error) {
      dispatch({ type: "failure", error: message(error), gate: error instanceof Failure && [401, 403].includes(error.status) ? error.status : 0 });
    }
  }
  const send = (part: string, body: object, notice: string, method: "POST" | "PUT" = "POST") =>
    void act(() => api(path + "/" + part, write(method, body)), notice);
  if (state.gate === 401) return <p>برای دیدن این پرونده <Link href="/account">وارد حساب کاربری شوید</Link>.</p>;
  if (state.gate === 403 || state.gate === 404) return <p role="alert">این پرونده در دسترس شما نیست.</p>;
  if (!state.payload) return state.error ? <p role="alert">{state.error} <Button onClick={() => dispatch({ type: "refresh", notice: "" })}>تلاش دوباره</Button></p>
    : <p role="status">در حال بارگذاری پروندهٔ نگهداری…</p>;
  if (state.loadedRevision !== state.revision) return <>
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error ? <>
      <p role="alert">{state.error}</p>
      <Button variant="secondary" onClick={() => dispatch({ type: "refresh", notice: state.notice })}>تلاش دوباره برای دریافت پرونده</Button>
    </> : <p role="status">در حال به‌روزرسانی پروندهٔ نگهداری…</p>}
  </>;
  const { stay, contact, reports } = state.payload;
  const handover = stay.role === "caregiver" ? stay.caregiverHandoverAt : stay.requesterHandoverAt;
  const canShare = stay.status === "accepted" || stay.status === "in_care";
  const addressSharer = stay.mode === "home_visit" ? stay.role === "requester" : stay.role === "caregiver";
  function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const files = data.getAll("photos").filter((file): file is File => file instanceof File && file.size > 0);
    void act(async () => {
      if (files.length > 4) throw new Failure(422, "حداکثر چهار عکس برای هر گزارش مجاز است.");
      validatePhotos(files);
      const mediaIds = await Promise.all(files.map(uploadPhoto));
      await api(path + "/reports", write("POST", {
        note: value(data, "note"), mediaIds, checklist: Object.fromEntries(checks.map(([name]) => [name, data.has(name)])),
      }));
      form.reset();
    }, "گزارش روزانه ثبت شد.");
  }
  return <>
    <p>{statusLabels[stay.status]} <span dir="ltr">{stay.fromDate} – {stay.toDate}</span></p>
    <p>پرداخت آنلاین غیرفعال است.</p>
    {state.notice && <p role="status">{state.notice}</p>}{state.error && <p role="alert">{state.error}</p>}
    {(stay.status === "accepted" || stay.status === "in_care") && <section aria-labelledby="handover-title">
      <h2 id="handover-title">تأیید تحویل</h2>
      <p>{stay.status === "in_care" ? "هر دو طرف تحویل را تأیید کرده‌اند." :
        stay.handoverWindow === "early" ? "هنوز موعد تأیید تحویل نرسیده است." :
        stay.handoverWindow === "expired" ? "بازهٔ تأیید تحویل پایان یافته است." :
        handover ? "تأیید شما ثبت شده و منتظر طرف دوم است." : "پس از تحویل، آن را تأیید کنید."}</p>
      {stay.status === "accepted" && <div className={styles.nav}>
        {!handover && stay.handoverWindow === "open" &&
          <Button disabled={state.pending} onClick={() => send("handover", { version: stay.version }, "تأیید تحویل ثبت شد.")}>تأیید تحویل</Button>}
        <Button variant="secondary" disabled={state.pending} onClick={() => dispatch({ type: "refresh", notice: "" })}>به‌روزرسانی وضعیت تحویل</Button>
      </div>}
    </section>}
    {stay.kind === "foster" && stay.status === "in_care" &&
      <CareInstructions path={path} catIds={stay.catIds} canComplete={stay.role === "caregiver"} />}
    {stay.kind === "foster" && ["in_care", "ended"].includes(stay.status) &&
      <PlacementExpenses key={id} id={id} cats={stay.cats ?? stay.catIds.map((id) => ({ id, name: null }))} />}
    {stay.kind === "permanent" && ["in_care", "ended"].includes(stay.status) &&
      <Followups key={path + ":" + state.revision} path={path} role={stay.role} active={stay.status === "in_care"} />}
    {contact && <section aria-labelledby="contact-title">
      <h2 id="contact-title">اطلاعات تماس خصوصی</h2>
      {contact.address && <p>{contact.address}</p>}
      {contact.phone && <p><bdi>{contact.phone}</bdi></p>}
      {!contact.address && !contact.phone && <p>طرف مقابل هنوز اطلاعات تماسی به اشتراک نگذاشته است.</p>}
      {canShare && <Button disabled={state.pending} onClick={() => send("contact", { scope: "phone", allowed: true }, "تلفن تأییدشده به اشتراک گذاشته شد.", "PUT")}>اشتراک تلفن تأییدشدهٔ من</Button>}
      <Button variant="secondary" disabled={state.pending} onClick={() => send("contact", { scope: "phone", allowed: false }, "اشتراک تلفن لغو شد.", "PUT")}>لغو اشتراک تلفن من</Button>
      {addressSharer && <>{canShare && <form className={styles.form} onSubmit={(event) => {
        event.preventDefault();
        send("contact", { scope: "address", allowed: true, address: value(new FormData(event.currentTarget), "address") }, "نشانی به اشتراک گذاشته شد.", "PUT");
        event.currentTarget.reset();
      }}><label>نشانی خصوصی محل نگهداری <textarea name="address" minLength={5} maxLength={300} required /></label>
        <Button type="submit" disabled={state.pending}>اشتراک نشانی با طرف مقابل</Button></form>}
      <Button variant="secondary" disabled={state.pending} onClick={() => send("contact", { scope: "address", allowed: false }, "اشتراک نشانی لغو شد.", "PUT")}>لغو اشتراک نشانی من</Button></>}
    </section>}
    <section aria-labelledby="report-title">
      <h2 id="report-title">گزارش روزانه</h2>
      {stay.status === "in_care" && stay.role === "caregiver" && <form className={styles.form} onSubmit={report}>
        {checks.map(([name, label]) => <label key={name}><span><input type="checkbox" name={name} /> {label}</span></label>)}
        <label>یادداشت مراقبت <textarea name="note" rows={3} maxLength={1000} /></label>
        <label>عکس‌های خصوصی <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
        <Button type="submit" disabled={state.pending}>ثبت گزارش روزانه</Button>
      </form>}
      {reports.length ? <ul className={styles.fundingList}>{reports.map((item) => <li className={styles.card} key={item.id}>
        <time dateTime={item.reportDate}>{item.reportDate}</time>{item.note && <p>{item.note}</p>}
        {checks.filter(([key]) => item.checklist[key]).map(([key, label]) => <span key={key}>{label}</span>)}
        {item.photoUrls.map((url, index) => <a key={url} href={url}>مشاهدهٔ عکس خصوصی {index + 1}</a>)}
      </li>)}</ul> : <p>هنوز گزارشی ثبت نشده است.</p>}
    </section>
    {stay.status === "in_care" && <EndForm key={stay.version} stay={stay} pending={state.pending}
      submit={(body) => send("end", body, "تأیید پایان ثبت شد.")} refresh={() => dispatch({ type: "refresh", notice: "" })} />}
    {stay.status === "ended" && stay.endOutcome && <p>نتیجهٔ نهایی نگهداری {endLabels[stay.endOutcome]} است.</p>}
    {stay.transferPlacementId && <Link href={"/caregivers/stays/" + stay.transferPlacementId}>جزئیات خانهٔ موقت مقصد</Link>}
    {stay.status === "ended" && <form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      send("reviews", { rating: Number(value(fields, "rating")), body: value(fields, "body") }, "نظر ثبت شد.");
    }}><label>امتیاز <input type="number" name="rating" min={1} max={5} required /></label>
      <label>نظر <textarea name="body" rows={3} maxLength={750} /></label>
      <p>نظرها تا ثبت نظر هر دو طرف یا گذشت ۱۴ روز پنهان می‌مانند.</p>
      <Button type="submit" disabled={state.pending}>ثبت نظر</Button></form>}
    <details><summary>گزارش تخلف یا خطر</summary><form className={styles.form} onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      send("complaints", { category: value(fields, "category"), description: value(fields, "description") }, "گزارش برای بازبین ثبت شد.");
    }}><label>دسته <select name="category"><option value="welfare">خطر برای گربه</option><option value="privacy">حریم خصوصی</option><option value="conduct">رفتار طرف مقابل</option></select></label>
      <label>شرح خصوصی <textarea name="description" minLength={5} maxLength={1500} required /></label>
      <Button type="submit" disabled={state.pending}>ثبت گزارش تخلف</Button></form></details>
  </>;
}
