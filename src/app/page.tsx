import Link from "next/link";
import { LandingAuthButton } from "./home/landing-surface";
import { InteractiveMap } from "./home/interactive-map";
import styles from "./home/landing.module.css";

import { activeId } from "@/server/account/workspaces";
import { MemberHome } from "./home/member-home";

export default async function HomePage() {
  if (await activeId()) return <MemberHome />;
  return <main className={styles.content}>
      <section className={styles.hero} data-reactive>
        <div className={styles.heroCopy}>
          <h1>با هم مراقب<br />گربه‌های محله‌ایم.</h1>
          <p>CatBuzz به همسایه‌ها، داوطلبان، سرپرستان و دامپزشکان کمک می‌کند مراقبت از گربه‌ها را هماهنگ کنند.</p>
          <LandingAuthButton purpose="sign_up" className={styles.button} accountLabel="رفتن به حساب کاربری">عضویت در CatBuzz</LandingAuthButton>
        </div>
        <InteractiveMap />
      </section>
      <nav className={styles.workspaceLinks} aria-label="آگهی‌های عمومی">
        <Link href="/caregivers">سرپرستی گربه‌ها</Link>
        <Link href="/lost">گربه‌های گمشده و پیداشده</Link>
      </nav>
      <section className={styles.features} aria-label="امکانات CatBuzz">
        <article data-reactive><span aria-hidden="true">⌖</span><h2>مشاهده و گزارش</h2><p>مشاهده‌ای از محله ثبت کنید و وقتی گربه‌ای کمک می‌خواهد، موضوع را به داوطلب‌ها اطلاع دهید.</p></article>
        <article data-reactive><span aria-hidden="true">⌂</span><h2>خانهٔ امن</h2><p>برای نگهداری موقت یا سرپرستی دائمی اعلام آمادگی کنید و درخواست‌های خود را دنبال کنید.</p></article>
        <article data-reactive><span aria-hidden="true">✚</span><h2>پیگیری دامپزشکی</h2><p>درخواست بررسی دامپزشکی ثبت کنید و از مسیر حساب خود، پیشنهادها و نتیجه را ببینید.</p></article>
      </section>
    </main>;
}
