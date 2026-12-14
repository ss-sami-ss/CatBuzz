"use client";

import { useRef, useState } from "react";
import { DetailsSurface } from "@/components/motion/details-surface";
import { ContactForm } from "../contact/contact-form";
import styles from "./landing.module.css";

export function AboutContent() {
  return <div className={styles.footerCopy}>
    <p>مراقبت از گربه‌های محله اغلب با یک مشاهدهٔ ساده شروع می‌شود. ممکن است چند همسایه یک گربه را بشناسند، اما هرکدام فقط بخشی از وضعیت او را بدانند. CatBuzz به آن‌ها کمک می‌کند مشاهده‌ها را در یک پرونده ثبت کنند و بدانند چه کاری انجام شده و کدام نیاز هنوز باقی است.</p>
    <section><h2>از گزارش تا پیگیری</h2><p>اگر گربه‌ای به غذا، مراقبت یا خانهٔ امن نیاز دارد، می‌توان برایش گزارش ثبت کرد. داوطلبان می‌توانند در مراقبت مشارکت کنند، سرپرستان آمادگی خود را برای نگهداری موقت یا دائمی اعلام کنند و افراد دارای دسترسی مجاز روند درخواست دامپزشکی را پیگیری کنند.</p></section>
    <section><h2>همکاری در همسایگی</h2><p>گروه‌ها، پیام‌ها و تقویم برای هماهنگی کارهای روزمره‌اند. هدف این است که پیگیری یک گربه به پیام‌های پراکنده یا حافظهٔ یک نفر وابسته نباشد و مسئولیت‌ها برای افراد درگیر روشن بماند.</p></section>
    <section><h2>حریم خصوصی</h2><p>موقعیت عمومی گربه‌ها به‌صورت تقریبی نمایش داده می‌شود. نمایش جزئیات خصوصی حساب‌ها و پرونده‌ها به مجوز افراد بستگی دارد.</p></section>
  </div>;
}

const sections = {
  contact: { title: "تماس با ما", summary: "ارسال پیام برای تیم CatBuzz" },
  about: { title: "دربارهٔ ما", summary: "هدف CatBuzz و شیوهٔ کار آن" },
  guide: { title: "راهنمای شروع", summary: "اولین مشاهده یا درخواست را ثبت کنید" },
  faq: { title: "سؤالات متداول", summary: "پاسخ دربارهٔ حساب و سرپرستی" },
  join: { title: "همکاری با CatBuzz", summary: "راه‌های مشارکت در مراقبت" },
} as const;
type Section = keyof typeof sections;

export function ContactContent({ email }: { email?: string }) {
  return <>
    <p>برای تماس با تیم CatBuzz از فرم زیر استفاده کنید.</p>
    {email ? <p>ایمیل پشتیبانی <a href={`mailto:${email}`}><bdi>{email}</bdi></a></p> :
      <p>ایمیل نمونهٔ پشتیبانی <bdi>support@catbuzz.example</bdi></p>}
    <ContactForm />
  </>;
}

export function FooterDialogs({ email }: { email?: string }) {
  const [section, setSection] = useState<Section | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  return <>
    <nav aria-label="پیوندهای پایانی" className={styles.footerLinks}>
      {(Object.keys(sections) as Section[]).map((key) => <button key={key} type="button" aria-haspopup="dialog"
        onClick={(event) => { trigger.current = event.currentTarget; setSection(key); }}>
        <span><strong>{sections[key].title}</strong><small>{sections[key].summary}</small></span><span aria-hidden="true">↖</span>
      </button>)}
    </nav>
    <DetailsSurface centered open={section !== null} title={section ? sections[section].title : ""} onOpenChange={(open) => {
      if (!open) {
        setSection(null);
        requestAnimationFrame(() => trigger.current?.focus());
      }
    }}>
      {section === "contact" && <ContactContent email={email} />}
      {section === "about" && <AboutContent />}
      {section === "guide" && <div className={styles.footerCopy}>
        <p>اگر اولین بار است از CatBuzz استفاده می‌کنید، از کاری شروع کنید که همین امروز می‌توانید انجام دهید.</p>
        <section><h2>۱. حساب را آماده کنید</h2><p>حساب بسازید، ایمیل خود را تأیید کنید و وارد شوید. «امکانات» در موبایل از منوی کنار پروفایل باز می‌شود و در رایانه زیر هدر قرار دارد.</p></section>
        <section><h2>۲. پروندهٔ گربه را پیدا کنید</h2><p>در «نقشه و پرونده‌ها» محدوده را بررسی کنید. اگر گربه پرونده دارد، مشاهدهٔ تازه را به همان پرونده اضافه کنید تا اطلاعات یک‌جا بماند.</p></section>
        <section><h2>۳. نیاز را مشخص کنید</h2><p>اگر غذا، مراقبت یا رسیدگی لازم است، با شرح روشن گزارش ثبت کنید. زمان آخرین مشاهده و آنچه مطمئنید دیده‌اید، به پیگیری کمک می‌کند.</p></section>
        <section><h2>۴. قدم بعدی را بردارید</h2><p>برای خانهٔ امن، آگهی‌های «سرپرستی» را ببینید. برای مشارکت داوطلبانه، در ویرایش پروفایل توانمندی‌هایی را انتخاب کنید که واقعاً در دسترس‌تان هستند.</p></section>
      </div>}
      {section === "faq" && <div className={styles.footerCopy}>
        <section><h2>برای ثبت گزارش به حساب نیاز دارم؟</h2><p>بله. با ورود به حساب می‌توانید گزارش خود را ثبت و بعداً پیگیری کنید.</p></section>
        <section><h2>آیا مختصات دقیق عمومی است؟</h2><p>نقشهٔ عمومی محدودهٔ تقریبی را نشان می‌دهد.</p></section>
        <section><h2>چطور برای سرپرستی اقدام کنم؟</h2><p>در بخش سرپرستی، آگهی‌های فعال را ببینید یا برای نگهداری موقت و دائمی اعلام آمادگی کنید.</p></section>
        <section><h2>اگر گربه از قبل پرونده داشت چه کنم؟</h2><p>مشاهدهٔ خود را در پروندهٔ موجود ثبت کنید. داشتن یک پروندهٔ مشترک، دیدن آخرین وضعیت و پیگیری گزارش‌ها را آسان‌تر می‌کند.</p></section>
        <section><h2>چه کسی می‌تواند اطلاعات خصوصی را ببیند؟</h2><p>نمایش جزئیات خصوصی بر اساس نقش و دسترسی به همان پرونده تعیین می‌شود. اطلاعات عمومی نقشه موقعیت تقریبی را نشان می‌دهد.</p></section>
        <section><h2>چطور توانمندی‌ام را تغییر دهم؟</h2><p>نام کاربری را در هدر انتخاب کنید، «ویرایش پروفایل» را باز کنید و توانمندی‌ها را به‌روز کنید.</p></section>
      </div>}
      {section === "join" && <div className={styles.footerCopy}>
        <p>همکاری می‌تواند از ثبت یک مشاهده تا پیگیری چندمرحله‌ای یک پرونده باشد. از نقشی شروع کنید که با وقت و توان شما سازگار است.</p>
        <section><h2>همسایه‌ها و داوطلبان</h2><p>مشاهده‌ها را با زمان و محدودهٔ درست ثبت کنید. توانمندی‌هایی مانند غذارسانی، جابه‌جایی یا عکاسی را در پروفایل مشخص کنید تا ابزارهای داوطلبی برایتان در دسترس باشند.</p></section>
        <section><h2>دامپزشکان</h2><p>پس از تأیید صلاحیت، از فضای کار دامپزشک به درخواست‌های مرتبط دسترسی دارید. نتیجه و قدم بعدی را در همان درخواست ثبت کنید تا افراد مجاز بتوانند پیگیری کنند.</p></section>
        <section><h2>سرپرستان و نگهدارندگان</h2><p>در پنل شخصی، بخش «سرپرستی و نگهداری من»، آمادگی خود را برای نگهداری موقت یا دائمی اعلام کنید. اگر فقط در بازهٔ خاصی می‌توانید کمک کنید، تاریخ شروع و پایان را مشخص کنید.</p></section>
        <section><h2>هماهنگی گروهی</h2><p>برای کارهای مشترک از گروه‌ها و پیام‌ها استفاده کنید و زمان‌بندی کارها را در تقویم پیگیری کنید تا مسئولیت‌ها بین افراد روشن بمانند.</p></section>
      </div>}
    </DetailsSurface>
  </>;
}
