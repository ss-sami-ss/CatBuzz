import {activeId} from "@/server/account/workspaces";
import { Agenda } from "./agenda";
import styles from "./calendar.module.css";

export default async function CalendarPage() {
  return <main className={styles.page}>
    <h1>تقویم و اعلان‌ها</h1>
    <Agenda user={await activeId()} />
  </main>;
}
