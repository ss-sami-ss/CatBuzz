import Link from "next/link";
import { cookies } from "next/headers";
import { resolveSession } from "@/server/auth/auth-service";
import { getDb } from "@/server/db/client";
import styles from "../cats/cats.module.css";
import { CommunityView } from "./community-view";

export default async function CommunityPage() {
  const token = (await cookies()).get("catbuzz_session")?.value;
  const session = token ? await resolveSession({ db: getDb(), now: () => new Date() }, token) : null;
  return <main className={styles.page}>
    <nav className={styles.nav} aria-label="جامعه"><Link href="/">CatBuzz</Link><Link href="/groups">گروه‌ها</Link><Link href="/education">آموزش و خطرهای محیطی</Link></nav>
    <h1>جامعهٔ CatBuzz</h1>
    <CommunityView active={session?.status === "active"} />
  </main>;
}
