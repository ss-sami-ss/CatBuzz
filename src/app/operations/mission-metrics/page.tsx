import Link from "next/link";
import { MissionMetricsView } from "../../missions/mission-insights";
import styles from "../../cats/cats.module.css";

export default function MissionMetricsPage() {
  return <main className={styles.page}>
    <h1>شاخص‌های مأموریت</h1>
    <MissionMetricsView />
    <nav className={styles.nav} aria-label="مسیر صفحه"><Link href="/operations">پنل عملیات</Link></nav>
  </main>;
}
