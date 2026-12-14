"use client";
import {useState} from "react";
import board from "./adoption-board.module.css";

export function AdTools({edit,remove,busy}:{edit:()=>void;remove:()=>void;busy:boolean}){
  const [asking,ask]=useState(false);
  return <div className={board.tools}>
    {asking?<><span>آگهی حذف شود؟</span><button disabled={busy} onClick={()=>{ask(false);remove();}}>تأیید حذف</button>
      <button disabled={busy} onClick={()=>ask(false)}>انصراف</button></>:<>
    <button aria-label="ویرایش آگهی" title="ویرایش" disabled={busy} onClick={edit}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-6M10 14l1-4 8-8a2.1 2.1 0 0 1 3 3l-8 8-4 1Zm7-10 3 3"/></svg>
    </button>
    <button aria-label="حذف آگهی" title="حذف" disabled={busy} onClick={()=>ask(true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7"/></svg>
    </button></>}
  </div>;
}
