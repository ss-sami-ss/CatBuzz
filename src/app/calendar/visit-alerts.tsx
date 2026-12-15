"use client";

import {useEffect,useState} from "react";
import type {Reminder} from "@/shared/contracts/visit-care";
import {api,write} from "../caregivers/data";
import {when} from "../veterinary/prescription";
import {Button} from "@/components/ui/button";
import s from "./calendar.module.css";

let audio:AudioContext|undefined;
function resumeSound(){audio??=new AudioContext();return audio.resume();}
function meow(){
  if(!audio||audio.state!=="running")return;
  const voice=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
  voice.type="triangle";
  voice.frequency.setValueAtTime(450,t);
  voice.frequency.exponentialRampToValueAtTime(820,t+.13);
  voice.frequency.exponentialRampToValueAtTime(390,t+.57);
  gain.gain.setValueAtTime(.0001,t);
  gain.gain.exponentialRampToValueAtTime(.11,t+.09);
  gain.gain.exponentialRampToValueAtTime(.0001,t+.6);
  voice.connect(gain).connect(audio.destination);voice.start(t);voice.stop(t+.62);
}
async function notify(){
  if(typeof Notification==="undefined"||Notification.permission!=="granted")return;
  const options={body:"زمان دارو یا ویزیت مجدد رسیده است.",tag:"catbuzz-visit",icon:"/cat-pin.svg"};
  try{
    if("serviceWorker" in navigator){
      const registration=await navigator.serviceWorker.getRegistration("/visit-notifications/");
      if(registration){await registration.showNotification("CatBuzz",options);return;}
    }
    new Notification("CatBuzz",options).onclick=()=>window.focus();
  }catch{/* The in-app counter stays available. */}
}
const eventName="visit-calendar";
export function AlertCount({user}:{user:string}){
  const [count,setCount]=useState(0);
  useEffect(()=>{
    let active=true,seq=0;
    let timer:number;
    const preference="catbuzz-alerts-"+user;
    function unlock(){
      if(localStorage.getItem(preference)==="on"&&typeof AudioContext!=="undefined"){
        void resumeSound().catch(()=>{});
      }
    }
    async function update(){
      const ticket=++seq;
      try{
        const rows=await api<Reminder[]>("visit-reminders");
        if(!active||ticket!==seq)return;
        const now=Date.now(),due=rows.filter(r=>Date.parse(r.dueAt)<=now);
        setCount(due.length);
        const newest=due.at(-1);
        if(newest&&localStorage.getItem(preference)==="on"&&localStorage.getItem(preference+"-last")!==newest.id){
          localStorage.setItem(preference+"-last",newest.id);meow();void notify();
        }
        const next=rows[due.length];
        window.clearTimeout(timer);
        if(next)timer=window.setTimeout(update,Math.max(100,Date.parse(next.dueAt)-now));
      }catch{/* Retry on next refresh. */}
    }
    void update();
    const interval=setInterval(update,30000);
    window.addEventListener(eventName,update);
    window.addEventListener("focus",update);
    window.addEventListener("pointerdown",unlock);
    return ()=>{active=false;clearInterval(interval);window.clearTimeout(timer);window.removeEventListener(eventName,update);window.removeEventListener("focus",update);window.removeEventListener("pointerdown",unlock);};
  },[user]);
  return count?<span aria-live="polite" className={s.badge}>{count.toLocaleString("fa-IR")}</span>:null;
}

export function VisitEvents({start,end,user}:{start:string;end:string;user:string}){
  const [now,setNow]=useState(0);
  const [rows,setRows]=useState<Reminder[]>([]);
  const [error,setError]=useState("");
  const [note,setNote]=useState("");
  const [rev,refresh]=useState(0);
  useEffect(()=>{
    if(!start||!end)return;
    const abort=new AbortController();
    void api<Reminder[]>("visit-reminders?"+new URLSearchParams({from:start,to:end}),{signal:abort.signal}).then(data=>{
      if(!abort.signal.aborted){setNow(Date.now());setRows(data);setError("");}
    },()=>{if(!abort.signal.aborted)setError("دریافت زمان‌بندی نسخه انجام نشد.");});
    const timer=setInterval(()=>refresh(n=>n+1),30000);
    return ()=>{abort.abort();clearInterval(timer);};
  },[start,end,rev]);
  async function enable(){
    localStorage.setItem("catbuzz-alerts-"+user,"on");
    try{
      if(typeof AudioContext!=="undefined"){await resumeSound();meow();}
      if(typeof Notification!=="undefined"&&await Notification.requestPermission()==="granted"){
        if("serviceWorker" in navigator)await navigator.serviceWorker.register("/visit-notify.js",{scope:"/visit-notifications/"});
        setNote("اعلان فعال شد. برای دریافت یادآوری، برنامه را باز نگه دارید.");return;
      }
    }catch{/* Report fallback below. */}
    setNote("اعلان سیستمی در دسترس نیست. یادآوری داخل برنامه فعال است.");
  }
  return <section>
    <h3>دارو و ویزیت مجدد</h3>
    <Button variant="secondary" onClick={enable}>فعال کردن اعلان و صدای میو</Button>
    <Button variant="ghost" onClick={()=>{localStorage.removeItem("catbuzz-alerts-"+user);setNote("صدای میو و اعلان این دستگاه خاموش شد.");}}>خاموش کردن</Button>
    {note&&<p role="status">{note}</p>}
    {error?<p role="alert">{error}</p>:<ul>{rows.map(r=><li key={r.id}><div><strong>{r.title}</strong><br/>{when(r.dueAt)}</div>
      {r.acknowledgedAt?"انجام شده":Date.parse(r.dueAt)<=now?<Button onClick={async()=>{
        try{await api("visit-reminders",write("PATCH",{id:r.id}));refresh(n=>n+1);window.dispatchEvent(new Event(eventName));}
        catch{setError("ثبت انجام ممکن نشد.");}
      }}>ثبت انجام</Button>:"زمان‌بندی شده"}</li>)}</ul>}
  </section>;
}
