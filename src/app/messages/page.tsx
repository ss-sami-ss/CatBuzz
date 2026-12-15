import Link from "next/link";
import { Uuid } from "@/shared/contracts/common";
import { MessageInbox } from "./message-inbox";
import styles from "./messages.module.css";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ recipient?: string | string[] }> }) {
  const recipient = Uuid.safeParse((await searchParams).recipient);
  return <main className={styles.page}>
    <h1>پیام‌های خصوصی</h1>
    <MessageInbox key={recipient.data} recipient={recipient.data} />
    <nav aria-label="مسیر صفحه"><Link href="/groups">گروه‌ها</Link></nav>
  </main>;
}
