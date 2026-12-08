import Link from "next/link";
import { ContactForm } from "./contact-form";
import styles from "../home/landing.module.css";

export default function ContactPage() {
  const email = process.env.CATBUZZ_CONTACT_EMAIL;
  return <main className={styles.info}>
    <Link href="/" className={styles.brand} dir="ltr">✦ CatBuzz</Link>
    <h1>تماس با ما</h1>
    <p>برای تماس با تیم CatBuzz از فرم زیر استفاده کنید.</p>
    {email ? <p>ایمیل پشتیبانی <a href={`mailto:${email}`}><bdi>{email}</bdi></a></p>
      : <p>ایمیل نمونهٔ پشتیبانی <bdi>support@catbuzz.example</bdi></p>}
    <ContactForm />
  </main>;
}
