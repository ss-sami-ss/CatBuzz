"use client";
import {useEffect,useState} from "react";
import type {PublicCaregiverSummary} from "@/shared/contracts/caregivers";
import {api} from "./data";
import {messageApi,accessDenied} from "../messages/message-data";
import {MessageRoom} from "../messages/message-room";
import board from "./adoption-board.module.css";
import {Button} from "@/components/ui/button";

export type Contact={kind:"chat"|"services";name:string;recipient?:string;profileId?:string;about?:string;area?:string;capacity?:number;term?:string;dates?:string;sample?:boolean};
type Review={id:string;rating:number;body:string|null};
export default function ContactPanel({target,viewer,chat}:{target:Contact;viewer:string;chat:()=>void}){
  const [room,setRoom]=useState("");
  const [error,setError]=useState("");
  const [turn,retry]=useState(0);
  const [services,setServices]=useState<{profile:PublicCaregiverSummary;reviews:Review[]}>();
  const {recipient,profileId,kind}=target;
  useEffect(()=>{
    const ac=new AbortController();
    const signal=ac.signal;
    async function load(){
      try{
        if(kind==="chat" && recipient && viewer!==recipient){
          const {data}=await messageApi.start(recipient);
          if(!signal.aborted)setRoom(data.id);
        }else if(kind==="services" && profileId){
          const [profile,reviews]=await Promise.all([
            api<PublicCaregiverSummary>("caregivers/"+profileId,{signal}),
            api<Review[]>("caregivers/"+profileId+"/reviews",{signal})]);
          if(!signal.aborted)setServices({profile,reviews});
        }
      }catch(e){
        if(!signal.aborted)setError(accessDenied(e)?"به این گفتگو دسترسی ندارید.":"دریافت اطلاعات انجام نشد.");
      }
    }
    void load();
    return ()=>ac.abort();
  },[recipient,profileId,kind,viewer,turn]);
  if(error)return <div role="alert">{error}<Button onClick={()=>{setError("");retry(n=>n+1);}}>تلاش دوباره</Button></div>;
  if(kind==="chat")return viewer===recipient?<p>این آگهی متعلق به شماست.</p>:room?
    <MessageRoom id={room} viewer={viewer} realtimeUrl={null}/>:<p role="status">در حال باز کردن گفتگو…</p>;
  if(profileId && !services)return <p role="status">در حال دریافت خدمات…</p>;
  const p=services?.profile;
  return <div className={board.services}>
    {target.sample && <small>نمونهٔ آزمایشی</small>}
    <strong>{target.term} · {target.area} · ظرفیت {p?.capacity??target.capacity} گربه</strong>
    {target.dates && <p>{target.dates}</p>}
    <p>{target.about}</p>
    {p && <>
      <p>{p.serviceKinds.map(k=>k==="foster"?"خانهٔ موقت گربهٔ خیابانی":"نگهداری گربهٔ خانگی").join("، ")}</p>
      <p>{p.modes.map(k=>k==="host_home"?"خانهٔ نگهدارنده":"سر زدن به خانهٔ گربه").join("، ")}</p>
      <p>هزینهٔ اعلام‌شده • {p.pricing.type==="free"?"رایگان":p.pricing.priceMinor.toLocaleString("fa-IR")+" "+p.pricing.currency+(p.pricing.unit==="per_day"?" در روز":" در هر نوبت")}</p>
      {p.home.postOpCare && <p>امکان مراقبت بعد از عمل</p>}
      <h3>نظر درخواست‌دهندگان قبلی</h3>
      {services?.reviews.length?services.reviews.map(r=><p key={r.id}>{r.rating} از ۵ · {r.body}</p>):<p>هنوز نظری منتشر نشده است.</p>}
    </>}
    {recipient && viewer!==recipient && !target.sample && <Button onClick={chat}>پیام خصوصی</Button>}
  </div>;
}
