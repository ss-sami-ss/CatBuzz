import Link from "next/link";
import { CaregiverDirectory } from "./directory";
import styles from "../cats/cats.module.css";

export default function CaregiversPage() {
  return <main className={styles.page}>
    <nav className={styles.nav} aria-label="نگهداری گربه"><Link href="/">CatBuzz</Link><Link href="/account">حساب کاربری</Link></nav>
    <h1>نگهداری موقت گربه</h1>
    <p>پرداخت آنلاین در CatBuzz غیرفعال است. امتیاز نگهدارنده از نظر درخواست‌دهندگان پیشین می‌آید.</p>
    <CaregiverDirectory />
  </main>;
}
