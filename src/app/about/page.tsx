import Link from "next/link";
import styles from "../home/landing.module.css";

export default function AboutPage() {
  return <main className={styles.info}>
    <Link href="/" className={styles.brand} dir="ltr">✦ CatBuzz</Link>
    <h1>دربارهٔ ما</h1>
    <p>CatBuzz برای هماهنگی مراقبت از گربه‌های محله ساخته شده است. اهالی می‌توانند مشاهده یا نیاز به کمک را ثبت کنند، داوطلبان در مراقبت مشارکت کنند و سرپرستان و دامپزشکان روند همکاری را از حساب خود پیگیری کنند.</p>
    <Link href="/contact">تماس با ما</Link>
  </main>;
}
