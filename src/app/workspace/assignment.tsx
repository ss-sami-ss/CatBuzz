"use client";
import {useState} from "react";
import {api} from "../caregivers/data";

type Detail = {topic:string;description:string|null;contact?:{value:string}};
export function Assignment({id,date}:{id:string;date:string}){
  const [detail,setDetail]=useState<Detail|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function read(){
    if(detail){setDetail(null);return;}
    setBusy(true);setError(false);
    try{setDetail(await api<Detail>("counseling-requests/"+id));}
    catch{setError(true);}
    finally{setBusy(false);}
  }
  return <article>
    <button disabled={busy} aria-expanded={!!detail} onClick={read}>{busy?"در حال بررسی…":detail?"بستن":"مشاهده ارجاع"} • {date}</button>
    {error && <p role="alert">دریافت درخواست انجام نشد. دسترسی یا رضایت ممکن است تغییر کرده باشد.</p>}
    {detail && <><h3>{detail.topic}</h3><p>{detail.description}</p><bdi>{detail.contact?.value}</bdi></>}
  </article>;
}
