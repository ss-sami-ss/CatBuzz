import {activeId} from "@/server/account/workspaces";
import {LandingAuthButton} from "../../home/landing-surface";
import {cookies} from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Uuid } from "@/shared/contracts/common";
import { caregiverHandlers } from "@/server/caregivers/handlers";
import type { PublicCaregiverSummary } from "@/shared/contracts/caregivers";
import styles from "../../cats/cats.module.css";

export const dynamic = "force-dynamic";

export default async function CaregiverPage({ params }: { params: Promise<{ id: string }> }) {
  if(!await activeId())return <main className={styles.page}><LandingAuthButton purpose="sign_in">برای مشاهدهٔ خدمات ابتدا وارد شوید</LandingAuthButton></main>;
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const route = { params: Promise.resolve({ id: id.data }) };
  const request = new Request("http://localhost",{headers:{cookie:(await cookies()).toString()}});
  const [detail, reviews] = await Promise.all([caregiverHandlers.detail(request, route), caregiverHandlers.reviews(request, route)]);
  if (detail.status === 404) notFound();
  if (!detail.ok) return <main className={styles.page}><p role="alert">پروفایل در دسترس نیست.</p><Link href="/caregivers">بازگشت</Link></main>;
  const { data: profile } = await detail.json() as { data: PublicCaregiverSummary };
  const feedback = reviews.ok ? (await reviews.json() as { data: { id: string; rating: number; body: string | null }[] }).data : null;
  return <main className={styles.page}>
    <nav className={styles.nav} aria-label="نگهدارنده"><Link href="/caregivers">بازگشت به سرپرستی</Link></nav>
    <h1><bdi>{profile.username}</bdi></h1>
    <p>{profile.publicArea.label}</p>
    <p>اعتبار این پروفایل از نظر درخواست‌دهندگان پیشین می‌آید. بررسی CatBuzz فقط برای محتوای پروفایل است.</p>
    <dl className={styles.card}>
      <dt>ظرفیت</dt><dd>{new Intl.NumberFormat("fa-IR").format(profile.capacity)} گربه</dd>
      <dt>هزینهٔ اعلام‌شده</dt><dd>{profile.pricing.type === "free" ? "رایگان" : new Intl.NumberFormat("fa-IR").format(profile.pricing.priceMinor) + " " + profile.pricing.currency}</dd>
      <dt>میانگین امتیاز</dt><dd>{profile.trust.averageRating === null ? "به تعداد کافی نظر ثبت نشده است." : new Intl.NumberFormat("fa-IR").format(profile.trust.averageRating)}</dd>
    </dl>
    <h2>نظر درخواست‌دهندگان پیشین</h2>
    {!feedback ? <p role="alert">نظرها بارگذاری نشدند.</p> : feedback.length ? <ul className={styles.fundingList}>{feedback.map((review) =>
      <li key={review.id} className={styles.card}><strong>{new Intl.NumberFormat("fa-IR").format(review.rating)} از ۵</strong>{review.body && <p>{review.body}</p>}</li>)}</ul> : <p>هنوز نظری منتشر نشده است.</p>}
  </main>;
}
