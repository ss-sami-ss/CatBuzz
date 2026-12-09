"use client";

import { useRef, useState } from "react";
import { DetailsSurface } from "@/components/motion/details-surface";
import { ContactForm } from "../contact/contact-form";
import styles from "./landing.module.css";

export function AboutContent() {
  return <p>CatBuzz برای هماهنگی مراقبت از گربه‌های محله ساخته شده است. اهالی می‌توانند مشاهده یا نیاز به کمک را ثبت کنند، داوطلبان در مراقبت مشارکت کنند و سرپرستان و دامپزشکان روند همکاری را از حساب خود پیگیری کنند.</p>;
}

export function ContactContent({ email }: { email?: string }) {
  return <>
    <p>برای تماس با تیم CatBuzz از فرم زیر استفاده کنید.</p>
    {email ? <p>ایمیل پشتیبانی <a href={`mailto:${email}`}><bdi>{email}</bdi></a></p> :
      <p>ایمیل نمونهٔ پشتیبانی <bdi>support@catbuzz.example</bdi></p>}
    <ContactForm />
  </>;
}

export function FooterDialogs({ email }: { email?: string }) {
  const [section, setSection] = useState<"contact" | "about" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  return <>
    <nav aria-label="پیوندهای پایانی" className={styles.footerLinks}>
      <button type="button" aria-haspopup="dialog" onClick={(event) => { trigger.current = event.currentTarget; setSection("contact"); }}>
        <span><strong>تماس با ما</strong><small>ارسال پیام برای تیم CatBuzz</small></span><span aria-hidden="true">↖</span>
      </button>
      <button type="button" aria-haspopup="dialog" onClick={(event) => { trigger.current = event.currentTarget; setSection("about"); }}>
        <span><strong>دربارهٔ ما</strong><small>آشنایی با فعالیت CatBuzz</small></span><span aria-hidden="true">↖</span>
      </button>
    </nav>
    <DetailsSurface centered open={section !== null} title={section === "contact" ? "تماس با ما" : "دربارهٔ ما"} onOpenChange={(open) => {
      if (!open) {
        setSection(null);
        requestAnimationFrame(() => trigger.current?.focus());
      }
    }}>
      {section === "contact" ? <ContactContent email={email} /> : section === "about" ? <AboutContent /> : null}
    </DetailsSurface>
  </>;
}
