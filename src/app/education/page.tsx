import Link from "next/link";
import { EducationLibrary } from "./education-library";
import { Hazards } from "./hazards";
import styles from "../cats/cats.module.css";

export default function EducationPage() {
  return <main className={styles.page}>
    <h1>آموزش و خطرهای محیطی</h1>
    <EducationLibrary />
    <Hazards />
    <nav className={styles.nav} aria-label="مسیر صفحه"><Link href="/community">جامعه</Link></nav>
  </main>;
}
