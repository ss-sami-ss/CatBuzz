"use client";

import { useRef, useState } from "react";
import {
  VisitMediaMime, visitAttachmentLimit, visitMediaTypes, visitVideoLimit,
} from "@/shared/contracts/visit-attachments";
import { send } from "../cats/new/cat-data";
import styles from "./visits.module.css";

function mediaMime(file: File) {
  const declared = VisitMediaMime.safeParse(file.type);
  if (declared.success) return declared.data;
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  return VisitMediaMime.options.find(mime => visitMediaTypes[mime].extension === extension);
}

export function prepareVisitFiles(fields: FormData) {
  const files = fields.getAll("photos").filter((entry): entry is File => entry instanceof File && entry.size > 0);
  if (files.length > visitAttachmentLimit) throw new Error("حداکثر ۴ پیوست انتخاب کنید.");
  const prepared = files.map(file => {
    const mime = mediaMime(file);
    if (!mime || file.size > visitMediaTypes[mime].max) {
      throw new Error("فرمت یا حجم فایل معتبر نیست. سقف عکس ۸، PDF ۱۲ و ویدیو ۲۵ مگابایت است.");
    }
    return { file, mime };
  });
  if (prepared.filter(({ mime }) => visitMediaTypes[mime].kind === "video").length > visitVideoLimit) {
    throw new Error("در هر ویزیت یک ویدیو می‌توانید بفرستید.");
  }
  return prepared;
}

export async function uploadVisitFile({ file, mime }: ReturnType<typeof prepareVisitFiles>[number]) {
  const result = await send<{ id: string }>("/api/v1/veterinary-attachments", {
    method: "POST",
    headers: { "Content-Type": mime, "X-Upload-Size": String(file.size) },
    body: file,
  });
  return result.id;
}

const photos = "image/jpeg,image/png,image/webp";
const videos = "video/mp4,video/quicktime,video/webm,video/3gpp,video/x-m4v,.mp4,.mov,.webm,.3gp,.m4v";

export function VisitFiles({ disabled }: { disabled: boolean }) {
  const [photo, setPhoto] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const documents = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLInputElement>(null);
  const sources = [gallery, camera, documents, video];

  function updateFiles() {
    setFiles(sources.flatMap(source => Array.from(source.current?.files ?? [])));
  }

  return <fieldset className={styles.drug} disabled={disabled}>
    <legend>پیوست‌های خصوصی</legend>
    <div className={styles.photos}>
      <button type="button" aria-expanded={photo} onClick={() => setPhoto(!photo)}>ارسال عکس</button>
      <button type="button" onClick={() => documents.current?.click()}>ارسال مدارک آزمایش</button>
      <button type="button" onClick={() => video.current?.click()}>ارسال ویدیو</button>
      {photo && <>
        <button type="button" onClick={() => gallery.current?.click()}>انتخاب از گالری</button>
        <button type="button" onClick={() => camera.current?.click()}>گرفتن عکس</button>
      </>}
    </div>
    <input name="photos" type="file" hidden ref={gallery} multiple accept={photos} onChange={updateFiles}/>
    <input name="photos" type="file" hidden ref={camera} capture="environment" accept={photos} onChange={updateFiles}/>
    <input name="photos" type="file" hidden ref={documents} multiple accept={`application/pdf,.pdf,${photos}`} onChange={updateFiles}/>
    <input name="photos" type="file" hidden ref={video} accept={videos} onChange={updateFiles}/>
    {files.length > 0 && <>
      <ul className={styles.fileNames} aria-label="پیوست‌های انتخاب‌شده">{files.map((file, index) =>
        <li key={index}><bdi>{file.name}</bdi></li>)}</ul>
      <button type="button" className={styles.link} onClick={() => {
        for (const source of sources) if (source.current) source.current.value = "";
        updateFiles();
      }}>حذف پیوست‌های انتخاب‌شده</button>
    </>}
    <small>حداکثر ۴ پیوست، شامل یک ویدیو تا ۲۵ مگابایت. عکس‌ها و PDF تا ۳۰ روز و ویدیو تا ۴۸ ساعت در دسترس‌اند. دامپزشک منتخب می‌تواند مهلت عکس‌ها را تا یک سال تمدید کند.</small>
  </fieldset>;
}
