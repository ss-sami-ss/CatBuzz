import Link from "next/link";
import { Agenda } from "./agenda";
import styles from "./calendar.module.css";

export default function CalendarPage() {
  return <main className={styles.page}>
    <nav aria-label="ناوبری تقویم"><Link href="/">CatBuzz</Link><Link href="/account">حساب کاربری</Link></nav>
    <h1>تقویم و اعلان‌ها</h1>
    <Agenda />
  </main>;
}
