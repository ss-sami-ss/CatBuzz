import Link from "next/link";
import { localDemoConfig } from "@/server/auth/local-demo";
import { AccountView } from "./account-view";
import styles from "./account.module.css";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return (
    <main className={styles.page}>
      <Link href="/">CatBuzz</Link>
      <h1>حساب کاربری</h1>
      <AccountView purpose={mode === "sign_up" ? "sign_up" : "sign_in"} localDemo={Boolean(localDemoConfig())} />
    </main>
  );
}
