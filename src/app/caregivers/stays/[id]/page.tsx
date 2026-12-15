import Link from "next/link";
import { notFound } from "next/navigation";
import { Uuid } from "@/shared/contracts/common";
import styles from "../../../cats/cats.module.css";
import { Stay } from "./stay";

export default async function StayPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  return <main className={styles.page}>
    <h1>جزئیات نگهداری</h1>
    <Stay id={id.data} />
    <nav className={styles.nav} aria-label="نگهداری"><Link href="/caregivers">بازگشت به نگهداری موقت</Link></nav>
  </main>;
}
