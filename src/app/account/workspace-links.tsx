import Link from "next/link";

export type WorkspaceRoles = { caregiver: boolean; veterinarian: boolean; volunteer: boolean; reviewer: boolean };

export function WorkspaceLinks({ caregiver, veterinarian, volunteer, reviewer, className, onNavigate }: WorkspaceRoles & {
  className?: string; onNavigate?: () => void;
}) {
  const links = [
    ["/discover", "نقشه و پرونده‌ها"],
    ["/caregivers#adoption-readiness-title", "سرپرستی"],
    ["/veterinary", "درخواست دامپزشکی"],
    ...(veterinarian ? [["/veterinary#veterinary-queue", "فضای کار دامپزشک"]] : []),
    ...(caregiver ? [["/caregivers#own-stays-title", "مدیریت نگهداری و واگذاری"]] : []),
    ...(volunteer ? [["/missions", "مأموریت‌های داوطلبی"]] : []),
    ["/calendar", "تقویم"],
    ["/messages", "پیام‌ها"],
    ["/community", "جامعه"],
    ["/groups", "گروه‌ها"],
    ["/education", "آموزش"],
    ["/clinics", "کلینیک‌ها"],
    ["/counseling", "درخواست مشاوره"],
    ["/account/activity", "سابقهٔ فعالیت"],
    ...(reviewer ? [["/operations", "پنل عملیات"]] : []),
  ] as [string, string][];
  return <nav className={className} aria-label="فضای کار شما">
    {links.map(([href, label]) => <Link key={href} href={href} onNavigate={onNavigate}>{label}</Link>)}
  </nav>;
}
