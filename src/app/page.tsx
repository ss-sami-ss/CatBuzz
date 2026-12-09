import { LandingAuthButton } from "./home/landing-surface";
import styles from "./home/landing.module.css";

export default function HomePage() {
  return <main className={styles.content}>
      <section className={styles.hero} data-reactive>
        <div className={styles.heroCopy}>
          <h1>با هم مراقب<br />گربه‌های محله‌ایم.</h1>
          <p>CatBuzz به همسایه‌ها، داوطلبان، سرپرستان و دامپزشکان کمک می‌کند مراقبت از گربه‌ها را هماهنگ کنند.</p>
          <LandingAuthButton purpose="sign_up" className={styles.button} accountLabel="رفتن به حساب کاربری">عضویت در CatBuzz</LandingAuthButton>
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
    </main>;
}
