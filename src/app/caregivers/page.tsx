import Link from "next/link";
import {portfolio,Portrait} from "./portfolio";
import {activeId} from "@/server/account/workspaces";
import {FormButton} from "../home/landing-surface";
import {AdoptionBoard} from "./adoption-board";
import styles from "../cats/cats.module.css";
import board from "./adoption-board.module.css";

export const dynamic="force-dynamic";
export default async function CaregiversPage(){
  const [people,viewer]=await Promise.all([portfolio().catch(()=>null),activeId()]);
  return <main className={styles.page+" "+board.page}>
    <h1>سرپرستی گربه</h1>
    <div className={board.actions}>
      <FormButton form="care">اعلام سرپرستی گربه</FormButton>
      <FormButton form="listing">گربه نیازمند سرپرست</FormButton>
    </div>
    <section><h2>افراد آمادهٔ سرپرستی</h2>
      {people===null?<p role="alert">دریافت فهرست انجام نشد. <Link href="/caregivers">تلاش دوباره</Link></p>:
        !people.length?<p>هنوز کسی آمادگی خود را به‌صورت عمومی اعلام نکرده است.</p>:
        <div className={board.portfolio}>{people.map((p,i)=><article key={p.id} className={board.person}>
          <header><Portrait index={i}/><strong>{p.name}</strong><b>{p.kind}</b></header>
          <span>{p.area} · ظرفیت {p.capacity.toLocaleString("fa-IR")} گربه</span>
          {p.dates && <span>{p.dates}</span>}<p>{p.about}</p>
          <footer>
            {p.sample?<small>نمونهٔ آزمایشی</small>:viewer===p.id?<FormButton form="care">مدیریت آگهی</FormButton>:
              <FormButton form={{kind:"chat",recipient:p.id,name:p.name}}>پیام خصوصی</FormButton>}
            <FormButton form={{kind:"services",profileId:p.profileId,recipient:p.sample?undefined:p.id,name:p.name,
              sample:p.sample,area:p.area,capacity:p.capacity,term:p.kind,about:p.about,dates:p.dates}}>مشاهدهٔ خدمات</FormButton>
          </footer>
        </article>)}</div>}
    </section>
    <AdoptionBoard/>
  </main>;
}