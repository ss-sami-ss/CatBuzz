import Link from "next/link";
import { cookies } from "next/headers";
import { resolveSession } from "@/server/auth/auth-service";
import { requireProfessionalCredential } from "@/server/auth/access-policy";
import { getDb } from "@/server/db/client";
import { ApiError } from "@/server/http/api-error";
import styles from "../cats/cats.module.css";
import { VeterinaryView } from "./veterinary-view";
import { FosterMedication } from "./foster-medication";

export default async function VeterinaryPage({searchParams}:{searchParams:Promise<{visit?:string}>}) {
  const local = (await searchParams).visit === "local";
  const token = (await cookies()).get("catbuzz_session")?.value;
  const session = token ? await resolveSession({ db: getDb(), now: () => new Date() }, token) : null;
  const active = session?.status === "active";
  let canOffer = false;
  if (active) {
    try {
      await requireProfessionalCredential(getDb(), session.userId, "veterinarian", new Date());
      canOffer = true;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "FORBIDDEN") throw error;
    }
  }
  return <main className={styles.page}>
    <nav className={styles.nav} aria-label="دامپزشکی"><Link href="/clinics">کلینیک‌ها</Link></nav>
    <h1>درخواست دامپزشکی</h1>
    {active ? <VeterinaryView key={String(local)} local={local} canOffer={canOffer} />
      : <p><Link href="/account">برای ثبت یا پیگیری درخواست وارد حساب فعال شوید</Link></p>}
    {canOffer && <FosterMedication />}
  </main>;
}
