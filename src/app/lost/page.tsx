import Link from "next/link";
import {FormButton} from "../home/landing-surface";
import Image from "next/image";
import {publicReports} from "@/server/adoption/notices";
import {activeId} from "@/server/account/workspaces";
import styles from "../cats/cats.module.css";
import board from "../caregivers/adoption-board.module.css";

export const dynamic="force-dynamic";
export default async function LostPage(){
  const [items,viewer]=await Promise.all([publicReports().catch(()=>null),activeId()]);
  return <main className={styles.page}>
    <header className={board.lostHead}><h1>گربه‌های گمشده و پیداشده</h1>
      <div className={board.actions}><FormButton form="lost">اعلام گربه گمشده</FormButton></div>
    </header>
    {items===null?<p role="alert">دریافت آگهی‌ها انجام نشد. <Link href="/lost">تلاش دوباره</Link></p>
      : !items.length?<p>هنوز آگهی عمومی ثبت نشده است.</p>:<div className={board.cards}>
      {items.map(({id,type,notice:n,photo,description,seen,author})=>n && <article key={id} className={styles.card}>
        {photo && <Image unoptimized src={"data:image/jpeg;base64,"+photo} alt={n.name||"تصویر گربه"} width={420} height={285}/>}
        <strong>{type==="lost"?"گمشده":"پیداشده"} · {n.name||"نام نامشخص"}</strong>
        <span>{n.city}، {n.district}</span>
        {seen && <time dateTime={seen.toISOString()}>{seen.toLocaleString("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"medium",timeStyle:"short"})}</time>}
        <span>{[n.color,n.sex==="male"?"نر":n.sex==="female"?"ماده":"",n.age].filter(Boolean).join(" · ")}</span>
        {n.marks && <span>{n.marks}</span>}<p>{description}</p>
        {viewer===author?<FormButton form="lost">مدیریت آگهی</FormButton>:<FormButton form={{kind:"chat",recipient:author,name:"آگهی‌دهنده"}}>پیام خصوصی به آگهی‌دهنده</FormButton>}
      </article>)}
    </div>}
  </main>;
}
