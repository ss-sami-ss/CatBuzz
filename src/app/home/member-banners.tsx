"use client";

import Link from "next/link";
import { useEffect, useReducer, useState } from "react";
import { DetailsSurface } from "@/components/motion/details-surface";
import s from "./member.module.css";

const tips = [
  ["یک کاسه آب تازه", "هر روز ظرف آب را بشوی و دوباره پر کن. آب تمیز باید همیشه در دسترس گربه باشد."],
  ["غذا برای هر سن", "برای بچه‌گربه و گربهٔ بالغ، غذای کامل و متناسب با سنشان انتخاب کن."],
  ["چند دقیقه برس کشیدن", "برس کشیدن منظم، موهای جداشده را جمع می‌کند و به کاهش گلوله‌های مو کمک می‌کند."],
  ["جای آرام برای ظرف خاک", "ظرف خاک را در گوشه‌ای آرام و در دسترس بگذار و هر روز فضولات را بردار."],
  ["یک گوشهٔ گرم و نرم", "برای خواب گربه جای خشک و آرامی آماده کن. پتو یا حولهٔ داخل آن را مرتب بشوی."],
  ["وعده‌های منظم در محله", "برای گربه‌های خیابانی زمان و محل مشخصی برای غذا دادن انتخاب کن."],
  ["بعد از غذا هم مراقب باش", "باقی‌ماندهٔ غذای گربه‌های محله را تا نیم ساعت بعد جمع کن تا حشرات و جانوران دیگر جذب نشوند."],
  ["آب در روزهای سرد", "در روزهای یخبندان، آب گربه‌های بیرون را مرتب بررسی کن. ظرف عمیق‌تر و پهن‌تر دیرتر یخ می‌زند."],
] as const;

function CatArt(){
  return <svg className={s.art} viewBox="0 0 230 188" aria-hidden="true">
    <circle cx="112" cy="101" r="82" fill="#ffffff55"/>
    <path fill="#ffdc8c" d="M33 32q1 13 14 14-13 1-14 14-1-13-14-14 13-1 14-14M193 100q1 11 12 12-11 1-12 12-1-11-12-12 11-1 12-12"/>
    <path fill="#da7766" d="M185 46c-22-14-9-29 0-18 10-11 22 4 0 18"/>
    <ellipse cx="109" cy="168" rx="92" ry="9" fill="#18463824"/>
    <path d="M78 153Q24 178 25 113Q25 95 40 102" fill="none" stroke="#c86733" strokeWidth="19" strokeLinecap="round"/>
    <path d="M52 160Q51 91 110 91T165 160Z" fill="#ee9957"/>
    <path d="M74 158Q80 100 112 102T147 158" fill="#fff4dd"/>
    <g className={s.headArt}>
      <path d="M56 71L61 19Q65 12 97 39Q112 34 130 39Q162 12 166 19L172 71C194 147 34 147 56 71" fill="#ffaf62"/>
      <path fill="#db7367" d="M66 58l2-26 18 14M142 46l17-14 3 26"/>
      <path fill="#d36e39" d="M99 39q4 31 8-1m2-1q6 47 11 0m2 1q4 33 8 1"/>
      <ellipse cx="114" cy="100" rx="37" ry="20" fill="#fff1d6"/>
      <g stroke="#342f32" strokeWidth="3.5" strokeLinecap="round" fill="none"><path d="M78 81q8-10 16 0m40 0q8-10 16 0M101 99q7 10 13-2 6 12 13 2"/><path d="M110 94h8l-4 4Z" fill="#342f32"/>
      <path strokeWidth="2" d="M73 94l-29-4m28 11-24 6m107-13 28-4m-27 11 24 6"/></g>
    </g>
    <g fill="#fff2da"><ellipse cx="81" cy="157" rx="20" ry="11"/><ellipse cx="145" cy="157" rx="20" ry="11"/></g>
    <path d="M90 123q24 10 48 0" stroke="#176e62" strokeWidth="7" fill="none"/>
    <circle cx="114" cy="135" r="10" fill="#ffc757"/><path d="M109 135h10m-5-5v10" stroke="white" strokeWidth="3"/>
  </svg>;
}

type SlideState={index:number;playing:boolean};
function slide(state:SlideState, action:"pause"|"toggle"|"next"|"previous"|number):SlideState{
  if(action==="pause")return {...state,playing:false};
  if(action==="toggle")return {...state,playing:!state.playing};
  const index=typeof action==="number"?action:(state.index+(action==="next"?1:-1)+tips.length)%tips.length;
  return {...state,index};
}

export function CareSlides(){
  const [{index,playing},dispatch]=useReducer(slide,{index:0,playing:true});
  const [hover,setHover]=useState(false);
  useEffect(()=>{
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    if(motion.matches)dispatch("pause");
  },[]);
  useEffect(()=>{
    if(!playing||hover)return;
    const timer=setInterval(()=>{if(!document.hidden)dispatch("next");},9000);
    return ()=>clearInterval(timer);
  },[playing,hover,index]);
  const [title,body]=tips[index]!;
  return <section className={s.tips} aria-label="نکته‌های دامپزشکی" aria-roledescription="اسلایدشو"
    onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}>
    <CatArt/>
    <div className={s.copy}>
      <a href={index<5?"https://www.aspca.org/pet-care/cat-care/general-cat-care":"https://www.alleycat.org/resources/best-practices-community-cat-colony-care/"} target="_blank" rel="noreferrer">راهنمای مراقبت ↗</a>
      <div key={index} className={s.slide} aria-live={playing?"off":"polite"}><h2>{title}</h2><p>{body}</p></div>
    </div>
    <div className={s.dots}>
      <button aria-label="نکتهٔ قبلی" onClick={()=>dispatch("previous")}>›</button>
      {tips.map(([name],i)=><button key={name} aria-label={"نکتهٔ "+(i+1).toLocaleString("fa-IR")+"، "+name} aria-current={i===index?"true":undefined} onClick={()=>dispatch(i)}><span/></button>)}
      <button aria-label="نکتهٔ بعدی" onClick={()=>dispatch("next")}>‹</button>
      <button aria-label={playing?"توقف اسلایدها":"پخش اسلایدها"} onClick={()=>dispatch("toggle")}>{playing?"Ⅱ":"▶"}</button>
    </div>
  </section>;
}

export function RescueBanner({cats,phone}:{phone?:string;cats:{id:string;name:string|null;area:string}[]|null}){
  const [open,setOpen]=useState(false);
  return <section className={s.rescue}>
    <svg className={s.kit} viewBox="0 0 150 160" aria-hidden="true">
      <ellipse cx="75" cy="137" rx="62" ry="9" fill="#0a292b66"/>
      <g transform="rotate(-10 75 86)">
        <rect x="48" y="30" width="54" height="37" rx="10" stroke="#ffcd84" strokeWidth="10" fill="none"/>
        <rect x="12" y="51" width="126" height="84" rx="19" fill="#ba5048"/>
        <rect x="12" y="46" width="126" height="81" rx="19" fill="#fa876d"/>
        <path fill="#ffb68c" d="M29 46h10v81H29zm82 0h10v81h-10z"/>
        <circle cx="75" cy="86" r="26" fill="#fffae8"/>
        <path d="M75 70v32M59 86h32" stroke="#d65047" strokeWidth="10"/>
      </g>
      <path d="M110 17l7-12m4 21 14-7m-9 18 13 1" stroke="#ffe5a6" strokeWidth="5" strokeLinecap="round"/>
    </svg>
    <h2>مرکز امداد آنلاین گربه‌ها</h2>
    <p>گربه‌ای نیاز به کمک دارد؟ گزارشش را برای بررسی بفرست.</p>
    <button onClick={()=>setOpen(true)} aria-haspopup="dialog">{phone?"تماس و درخواست امداد":"درخواست امداد"} ←</button>
    <DetailsSurface centered open={open} onOpenChange={setOpen} title="درخواست امداد آنلاین">
      <div className={s.dialog}>
        {phone&&<a href={"tel:"+phone}>تماس با مرکز امداد · <bdi>{phone}</bdi></a>}
        <p>گربه را برای ثبت گزارش انتخاب کن. رسیدگی به گزارش ممکن است زمان ببرد.</p>
        <Link href="/cats/new">+ ثبت گربهٔ جدید</Link>
        {cats===null?<p role="alert">پرونده‌ها بارگذاری نشدند.</p>:!cats.length?<p>پرونده‌ای برای انتخاب وجود ندارد.</p>:
          <div>{cats.map(c=><Link key={c.id} href={"/missions/report?cat="+c.id}>{c.name||"گربهٔ بی‌نام"} · {c.area}</Link>)}</div>}
        <Link href="/cats">همهٔ پرونده‌ها</Link>
        <Link href="/missions/reports">پیگیری گزارش‌های من</Link>
      </div>
    </DetailsSurface>
  </section>;
}
