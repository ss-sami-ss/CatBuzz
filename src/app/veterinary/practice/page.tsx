import {activeId,availableSpaces} from "@/server/account/workspaces";
import {getDb} from "@/server/db/client";
import {clinicLog,practiceHistory} from "@/server/care/visit-care";
import {HoursForm,Patients} from "./practice";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import { visitLabel } from "../visit-labels";
import styles from "../../cats/cats.module.css";

export default async function Practice(){
  const id=await activeId();
  const roles=id?await availableSpaces(id):[];
  if(!id||(!roles.includes("clinic")&&!roles.includes("veterinarian")))return <main className={styles.page}><h1>تنظیمات پذیرش</h1><p>ورود دامپزشک یا مدیر کلینیک تأییدشده لازم است.</p></main>;
  const rows=roles.includes("veterinarian")?await practiceHistory(getDb(),id).catch(()=>null):[];
  const log=roles.includes("clinic")?await clinicLog(getDb(),id).catch(()=>null):[];
  const clients=new Map<string,NonNullable<typeof log>>();
  for(const row of log??[]){
    if(!clients.has(row.clientId))clients.set(row.clientId,[]);
    clients.get(row.clientId)!.push(row);
  }
  return <main className={styles.page}>
    <h1>تنظیمات پذیرش و بیماران</h1>
    <HoursForm/>
    {roles.includes("veterinarian")&&(rows?<Patients rows={rows.map(r=>({...r,createdAt:r.createdAt.toISOString()}))}/>:<p role="alert">سوابق در دسترس نیست.</p>)}
    {roles.includes("clinic")&&<section>
      <h2>پذیرش‌های کلینیک · {clients.size.toLocaleString("fa-IR")} کاربر</h2>
      {!log?<p role="alert">سوابق کلینیک در دسترس نیست.</p>:!log.length?<p>پذیرشی ثبت نشده است.</p>:null}
      {Array.from(clients,([key,list])=><details key={key}>
        <summary>{list[0]?.client||"کاربر "+key.slice(0,6)} · {list.length.toLocaleString("fa-IR")} درخواست</summary>
        <RecordsTable label="پذیرش‌های کلینیک" columns={["کلینیک و نوع ویزیت","تاریخ ثبت","ساعت تهران","وضعیت","نسخه"]}
          rows={list.map(r=>({id:r.id,cells:[
            <><strong>{r.clinic}</strong><small>{visitLabel(r)}</small></>,
            <time dateTime={r.createdAt.toISOString()}>{recordDate.format(r.createdAt)}</time>,
            <time dateTime={r.createdAt.toISOString()}>{recordTime.format(r.createdAt)}</time>,
            r.complete?"تمام شده":!r.accepted?"در انتظار تأیید":r.place?"رزرو شده":"در حال انجام",
            r.hasRx?"صادر شده":"ثبت نشده",
          ]}))}/>
      </details>)}
    </section>}
    {!roles.includes("veterinarian")&&<p>نسخه و پروندهٔ درمانی فقط در پنل دامپزشک منتخب قابل مشاهده است.</p>}
  </main>;
}
