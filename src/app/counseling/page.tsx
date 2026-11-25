import Link from "next/link";
import styles from "../cats/cats.module.css";
import { CounselingForm } from "./counseling-form";

export default function CounselingPage() {
  return <main className={styles.page}>
    <nav className={styles.nav} aria-label="مشاوره"><Link href="/">CatBuzz</Link><Link href="/account">حساب کاربری</Link></nav>
    <h1>درخواست مشاوره و بهبود رفتار با حیوانات</h1>
    <p>درخواست شما خصوصی است. اگر می‌خواهید فرد دیگری را دعوت کنید، نشانی همین صفحه را در اختیارش بگذارید.</p>
    <CounselingForm />
  </main>;
}
