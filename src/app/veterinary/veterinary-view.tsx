"use client";

import visits from "./visits.module.css";
import { useEffect, useReducer, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { uploadPhoto, validatePhotos } from "../cats/new/cat-data";
import { api, message, value, write } from "../caregivers/data";
import { dateFormat } from "../cats/labels";
import styles from "../cats/cats.module.css";

type Summary = { id: string; subject: string; place?: "home" | "neighborhood" | null; area?: string; window?: string };
function visitLabel(row: Summary) {
  return row.place === "home" ? "ویزیت در منزل" : row.place ? "ویزیت در محله" : "ویزیت آنلاین";
}
const progress={waiting:"در انتظار دامپزشک",offered:"در انتظار انتخاب شما",in_progress:"در حال انجام",completed:"انجام شده"};
type HistoryRow=Summary & {createdAt:string;role:"requester"|"veterinarian";status:keyof typeof progress};
type Detail = Summary & {
  meetingPoint: string | null; acceptedMessage?: string;
  description: string; version: number; catId: string | null; acceptedVeterinarianId: string | null;
  role: "requester" | "veterinarian"; attachmentUrls: string[];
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

export function VeterinaryView({ canOffer, local }: { canOffer: boolean; local: boolean }) {
  const [place,setPlace]=useState("neighborhood");
  const mode=local?"in-person":"online";
  const [state, dispatch] = useReducer(reduce, { selected: null, data: null, revision: 0, busy: false, error: "", notice: "" });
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
    const form=event.currentTarget;
    const fields = new FormData(form);
    const files = fields.getAll("photos").filter((entry): entry is File => entry instanceof File && entry.size > 0);
    try {
      if (files.length > 4) throw new Error("حداکثر ۴ عکس انتخاب کنید.");
      validatePhotos(files);
    } catch (error) {
      dispatch({ type: "failed", error: error instanceof Error ? error.message : message(error) });
      return;
    }
    void mutate(async () => {
      const mediaIds = [];
      for (const file of files) mediaIds.push(await uploadPhoto(file));
      const created=await api<{ id: string }>(endpoint, write("POST", {
        visit: local ? { place, area:value(fields,"area"), window:value(fields,"window"), meetingPoint:value(fields,"meetingPoint") } : undefined,
        subject: value(fields, "subject"), description: value(fields, "description"), mediaIds,
      }));
      form.reset();
      return created;
    }, local ? "درخواست حضوری ثبت شد. پس از دریافت پیشنهاد، پزشک را انتخاب کنید." : "درخواست ثبت شد.");
  }
  const { data } = state;
  const detail = data?.detail;
  const queue = data?.queue ?? [];
  const history = data?.mine ?? [];
  return <>
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error && <p role="alert">{state.error}</p>}
    {!data && !state.error && <p role="status">در حال دریافت درخواست‌ها…</p>}
    {state.error && !data && <Button variant="secondary" onClick={() => dispatch({ type: "refresh", notice: "" })}>تلاش دوباره</Button>}
    {state.error && !data && selected && <Button variant="secondary" onClick={() => dispatch({ type: "choose", id: null })}>بازگشت به فهرست</Button>}
      <form className={styles.form+" "+visits.request} aria-label="ثبت درخواست دامپزشکی" onSubmit={create}>
        {!local && <div className={visits.summary}>
          <strong>مشاورهٔ آنلاین برای گربه</strong>
          <p>شرح مشکل و عکس‌ها را برای دامپزشک منتخب بفرستید. فقط عنوان درخواست در صف پزشکان نمایش داده می‌شود.</p>
        </div>}
        {local && <fieldset className={visits.fields}>
          <legend>دامپزشک کجا بیاید؟</legend>
          <div className={visits.switcher}>
            <button type="button" aria-pressed={place==="neighborhood"} onClick={()=>setPlace("neighborhood")}>در محله</button>
            <button type="button" aria-pressed={place==="home"} onClick={()=>setPlace("home")}>در منزل</button>
          </div>
          <p>دامپزشکان تأییدشده عنوان، محدوده و زمان پیشنهادی را می‌بینند و داوطلبانه اعلام آمادگی می‌کنند. برای قطعی شدن ویزیت، پیشنهاد پزشک را بپذیرید.</p>
          <label>شهر و محله<input name="area" required minLength={2} maxLength={80} placeholder="مثلاً تهران، یوسف‌آباد" /></label>
          <label>روز و بازهٔ زمانی پیشنهادی<input name="window" required minLength={3} maxLength={100} placeholder="مثلاً ۲۵ آذر، ساعت ۱۶ تا ۱۸" /></label>
          <label key={place}>{place==="home"?"نشانی دقیق منزل":"نقطهٔ دقیق قرار در محله"}
            <textarea name="meetingPoint" required minLength={5} maxLength={350} aria-describedby="private-point" />
          </label>
          <small id="private-point">نشانی دقیق فقط برای شما و پزشک منتخب در طول ویزیت قابل مشاهده است. آدرس یا شماره تماس را در عنوان، محله و زمان ننویسید.</small>
        </fieldset>}
        <label>عنوان درخواست برای صف پزشکان <input name="subject" required minLength={2} maxLength={100} /></label>
        <label>شرح خصوصی <textarea name="description" rows={5} placeholder={local?"شرح مشکل گربه و شرایط دسترسی به آن":"سن گربه، نشانه‌ها، زمان شروع و سابقهٔ درمان"} required minLength={2} maxLength={2000} /></label>
        <label>عکس خصوصی (حداکثر ۴) <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
        <Button type="submit" disabled={state.busy||!data}>{local?"ثبت درخواست ویزیت حضوری":"ثبت درخواست ویزیت آنلاین"}</Button>
      </form>
    {data && <>
      <section className={visits.history} aria-labelledby="my-veterinary">
        <h2 id="my-veterinary">سابقهٔ درخواست‌های {local?"حضوری":"آنلاین"}</h2>
        {!history.length ? <p>هنوز درخواستی ثبت نشده است.</p> : <ul>{history.map(row=><li key={row.id}>
          <button disabled={state.busy} aria-expanded={selected===row.id}
            onClick={()=>dispatch({type:"choose",id:selected===row.id?null:row.id})}>
            <span><strong>{row.subject}</strong>
              <small>{row.role==="veterinarian"?"پزشک منتخب · ":""}{visitLabel(row)} · <time dateTime={row.createdAt}>{dateFormat.format(new Date(row.createdAt))}</time></small>
            </span>
            <b data-status={row.status}>{progress[row.status]}</b>
          </button>
        </li>)}</ul>}
      </section>
      {detail && <section aria-labelledby="veterinary-detail" className={styles.card}>
        <h2 id="veterinary-detail">{detail.subject}</h2>
        <strong>{visitLabel(detail)}</strong>
        {detail.place && <div className={visits.summary}>
          <p>{detail.area} · {detail.window}</p>
          {detail.meetingPoint && <p>محل قرار • {detail.meetingPoint}</p>}
          {detail.acceptedVeterinarianId && <p>پیشنهاد پذیرفته‌شده • {detail.acceptedMessage}</p>}
        </div>}
        <p>{detail.description}</p>
        {detail.attachmentUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">عکس خصوصی {index + 1}</a>)}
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
        </> : detail.role === "veterinarian" ? <form className={styles.form} onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void mutate(() => api(`${endpoint}/${detail.id}/result`, write("POST", {
            note: value(fields, "note"), version: detail.version,
          })), "نتیجه ثبت شد.");
        }}>
          <label>نتیجهٔ خصوصی <textarea name="note" required minLength={2} maxLength={4000} /></label>
          <Button type="submit" disabled={state.busy}>ثبت نتیجه</Button>
        </form> : detail.acceptedVeterinarianId && <p>در انتظار نتیجهٔ دامپزشک</p>}
      </section>}
      {canOffer && <section aria-labelledby="veterinary-queue">
        <h2 id="veterinary-queue">صف درخواست‌های باز</h2>
        {!queue.length ? <p>درخواست بازی وجود ندارد.</p> : <ul className={styles.fundingList}>{queue.map((row) => <li key={row.id}>
          <form className={styles.form} onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void mutate(async () => {
              await api(`${endpoint}/${row.id}/offers`, write("POST", { message: value(fields, "message"), volunteer: row.place ? true : undefined }));
              return {};
            }, "پیشنهاد ثبت شد.");
          }}>
            <h3>{row.subject}</h3>
            <strong>{visitLabel(row)}</strong>
            {row.place && <p>{row.area} · {row.window}</p>}
            <label>{row.place?"پیشنهاد و زمان دقیق حضور":"متن پیشنهاد"} <textarea name="message" required minLength={2} maxLength={600} /></label>
            <Button type="submit" disabled={state.busy}>{row.place?"برای ویزیت حضوری داوطلب می‌شوم":"ارسال پیشنهاد"}</Button>
          </form>
        </li>)}</ul>}
      </section>}
    </>}
  </>;
}
