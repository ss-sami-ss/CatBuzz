import Link from "next/link";
import {AdoptionBoard} from "../../caregivers/adoption-board";
import {CaregiverDirectory} from "../../caregivers/directory";
import styles from "../../cats/cats.module.css";

export default function MyCare(){
  return <main className={styles.page}>
    <h1>سرپرستی و نگهداری من</h1>
    <nav className={styles.nav}><Link href="/caregivers">مشاهدهٔ آگهی‌های سرپرستی</Link></nav>
    <AdoptionBoard personal/>
    <CaregiverDirectory personal/>
  </main>;
}
