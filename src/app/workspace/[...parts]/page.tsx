import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Assignment } from "../assignment";
import { activeId, assignedRequests, availableSpaces, memberships, previewAllowed } from "@/server/account/workspaces";
import { spaces, spaceIds, destinations, type Space } from "../../account/spaces";
import styles from "../../account/spaces.module.css";

const examples: Record<Space,string[]> = {
  personal:["نارنج • یوسف‌آباد","گربه‌های نیازمند خانه","کلینیک‌ها و مشاوره","گروه محله","برنامه امروز"],
  veterinarian:["برفی • درخواست معاینه","فندق • پیگیری پرونده","ساعت ۱۶ • ویزیت","مرکز همکار • ونک"],
  rescuer:["امیرآباد • درخواست انتقال","انتقال برفی به کلینیک","گزارش کمک در محله","محدوده مأموریت • منطقه ۶"],
  counselor:["درخواست مشاوره رفتار با حیوان","ساعت ۱۴ • جلسه آنلاین","گفت‌وگو با درخواست‌دهنده"],
  clinic:["کلینیک سرو • تهران","نوبت ساعت ۱۵ • نارنج","شیفت عصر • دامپزشک و تکنسین","معاینه و واکسیناسیون"],
  volunteer:["غذارسانی • پارک محله","گزارش نیاز به کمک","ساعت ۱۸ • غذارسانی"],
  foster:["فندق • نگهداری موقت","درخواست سرپرستی فندق","فردا • تحویل به سرپرست"],
  vet_technician:["ساعت ۹ • شروع شیفت","کلینیک سرو","هماهنگی با پذیرش"],
  coordinator:["گزارش انتقال • در انتظار بررسی","پیگیری مأموریت‌های محله","هماهنگی تیم‌های امداد"],
  admin:["درخواست عضویت دامپزشک","کلینیک سرو • بررسی موقعیت","مقاله در انتظار بررسی","گزارش عملکرد تیم‌ها"],
};

export default async function Workspace({params}:{params:Promise<{parts:string[]}>}) {
  const {parts} = await params;
  const [segment="",index="0"] = parts;
  const preview = segment.startsWith("preview-");
  const role = spaceIds.find(key=>segment===(preview?"preview-":"")+key);
  const id = await activeId();
  if (!id) redirect("/account");
  if (!role || parts.length>2 || !/^[0-4]$/.test(index) || Number(index)>=examples[role].length ||
    !(preview ? previewAllowed(id) : (await availableSpaces(id)).includes(role))) notFound();
  const [title,...tabs] = spaces[role];
  const selected=Number(index);
  const target=destinations[role][selected];
  const requests=role==="counselor" && !preview && selected===0 ? await assignedRequests(id) : [];
  const centers=role==="clinic" && !preview ? (await memberships(id)).filter(c=>c.status==="verified" && c.role==="manager") : [];
  return <main className={styles.page}>
    <span className={styles.badge}>{preview?"پیش‌نمایش علی • داده‌های آزمایشی":"فضای کاری من"}</span>
    <h1>{title}</h1>
    <div className={styles.grid}>{tabs.map((tab,i)=>
      <Link className={styles.tile} key={tab} href={"/workspace/"+segment+"/"+i} aria-current={i===selected?"page":undefined}>
        <strong>{tab}</strong>{preview && <small>{examples[role][i]}</small>}
      </Link>)}</div>
    <section className={styles.panel}>
      <h2>{tabs[selected]}</h2>
      {preview && <strong>{examples[role][selected]}</strong>}
      {centers.map(c=><div key={c.name}>{c.name} • {c.address} • {c.services.join("، ")}</div>)}
      {target ? <Link className={styles.action} href={target}>{preview?"خروج از پیش‌نمایش و ورود با حساب علی":"ورود به بخش"} • {tabs[selected]}</Link>
        : preview ? <p>این بخش نمونه است و عملیاتی روی اطلاعات واقعی انجام نمی‌دهد.</p>
        : role==="counselor" ? requests.length ? requests.map(r=><Assignment key={r.id} id={r.id} date={r.date.toLocaleDateString("fa-IR")}/>) : <p>ارجاع فعالی ندارید.</p>
        : (selected===1 || selected===2) && <p>مدیریت پذیرش و کارکنان مرکز هنوز فعال نشده است.</p>}
      {preview && <small>انتخاب نقش مجوز تازه‌ای نمی‌دهد. برای تغییر نقش از منوی پروفایل استفاده کنید.</small>}
    </section>
    <Link href="/discover">بازگشت به فضای شخصی</Link>
  </main>;
}
