import Link from "next/link";
import { AboutContent } from "../home/footer-dialogs";
import styles from "../home/landing.module.css";

export default function AboutPage() {
  return <main className={styles.info}>
    <Link href="/" className={styles.brand} dir="ltr">✦ CatBuzz</Link>
    <h1>دربارهٔ ما</h1>
    <AboutContent />
    <Link href="/contact">تماس با ما</Link>
  </main>;
}
