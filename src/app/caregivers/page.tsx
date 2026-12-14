import Link from "next/link";
import {publicGuardians,publicFosters} from "@/server/adoption/notices";
import {activeId} from "@/server/account/workspaces";
import {FormButton} from "../home/landing-surface";
import {AdoptionBoard} from "./adoption-board";
import styles from "../cats/cats.module.css";
import board from "./adoption-board.module.css";

export const dynamic="force-dynamic";
type Person={id:string;name:string;area:string;capacity:number;kind:string;about:string;dates?:string;sample?:boolean;profileId?:string};
const samples:Person[]=[
  {id:"a",name:"سارا",area:"تهران، یوسف‌آباد",capacity:1,kind:"دائمی",about:"خانه‌ام پنجره‌های توری‌دار دارد و برای یک گربهٔ بالغ و آرام جا دارم.",sample:true},
  {id:"b",name:"پارسا",area:"تهران، گیشا",capacity:2,kind:"موقت",about:"برای دو بچه‌گربهٔ خواهر و برادر یک اتاق جدا دارم. تا سه هفته می‌توانم از آن‌ها مراقبت کنم.",sample:true},
  {id:"c",name:"رها",area:"تهران، ونک",capacity:1,kind:"موقت",about:"بیشتر روزها در خانه کار می‌کنم و تجربهٔ مراقبت از گربه‌های سالمند را دارم.",sample:true},
];
function Portrait({index}:{index:number}){
  return <svg viewBox="0 0 64 64" aria-hidden="true">
    <path fill="currentColor" d="M5 64Q7 44 32 44T59 64M12 36V24a20 20 0 0 1 40 0v12Q32 54 12 36"/>
    <rect x="17" y="13" width="30" height="32" rx="14" fill={["#ffc49f","#e5a580","#f3c79a"][index%3]}/>
    <path fill="currentColor" d={index%2?"M14 25Q13 2 36 7Q53 8 48 22L40 17Q29 24 14 25":"M14 28Q10 3 32 5T49 29L35 16Q27 24 14 28"}/>
    <g stroke="#362b29" strokeWidth="2" fill="none" strokeLinecap="round"><path d="M26 28v1m12-1v1m-9 6q3 3 6 0"/>{index%3===2&&<><circle cx="25" cy="29" r="5"/><circle cx="39" cy="29" r="5"/></>}</g>
    <path d="M37 60V42l6 5h9l6-5v18" fill="#fff6df"/><path stroke="#343d34" strokeWidth="2" d="M43 52v2m9-2v2"/>
  </svg>;
}
async function portfolio(){
  const [ready,fosters]=await Promise.all([publicGuardians(),publicFosters()]);
  const people=new Map<string,Person>();
  for(const {id,name,profile:p,foster,from,to} of ready) if(p) people.set(id,{
    id,name:name||"کاربر CatBuzz",area:p.city+"، "+p.district,capacity:p.capacity,kind:foster?"موقت":"دائمی",
    about:p.experience+" · "+p.conditions,dates:foster?"از "+from+" تا "+to:undefined,
  });
  for(const f of fosters){
    const person=people.get(f.id);
    if(person){person.profileId=f.profileId;if(person.kind==="دائمی")person.kind="موقت و دائمی";}
    else people.set(f.id,{id:f.id,profileId:f.profileId,name:f.name||"نگهدارنده",area:f.area||"محله ثبت نشده",capacity:f.capacity,kind:"موقت",about:"پروفایل خدمات نگهداری و نظر کاربران را ببینید."});
  }
  return [...people.values(),...(process.env.NODE_ENV==="development"?samples:[])];
}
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