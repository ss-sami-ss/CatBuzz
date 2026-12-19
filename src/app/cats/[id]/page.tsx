import Image from "next/image";
import Link from "next/link";
import { RecordsTable } from "@/components/ui/records-table";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { resolveSession } from "@/server/auth/auth-service";
import { catNames, cats } from "@/server/db/schema";
import { Uuid } from "@/shared/contracts/common";
import { getCat, getPublicCanonicalCatId } from "@/server/cats/cat-service";
import { getDb } from "@/server/db/client";
import { ApiError } from "@/server/http/api-error";
import { needLabels } from "../../home/discovery";
import { ageLabels, dateFormat, sexLabels } from "../labels";
import styles from "../cats.module.css";
import { FundingPanel } from "./funding-panel";
import { NamePollPanel } from "./name-poll-panel";
import { OwnershipClaim } from "./ownership-claim";
import { AdoptionPanel } from "./adoption-panel";
import { findAcceptedAdoption, listOpenAdoptions, listOwnCatApplications } from "@/server/adoption/handlers";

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
  const token = (await cookies()).get("catbuzz_session")?.value;
  const session = token ? await resolveSession({ db, now: () => new Date() }, token) : null;
  const canVote = session?.status === "active";
  const [owner, history, listings, applications, accepted] = await Promise.all([
    canVote ? db.select({ id: cats.createdBy }).from(cats).where(eq(cats.id, cat.id)) : [],
    db.select({ name: catNames.name, from: catNames.validFrom, to: catNames.validTo }).from(catNames)
      .where(eq(catNames.catId, cat.id)).orderBy(desc(catNames.validFrom)).limit(20),
    listOpenAdoptions(db, cat.id),
    canVote ? listOwnCatApplications(db, cat.id, session.userId) : [],
    canVote ? findAcceptedAdoption(db, cat.id, session.userId) : null,
  ]);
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
      <OwnershipClaim key={cat.id} catId={cat.id} active={canVote} />
      <AdoptionPanel key={cat.id} catId={cat.id} active={canVote} canManage={canVote && owner[0]?.id === session?.userId}
        listings={listings} applications={applications} accepted={accepted} />
      <NamePollPanel key={cat.id} catId={cat.id} version={cat.version} canVote={canVote} canManage={canVote && owner[0]?.id === session?.userId} />
      {history.length > 0 && <section aria-labelledby="name-history">
        <h2 id="name-history">تاریخچهٔ نام</h2>
        <RecordsTable label="تاریخچهٔ نام" columns={["نام","از تاریخ","تا تاریخ"]}
          rows={history.map(item=>({id:item.from.toISOString(),cells:[
            item.name,
            <time dateTime={item.from.toISOString()}>{dateFormat.format(item.from)}</time>,
            item.to ? <time dateTime={item.to.toISOString()}>{dateFormat.format(item.to)}</time> : "نام فعلی",
          ]}))}/>
      </section>}
    </article>
  );
}
