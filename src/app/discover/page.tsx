import { approvedLocations } from "@/server/clinics/directory";
import { localClinicPreview } from "@/server/clinics/review";
import { getDb } from "@/server/db/client";
import Link from "next/link";
import { HomeExplorer } from "../home/home-explorer";
import styles from "../home/home.module.css";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const vets = await Promise.all([approvedLocations(getDb()), localClinicPreview(getDb())])
    .then(([approved, preview]) => [...approved, ...preview]).catch(() => null);
  return <main className={styles.page}>
    <nav aria-label="ناوبری جست‌وجو" className={styles.nav}><Link href="/cats">پروندهٔ گربه‌ها</Link></nav>
    <h1>نقشه و جست‌وجو</h1>
    <HomeExplorer vets={vets} />
  </main>;
}
