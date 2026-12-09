import { Agenda } from "./agenda";
import styles from "./calendar.module.css";

export default function CalendarPage() {
  return <main className={styles.page}>
    <h1>تقویم و اعلان‌ها</h1>
    <Agenda />
  </main>;
}
