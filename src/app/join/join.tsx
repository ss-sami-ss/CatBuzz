"use client";
import { useState } from "react";
import Link from "next/link";
import { uploadPhoto, validatePhotos } from "../cats/new/cat-data";
import styles from "../account/spaces.module.css";
import { apply } from "./actions";

const options=[
  ["veterinarian","دامپزشک","معاینه و پیگیری درمان"],
  ["rescuer","امدادگر","انتقال و زنده‌گیری"],
  ["counselor","روان‌شناس و مشاور","مشاوره رفتار با حیوانات"],
  ["clinic","ثبت کلینیک","معرفی مرکز و خدمات"],
  ["vet_technician","تکنسین دامپزشکی","همکاری با تیم درمان"],
  ["volunteer","داوطلب","غذارسانی و نگهداری موقت"]
] as const;
export function Join({active}:{active:boolean}){
  const [choice,select]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,notice]=useState("");
  const option=choice===null?null:options[choice];
  const role=option?.[0];
  return <>
    <div className={styles.grid}>{options.map(([key,name,description],i)=>
      <button className={styles.tile} key={key} aria-pressed={choice===i} disabled={busy} onClick={()=>{select(i);notice("");}}>
        <strong>{choice===i?"✓ ":""}{name}</strong><small>{description}</small>
      </button>)}</div>
    {option && (!active?<div className={styles.panel}><Link href="/account?mode=sign_up">ثبت‌نام برای همکاری</Link><Link href="/account">ورود با حساب فعلی</Link>پس از ورود از پروفایل، همکاری با CatBuzz را انتخاب کنید.</div>:
    <form className={styles.panel} key={role} aria-busy={busy} onSubmit={async e=>{
      e.preventDefault();
      const form=new FormData(e.currentTarget);
      setBusy(true); notice("");
      try {
        const file=form.get("file");
        if(file instanceof File){
          if(file.type!=="image/jpeg" || !file.size || file.size>8388608){notice("تصویر JPEG تا ۸ مگابایت انتخاب کنید.");return;}
          validatePhotos([file]);
          form.delete("file");
          form.set("proof",await uploadPhoto(file));
        }
        notice(await apply(form));
      } catch {notice("ارسال انجام نشد. اتصال و اطلاعات فرم را بررسی کنید.");}
      finally {setBusy(false);}
    }}>
      <h2>{option[1]}</h2><input type="hidden" name="role" value={role}/>
      {role==="clinic"?<>
        <label>نام مرکز<input name="name" required minLength={2} maxLength={160}/></label>
        <label>نشانی عمومی<input name="address" required minLength={5} maxLength={500}/></label>
        <label>خدمات با جداکنندهٔ ویرگول<input name="services" required minLength={2} maxLength={500}/></label>
        <label>عرض جغرافیایی تهران<input name="lat" dir="ltr" type="number" required step="any" min="35.55" max="35.86"/></label>
        <label>طول جغرافیایی تهران<input name="lng" dir="ltr" type="number" required step="any" min="51.1" max="51.65"/></label>
        <label><input type="checkbox" required name="consent"/> مجاز به معرفی مرکز هستم و با انتشار این اطلاعات و موقعیت پس از بررسی موافقم.</label>
      </>:role==="rescuer" || role==="volunteer"?<>
        <p>توانمندی داوطلبانه‌تان را انتخاب کنید. می‌توانید موارد دیگر را در پروفایل اضافه کنید.</p>
        <select aria-label="توانمندی" name="skill">{role==="rescuer"?<><option value="transport">انتقال حیوان</option><option value="trapping">زنده‌گیری</option></>:<>
          <option value="feeding">غذارسانی</option><option value="foster">نگهداری موقت</option><option value="photography">عکاسی</option><option value="fundraising">جذب کمک</option></>}</select>
      </>:<label>تصویر مدرک حرفه‌ای برای بازبین مجاز • JPEG تا ۸ مگابایت<input name="file" required type="file" accept="image/jpeg"/></label>}
      <button disabled={busy}>{busy?"در حال ارسال…":role==="rescuer"||role==="volunteer"?"ثبت توانمندی":"ارسال برای بررسی"}</button>
      <div role="status">{message}</div>
    </form>)}
  </>;
}
