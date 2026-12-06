import Link from "next/link";
import { EducationLibrary } from "./education-library";
import { Hazards } from "./hazards";
import styles from "../cats/cats.module.css";

export default function EducationPage() {
  return <main className={styles.page}>
    <nav className={styles.nav} aria-label="مسیر صفحه"><Link href="/">CatBuzz</Link><Link href="/community">جامعه</Link></nav>
    <h1>آموزش و خطرهای محیطی</h1>
    <EducationLibrary />
    <Hazards />
  </main>;
}
