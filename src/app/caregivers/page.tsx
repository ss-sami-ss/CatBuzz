import { AdoptionBoard } from "./adoption-board";
import { CaregiverDirectory } from "./directory";
import styles from "../cats/cats.module.css";

export default function CaregiversPage() {
  return <main className={styles.page}>
    <h1>نگهداری موقت گربه و سرپرستی</h1>
    <AdoptionBoard />
    <h2>نگهدارندگان موقت</h2>
    <p>پرداخت آنلاین در CatBuzz غیرفعال است. امتیاز نگهدارنده از نظر درخواست‌دهندگان پیشین می‌آید.</p>
    <CaregiverDirectory />
  </main>;
}
