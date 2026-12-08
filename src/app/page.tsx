import Link from "next/link";
import { cookies } from "next/headers";
import { resolveSession } from "@/server/auth/auth-service";
import { SESSION_COOKIE } from "@/server/auth/session-cookie";
import { getDb } from "@/server/db/client";
import { localDemoConfig } from "@/server/auth/local-demo";
import { WeatherControl } from "./home/weather-control";
import { LandingAuthButton, LandingSurface } from "./home/landing-surface";
import styles from "./home/landing.module.css";

export default async function HomePage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = token ? await resolveSession({ db: getDb(), now: () => new Date() }, token) : null;
  return <LandingSurface className={styles.site} localDemo={Boolean(localDemoConfig())}>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} dir="ltr"><span aria-hidden="true">✦</span> CatBuzz</Link>
      <nav aria-label="ورود و ثبت‌نام" className={styles.headerActions}>
        {session ? <Link href="/account" data-account-link className={styles.button}>فضای کار من</Link> : <>
          <LandingAuthButton purpose="sign_in" className={styles.quiet}>ورود</LandingAuthButton>
          <LandingAuthButton purpose="sign_up" className={styles.button}>ثبت‌نام</LandingAuthButton>
        </>}
        <WeatherControl />
      </nav>
    </header>
    <main className={styles.content}>
      <section className={styles.hero} data-reactive>
        <div className={styles.heroCopy}>
          <h1>با هم مراقب<br />گربه‌های محله‌ایم.</h1>
          <p>CatBuzz به همسایه‌ها، داوطلبان، سرپرستان و دامپزشکان کمک می‌کند مراقبت از گربه‌ها را هماهنگ کنند.</p>
          {session ? <Link href="/account" className={styles.button}>رفتن به حساب کاربری</Link> :
            <LandingAuthButton purpose="sign_up" className={styles.button}>عضویت در CatBuzz</LandingAuthButton>}
        </div>
        <figure className={styles.figure} aria-label="نقشهٔ نمایشی همکاری برای غذارسانی و سرپرستی">
          <div className={styles.map} aria-hidden="true">
            <span className={styles.river} />
            <span className={styles.park} />
            <span className={`${styles.pin} ${styles.pinOne}`}>🐱</span>
            <span className={`${styles.pin} ${styles.pinTwo}`}>😺</span>
            <span className={`${styles.pin} ${styles.pinThree}`}>🐈</span>
            <span className={`${styles.courier} ${styles.food}`}>🥣</span>
            <span className={`${styles.courier} ${styles.house}`}>⌂</span>
          </div>
          <figcaption>نقشهٔ نمایشی</figcaption>
        </figure>
      </section>
      <section className={styles.features} aria-label="امکانات CatBuzz">
        <article data-reactive><span aria-hidden="true">⌖</span><h2>مشاهده و گزارش</h2><p>مشاهده‌ای از محله ثبت کنید و وقتی گربه‌ای کمک می‌خواهد، موضوع را به داوطلب‌ها اطلاع دهید.</p></article>
        <article data-reactive><span aria-hidden="true">⌂</span><h2>خانهٔ امن</h2><p>برای نگهداری موقت یا سرپرستی دائمی اعلام آمادگی کنید و درخواست‌های خود را دنبال کنید.</p></article>
        <article data-reactive><span aria-hidden="true">✚</span><h2>پیگیری دامپزشکی</h2><p>درخواست بررسی دامپزشکی ثبت کنید و از مسیر حساب خود، پیشنهادها و نتیجه را ببینید.</p></article>
      </section>
    </main>
    <footer className={styles.footer}>
      <div className={styles.footerPanel} data-reactive>
        <div className={styles.footerIdentity}>
          <Link href="/" className={styles.brand} dir="ltr"><span aria-hidden="true">✦</span> CatBuzz</Link>
          <p>جایی برای همکاری همسایه‌ها در مراقبت از گربه‌های محله.</p>
          {session ? <Link href="/account" className={styles.footerAction}>فضای کار من <span aria-hidden="true">↖</span></Link> :
            <LandingAuthButton purpose="sign_up" className={styles.footerAction}>عضویت در CatBuzz <span aria-hidden="true">↖</span></LandingAuthButton>}
        </div>
        <nav aria-label="پیوندهای پایانی" className={styles.footerLinks}>
          <Link href="/contact"><span><strong>تماس با ما</strong><small>ارسال پیام برای تیم CatBuzz</small></span><span aria-hidden="true">↖</span></Link>
          <Link href="/about"><span><strong>دربارهٔ ما</strong><small>آشنایی با فعالیت CatBuzz</small></span><span aria-hidden="true">↖</span></Link>
        </nav>
      </div>
    </footer>
  </LandingSurface>;
}
