"use client";

import { useEffect, useReducer, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { uploadPhoto, validatePhotos } from "../cats/new/cat-data";
import { api, message, value, write } from "../caregivers/data";
import { dateFormat } from "../cats/labels";
import styles from "../cats/cats.module.css";

type Summary = { id: string; subject: string };
type Detail = Summary & {
  description: string; version: number; catId: string | null; acceptedVeterinarianId: string | null;
  role: "requester" | "veterinarian"; attachmentUrls: string[];
  offers: { id: string; message: string; veterinarianName: string | null }[];
  result: { note: string; veterinarianName: string | null; createdAt: string; credentialVerifiedAtSubmission: boolean } | null;
};
type Data = { mine: Summary[]; queue: Summary[]; detail: Detail | null };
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

export function VeterinaryView({ canOffer }: { canOffer: boolean }) {
  const [state, dispatch] = useReducer(reduce, { selected: null, data: null, revision: 0, busy: false, error: "", notice: "" });
  const { selected, revision } = state;
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<Summary[]>("me/veterinary-requests", options),
      canOffer ? api<Summary[]>(endpoint, options) : Promise.resolve([]),
      selected ? api<Detail>(`${endpoint}/${selected}`, options) : Promise.resolve(null),
    ]).then(([mine, queue, detail]) => {
      if (!controller.signal.aborted) dispatch({ type: "loaded", data: { mine, queue, detail } });
    }, (error: unknown) => {
      if (!controller.signal.aborted) dispatch({ type: "failed", error: message(error) });
    });
    return () => controller.abort();
  }, [canOffer, selected, revision]);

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
    const fields = new FormData(event.currentTarget);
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
      return api<{ id: string }>(endpoint, write("POST", {
        subject: value(fields, "subject"), description: value(fields, "description"), mediaIds,
      }));
    }, "درخواست ثبت شد.");
  }
  const { data } = state;
  const detail = data?.detail;
  return <>
    {state.notice && <p role="status">{state.notice}</p>}
    {state.error && <p role="alert">{state.error}</p>}
    {!data && !state.error && <p role="status">در حال دریافت درخواست‌ها…</p>}
    {state.error && !data && <Button variant="secondary" onClick={() => dispatch({ type: "refresh", notice: "" })}>تلاش دوباره</Button>}
    {state.error && !data && selected && <Button variant="secondary" onClick={() => dispatch({ type: "choose", id: null })}>بازگشت به فهرست</Button>}
    {data && <>
      <form className={styles.form} aria-label="ثبت درخواست دامپزشکی" onSubmit={create}>
        <label>عنوان درخواست برای صف پزشکان <input name="subject" required minLength={2} maxLength={100} /></label>
        <label>شرح خصوصی <textarea name="description" required minLength={2} maxLength={2000} /></label>
        <label>عکس خصوصی (حداکثر ۴) <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label>
        <Button type="submit" disabled={state.busy}>ثبت درخواست</Button>
      </form>
      <section aria-labelledby="my-veterinary">
        <h2 id="my-veterinary">درخواست‌های من</h2>
        {!data.mine.length ? <p>درخواستی ثبت نشده است.</p> : <ul>{data.mine.map((row) => <li key={row.id}>
          <Button variant="secondary" disabled={state.busy} onClick={() => dispatch({ type: "choose", id: row.id })}>{row.subject}</Button>
        </li>)}</ul>}
      </section>
      {canOffer && <section aria-labelledby="veterinary-queue">
        <h2 id="veterinary-queue">صف درخواست‌های باز</h2>
        {!data.queue.length ? <p>درخواست بازی وجود ندارد.</p> : <ul className={styles.fundingList}>{data.queue.map((row) => <li key={row.id}>
          <form className={styles.form} onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void mutate(async () => {
              await api(`${endpoint}/${row.id}/offers`, write("POST", { message: value(fields, "message") }));
              return {};
            }, "پیشنهاد ثبت شد.");
          }}>
            <h3>{row.subject}</h3>
            <label>متن پیشنهاد <textarea name="message" required minLength={2} maxLength={600} /></label>
            <Button type="submit" disabled={state.busy}>ارسال پیشنهاد</Button>
          </form>
        </li>)}</ul>}
      </section>}
      {detail && <section aria-labelledby="veterinary-detail" className={styles.card}>
        <h2 id="veterinary-detail">{detail.subject}</h2>
        <p>{detail.description}</p>
        {detail.attachmentUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer">عکس خصوصی {index + 1}</a>)}
        {detail.role === "requester" && !detail.acceptedVeterinarianId && <>
          <h3>پیشنهادهای پزشکان</h3>
          {!detail.offers.length ? <p>هنوز پیشنهادی ثبت نشده است.</p> : <ul className={styles.fundingList}>{detail.offers.map((offer) => <li key={offer.id}>
            <h4>{offer.veterinarianName ?? "دامپزشک"}</h4>
            <p>{offer.message}</p>
            <Button disabled={state.busy} onClick={() => void mutate(() => api(
              `${endpoint}/${detail.id}/accept`, write("POST", { offerId: offer.id, version: detail.version }),
            ), "پیشنهاد پزشک پذیرفته شد.")}>پذیرش پیشنهاد</Button>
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
    </>}
  </>;
}
