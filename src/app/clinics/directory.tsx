"use client";

import {useMemo,useReducer,useRef,useState} from "react";
import Image from "next/image";
import type {PublicClinic} from "@/shared/contracts/clinics";
import type {Example} from "./examples";
import {serviceName,clinicStatus,weekdays} from "./labels";
import {ClinicMap} from "./clinic-map";
import s from "./directory.module.css";

const locations:Record<string,number>={"تجریش":1,"نیاوران":1,"زعفرانیه":1,"گیشا":2,"شهرک غرب":2,"سعادت‌آباد":2,"ونک":3,"دروس":3,"پاسداران":3,"تهرانپارس غربی":4,"اکباتان":5,"یوسف‌آباد":6,"امیرآباد":6,"فاطمی":6,"نارمک":8,"پیروزی":13,"چیتگر":22};
const clean=(text:string)=>text.replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[‌ ]/g,"");
const unique=(values:string[])=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,"fa"));
function record(c:PublicClinic){
  const address=c.address??"";
  const normalized=clean(address);
  const regionText=normalized.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).match(/منطقه(\d{1,2})/);
  const area=address.match(/محله[ٔ‌ ]+([^،,؛]+)/)?.[1]?.trim() ||
    Object.keys(locations).find(key=>normalized.includes(clean(key))) || "";
  const region=Number(regionText?.[1]||locations[area]||0);
  const services=c.services.map(serviceName);
  return {name:c.name,area,region,services,photo:1+parseInt(c.id.slice(-4),16)%6,clinic:c,
    summary:services.slice(0,3).join("، ")||address||"جزئیات خدمات این مرکز هنوز ثبت نشده است.",
    about:address,hours:""};
}
type Entry=Example & {clinic?:PublicClinic};
const initial={city:"",region:"",area:"",service:"",page:0};
type Action={field:"city"|"region"|"area"|"service";value:string}|{field:"reset"}|{field:"page";value:number};
function reduce(state:typeof initial,action:Action){
  if(action.field==="reset")return initial;
  if(action.field==="page")return {...state,page:action.value};
  return {...state,page:0,...(action.field==="region"||action.field==="city"?{area:""}:{}),[action.field]:action.value};
}
function Cover({item}:{item:Entry}){
  return <span className={s.cover}>
    <Image unoptimized fill alt="تصویر نمونهٔ محیط دامپزشکی" src={"/clinic-photos/"+item.photo+".webp"}/>
    {item.clinic && <em>تصویر نمونه</em>}
    <small>{item.clinic?clinicStatus[item.clinic.status]:"نمونهٔ آزمایشی"}</small>
  </span>;
}
export function Directory({clinics,samples}:{clinics:PublicClinic[];samples:Example[]}){
  const [filters,dispatch]=useReducer(reduce,initial);
  const [active,setActive]=useState<Entry>();
  const popup=useRef<HTMLDialogElement>(null);
  const entries=useMemo<Entry[]>(()=>[...samples,...clinics.map(record)],[samples,clinics]);
  const byCity=entries.filter(e=>!filters.city || !e.clinic || e.clinic.address?.includes("تهران"));
  const byRegion=byCity.filter(e=>!filters.region||String(e.region)===filters.region);
  const filtered=byRegion.filter(e=>(!filters.area||filters.area===e.area)&&(!filters.service||e.services.includes(filters.service)));
  const visible=filtered.slice(filters.page*12,filters.page*12+12);
  const fields=[
    ["city","شهر",["تهران"]],["region","منطقه",Array.from({length:22},(_,i)=>String(i+1))],
    ["area","محله",unique(byRegion.map(e=>e.area))],["service","نوع خدمات و امکانات",unique(entries.flatMap(e=>e.services))]
  ] as const;
  return <div className={s.directory}>
    <section aria-label="فیلتر کلینیک‌ها" className={s.filters}>
      {fields.map(([field,label,options])=><label key={field}>{label}
        <select value={filters[field]} onChange={event=>dispatch({field,value:event.target.value})}>
          <option value="">همه</option>
          {options.map(option=><option value={option} key={option}>{field==="region"?"منطقهٔ "+Number(option).toLocaleString("fa-IR"):option}</option>)}
        </select>
      </label>)}
    </section>
    <div className={s.count}><span role="status">{filtered.length.toLocaleString("fa-IR")} مرکز</span>
      <button onClick={()=>dispatch({field:"reset"})}>پاک کردن فیلترها</button></div>
    {!filtered.length && <p>مرکزی با این مشخصات پیدا نشد.</p>}
    <div className={s.grid}>
      {visible.map(item=><button type="button" className={s.card} key={item.clinic?.id??item.name}
        aria-haspopup="dialog" onClick={()=>{setActive(item);popup.current?.showModal();}}>
        <Cover item={item}/>
        <strong>{item.name}</strong>
        <span className={s.area}>{item.area||item.clinic?.address||"نشانی عمومی ثبت نشده"}{item.region>0 && " · منطقهٔ "+item.region.toLocaleString("fa-IR")}</span>
        <span>{item.summary}</span>
        <span className={s.more}>مشاهدهٔ جزئیات <b aria-hidden="true">←</b></span>
      </button>)}
    </div>
    {filtered.length>12 && <div className={s.count}>
      <button disabled={!filters.page} onClick={()=>dispatch({field:"page",value:filters.page-1})}>قبلی</button>
      <button disabled={(filters.page+1)*12>=filtered.length} onClick={()=>dispatch({field:"page",value:filters.page+1})}>بعدی</button></div>}
    <ClinicMap clinics={filtered.flatMap(e=>e.clinic?.status==="verified"?[e.clinic]:[])}/>
    <dialog ref={popup} className={s.popup} aria-labelledby="clinic-heading" onClose={()=>setActive(undefined)}
      onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
      <div>
        <button className={s.close} aria-label="بستن جزئیات" onClick={()=>popup.current?.close()}>×</button>
        {active && <>
          <Cover key={active.name} item={active}/>
          <h2 id="clinic-heading">{active.name}</h2>
          {!active.clinic && <strong>تهران، منطقهٔ {active.region.toLocaleString("fa-IR")}، {active.area}</strong>}
          <p>{active.about||"نشانی عمومی ثبت نشده است."}</p>
          {active.clinic?.phone && <p>تلفن <bdi>{active.clinic.phone}</bdi></p>}
          <h3>خدمات و امکانات</h3>
          <div className={s.tags}>{active.services.length?active.services.map(t=><span key={t}>{t}</span>):"اعلام نشده است."}</div>
          <h3>ساعات کاری</h3>
          {active.clinic?.openingHours.length?active.clinic.openingHours.map(h=><div key={h.weekday+h.opens}>{weekdays[h.weekday]} <bdi>{h.opens} – {h.closes}</bdi></div>):active.hours||"اعلام نشده است."}
          {!active.clinic && <p>این مرکز و تصویر آن صرفاً برای نمایش آزمایشی هستند.</p>}
        </>}
      </div>
    </dialog>
  </div>;
}
