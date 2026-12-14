"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import styles from "./landing.module.css";

const sections: Record<string, [string, string?]> = {
  account: ["حساب کاربری", "سابقهٔ فعالیت"],
  calendar: ["تقویم"],
  caregivers: ["سرپرستی و نگهداری", "جزئیات نگهداری"],
  cats: ["پروندهٔ گربه‌ها", "جزئیات پرونده"],
  clinics: ["کلینیک‌ها", "جزئیات کلینیک"],
  community: ["جامعه"],
  counseling: ["مشاوره"],
  discover: ["نقشه و جست‌وجو"],
  education: ["آموزش و خطرهای محیطی"],
  groups: ["گروه‌ها", "جزئیات گروه"],
  messages: ["پیام‌ها", "گفت‌وگو"],
  missions: ["مأموریت‌ها", "جزئیات مأموریت"],
  operations: ["پنل عملیات"],
  veterinary: ["دامپزشکی"],
  about: ["دربارهٔ ما"],
  contact: ["تماس با ما"],
  sample: ["نمونهٔ طراحی", "فرم‌های نمونه"],
};
const details: Record<string, string> = {
  "account/stays": "پیگیری نگهداری",
  "account/care": "سرپرستی من",
  "account/lost": "آگهی‌های گمشدهٔ من",
  "cats/new": "ثبت گربه",
  "missions/reports": "گزارش‌های کمک",
  "missions/report": "ثبت گزارش کمک",
  "missions/review": "صف رسیدگی",
  "operations/education": "بازبینی آموزش و خطرها",
  "operations/mission-metrics": "شاخص‌های مأموریت",
};

export function PageFrame({ children, hasWorkspace }: { children: ReactNode; hasWorkspace: boolean }) {
  const [root, nested] = (usePathname() ?? "/").split("/").filter(Boolean);
  const section = root ? sections[root] : undefined;
  const detail = nested ? details[`${root}/${nested}`] ?? section?.[1] : undefined;

  return <div className={styles.siteBody} data-interior={root ? "" : undefined}>
    {section && (!hasWorkspace || detail) && <nav aria-label="مسیر بخش" className={styles.breadcrumbs}>
      {detail ? <><Link href={`/${root}`}>{section[0]}</Link><span aria-hidden="true">‹</span><span aria-current="page">{detail}</span></>
        : <span aria-current="page">{section[0]}</span>}
    </nav>}
    {children}
  </div>;
}
