"use client";
import {useEffect,useRef,useState} from "react";
import {areas,type Provider} from "@/shared/contracts/visit-care";
import {api} from "../caregivers/data";
import s from "./visits.module.css";

export function Booking({local}:{local:boolean}){
  const [area,setArea]=useState("");
  const [options,setOptions]=useState<Provider[]|null>();
  const [preferred,setPreferred]=useState("");
  const [photo,setPhoto]=useState(false);
  const [count,setCount]=useState(0);
  const [photoKey,resetPhotos]=useState(0);
  function countPhotos(){setCount((gallery.current?.files?.length??0)+(camera.current?.files?.length??0));}
  const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    if(local&&!area)return;
    const controller=new AbortController();
    void api<Provider[]>("visit-providers"+(local?"?area="+encodeURIComponent(area):""),{signal:controller.signal}).then(rows=>{
      if(!controller.signal.aborted)setOptions(rows);
    },()=>{if(!controller.signal.aborted)setOptions(null);});
    return ()=>controller.abort();
  },[local,area]);
  const nearest=options?.find(p=>p.available);
  return <>
    <fieldset className={s.drug}>
      <legend>شناسنامهٔ بیمار</legend>
      <label>نام گربه<input name="patientName" placeholder="نام یا لقب گربه" maxLength={80}/></label>
      <label>سن تقریبی<input name="age" maxLength={50}/></label>
      <label>جنسیت<select name="sex"><option>نامشخص</option><option>ماده</option><option>نر</option></select></label>
      <label>رنگ و نشانه‌ها<input name="marks" maxLength={200}/></label>
    </fieldset>
    {local&&<label>محله در تهران<select name="area" required value={area} onChange={e=>{setArea(e.target.value);setPreferred("");setOptions(undefined);}}>
      <option value="">انتخاب محله</option>{areas.map(a=><option key={a}>{a}</option>)}
    </select></label>}
    {(!local||area)&&<>
      <label>انتخاب پزشک یا کلینیک<select name="provider" value={preferred} onChange={e=>setPreferred(e.target.value)}>
        <option value="">ارسال به صف دامپزشکان تأییدشده</option>
        {options?.map(p=><option key={p.id} value={p.id}>{p.name} · {p.hours.from} تا {p.hours.to} {p.available?"· اکنون در دسترس":"· درخواست وقت"} {p.distance!==null?"· حدود "+p.distance.toLocaleString("fa-IR")+" کیلومتر":""}</option>)}
      </select></label>
      {options===undefined?<small>در حال جست‌وجو…</small>:options===null?<small role="alert">فهرست پزشکان دریافت نشد.</small>:!options.length?<small>پزشکی برای این انتخاب ساعت پذیرش ثبت نکرده است.</small>:null}
      {local&&nearest&&<div><button type="button" className={s.link} onClick={()=>setPreferred(nearest.id)}>انتخاب نزدیک‌ترین پزشک در دسترس · {nearest.name}</button>
        <p>فاصله بر اساس مرکز محله‌ها تخمین زده می‌شود. زمان قرار پس از پذیرش پیشنهاد قطعی می‌شود.</p></div>}
    </>}
    {local&&<>
      <label>نشانی دقیق<input name="meetingPoint" required minLength={5} maxLength={350} placeholder="خیابان، کوچه، پلاک یا محل قرار"/></label>
      <small>نشانی دقیق فقط در طول ویزیت به پزشک منتخب نشان داده می‌شود.</small>
      <label>زمان پیشنهادی به وقت تهران<input name="window" type="datetime-local" required onChange={e=>e.target.setCustomValidity(Date.parse(e.target.value+":00+03:30")<=Date.now()?"زمان آینده را انتخاب کنید.":"")}/></label>
    </>}
    <div className={s.photos}>
      <button type="button" className={s.link} aria-expanded={photo} onClick={()=>setPhoto(!photo)}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4q1 0 1 2v10H2V9q0-2 1-2Z"/><circle cx="12" cy="13" r="4"/></svg> ارسال عکس
      </button>
      {photo&&<><button type="button" onClick={()=>gallery.current?.click()}>انتخاب از گالری</button><button type="button" onClick={()=>camera.current?.click()}>گرفتن عکس</button></>}
      <input key={"gallery"+photoKey} name="photos" type="file" hidden ref={gallery} multiple accept="image/jpeg,image/png,image/webp" onChange={countPhotos}/>
      <input key={"camera"+photoKey} name="photos" type="file" hidden ref={camera} capture="environment" accept="image/jpeg,image/png,image/webp" onChange={countPhotos}/>
      <small>{count.toLocaleString("fa-IR")} از ۴ عکس</small>
      {!!count&&<button type="button" onClick={()=>{resetPhotos(n=>n+1);setCount(0);}}>حذف عکس‌ها</button>}
    </div>
  </>;
}
