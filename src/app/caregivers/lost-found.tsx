"use client";

import {useEffect,useReducer,type FormEvent} from "react";
import Image from "next/image";
import Link from "next/link";
import {Button} from "@/components/ui/button";
import { RecordsTable, recordDate, recordTime } from "@/components/ui/records-table";
import type {LostNotice} from "@/shared/contracts/adoption";
import {api,Failure,message,value,write} from "./data";
import styles from "../cats/cats.module.css";
import board from "./adoption-board.module.css";

type Report={id:string;version:number;type:"lost"|"found";catId:string|null;description:string;lastSeenAt:string|null;photo:string|null;notice:LostNotice|null};
type Data={rows:Report[];cats:{id:string;name:string|null}[]};
type State={revision:number;data?:Data;editing?:Report;confirm?:string;busy:boolean;error?:string;notice?:string;denied?:boolean};
type Intent={type:"load";data:Data}|{type:"edit";row?:Report}|{type:"delete";id?:string}|{type:"busy"}|{type:"reload";notice?:string}|{type:"failed";error:string;denied?:boolean};
function reduce(s:State,i:Intent):State{
  switch(i.type){
    case "load":return {...s,data:i.data};
    case "edit":return {...s,editing:i.row,confirm:undefined,error:"",notice:""};
    case "delete":return {...s,confirm:i.id};
    case "busy":return {...s,busy:true,error:"",notice:""};
    case "reload":return {busy:false,revision:s.revision+1,notice:i.notice};
    case "failed":return {...s,busy:false,error:i.error,denied:i.denied};
  }
}
const endpoint="lost-found-reports";
function tehran(iso:string){
  return new Date(Date.parse(iso)+210*60000).toISOString().slice(0,16);
}
function readPhoto(file:File){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export function LostFound(){
  const [state,dispatch]=useReducer(reduce,{revision:0,busy:false});
  const {data,busy,editing}=state;
  const n=editing?.notice;
  function fail(error:unknown){
    dispatch({type:"failed",error:message(error),denied:error instanceof Failure && [401,403].includes(error.status)});
  }
  useEffect(()=>{
    const controller=new AbortController();
    const options={signal:controller.signal};
    void Promise.all([api<Report[]>(endpoint,options),api<Data["cats"]>("me/placement-cats",options)])
      .then(([rows,cats])=>{if(!options.signal.aborted)dispatch({type:"load",data:{rows,cats}});},
        error=>{if(!options.signal.aborted) fail(error);});
    return ()=>controller.abort();
  },[state.revision]);
  async function remove(id:string){
    dispatch({type:"busy"});
    try{
      await api(endpoint+"/"+id,{method:"DELETE"});
      dispatch({type:"reload",notice:"گزارش حذف شد."});
    }catch(error){fail(error);}
  }
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const text=(key:string)=>value(f,key).trim();
    const file=f.get("photo");
    const date=new Date(text("lastSeenAt")+"+03:30");
    if(!Number.isFinite(+date)||date>new Date())return dispatch({type:"failed",error:"زمان آخرین مشاهده نمی‌تواند در آینده باشد."});
    if(file instanceof File && file.size && (file.size>4194304 || !["image/jpeg","image/png","image/webp"].includes(file.type)))
      return dispatch({type:"failed",error:"عکس JPEG، PNG یا WebP تا ۴ مگابایت انتخاب کنید."});
    dispatch({type:"busy"});
    try{
      const photo=file instanceof File && file.size ? await readPhoto(file) : f.has("removePhoto")?null:undefined;
      await api(editing?endpoint+"/"+editing.id:endpoint,write(editing?"PUT":"POST",{
        version:editing?.version,catId:text("catId")||undefined,type:text("type"),description:text("description"),
        lastSeenAt:date.toISOString(),photo,notice:{name:text("name"),city:text("city"),district:text("district"),
          sex:text("sex"),color:text("color"),age:text("age"),marks:text("marks"),published:f.has("published")}
      }));
      dispatch({type:"reload",notice:f.has("published")?"آگهی ذخیره و منتشر شد.":"گزارش به‌صورت خصوصی ذخیره شد."});
    }catch(error){fail(error);}
  }
  if(state.denied)return <p><Link href="/account">برای مدیریت آگهی‌ها وارد حساب فعال شوید</Link></p>;
  if(!data)return state.error?<p role="alert">{state.error}<Button onClick={()=>dispatch({type:"reload"})}>تلاش دوباره</Button></p>:<p role="status">در حال دریافت گزارش‌ها…</p>;
  return <>
    {state.notice && <p role="status">{state.notice}</p>}
    <h2>گزارش‌های من</h2>
    {!data.rows.length?<p>هنوز گزارشی ثبت نکرده‌اید.</p>:<RecordsTable label="گزارش‌های گمشده و پیداشده"
      columns={["گزارش","تاریخ مشاهده","ساعت تهران","نمایش و محله","پیگیری"]} rows={data.rows.map(r=>({
      id:r.id,cells:[
        <><strong>{r.type==="lost"?"گمشده":"پیداشده"} · {r.notice?.name||"بدون نام"}</strong>
          <small>{r.description}</small>
          {r.photo && <details><summary>عکس گزارش</summary>
            <Image unoptimized width={160} height={110} style={{ maxWidth: "100%", height: "auto" }}
              src={"data:image/jpeg;base64,"+r.photo} alt="عکس گربه"/>
          </details>}</>,
        r.lastSeenAt && <time dateTime={r.lastSeenAt}>{recordDate.format(new Date(r.lastSeenAt))}</time>,
        r.lastSeenAt && <time dateTime={r.lastSeenAt}>{recordTime.format(new Date(r.lastSeenAt))}</time>,
        <><strong>{r.notice?.published?"عمومی":"خصوصی"}</strong><small>{r.notice?.district}</small></>,
        <>
        {state.confirm===r.id?<><p>این گزارش حذف شود؟</p>
          <Button disabled={busy} onClick={()=>remove(r.id)}>تأیید حذف</Button>
          <Button disabled={busy} variant="secondary" onClick={()=>dispatch({type:"delete"})}>انصراف</Button></>:<>
          <Button disabled={busy} onClick={()=>{dispatch({type:"edit",row:r});document.getElementById("report-title")?.focus();}}>ویرایش</Button>
          <Button disabled={busy} variant="secondary" onClick={()=>dispatch({type:"delete",id:r.id})}>حذف</Button></>}
        </>,
      ],
    }))}/>}
    <h2 id="report-title" tabIndex={-1}>{editing?"ویرایش گزارش":"اعلام گربهٔ گمشده یا پیداشده"}</h2>
    <form key={editing?.id??"new"} className={styles.form+" "+board.form} onSubmit={save}>
      <fieldset disabled={busy}>
        <label>نوع گزارش<select name="type" defaultValue={editing?.type}><option value="lost">گمشده</option><option value="found">پیداشده</option></select></label>
        <label>پروندهٔ مرتبط (اختیاری)<select name="catId" defaultValue={editing?.catId??""}><option value="">بدون پرونده</option>
          {data.cats.map(cat=><option key={cat.id} value={cat.id}>{cat.name||"بی‌نام"}</option>)}</select></label>
        <div className={board.dates}>
          <label>نام (اگر می‌دانید)<input name="name" maxLength={60} defaultValue={n?.name}/></label>
          <label>سن تقریبی (اختیاری)<input name="age" maxLength={40} defaultValue={n?.age}/></label>
          <label>جنسیت<select name="sex" defaultValue={n?.sex}><option value="unknown">نامشخص</option><option value="female">ماده</option><option value="male">نر</option></select></label>
          <label>رنگ و طرح مو<input name="color" required minLength={2} maxLength={80} defaultValue={n?.color}/></label>
          <label>شهر<input name="city" required minLength={2} maxLength={80} defaultValue={n?.city}/></label>
          <label>محلهٔ آخرین مشاهده<input name="district" required minLength={2} maxLength={80} defaultValue={n?.district}/></label>
        </div>
        <label>آخرین مشاهده به وقت تهران<input name="lastSeenAt" type="datetime-local" required defaultValue={editing?.lastSeenAt?tehran(editing.lastSeenAt):""}/></label>
        <label>نشانهٔ خاص یا قلاده (اختیاری)<input name="marks" maxLength={250} defaultValue={n?.marks}/></label>
        <label>شرح گزارش<textarea name="description" rows={4} required minLength={2} maxLength={800} defaultValue={editing?.description}/></label>
        <label>عکس (اختیاری، تا ۴ مگابایت)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"/></label>
        {editing?.photo && <label><span><input type="checkbox" name="removePhoto"/> حذف عکس قبلی</span></label>}
        <small>شماره، نشانی دقیق و نشانه‌های محرمانه برای اثبات مالکیت را ننویسید. تماس از طریق پیام خصوصی سایت است.</small>
        <label><span><input type="checkbox" name="published" defaultChecked={n?.published}/> مشخصات، شرح و عکس در بخش عمومی گربه‌های گمشده نمایش داده شود.</span></label>
        <Button type="submit">{busy?"در حال ذخیره…":editing?"ذخیرهٔ تغییرات":"ثبت گزارش"}</Button>
        {editing && <Button type="button" variant="secondary" onClick={()=>dispatch({type:"edit"})}>انصراف از ویرایش</Button>}
      </fieldset>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  </>;
}
