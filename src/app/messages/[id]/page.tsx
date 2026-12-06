import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Uuid } from "@/shared/contracts/common";
import { resolveSession } from "@/server/auth/auth-service";
import { getDb } from "@/server/db/client";
import { MessageRoom } from "../message-room";
import styles from "../messages.module.css";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const token = (await cookies()).get("catbuzz_session")?.value;
  const session = token ? await resolveSession({ db: getDb(), now: () => new Date() }, token) : null;
  const local = process.env.APP_ORIGIN === "http://localhost:3000" ? "ws://localhost:3001" : null;
  return <main className={styles.page}>
    <nav aria-label="مسیر صفحه"><Link href="/messages">پیام‌های خصوصی</Link></nav>
    <h1>گفت‌وگوی خصوصی</h1>
    {session?.status === "active"
      ? <MessageRoom key={id.data} id={id.data} viewer={session.userId} realtimeUrl={process.env.CATBUZZ_REALTIME_URL || local} />
      : <p>برای مشاهدهٔ گفتگو، <Link href="/account">وارد حساب فعال شوید</Link>.</p>}
  </main>;
}
