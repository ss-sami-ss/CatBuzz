import Link from "next/link";
import {FormButton} from "../home/landing-surface";
import Image from "next/image";
import {publicReports} from "@/server/adoption/notices";
import {activeId} from "@/server/account/workspaces";
import styles from "../cats/cats.module.css";
import board from "../caregivers/adoption-board.module.css";

const examples = [
  {name:"دارچین",found:false,area:"یوسف‌آباد، پارک شفق",coat:"نارنجی راه‌راه",details:"نر · دو ساله",note:"قلادهٔ آبی دارد و نوک دمش سفید است. آخرین بار کنار ورودی پارک دیده شد.",color:"#f6ac5d",stripe:"#c77138",bg:"#ffefce"},
  {name:"نامشخص",found:true,area:"گیشا، خیابان شانزدهم",coat:"طوسی و سفید",details:"ماده · حدود شش ماهه",note:"کنار یک گل‌فروشی پیدا شده. پنجه‌های جلو سفیدند و روی بینی‌اش یک خال کوچک دارد.",color:"#b4c1ce",stripe:"#758298",bg:"#dcecf9"},
  {name:"پنبه",found:false,area:"سعادت‌آباد، میدان کتاب",coat:"سفید با گوش‌های کرم",details:"ماده · سه ساله",note:"روی قلادهٔ سبزش زنگوله دارد. از صدای ماشین می‌ترسد و معمولاً زیر بوته‌ها پنهان می‌شود.",color:"#fffdf5",stripe:"#ebcba3",bg:"#ecdff5"},
  {name:"نامشخص",found:true,area:"نارمک، میدان هفت‌حوض",coat:"قهوه‌ای راه‌راه",details:"نر · حدود یک ساله",note:"در حیاط ساختمان پیدا شده. گوش چپش شکاف کوچکی دارد و به آدم‌ها نزدیک می‌شود.",color:"#c99570",stripe:"#835539",bg:"#d5f1e6"},
];

function SampleReports(){
  return <section aria-label="آگهی‌های نمونه" className={board.cards}>
    {examples.map(cat=><article key={cat.area} className={styles.card}>
      <div className={board.sampleArt} style={{backgroundColor:cat.bg}}>
        <small>نمونهٔ آزمایشی</small>
        <svg viewBox="0 0 120 94" width="128" height="100" aria-hidden="true">
          <ellipse cx="60" cy="86" rx="39" ry="5" fill="#17342b" opacity=".1"/>
          <g transform={cat.found?"rotate(6 60 48)":"rotate(-5 60 48)"}>
            <path fill={cat.color} d="M20 40 21 9Q22 4 27 7L44 21Q60 16 76 21L94 7Q100 4 99 11L100 40Q113 85 60 85T20 40"/>
            <path fill="#efa6a1" d="M27 16 39 26 27 32ZM93 16 81 26 93 32Z"/>
            <path fill={cat.stripe} d="M46 21Q51 40 55 20L60 19Q64 45 68 20L74 21Q76 10 46 21" />
            <ellipse cx="60" cy="66" rx="19" ry="12" fill="white" opacity=".55"/>
            <g fill="#223c34"><ellipse cx="44" cy="50" rx="4" ry="5"/><ellipse cx="76" cy="50" rx="4" ry="5"/><path d="M55 60Q60 57 65 60L60 65Z"/></g>
            <path d="M51 66Q55 72 60 65Q65 72 69 66M33 59 12 55M33 65 13 69M87 59 108 55M87 65 107 69" stroke="#344841" fill="none" strokeWidth="2" strokeLinecap="round"/>
          </g>
        </svg>
      </div>
      <strong><span className={board.statusBadge} data-found={cat.found}>{cat.found?"پیداشده":"گمشده"}</span> {cat.name==="نامشخص"?"نام نامشخص":cat.name}</strong>
      <span>تهران، {cat.area}</span>
      <small>{cat.coat} · {cat.details}</small>
      <p>{cat.note}</p>
    </article>)}
  </section>;
}

export const dynamic="force-dynamic";
export default async function LostPage(){
  const [items,viewer]=await Promise.all([publicReports().catch(()=>null),activeId()]);
  return <main className={styles.page}>
    <header className={board.lostHead}><h1>گربه‌های گمشده و پیداشده</h1>
      <div className={board.actions}><FormButton form="lost">اعلام گربه گمشده</FormButton></div>
    </header>
    {items===null?<p role="alert">دریافت آگهی‌ها انجام نشد. <Link href="/lost">تلاش دوباره</Link></p>
      : !items.length?(process.env.NODE_ENV==="development"?null:<p>هنوز آگهی عمومی ثبت نشده است.</p>):<div className={board.cards}>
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
    {process.env.NODE_ENV==="development" && <SampleReports/>}
  </main>;
}
