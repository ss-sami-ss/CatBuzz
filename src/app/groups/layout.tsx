import Link from "next/link";
import type { ReactNode } from "react";
import styles from "../cats/cats.module.css";

export default function GroupsLayout({ children }: { children: ReactNode }) {
  return <main className={styles.page}>
    {children}
    <nav aria-label="گروه‌ها" className={styles.nav}>
      <Link href="/groups">فهرست گروه‌ها</Link>
    </nav>
  </main>;
}
