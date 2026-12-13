import { clinicReviewer, clinicQueue } from "@/server/clinics/review";
import { getDb } from "@/server/db/client";
import { ClinicReview } from "./review";
import styles from "../../cats/cats.module.css";

export default async function Page() {
  const actor = await clinicReviewer();
  return <main className={styles.page}>
    <h1>بررسی دامپزشکی‌ها</h1>
    {!actor ? <p role="alert">ورود با حساب مدیر دامپزشکی‌ها لازم است.</p>
      : <ClinicReview rows={await clinicQueue(getDb(), actor)} />}
  </main>;
}
