import Link from "next/link";
import { AccountView } from "./account-view";
import styles from "./account.module.css";

export default function AccountPage() {
  return (
    <main className={styles.page}>
      <Link href="/">CatBuzz</Link>
      <h1>حساب کاربری</h1>
      <nav aria-label="حساب کاربری">
        <Link href="/account/activity">سابقهٔ فعالیت</Link>
        {" · "}<Link href="/operations">پنل عملیات</Link>
      </nav>
      <AccountView />
    </main>
  );
}
