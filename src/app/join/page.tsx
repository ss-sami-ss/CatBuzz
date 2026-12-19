import Link from "next/link";
import { RecordsTable } from "@/components/ui/records-table";
import { activeId, memberships } from "@/server/account/workspaces";
import { listOwnCredentials } from "@/server/auth/access-policy";
import { getDb } from "@/server/db/client";
import { spaces } from "../account/spaces";
import styles from "../account/spaces.module.css";
import { Join } from "./join";

const status={pending:"در انتظار بررسی",verified:"تأیید شده",rejected:"رد شده",expired:"منقضی",revoked:"لغو شده",unverified:"تأیید نشده"};
export default async function JoinPage(){
  const id=await activeId();
  const [credentials,centers]=id?await Promise.all([listOwnCredentials(getDb(),id,new Date()),memberships(id)]):[[],[]];
  return <main className={styles.page}>
    <h1>همکاری با CatBuzz</h1>
    <p>با همان حساب شخصی می‌توانید در چند نقش فعالیت کنید.</p>
    <Join active={!!id}/>
    {id && <section className={styles.panel}><h2>پیگیری درخواست‌ها</h2>
      {credentials.length || centers.length ? <RecordsTable label="پیگیری درخواست‌های همکاری" columns={["درخواست","نوع","وضعیت"]}
        rows={[
          ...credentials.map(c=>({id:c.id,cells:[spaces[c.profession][0],"صلاحیت حرفه‌ای",status[c.status]]})),
          ...centers.map((c,i)=>({id:`clinic-${i}`,cells:[c.name,"کلینیک",status[c.status]]})),
        ]}/> : <p>هنوز مدرک یا مرکزی ثبت نکرده‌اید.</p>}
      <Link href="/account">ویرایش توانمندی‌های داوطلبانه</Link>
    </section>}
  </main>;
}
