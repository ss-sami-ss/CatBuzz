import Link from "next/link";
import { EducationReview } from "./review";
import styles from "../../cats/cats.module.css";

export default function EducationOperationsPage() {
  return <main className={styles.page}>
    <h1>بازبینی آموزش و خطرهای محیطی</h1>
    <nav className={styles.nav} aria-label="مسیر صفحه">
      <Link href="/operations">پنل عملیات</Link><Link href="/education">آموزش و خطرهای محیطی</Link>
    </nav>
    <EducationReview />
  </main>;
}
