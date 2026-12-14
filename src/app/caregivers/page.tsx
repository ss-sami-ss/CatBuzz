import { AdoptionBoard } from "./adoption-board";
import { CaregiverDirectory } from "./directory";
import styles from "../cats/cats.module.css";

import Link from "next/link";
import { publicGuardians } from "@/server/adoption/notices";
import { activeId } from "@/server/account/workspaces";
import board from "./adoption-board.module.css";
export const dynamic="force-dynamic";
export default async function CaregiversPage() {
  const [people,viewer]=await Promise.all([publicGuardians().catch(()=>null),activeId()]);
  return <main className={styles.page}>
    <h1>سرپرستی گربه‌ها</h1>
    <nav className={styles.nav}><Link href="/account/care">اعلام آمادگی و مدیریت سرپرستی من</Link><Link href="/lost">گربه‌های گمشده</Link></nav>
    <AdoptionBoard />
    <section><h2>افراد آمادهٔ سرپرستی</h2>
      {people===null?<p role="alert">دریافت فهرست انجام نشد. <Link href="/caregivers">تلاش دوباره</Link></p>
        : !people.length?<p>هنوز کسی آمادگی خود را به‌صورت عمومی اعلام نکرده است.</p>
        : <div className={board.cards}>{people.map(({id,name,profile:p,foster,from,to})=>p && <article key={id} className={styles.card}>
          <strong>{name||"کاربر CatBuzz"} · {foster?"موقت":"دائمی"}</strong>
          <span>{p.city}، {p.district} · ظرفیت {p.capacity.toLocaleString("fa-IR")} گربه</span>
          {foster && <span>از {from} تا {to}</span>}
          <p>تجربهٔ نگهداری • {p.experience}</p><p>شرایط خانه • {p.conditions}</p>
          <Link prefetch={false} href={viewer===id?"/account/care":viewer?"/messages?recipient="+id:"/account"}>{viewer===id?"ویرایش آمادگی":viewer?"ارسال پیام خصوصی":"ورود برای ارسال پیام"}</Link>
        </article>)}</div>}
    </section>
    <h2>نگهدارندگان موقت</h2>
    <p>پرداخت آنلاین در CatBuzz غیرفعال است. امتیاز نگهدارنده از نظر درخواست‌دهندگان پیشین می‌آید.</p>
    <CaregiverDirectory />
  </main>;
}
