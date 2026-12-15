import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/server/db/client";
import { listOpenAdoptions } from "@/server/adoption/handlers";
import { listCats } from "@/server/cats/cat-service";
import { serverEnv } from "@/server/env";
import { approvedLocations } from "@/server/clinics/directory";
import { portfolio, Portrait } from "../caregivers/portfolio";
import { FormButton } from "./landing-surface";
import { HomeExplorer } from "./home-explorer";
import { sampleCats } from "./discovery";
import { CareSlides, RescueBanner } from "./member-banners";
import s from "./member.module.css";

function Failed(){
  return <p role="alert">دریافت اطلاعات ممکن نشد. <Link href="/">تلاش دوباره</Link></p>;
}

async function CatColumn(){
  const [listings,needed]=await Promise.all([
    listOpenAdoptions(getDb()).catch(()=>null),
    listCats(getDb(),{limit:10,needs:["adoption"]},serverEnv().CURSOR_SECRET).catch(()=>null),
  ]);
  const entries=(listings??[]).map(l=>({id:l.catId,name:l.catName,term:l.kind==="foster"?"نگهداری موقت":"سرپرستی دائمی",listing:true}));
  for(const cat of needed?.items??[]) if(!entries.some(e=>e.id===cat.id))
    entries.push({id:cat.id,name:cat.name,term:cat.publicArea.label,listing:false});
  return <section className={s.panel} aria-labelledby="care-cats">
    <h2 id="care-cats">گربه‌های نیازمند نگهداری</h2>
    {(listings===null||needed===null)&&<Failed/>}
    {entries.length?
      <ul>{entries.slice(0,5).map(l=><li key={l.id}>
        <Link className={s.row} href={"/cats/"+l.id+(l.listing?"#adoption-title":"")}>
          <i aria-hidden="true"/><span><strong>{l.name||"گربهٔ بی‌نام"}</strong>
          <small>{l.term}</small></span><b aria-hidden="true">‹</b>
        </Link>
      </li>)}</ul>:listings&&needed&&<>
        <p>فعلاً درخواست نگهداری ثبت نشده است.</p>
        {process.env.NODE_ENV==="development" && <><small>نمونه‌های آزمایشی نقشه</small>
          <ul>{sampleCats.filter(c=>c.needs.includes("adoption")).slice(0,3).map(c=>
            <li className={s.row} key={c.id}><i aria-hidden="true"/><span><strong>{c.name}</strong><small>{c.area}</small></span></li>)}</ul>
        </>}
      </>}
    <FormButton className={s.action} form="listing">+ ثبت گربهٔ نیازمند سرپرست</FormButton>
    <Link className={s.more} href={listings?.length?"/caregivers#adoption-listings-title":"/cats?need=adoption"}>مشاهدهٔ همه ←</Link>
  </section>;
}

async function PersonColumn(){
  const people=await portfolio().catch(()=>null);
  const permanent=people?.filter(p=>p.kind.includes("دائمی")) ?? [];
  const temporary=people?.filter(p=>!p.kind.includes("دائمی")) ?? [];
  const featured=permanent.slice(0,5).flatMap((person,i)=>
    temporary[i] ? [person,temporary[i]] : [person]);
  const rows=[...featured,...temporary.slice(permanent.length)].slice(0,5);
  return <section className={s.panel} aria-labelledby="care-people">
    <h2 id="care-people">آمادهٔ سرپرستی</h2>
    {people===null?<Failed/>:people.length?<ul>{rows.map((p,i)=>
      <li key={p.id}><FormButton className={s.row} form={{kind:"services",name:p.name,recipient:p.sample?undefined:p.id,
        profileId:p.profileId,term:p.kind,capacity:p.capacity,area:p.area,about:p.about,dates:p.dates,sample:p.sample}}>
        <Portrait index={i}/><span><strong>{p.name}</strong><small>{p.kind}{p.sample?" · نمونه":""}</small></span>
        <b aria-hidden="true">‹</b>
      </FormButton></li>)}</ul>:<p>هنوز کسی اعلام آمادگی نکرده است.</p>}
    <FormButton className={s.action} form="care">+ اعلام آمادگی برای سرپرستی</FormButton>
    <Link className={s.more} href="/caregivers">همهٔ نگهدارنده‌ها ←</Link>
  </section>;
}

async function Rescue(){
  const cats=await listCats(getDb(),{limit:20},serverEnv().CURSOR_SECRET).catch(()=>null);
  const phone=process.env.CATBUZZ_RESCUE_PHONE?.trim();
  return <RescueBanner phone={phone&&/^\+?\d{5,15}$/.test(phone)?phone:undefined} cats={cats?.items.map(c=>({id:c.id,name:c.name,area:c.publicArea.label}))??null}/>;
}

async function LocalMap(){
  const vets=await approvedLocations(getDb()).catch(()=>null);
  return <section className={s.map} aria-label="نقشهٔ محله">
    <div className={s.head}><h2>نقشهٔ تهران</h2><Link href="/discover">نقشهٔ کامل ↗</Link></div>
    <HomeExplorer compact vets={vets}/>
    {!vets&&<Failed/>}
  </section>;
}

const loading=<p role="status" className={s.panel}>در حال دریافت اطلاعات…</p>;
export function MemberHome(){
  return <main className={s.dashboard}>
    <h1>خانهٔ من</h1>
    <div className={s.banners}>
      <CareSlides/>
      <Suspense fallback={loading}><Rescue/></Suspense>
    </div>
    <div className={s.grid}>
      <Suspense fallback={loading}><LocalMap/></Suspense>
      <Suspense fallback={loading}><CatColumn/></Suspense>
      <Suspense fallback={loading}><PersonColumn/></Suspense>
    </div>
  </main>;
}
