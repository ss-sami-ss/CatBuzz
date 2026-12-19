"use client";

import {useState,type FormEvent} from "react";
import {DetailsSurface} from "@/components/motion/details-surface";
import {Button} from "@/components/ui/button";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import type {PatientInfo,Rx} from "@/shared/contracts/visit-care";
import {api,write,message,value} from "../caregivers/data";
import s from "./visits.module.css";

type RecordData={id:string;patient?:PatientInfo|null;clinic?:string|null;role:string;startedAt?:string;
  result:{note:string;veterinarianName:string|null;createdAt:string;prescription?:Rx|null}|null};
const fa=(n:number)=>n.toLocaleString("fa-IR");
export const when=(v:string)=>new Date(v).toLocaleString("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"medium",timeStyle:"short"});
export const tehranTime=(v:string)=>new Date(v+":00+03:30").toISOString();
function Paw(){
  return <span className={s.paw} aria-label="مهر بیمار"><svg width="54" height="51" viewBox="0 0 60 55" fill="currentColor" aria-hidden="true">
    <ellipse cx="10" cy="23" rx="6" ry="9" transform="rotate(-23 10 23)"/><ellipse cx="23" cy="12" rx="6" ry="9"/>
    <ellipse cx="38" cy="12" rx="6" ry="9"/><ellipse cx="50" cy="23" rx="6" ry="9" transform="rotate(23 50 23)"/>
    <path d="M30 23C21 23 8 41 14 47S26 47 30 47 40 53 46 47 39 23 30 23"/>
  </svg>مهر بیمار</span>;
}
function Medicines({rx}:{rx:Rx}){
  return <>{rx.medicines.map((m,i)=><div className={s.dose} key={i}><strong>{m.name}</strong><span>{m.amount}</span>
    <small>هر {fa(m.interval)} ساعت · {fa(m.count)} نوبت</small></div>)}
    {rx.revisit&&<p>ویزیت مجدد · {when(rx.revisit)}</p>}</>;
}
export function Identity({patient}:{patient:PatientInfo}){
  const [open,setOpen]=useState(false);
  return <><button type="button" className={s.link} onClick={()=>setOpen(true)}>شناسنامهٔ {patient.name}</button>
    <DetailsSurface centered title={"شناسنامهٔ "+patient.name} open={open} onOpenChange={setOpen}>
      <p>نام گربه · {patient.name}</p><p>جنسیت · {patient.sex}</p><p>سن · {patient.age||"نامشخص"}</p>
      <p>نشانه‌ها · {patient.marks||"ثبت نشده"}</p>
    </DetailsSurface></>;
}
function exportCalendar(id:string,rx:Rx,start?:string){
  const stamp=(ms:number)=>new Date(ms).toISOString().replace(/[-:]/g,"").slice(0,15)+"Z";
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CatBuzz//Reminder//FA"];
  function event(key:string,at:number,title:string){
    lines.push("BEGIN:VEVENT","UID:"+id+"-"+key+"@catbuzz","DTSTAMP:"+stamp(Date.now()),"DTSTART:"+stamp(at),
      "DURATION:PT10M","SUMMARY:"+title,"BEGIN:VALARM","ACTION:DISPLAY","TRIGGER:PT0S","DESCRIPTION:"+title,"END:VALARM","END:VEVENT");
  }
  if(start)rx.medicines.forEach((m,i)=>{
    for(let n=0;n<m.count;n++)event(i+"-"+n,Date.parse(start)+n*m.interval*3600000,"CatBuzz · نوبت دارو "+fa(i+1));
  });
  if(rx.revisit)event("followup",Date.parse(rx.revisit),"CatBuzz · ویزیت مجدد");
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([[...lines,"END:VCALENDAR",""].join("\r\n")],{type:"text/calendar;charset=utf-8"}));
  link.download="catbuzz.ics";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}
export function PrescriptionButton({id,demo}:{id:string;demo?:RecordData}){
  const [stage,setStage]=useState(0);
  const [row,setRow]=useState<RecordData>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const result=row?.result,rx=result?.prescription;
  async function show(){
    setStage(1);setError("");setRow(undefined);
    try{setRow(demo??await api<RecordData>("veterinary-requests/"+id));}catch(e){setError(message(e));}
  }
  async function schedule(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const fields=new FormData(e.currentTarget);
    const start=tehranTime(value(fields,"day")+"T"+value(fields,"start"));
    setBusy(true);setError("");
    try{
      const saved=demo?{start}:await api<{start:string}>("visit-reminders",write("POST",{requestId:id,start}));
      setRow(old=>old&&{...old,startedAt:saved.start});setStage(1);
      if(!demo)window.dispatchEvent(new Event("visit-calendar"));
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }
  return <><button type="button" className={s.link} onClick={show}>نسخه</button>
    <DetailsSurface centered title={stage===2?"افزودن به تقویم":"نسخهٔ "+(row?.patient?.name||"دامپزشکی")} open={stage!==0} onOpenChange={v=>{if(!v)setStage(0);}}>
      {demo&&<strong>نمونهٔ آزمایشی · بدون ثبت در تقویم و بدون کاربرد درمانی</strong>}
      {error&&<p role="alert">{error}</p>}
      {!row&&!error&&<p role="status">در حال دریافت نسخه…</p>}
      {rx&&result&&row&&<div className={s.paper}>
        {stage===1?<><Paw/><strong>{[rx.signedClinic??row.clinic,result.veterinarianName||"دامپزشک منتخب"].filter(Boolean).join(" · ")}</strong>
          <small>{when(result.createdAt)}</small><p>{result.note}</p>
          <Medicines rx={rx}/>
          {rx.revisit&&!demo&&<small>ویزیت مجدد در تقویم ثبت شده است.</small>}
          {!demo&&row.role==="requester"&&(row.startedAt||rx.revisit)&&
            <Button variant="secondary" onClick={()=>exportCalendar(id,rx,row.startedAt)}>دریافت نوبت‌های ثبت‌شده برای تقویم گوشی</Button>}
          {row.role==="requester"&&rx.medicines.length>0&&(row.startedAt?<p role="status">{demo?"پیش‌نمایش شروع":"ثبت در تقویم از"} {when(row.startedAt)}</p>:
            <Button onClick={()=>setStage(2)}>افزودن زمان‌بندی دارو به تقویم</Button>)}
        </>:<form onSubmit={schedule}>
          <Medicines rx={rx}/>
          <label>تاریخ شروع<input type="date" required name="day" defaultValue={new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Tehran"})}/></label>
          <label>ساعت اولین نوبت به وقت تهران<input name="start" type="time" required/></label>
          <Button disabled={busy} type="submit">{demo?"پیش‌نمایش":"ثبت در تقویم"}</Button>
        </form>}
      </div>}
    </DetailsSurface></>;
}
type Draft={note:string;prescription?:Rx};
export function Composer({name,clinic,save,busy}:{name:string;clinic?:string|null;save:(v:Draft)=>void;busy:boolean}){
  const [keys,setKeys]=useState<number[]>([]);
  const [draft,setDraft]=useState<Draft>();
  const [stamped,setStamped]=useState(false);
  function review(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const fields=new FormData(e.currentTarget);
    const medicines=keys.map(i=>({name:value(fields,"drug"+i),amount:value(fields,"amount"+i),interval:Number(fields.get("gap"+i)),count:Number(fields.get("count"+i))}));
    const date=value(fields,"revisit");
    setStamped(false);
    setDraft({note:value(fields,"note"),prescription:medicines.length||date?{medicines,revisit:date?tehranTime(date):null}:undefined});
  }
  return <form className={s.paper} onSubmit={review}>
    <strong>نسخهٔ {name} {clinic&&" · "+clinic}</strong>
    <label>نتیجهٔ خصوصی<textarea name="note" required minLength={2} maxLength={4000}/></label>
    {keys.map((k,i)=><fieldset className={s.drug} key={k}><legend>داروی {fa(i+1)}</legend>
      <label>نام دارو<input required name={"drug"+k} maxLength={100}/></label>
      <label>مقدار و روش مصرف<input required name={"amount"+k} maxLength={120}/></label>
      <label>فاصله به ساعت<input required type="number" name={"gap"+k} min="1" max="720"/></label>
      <label>تعداد نوبت<input required type="number" name={"count"+k} min="1" max="180"/></label>
      <button type="button" className={s.link} onClick={()=>setKeys(keys.filter(v=>v!==k))}>حذف دارو</button>
    </fieldset>)}
    <Button type="button" variant="secondary" disabled={keys.length>=12} onClick={()=>setKeys([...keys,(keys.at(-1)??0)+1])}>+ افزودن دارو</Button>
    <label>ویزیت مجدد به وقت تهران (اختیاری)<input name="revisit" type="datetime-local"/></label>
    <Button type="submit" disabled={busy}>بازبینی نسخه</Button>
    <DetailsSurface centered title={"بازبینی · "+name} open={!!draft} onOpenChange={v=>{if(!v)setDraft(undefined);}}>
      {draft&&<div className={s.paper}><strong>{clinic}</strong><p>{draft.note}</p>
        {draft.prescription&&<Medicines rx={draft.prescription}/>}
        {stamped?<><Paw/><Button type="button" disabled={busy} onClick={()=>{setDraft(undefined);save(draft);}}>ارسال نسخه و نتیجه</Button></>:
          <Button type="button" onClick={()=>setStamped(true)}>زدن مهر بیمار</Button>}
      </div>}
    </DetailsSurface>
  </form>;
}
export function Examples({local}:{local:boolean}){
  const createdAt = "2026-12-12T12:00:00Z";
  return <details className={s.examples}><summary>سوابق آزمایشی · ۳ درخواست</summary>
    <RecordsTable label="سوابق آزمایشی ویزیت" columns={["بیمار", "نوع ویزیت", "تاریخ ثبت", "ساعت تهران", "وضعیت", "نسخه"]}
      rows={["پشمک","فندق","نارنج"].map((name,i)=>{
      const patient={name,age:["دو سال","هفت ماه","سه سال"][i]!,sex:"نامشخص" as const,marks:"مشخصات نمونه"};
      return {id:name,cells:[
        <><strong>{name}</strong><Identity patient={patient}/></>, local?"حضوری":"آنلاین",
        <time dateTime={createdAt}>{recordDate.format(new Date(createdAt))}</time>,
        <time dateTime={createdAt}>{recordTime.format(new Date(createdAt))}</time>,
        i===2?"در حال انجام":"تمام شده",
        i===2?"ثبت نشده":<PrescriptionButton id={name} demo={{id:name,patient,role:"requester",clinic:"کلینیک نمونه",
          result:{createdAt,veterinarianName:"دامپزشک نمونه",note:"نسخهٔ نمایشی برای آزمایش زمان‌بندی",
          prescription:{medicines:[{name:"داروی فرضی "+(i?"ب":"الف"),amount:"مقدار نمایشی",interval:8+i*4,count:3+i}],revisit:i?"2026-12-23T10:00:00Z":null}}}}/>,
      ]};
    })}/>
  </details>;
}
