import Link from "next/link";
import { publicDirectory } from "@/server/clinics/directory";
import { getDb } from "@/server/db/client";
import { Directory } from "./directory";
import { examples } from "./examples";

export const dynamic = "force-dynamic";

export default async function ClinicsPage() {
  const entries=await publicDirectory(getDb()).catch(()=>null);
  return <>
    <h1>کلینیک‌های دامپزشکی</h1>
    {!entries && <p role="alert">دریافت مراکز ثبت‌شده ممکن نشد. <Link href="/clinics">تلاش دوباره</Link></p>}
    <Directory clinics={entries??[]} samples={process.env.NODE_ENV==="development"?examples:[]}/>
  </>;
}
