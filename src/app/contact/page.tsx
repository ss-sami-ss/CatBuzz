import Link from "next/link";
import { ContactContent } from "../home/footer-dialogs";
import styles from "../home/landing.module.css";

export default function ContactPage() {
  const email = process.env.CATBUZZ_CONTACT_EMAIL;
  return <main className={styles.info}>
    <Link href="/" className={styles.brand} dir="ltr">✦ CatBuzz</Link>
    <h1>تماس با ما</h1>
    <ContactContent email={email} />
  </main>;
}
