"use client";

import {useEffect,useSyncExternalStore} from "react";
import {DetailsSurface} from "@/components/motion/details-surface";

const key="catbuzz.display";
const change="catbuzz-display";
const defaults="device:advanced";
function read(){
  try{return localStorage.getItem(key)||defaults;}catch{return defaults;}
}
function subscribe(update:()=>void){
  window.addEventListener("storage",update);
  window.addEventListener(change,update);
  return ()=>{window.removeEventListener("storage",update);window.removeEventListener(change,update);};
}
function usePreferences(){
  return useSyncExternalStore(subscribe,read,()=>defaults).split(":");
}
export function useSimple(){return usePreferences()[1]==="simple";}
export function DisplaySync(){
  const [theme,detail]=usePreferences();
  useEffect(()=>{
    const device=matchMedia("(prefers-color-scheme: dark)");
    const root=document.documentElement;
    function sync(){
      root.dataset.theme=theme==="device"?(device.matches?"dark":"light"):theme;
      root.dataset.detail=detail;
    }
    sync();
    device.addEventListener("change",sync);
    return ()=>device.removeEventListener("change",sync);
  },[theme,detail]);
  return null;
}
export function DisplaySettings({open,close}:{open:boolean;close:()=>void}){
  const [theme,detail]=usePreferences();
  function save(next:string){
    try{localStorage.setItem(key,next);window.dispatchEvent(new Event(change));}
    catch{window.alert("ذخیرهٔ تنظیمات در این مرورگر ممکن نیست.");}
  }
  return <DetailsSurface centered title="تنظیمات برنامه" open={open} onOpenChange={v=>{if(!v)close();}}>
    <div className="display-settings">
      <fieldset><legend>تم برنامه</legend>
        {Object.entries({light:"روشن",dark:"تیره",device:"پیش‌فرض دستگاه"}).map(([id,title])=>
          <button type="button" key={id} aria-pressed={id===theme} onClick={()=>save(id+":"+detail)}>{title}</button>)}
      </fieldset>
      <fieldset><legend>نمایش جزئیات</legend>
        {Object.entries({simple:"ساده",advanced:"پیشرفته"}).map(([id,title])=>
          <button type="button" key={id} aria-pressed={id===detail} onClick={()=>save(theme+":"+id)}>{title}</button>)}
      </fieldset>
      <small>در حالت ساده، نقشه سبک‌تر است و انیمیشن‌ها و پخش خودکار اسلایدها متوقف می‌شوند.</small>
    </div>
  </DetailsSurface>;
}
