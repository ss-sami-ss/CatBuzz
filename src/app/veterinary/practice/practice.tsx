"use client";
import {useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import {areas,type Schedule,type PatientInfo} from "@/shared/contracts/visit-care";
import {api,write,message,value} from "../../caregivers/data";
import {PrescriptionButton,Identity,when} from "../prescription";
import s from "../visits.module.css";

type Settings={choices:{name:string;id:string;clinic:string|null}[];current:{doctorId:string;clinicId:string|null;settings:Schedule}|null};
export function HoursForm(){
  const [data,setData]=useState<Settings>();
  const [chosen,setChosen]=useState<string[]>([]);
  const [query,setQuery]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void api<Settings>("visit-hours",{signal:controller.signal}).then(v=>{
      if(!controller.signal.aborted){setData(v);setChosen(v.current?.settings.areas??[]);}
    },e=>{if(!controller.signal.aborted)setNotice(message(e));});
    return ()=>controller.abort();
  },[]);
  if(!data)return <p role="status">{notice||"دریافت تنظیمات…"}</p>;
  if(!data.choices.length)return <p>برای فعال کردن پذیرش، عضویت یک دامپزشک دارای صلاحیت در کلینیک باید ثبت شود.</p>;
  const current=data.current;
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const person=data?.choices[Number(value(f,"choice"))];
    if(!person)return;
    const shift=(key:string)=>f.has(key)?{from:value(f,key+"From"),to:value(f,key+"To")}:null;
    const online=shift("online"),local=shift("local");
    if(local&&(!chosen.length||!value(f,"base")))return setNotice("محلهٔ مبدأ و محله‌های تحت پوشش را تعیین کنید.");
    if([online,local].some(v=>v&&(!v.from||!v.to||v.from===v.to)))return setNotice("ساعت شروع و پایان هر شیفت را مشخص کنید.");
    setBusy(true);
    try{
      const updated=await api<Settings>("visit-hours",write("PUT",{doctorId:person.id,clinicId:person.clinic,settings:{online,local,base:value(f,"base"),areas:chosen}}));
      setData(updated);setNotice("ساعت‌های پذیرش ثبت شد.");
    }catch(error){setNotice(message(error));}finally{setBusy(false);}
  }
  return <form className={s.settings} onSubmit={save}>
    <label>ارائه‌دهنده<select name="choice" defaultValue={Math.max(0,data.choices.findIndex(c=>c.id===current?.doctorId&&c.clinic===current?.clinicId))}>
      {data.choices.map((c,i)=><option value={i} key={i}>{c.name}</option>)}
    </select></label>
    <small>ساعت‌های روزانه به وقت تهران</small>
    {(["online","local"] as const).map(key=><fieldset key={key} className={s.drug}>
      <legend><input type="checkbox" name={key} defaultChecked={!!current?.settings[key]}/> {key==="local"?"ویزیت حضوری":"ویزیت آنلاین"}</legend>
      <label>از ساعت<input type="time" name={key+"From"} defaultValue={current?.settings[key]?.from}/></label>
      <label>تا ساعت<input type="time" name={key+"To"} defaultValue={current?.settings[key]?.to}/></label>
    </fieldset>)}
    <label>محلهٔ مبدأ<select name="base" defaultValue={current?.settings.base}><option value="">انتخاب کنید</option>{areas.map(a=><option key={a}>{a}</option>)}</select></label>
    <label>محله‌های تحت پوشش<input type="search" placeholder="برای افزودن محله جست‌وجو کنید" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className={s.line}>{chosen.map(a=><button type="button" key={a} onClick={()=>setChosen(chosen.filter(x=>x!==a))}>{a} ×</button>)}</div>
    {!!query&&<div className={s.line}>{areas.filter(a=>a.includes(query)&&!chosen.includes(a)).slice(0,12).map(a=>
      <button type="button" key={a} onClick={()=>{setChosen([...chosen,a]);setQuery("");}}>+ {a}</button>)}</div>}
    <button disabled={busy}>ذخیرهٔ تنظیمات پذیرش</button><p role="status">{notice}</p>
  </form>;
}

type Visit={id:string;createdAt:string;clientId:string;client:string|null;patient:PatientInfo|null;clinic:string|null;subject:string;hasRx:boolean;status:string;place:string|null};
export function Patients({rows}:{rows:Visit[]}){
  const groups=new Map<string,Visit[]>();
  for(const row of rows){
    if(!groups.has(row.clientId))groups.set(row.clientId,[]);
    groups.get(row.clientId)!.push(row);
  }
  return <section><h2>بیماران · {groups.size.toLocaleString("fa-IR")} کاربر · {rows.length.toLocaleString("fa-IR")} ویزیت</h2>
    {Array.from(groups,([id,visits])=><details key={id} className={s.examples}>
      <summary>{visits[0]?.client||"کاربر "+id.slice(0,6)} · {visits.length.toLocaleString("fa-IR")} ویزیت</summary>
      {visits.map(row=><article key={row.id} className={s.dose}>
        <div className={s.line}><b>{row.place?"حضوری":"آنلاین"}</b>{row.clinic} · {when(row.createdAt)} · {row.status==="completed"?"انجام شده":"در حال انجام"}</div>
        <strong>{row.subject}</strong>
        <div className={s.line}>
          {row.patient&&<Identity patient={row.patient}/>}
          {row.hasRx&&<PrescriptionButton id={row.id}/>}
          <Link className={s.link} href={"/veterinary/"+(row.place?"in-person":"online")+"?request="+row.id}>مشاهدهٔ ویزیت</Link>
        </div>
      </article>)}
    </details>)}
    {!rows.length&&<p>هنوز ویزیتی پذیرفته نشده است.</p>}
  </section>;
}
