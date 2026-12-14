"use client";
import {useEffect,useState} from "react";
import dynamic from "next/dynamic";
import {Button} from "@/components/ui/button";
import {api,message,write} from "./data";
import {ownListings,changeListing} from "./listing-actions";
import {AdTools} from "./ad-tools";
import styles from "../cats/cats.module.css";
import board from "./adoption-board.module.css";
const NewCat=dynamic(()=>import("../cats/new/new-cat-form").then(m=>m.NewCatForm),{loading:()=><p>در حال آماده‌سازی فرم…</p>});
type Records=NonNullable<Awaited<ReturnType<typeof ownListings>>>;
type Row=Records["rows"][number];

export function MyListings(){
  const [data,setData]=useState<Records|null>();
  const [edit,setEdit]=useState<Row>();
  const [newCat,create]=useState(false);
  const [selected,select]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState("");
  const [revision,reload]=useState(0);
  useEffect(()=>{
    let live=true;
    ownListings().then(d=>{if(live)setData(d);},()=>{if(live)fail("دریافت آگهی‌ها انجام نشد.");});
    return ()=>{live=false;};
  },[revision]);
  function refresh(){setData(undefined);fail("");setEdit(undefined);reload(n=>n+1);}
  async function save(action:()=>Promise<string>){
    setBusy(true);fail("");
    try{const problem=await action();if(problem)fail(problem);else refresh();}
    catch(e){fail(message(e));}finally{setBusy(false);}
  }
  if(data===null)return <p role="alert">برای ثبت آگهی وارد حساب فعال خود شوید.</p>;
  if(!data)return error?<p role="alert">{error}<button onClick={refresh}>تلاش دوباره</button></p>:<p role="status">در حال دریافت آگهی‌ها…</p>;
  if(newCat)return <><Button variant="secondary" onClick={()=>create(false)}>بازگشت به فرم آگهی</Button>
    <h3>ثبت پروندهٔ گربهٔ خیابانی</h3><NewCat onCreated={id=>{create(false);select(id);refresh();}}/></>;
  return <div className={board.form}>
    <h3>آگهی‌های من</h3>
    {!data.rows.length?<p>آگهی فعالی ندارید.</p>:data.rows.map(row=><article className={board.saved} key={row.id}>
      <div><strong>{row.name||"گربهٔ بی‌نام"} · {row.kind==="foster"?"موقت":"دائمی"}</strong><p>{row.description}</p></div>
      <AdTools busy={busy} edit={()=>{setEdit(row);fail("");}} remove={()=>save(()=>changeListing({...row,action:"remove",description:row.description??""}))}/>
    </article>)}
    <h3>{edit?"ویرایش آگهی":"ثبت آگهی گربهٔ نیازمند سرپرست"}</h3>
    {error && <p role="alert">{error}</p>}
    {!edit && <Button variant="secondary" onClick={()=>create(true)}>ثبت پروندهٔ جدید گربه</Button>}
    {!data.choices.length && !edit?<p>برای ثبت آگهی ابتدا یک پروندهٔ عمومی برای گربه بسازید.</p>:
      <form key={edit?.id||"add"} className={styles.form} onSubmit={e=>{
        e.preventDefault();
        const f=new FormData(e.currentTarget);
        const kind=f.get("kind")==="permanent"?"permanent":"foster";
        const description=String(f.get("description")).trim();
        void save(async()=>{
          if(edit)return changeListing({id:edit.id,version:edit.version,kind,description,action:"edit"});
          await api("adoption-listings",write("POST",{catId:f.get("catId"),kind,description}));
          return "";
        });
      }}>
        <label>پروندهٔ گربه<select name="catId" disabled={!!edit} required defaultValue={edit?.catId||selected}>
          <option value="">انتخاب کنید</option>
          {data.choices.map(c=><option key={c.id} value={c.id}>{c.name||"گربهٔ بی‌نام"}</option>)}
        </select></label>
        <label>نوع سرپرستی<select name="kind" defaultValue={edit?.kind}><option value="permanent">دائمی</option><option value="foster">موقت</option></select></label>
        <label>محله، خصوصیات گربه، نیازها و شرایط نگهداری<textarea required minLength={3} maxLength={600} rows={4} name="description" defaultValue={edit?.description??""}/></label>
        <small>این اطلاعات عمومی است. شماره تماس یا نشانی منزل را ننویسید.</small>
        <Button type="submit" disabled={busy}>{busy?"در حال ذخیره…":edit?"ذخیرهٔ تغییرات":"انتشار آگهی"}</Button>
        {edit && <Button type="button" variant="secondary" onClick={()=>setEdit(undefined)}>انصراف</Button>}
      </form>}
  </div>;
}
