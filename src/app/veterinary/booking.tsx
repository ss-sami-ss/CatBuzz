"use client";
import {useEffect,useState} from "react";
import {areas,type Provider} from "@/shared/contracts/visit-care";
import type { Pet } from "@/shared/contracts/pets";
import {api} from "../caregivers/data";
import s from "./visits.module.css";

export function Booking({local, homeVisit, pets}:{local:boolean; homeVisit:boolean; pets:Pet[]}){
  const [area,setArea]=useState("");
  const [options,setOptions]=useState<Provider[]|null>();
  const [preferred,setPreferred]=useState("");
  const [patient,setPatient]=useState<Pet>();
  const [patientName, setPatientName] = useState("");
  const [showPets, setShowPets] = useState(false);
  useEffect(()=>{
    if(local&&!area)return;
    const controller=new AbortController();
    void api<Provider[]>("visit-providers"+(local?"?area="+encodeURIComponent(area):"?kind="+(homeVisit?"owned":"street")),{signal:controller.signal}).then(rows=>{
      if(!controller.signal.aborted)setOptions(rows);
    },()=>{if(!controller.signal.aborted)setOptions(null);});
    return ()=>controller.abort();
  },[local,area,homeVisit]);
  const nearest=options?.find(p=>p.available);
  return <>
    {local || homeVisit ? <fieldset className={s.drug}>
      <legend>شناسنامهٔ بیمار</legend>
      {homeVisit ? <>
        <label>نام گربه<input name="patientName" placeholder="نام بیمار را بنویسید یا از شناسنامه‌ها انتخاب کنید"
          value={patientName} maxLength={80} required onFocus={() => setShowPets(true)}
          onChange={event => { setPatientName(event.target.value); setPatient(undefined); setShowPets(true); }}
          onKeyDown={event => { if (event.key === "Escape") setShowPets(false); }}/></label>
        {patient && <input type="hidden" name="catId" value={patient.id}/>}
        {showPets && !patient && pets.length > 0 && <div className={s.line} role="group" aria-label="شناسنامه‌های گربهٔ خانگی">
          {pets.filter(pet => pet.name.includes(patientName.trim())).map(pet =>
            <button type="button" className={s.link} key={pet.id} onClick={() => {
              setPatient(pet);
              setPatientName(pet.name);
              setShowPets(false);
            }}>{pet.name}</button>)}
        </div>}
      </> : <label>نام گربه<input name="patientName" placeholder="نام یا لقب گربه" maxLength={80}/></label>}
      {(!homeVisit || !patient) && <>
        <label>سن تقریبی<input name="age" maxLength={50}/></label>
        <label>جنسیت<select name="sex"><option>نامشخص</option><option>ماده</option><option>نر</option></select></label>
        <label>رنگ و نشانه‌ها<input name="marks" maxLength={200}/></label>
      </>}
    </fieldset> : <label>نام یا لقب گربه <input name="patientName" maxLength={80} /></label>}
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
  </>;
}
