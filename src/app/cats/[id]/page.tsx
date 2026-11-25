import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Uuid } from "@/shared/contracts/common";
import { getCat, getPublicCanonicalCatId } from "@/server/cats/cat-service";
import { getDb } from "@/server/db/client";
import { ApiError } from "@/server/http/api-error";
import { needLabels } from "../../home/discovery";
import { ageLabels, dateFormat, sexLabels } from "../labels";
import styles from "../cats.module.css";
import { FundingPanel } from "./funding-panel";

export const dynamic = "force-dynamic";

export default async function CatPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const db = getDb();
  const canonicalId = await getPublicCanonicalCatId(db, id.data);
  if (canonicalId) redirect("/cats/" + canonicalId);
  let cat;
  try {
    cat = await getCat(db, id.data);
  } catch (error) {
    if (error instanceof ApiError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const name = cat.name ?? "گربهٔ بی‌نام";
  return (
    <article>
      <h1>{name}</h1>
      <Link href={"/missions/report?cat=" + cat.id}>ثبت گزارش کمک</Link>
      <p>{cat.publicArea.label} · <time dateTime={cat.lastSeenAt}>{dateFormat.format(new Date(cat.lastSeenAt))}</time></p>
      {cat.photoIds.length > 0 && (
        <div className={styles.grid}>
          {cat.photoIds.map((id) => <Image key={id} className={styles.photo} src={"/api/v1/public-images/" + id}
            alt={"عکس " + name} width={640} height={480} unoptimized />)}
        </div>
      )}
      <dl className={styles.card}>
        <dt>جنسیت</dt><dd>{sexLabels[cat.sex]}</dd>
        <dt>سن تقریبی</dt><dd>{ageLabels[cat.ageEstimate]}</dd>
        <dt>نشانه‌های ظاهری</dt><dd>{cat.markings || "نامشخص"}</dd>
        <dt>مراقبت</dt><dd>{cat.careStatus === "has_caretaker" ? "دارای مراقب" : "نامشخص"}</dd>
        {cat.needs.length > 0 && <><dt>نیازها</dt><dd>{cat.needs.map((item) => needLabels[item]).join("، ")}</dd></>}
      </dl>
      <FundingPanel catId={cat.id} />
    </article>
  );
}
