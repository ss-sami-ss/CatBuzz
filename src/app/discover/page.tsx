import Link from "next/link";
import { HomeExplorer } from "../home/home-explorer";
import styles from "../home/home.module.css";

export default function DiscoverPage() {
  return <main className={styles.page}>
    <nav aria-label="ناوبری جست‌وجو" className={styles.nav}><Link href="/account">حساب کاربری</Link><Link href="/cats">پروندهٔ گربه‌ها</Link></nav>
    <h1>نقشه و جست‌وجو</h1>
    <HomeExplorer />
  </main>;
}
