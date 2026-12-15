"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import styles from "./landing.module.css";

export function PageFrame({ children }: { children: ReactNode }) {
  return <div className={styles.siteBody} data-interior={usePathname() !== "/" ? "" : undefined}>
    {children}
  </div>;
}
