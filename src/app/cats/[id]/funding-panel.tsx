import { Suspense } from "react";
import { fundingHandlers } from "@/server/funding/handlers";
import { Skeleton } from "@/components/ui/skeleton";
import type { z } from "zod";
import type { PublicExpense, PublicFundraiser } from "@/shared/contracts/funding";
import styles from "../cats.module.css";

const amount = new Intl.NumberFormat("fa-IR");
const statusLabels = { pending: "در انتظار بررسی", approved: "تأیید شده", rejected: "رد شده" };

async function FundingEntries({ catId }: { catId: string }) {
  const url = "http://localhost/?targetKind=cat&targetId=" + catId;
  const [fundraising, spending] = await Promise.all([
    fundingHandlers.fundraisers(new Request(url)),
    fundingHandlers.expenses(new Request(url)),
  ]);
  if (!fundraising.ok || !spending.ok) return <p role="alert">اطلاعات حمایت و هزینه فعلاً در دسترس نیست. صفحه را دوباره بارگذاری کنید.</p>;
  const [{ data: fundraisers }, { data: expenses }]: [
    { data: z.infer<typeof PublicFundraiser>[] }, { data: z.infer<typeof PublicExpense>[] },
  ] = await Promise.all([fundraising.json(), spending.json()]);
  return <>
    <h3>درخواست‌های حمایت</h3>
    {fundraisers.length ? <ul className={styles.fundingList}>{fundraisers.map((fundraiser) => <li key={fundraiser.id} className={styles.card}>
      <strong>{fundraiser.title}</strong>
      {fundraiser.description && <p>{fundraiser.description}</p>}
      <span>مبلغ هدف {amount.format(fundraiser.goalMinor)} <bdi>{fundraiser.currency}</bdi></span>
      <span>دریافت‌کننده {fundraiser.recipientDescription}</span>
      <span>{fundraiser.status === "closed" ? "درخواست بسته شده" : "درخواست منتشر شده"}</span>
    </li>)}</ul> : <p>درخواست حمایتی منتشر نشده است.</p>}
    <h3>هزینه‌های ثبت‌شده</h3>
    {expenses.length ? <ul className={styles.fundingList}>{expenses.map((expense) => <li key={expense.id} className={styles.card}>
      <strong>{expense.category ?? "هزینهٔ ثبت‌شده"}</strong>
      <span>{amount.format(expense.amountMinor)} <bdi>{expense.currency}</bdi></span>
      <time dateTime={expense.day}>{new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(expense.day))}</time>
      <span>{statusLabels[expense.reviewStatus]}</span>
      {expense.invoiceUrl ? <a href={expense.invoiceUrl}>مشاهدهٔ نسخهٔ عمومی فاکتور</a> :
        <span>{expense.hasInvoice ? "نسخهٔ عمومی در دسترس نیست" : "فاکتور ثبت نشده است"}</span>}
    </li>)}</ul> : <p>هنوز هزینه‌ای ثبت نشده است.</p>}
  </>;
}

export function FundingPanel({ catId }: { catId: string }) {
  return <section aria-labelledby="funding-title">
    <h2 id="funding-title">حمایت و هزینه‌ها</h2>
    <p>پرداخت آنلاین در CatBuzz فعال نیست.</p>
    <Suspense fallback={<p role="status"><Skeleton height="2rem" /> در حال بارگذاری حمایت و هزینه‌ها…</p>}>
      <FundingEntries catId={catId} />
    </Suspense>
  </section>;
}
