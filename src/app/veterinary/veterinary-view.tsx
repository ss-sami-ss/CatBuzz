"use client";

import {Booking} from "./booking";
import {Composer,Examples,Identity,PrescriptionButton,tehranTime,when} from "./prescription";
import type {Card,OnlineVisitKind,PatientInfo} from "@/shared/contracts/visit-care";
import type {Pet} from "@/shared/contracts/pets";
import type { VisitAttachment } from "@/shared/contracts/visit-attachments";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import visits from "./visits.module.css";
import { useEffect, useReducer, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import { prepareVisitFiles, uploadVisitFile, VisitFiles } from "./visit-files";
import { api, message, value, write } from "../caregivers/data";
import { dateFormat } from "../cats/labels";
import styles from "../cats/cats.module.css";
import { visitLabel, visitStatus } from "./visit-labels";

type Summary = { id: string; subject: string; createdAt: string; onlineKind?: OnlineVisitKind | null; place?: "home" | "neighborhood" | null; area?: string; window?: string; offeredByMe?: boolean };
type HistoryRow=Summary & Card;
type Detail = Summary & {
  patient?:PatientInfo;clinic?:string;meetingPoint: string | null; acceptedMessage?: string;
  description: string; version: number; catId: string | null; acceptedVeterinarianId: string | null;
  role: "requester" | "veterinarian"; attachments: VisitAttachment[]; canExtendPhotos: boolean;
  offers: { id: string; message: string; veterinarianName: string | null }[];
  result: { note: string; veterinarianName: string | null; createdAt: string; credentialVerifiedAtSubmission: boolean } | null;
};
type Data = { mine: HistoryRow[]; queue: Summary[]; detail: Detail | null };
type State = { selected: string | null; data: Data | null; revision: number; busy: boolean; error: string; notice: string };
type Intent =
  | { type: "choose"; id: string | null }
  | { type: "loaded"; data: Data }
  | { type: "failed"; error: string }
  | { type: "busy" }
  | { type: "refresh"; notice: string; id?: string };

function reduce(state: State, intent: Intent): State {
  switch (intent.type) {
    case "choose": return { ...state, selected: intent.id, revision: state.revision + 1, data: null, error: "", notice: "" };
    case "loaded": return { ...state, data: intent.data, error: "" };
    case "failed": return { ...state, busy: false, error: intent.error };
    case "busy": return { ...state, busy: true, error: "", notice: "" };
    case "refresh": return { ...state, selected: intent.id ?? state.selected, revision: state.revision + 1,
      data: null, busy: false, error: "", notice: intent.notice };
  }
}

const endpoint = "veterinary-requests";

export function VeterinaryView({ canOffer, local, pets }: { canOffer: boolean; local: boolean; pets: Pet[] }) {
  const [reset,setReset]=useState(0);
  const [homeVisit, setHomeVisit] = useState(false);
  const mode=local?"in-person":"online";
  const param=useSearchParams().get("request");
  const requested=param&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(param)?param:null;
  const [state, dispatch] = useReducer(reduce, { selected: requested, data: null, revision: 0, busy: false, error: "", notice: "" });
  const { selected, revision } = state;
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<HistoryRow[]>("me/veterinary-requests?mode="+mode, options),
      canOffer ? api<Summary[]>(endpoint+"?mode="+mode, options) : Promise.resolve([]),
      selected ? api<Detail>(`${endpoint}/${selected}`, options) : Promise.resolve(null),
    ]).then(([mine, queue, detail]) => {
      if (!controller.signal.aborted) dispatch({ type: "loaded", data: { mine, queue, detail } });
    }, (error: unknown) => {
      if (!controller.signal.aborted) dispatch({ type: "failed", error: message(error) });
    });
    return () => controller.abort();
  }, [canOffer, selected, revision, mode]);

  async function mutate(action: () => Promise<{ id?: string }>, notice: string) {
    dispatch({ type: "busy" });
    try {
      const { id } = await action();
      dispatch({ type: "refresh", notice, id });
    } catch (error) {
      dispatch({ type: "failed", error: message(error) });
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (homeVisit) return;
    const form=event.currentTarget;
    const fields = new FormData(form);
    let files: ReturnType<typeof prepareVisitFiles>;
    try {
      files = prepareVisitFiles(fields);
    } catch (error) {
      dispatch({ type: "failed", error: error instanceof Error ? error.message : message(error) });
      return;
    }
    void mutate(async () => {
      const mediaIds = [];
      for (const file of files) mediaIds.push(await uploadVisitFile(file));
      const created=await api<{ id: string }>(endpoint, write("POST", {
        provider:value(fields,"provider")||undefined,
        onlineKind: local ? undefined : "street",
        patient:{name:value(fields,"patientName")||"بی‌نام",age:value(fields,"age"),sex:value(fields,"sex") || "نامشخص",marks:value(fields,"marks")},
        visit: local ? { place:"home", area:value(fields,"area"), window:when(tehranTime(value(fields,"window"))), meetingPoint:value(fields,"meetingPoint") } : undefined,
        subject: value(fields, "subject"), description: value(fields, "description"), mediaIds,
      }));
      form.reset();setReset(v=>v+1);
      return created;
    }, local ? "درخواست حضوری ثبت شد. پس از دریافت پیشنهاد، پزشک را انتخاب کنید." : "درخواست ثبت شد.");
  }
  const { data } = state;
  const detail = data?.detail;
  useEffect(()=>{if(detail)document.getElementById("veterinary-detail")?.focus();},[detail]);
  const queue = data?.queue ?? [];
  const history = data?.mine ?? [];
  const queues = local
    ? [{ label: "صف ویزیت حضوری", rows: queue }]
    : [
      { label: "صف ویزیت آنلاین گربه‌های خیابانی", rows: queue.filter(row => row.onlineKind !== "owned") },
      { label: "صف ویزیت آنلاین خصوصی گربه‌های خانگی", rows: queue.filter(row => row.onlineKind === "owned") },
    ];

  function offerForm(row: Summary) {
    return <details>
      <summary>ارسال پیشنهاد</summary>
      <form className={styles.form} onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void mutate(async () => {
          await api(`${endpoint}/${row.id}/offers`, write("POST", { message: value(fields, "message"), volunteer: row.place ? true : undefined }));
          return {};
        }, "پیشنهاد ثبت شد.");
      }}>
        <label>{row.place?"پیشنهاد و زمان دقیق حضور":"متن پیشنهاد"} <textarea name="message" required minLength={2} maxLength={600} /></label>
        <Button type="submit" disabled={state.busy}>{row.place?"برای ویزیت حضوری داوطلب می‌شوم":"ارسال پیشنهاد"}</Button>
      </form>
    </details>;
  }
  return <>
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error && <p role="alert">{state.error}</p>}
    {!data && !state.error && <p role="status">در حال دریافت درخواست‌ها…</p>}
    {state.error && !data && <Button variant="secondary" onClick={() => dispatch({ type: "refresh", notice: "" })}>تلاش دوباره</Button>}
    {state.error && !data && selected && <Button variant="secondary" onClick={() => dispatch({ type: "choose", id: null })}>بازگشت به فهرست</Button>}
      <form className={styles.form+" "+visits.request} aria-label="ثبت درخواست دامپزشکی" onSubmit={create}>
        {!local && <div className={visits.summary}>
          <strong>مشاورهٔ آنلاین برای گربه</strong>
          <p>شرح مشکل و مدارک را برای دامپزشک منتخب بفرستید. فقط عنوان درخواست در صف پزشکان نمایش داده می‌شود.</p>
        </div>}
        {!local && <div className={visits.switcher} role="group" aria-label="نوع ویزیت آنلاین">
          <button type="button" aria-pressed={!homeVisit} onClick={() => setHomeVisit(false)}>گربهٔ خیابانی · رایگان</button>
          <button type="button" aria-pressed={homeVisit} onClick={() => setHomeVisit(true)}>ویزیت خصوصی گربهٔ خانگی · پولی</button>
        </div>}
        <Booking key={`${reset}-${homeVisit}`} local={local} homeVisit={homeVisit} pets={pets}/>
        <label>عنوان درخواست برای صف پزشکان <input name="subject" required minLength={2} maxLength={100} /></label>
        <label>شرح خصوصی <textarea name="description" rows={5} placeholder={local?"شرح مشکل گربه و شرایط دسترسی به آن":"سن گربه، نشانه‌ها، زمان شروع و سابقهٔ درمان"} required minLength={2} maxLength={2000} /></label>
        <VisitFiles key={reset} disabled={state.busy}/>
        {homeVisit && <section className={visits.summary} aria-label="پرداخت ویزیت خانگی">
          <strong>پرداخت ویزیت خانگی</strong>
          <p>پس از تعیین تعرفه و فعال‌شدن درگاه، می‌توانید پرداخت کنید و درخواست را ثبت کنید.</p>
        </section>}
        <Button type="submit" disabled={state.busy||!data||homeVisit}>
          {local ? "ثبت درخواست ویزیت حضوری" : homeVisit ? "پرداخت و ثبت ویزیت" : "ثبت درخواست ویزیت آنلاین"}
        </Button>
      </form>
    {data && <>
      <section className={visits.history} aria-labelledby="my-veterinary">
        <h2 id="my-veterinary">درخواست‌های من</h2>
        <div className={visits.line}>
          {canOffer && !local && <Link className={visits.link} href="/veterinary/practice">تنظیم شیفت‌های پذیرش</Link>}
          <Button variant="secondary" disabled={state.busy} onClick={() => dispatch({ type: "refresh", notice: "" })}>به‌روزرسانی درخواست‌ها</Button>
        </div>
        {canOffer && queues.map(({ label, rows }) => <section key={label} aria-label={label}>
          <h3 className={visits.queueTitle}>{label}</h3>
          {rows.length ? <RecordsTable label={label} columns={["درخواست", "تاریخ ثبت", "ساعت تهران", "وضعیت", "پیشنهاد"]}
            rows={rows.map(row => ({ id: row.id, cells: [
              <><strong>{row.subject}</strong>{row.place && <small>{row.area} · {row.window}</small>}</>,
              <time dateTime={row.createdAt}>{recordDate.format(new Date(row.createdAt))}</time>,
              <time dateTime={row.createdAt}>{recordTime.format(new Date(row.createdAt))}</time>,
              <b data-status={row.offeredByMe ? "offered" : "waiting"}>
                {row.offeredByMe ? "در انتظار پاسخ متقاضی" : visitStatus.waiting}
              </b>,
              row.offeredByMe ? "پیشنهاد شما ثبت شد" : offerForm(row),
            ] }))}/> : <p>{local ? "درخواست حضوری در صف نیست." : "در شیفت فعال این نوع ویزیت، درخواستی برای بررسی ندارید."}</p>}
        </section>)}
        {!history.length ? <p>هنوز درخواستی در سوابق شما ثبت نشده است.</p> :
          <RecordsTable label="سوابق ویزیت" columns={["بیمار و درخواست", "تاریخ ثبت", "ساعت تهران", "وضعیت", "نسخه"]}
            rows={history.map(row => {
              const created = new Date(row.createdAt);
              const status = row.status === "in_progress" && row.place ? "booked" : row.status;
              return { id: row.id, cells: [
                <><button type="button" className={visits.historySubject} disabled={state.busy} aria-expanded={selected === row.id}
                  onClick={() => dispatch({ type: "choose", id: selected === row.id ? null : row.id })}>{row.subject}</button>
                  <small>{row.role === "veterinarian" ? "پزشک منتخب · " : ""}{visitLabel(row)}</small>
                  {row.patient && <Identity patient={row.patient} />}</>,
                <time dateTime={row.createdAt}>{recordDate.format(created)}</time>,
                <time dateTime={row.createdAt}>{recordTime.format(created)}</time>,
                <b data-status={status}>{visitStatus[status]}</b>,
                row.hasRx ? <PrescriptionButton id={row.id} /> : "ثبت نشده",
              ] };
            })}/>}
        {process.env.NODE_ENV==="development"&&<Examples local={local}/>}
      </section>
      {detail && <section aria-labelledby="veterinary-detail" className={styles.card}>
        <h2 id="veterinary-detail" tabIndex={-1}>{detail.subject}</h2>
        <strong>{visitLabel(detail)} {detail.clinic}</strong>
        {detail.patient&&<Identity patient={detail.patient}/>}
        {detail.place && <div className={visits.summary}>
          <p>{detail.area} · {detail.window}</p>
          {detail.meetingPoint && <p>محل قرار • {detail.meetingPoint}</p>}
          {detail.acceptedVeterinarianId && <p>پیشنهاد پذیرفته‌شده • {detail.acceptedMessage}</p>}
        </div>}
        <p>{detail.description}</p>
        {!!detail.attachments?.length && <section className={visits.attachmentArchive} aria-label="آرشیو پیوست‌های ویزیت">
          <h3>پیوست‌های خصوصی</h3>
          <ul>{detail.attachments.map((file, index) => <li key={file.id}>
            <a href={file.url} target="_blank" rel="noreferrer">
              {{ image: "عکس خصوصی", document: "مدرک PDF", video: "ویدیو" }[file.kind]} {index + 1}
            </a>
            <small>تا <time dateTime={file.expiresAt}>{when(file.expiresAt)}</time></small>
          </li>)}</ul>
          {detail.canExtendPhotos && <Button variant="secondary" disabled={state.busy} onClick={() => void mutate(
            () => api(`${endpoint}/${detail.id}/attachments/extend`, write("POST", {})),
            "مهلت نگهداری عکس‌ها به یک سال از تاریخ ثبت ویزیت تمدید شد.",
          )}>نگهداری عکس‌های این ویزیت تا یک سال</Button>}
        </section>}
        {detail.role === "requester" && !detail.acceptedVeterinarianId && <>
          <h3>پیشنهادهای پزشکان</h3>
          {!detail.offers.length ? <p>هنوز پیشنهادی ثبت نشده است.</p> : <ul className={styles.fundingList}>{detail.offers.map((offer) => <li key={offer.id}>
            <h4>{offer.veterinarianName ?? "دامپزشک"}</h4>
            <p>{offer.message}</p>
            <Button disabled={state.busy} onClick={() => void mutate(() => api(
              `${endpoint}/${detail.id}/accept`, write("POST", { offerId: offer.id, version: detail.version }),
            ), "پیشنهاد پزشک پذیرفته شد.")}>{detail.place?"پذیرش و نمایش محل قرار به پزشک":"پذیرش پیشنهاد"}</Button>
          </li>)}</ul>}
        </>}
        {detail.result ? <>
          <h3>نتیجهٔ دامپزشک</h3><p>{detail.result.note}</p>
          <p>{detail.result.veterinarianName ?? "دامپزشک منتخب"} · صلاحیت معتبر در زمان ثبت · <time dateTime={detail.result.createdAt}>{dateFormat.format(new Date(detail.result.createdAt))}</time></p>
        </> : detail.role === "veterinarian" ? <Composer key={detail.id} name={detail.patient?.name||detail.subject} clinic={detail.clinic} busy={state.busy}
          save={draft=>void mutate(()=>api(`${endpoint}/${detail.id}/result`,write("POST",{...draft,version:detail.version})),"نتیجه ثبت شد.")}/> : detail.acceptedVeterinarianId && <p>در انتظار نتیجهٔ دامپزشک</p>}
      </section>}

    </>}
  </>;
}
