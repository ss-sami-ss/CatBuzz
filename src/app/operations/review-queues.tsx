"use client";

import { useEffect, useReducer, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import { api, Failure, message, value, write } from "../caregivers/data";
import styles from "../cats/cats.module.css";

type Entry = { id: string };
type ReviewState<T> = { rows: T[]; phase: "loading" | "ready" | "error"; problem: string; notice: string };
type ReviewEvent<T> =
  | { type: "loaded"; rows: T[] }
  | { type: "failed"; problem: string }
  | { type: "refresh"; notice: string };

function reduce<T>(state: ReviewState<T>, event: ReviewEvent<T>): ReviewState<T> {
  switch (event.type) {
    case "loaded": return { ...state, rows: event.rows, phase: "ready", problem: "" };
    case "failed": return { ...state, rows: [], phase: "error", problem: event.problem };
    case "refresh": return { rows: [], phase: "loading", problem: "", notice: event.notice };
  }
}

function ReviewQueue<T extends Entry>({ title, endpoint, columns, render, accessMessage = "این صف به ورود با حساب بازبین مجاز نیاز دارد." }: {
  title: string;
  endpoint: string;
  columns: string[];
  render: (row: T, saved: () => void) => ReactNode[];
  accessMessage?: string;
}) {
  const [state, dispatch] = useReducer(reduce<T>, { rows: [], phase: "loading", problem: "", notice: "" });
  useEffect(() => {
    if (state.phase !== "loading") return;
    const controller = new AbortController();
    void api<T[]>(endpoint, { signal: controller.signal }).then(
      (rows) => { if (!controller.signal.aborted) dispatch({ type: "loaded", rows }); },
      (error: unknown) => {
        if (!controller.signal.aborted) dispatch({ type: "failed", problem: error instanceof Failure && [401, 403].includes(error.status)
          ? accessMessage : message(error) });
      },
    );
    return () => controller.abort();
  }, [accessMessage, endpoint, state.phase]);

  return <section aria-label={title}>
    <h2>{title}</h2>
    {state.notice && <p role="status">{state.notice}</p>}
    {state.phase === "loading" && <p role="status">در حال بارگذاری…</p>}
    {state.phase === "error" && <>
      <p role="alert">{state.problem}</p>
      <Button onClick={() => dispatch({ type: "refresh", notice: "" })}>تلاش دوباره</Button>
    </>}
    {state.phase === "ready" && (state.rows.length === 0 ? <p>موردی در صف نیست.</p> :
      <RecordsTable label={title} columns={columns} rows={state.rows.map(row => ({
        id: row.id, cells: render(row, () => dispatch({ type: "refresh", notice: "تصمیم ثبت شد." })),
      }))}/>)}
  </section>;
}

function DecisionForm({ endpoint, body, saved, children, label }: {
  endpoint: string;
  body: (fields: FormData) => object;
  saved: () => void;
  children: ReactNode;
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      await api(endpoint, write("POST", body(fields)));
      saved();
    } catch (error) {
      setProblem(message(error));
    } finally {
      setBusy(false);
    }
  }
  return <form className={styles.form} onSubmit={submit}>
    {children}
    {problem && <p role="alert">{problem}</p>}
    <Button type="submit" disabled={busy}>{busy ? "در حال ثبت…" : label}</Button>
  </form>;
}

type Credential = Entry & { profession: "veterinarian" | "vet_technician" | "counselor"; subjectId: string; hasEvidence: boolean };
const professions = { veterinarian: "دامپزشک", vet_technician: "تکنسین دامپزشکی", counselor: "مشاور" };

function CredentialDecision({ row, saved }: { row: Credential; saved: () => void }) {
  const [status, setStatus] = useState("");
  return <>
    {row.hasEvidence ? <a href={`/api/v1/credentials/${row.id}/evidence`} target="_blank" rel="noreferrer">
      باز کردن مدرک خصوصی
    </a> : <p>مدرک قابل مشاهده در دسترس نیست.</p>}
    <DecisionForm endpoint={`credentials/${row.id}/review`} saved={saved} label="ثبت تصمیم صلاحیت"
      body={(fields) => status === "verified"
        ? { status, reason: "evidence_confirmed", expiresAt: new Date(value(fields, "expiresAt")).toISOString() }
        : { status, reason: value(fields, "reason") }}>
      <label>تصمیم <select value={status} onChange={(event) => setStatus(event.target.value)} required>
        <option value="" disabled>انتخاب کنید</option>
        <option value="rejected">رد صلاحیت</option>
        <option value="verified" disabled={!row.hasEvidence}>تأیید مدرک و صلاحیت</option>
      </select></label>
      {status === "verified" ? <label>تاریخ و ساعت پایان اعتبار (زمان محلی)
        <input type="datetime-local" name="expiresAt" required />
      </label> : <label>دلیل رد <select name="reason">
        <option value="evidence_insufficient">مدرک ناکافی</option>
        <option value="evidence_invalid">مدرک نامعتبر</option>
        <option value="identity_mismatch">عدم تطابق هویت</option>
      </select></label>}
    </DecisionForm>
  </>;
}

type Claim = Entry & { catId: string; version: number };
type ClaimDetail = { note: string; proofUrl: string | null; version: number };

function ClaimDecision({ row, saved }: { row: Claim; saved: () => void }) {
  const [detail, setDetail] = useState<ClaimDetail>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  return <>
    {problem && <p role="alert">{problem}</p>}
    {detail ? <>
      <p>{detail.note}</p>
      {detail.proofUrl && <a href={detail.proofUrl} target="_blank" rel="noreferrer">مشاهدهٔ مدرک خصوصی در زبانهٔ جدید</a>}
      <DecisionForm endpoint={`ownership-claims/${row.id}/decision`} saved={saved} label="ثبت تصمیم ادعا"
        body={(fields) => ({ version: detail.version, decision: value(fields, "decision") })}>
        <label>تصمیم <select name="decision" required defaultValue="">
          <option value="" disabled>انتخاب کنید</option>
          <option value="approve">تأیید ادعا</option><option value="reject">رد ادعا</option>
        </select></label>
      </DecisionForm>
    </> : <Button disabled={busy} onClick={async () => {
      setBusy(true);
      setProblem("");
      try { setDetail(await api<ClaimDetail>(`ownership-claims/${row.id}`)); }
      catch (error) { setProblem(message(error)); }
      finally { setBusy(false); }
    }}>{busy ? "در حال بارگذاری…" : "مشاهدهٔ جزئیات ادعا"}</Button>}
  </>;
}

type Counseling = Entry & { version: number; createdAt: string };
type SuspendedStay = Entry & { profileId: string; status: "accepted" | "in_care"; from: string; to: string | null };
type AdoptionApplication = Entry & { catId: string; version: number; privateDetails: { note?: string } };
type CommunityReport = Entry & { category: string; description: string | null; body: string; moderation: string };
const communityCategories: Record<string, string> = {
  abuse: "رفتار نامناسب", privacy: "حریم خصوصی", spam: "هرزنامه", other: "سایر",
};

export function ReviewQueues() {
  return <>
    <ReviewQueue<CommunityReport> title="گزارش‌های جامعه" endpoint="admin/community-reports"
      columns={["دسته","گزارش و وضعیت","تصمیم"]} render={(row, saved) => [
      communityCategories[row.category] ?? "سایر",
      <><blockquote>{row.body}</blockquote>
        {row.description && <p>توضیح گزارش‌دهنده: {row.description}</p>}
        {row.moderation === "removed" && <p>نویسنده پست را حذف کرده است.</p>}
        {row.moderation === "hidden" && <p>پست در فهرست عمومی پنهان است.</p>}</>,
      <DecisionForm endpoint={`admin/community-reports/${row.id}/decision`} saved={saved} label="ثبت تصمیم گزارش جامعه"
        body={(fields) => ({ decision: value(fields, "decision"), reason: value(fields, "reason") })}>
        <label>تصمیم <select aria-label="تصمیم گزارش جامعه" name="decision" required defaultValue="">
          <option value="" disabled>انتخاب کنید</option>
          <option value="hide">پنهان‌کردن پست</option>
          <option value="dismiss">رد گزارش</option>
        </select></label>
        <label>دلیل تصمیم <textarea name="reason" minLength={2} maxLength={500} required /></label>
      </DecisionForm>,
    ]} />
    <ReviewQueue<SuspendedStay> title="نگهداری فعال با پروفایل تعلیق‌شده" endpoint="admin/caregiver-profiles?suspended=1"
      columns={["نگهداری","پروفایل","وضعیت","شروع","پایان"]} render={row => [
        <bdi>{row.id}</bdi>, <bdi>{row.profileId}</bdi>,
        row.status === "in_care" ? "در حال نگهداری" : "پذیرفته‌شده و در انتظار تحویل",
        <time dateTime={row.from}>{row.from}</time>, row.to && <time dateTime={row.to}>{row.to}</time>,
      ]} />
    <ReviewQueue<Credential> title="صلاحیت حرفه‌ای" endpoint="credentials/reviews"
      columns={["صلاحیت","متقاضی","مدرک و تصمیم"]} render={(row, saved) => [
        professions[row.profession], <bdi>{row.subjectId}</bdi>, <CredentialDecision row={row} saved={saved} />,
      ]} />
    <ReviewQueue<Claim> title="ادعاهای مالکیت" endpoint="ownership-claims?review=1"
      columns={["گربه","مدرک و تصمیم"]} render={(row, saved) => [<bdi>{row.catId}</bdi>, <ClaimDecision row={row} saved={saved} />]} />
    <ReviewQueue<AdoptionApplication> title="درخواست‌های سرپرستی آگهی‌های من" endpoint="adoption-applications/reviews"
      accessMessage="برای رسیدگی به درخواست‌های آگهی خود وارد حساب کاربری شوید."
      columns={["گربه","یادداشت خصوصی","تصمیم"]} render={(row, saved) => [
        <bdi>{row.catId}</bdi>, row.privateDetails?.note,
        <DecisionForm endpoint={`adoption-applications/${row.id}/decision`} saved={saved} label="ثبت تصمیم سرپرستی"
          body={(fields) => ({ version: row.version, decision: value(fields, "decision"), reason: value(fields, "reason") })}>
          <label>تصمیم <select name="decision" required defaultValue="">
            <option value="" disabled>انتخاب کنید</option>
            <option value="accept">پذیرش درخواست</option><option value="reject">رد درخواست</option>
          </select></label>
          <label>دلیل تصمیم <textarea name="reason" minLength={2} maxLength={500} required /></label>
        </DecisionForm>,
      ]} />
    <ReviewQueue<Counseling> title="تخصیص مشاور" endpoint="counseling-requests/reviews"
      columns={["درخواست","تاریخ ثبت","ساعت تهران","تخصیص"]} render={(row, saved) => [
      <bdi>{row.id}</bdi>,
      <time dateTime={row.createdAt}>{recordDate.format(new Date(row.createdAt))}</time>,
      <time dateTime={row.createdAt}>{recordTime.format(new Date(row.createdAt))}</time>,
      <DecisionForm endpoint={`counseling-requests/${row.id}/assignments`} saved={saved} label="تخصیص مشاور"
        body={(fields) => ({ counselorId: value(fields, "counselorId").trim(), version: row.version })}>
        <label>شناسهٔ حساب مشاور دارای صلاحیت <input name="counselorId" dir="ltr"
          pattern="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}" required /></label>
      </DecisionForm>,
    ]} />
  </>;
}
