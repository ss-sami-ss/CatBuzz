import Link from "next/link";
import {LostFound} from "../../caregivers/lost-found";
import styles from "../../cats/cats.module.css";
export default function MyReports(){
  return <main className={styles.page}>
    <h1>آگهی‌های گمشده و پیداشدهٔ من</h1>
    <nav className={styles.nav}><Link href="/lost">مشاهدهٔ همهٔ آگهی‌ها</Link></nav>
    <LostFound/>
  </main>;
}
