import Link from "next/link";
import { VerifiedActivityView } from "../../missions/mission-insights";
import styles from "../../cats/cats.module.css";

export default function ActivityPage() {
  return <main className={styles.page}>
    <h1>سابقهٔ فعالیت تأییدشده</h1>
    <VerifiedActivityView />
    <nav className={styles.nav} aria-label="مسیر صفحه"><Link href="/account">حساب کاربری</Link></nav>
  </main>;
}
