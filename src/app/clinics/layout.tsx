import type { ReactNode } from "react";
import styles from "../cats/cats.module.css";

export default function ClinicsLayout({ children }: { children: ReactNode }) {
  return <main className={styles.page}>
    {children}
  </main>;
}
