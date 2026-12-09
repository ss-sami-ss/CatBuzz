import Link from "next/link";

export function WorkspaceLinks({ caregiver, veterinarian, volunteer, reviewer, className }: {
  caregiver: boolean; veterinarian: boolean; volunteer: boolean; reviewer: boolean; className?: string;
}) {
  return <nav className={className} aria-label="فضای کار شما">
    <Link href="/discover">نقشه و پرونده‌ها</Link>
    <Link href="/caregivers#adoption-readiness-title">سرپرستی</Link>
    <Link href="/veterinary">درخواست دامپزشکی</Link>
    {veterinarian && <Link href="/veterinary#veterinary-queue">فضای کار دامپزشک</Link>}
    {caregiver && <Link href="/caregivers#own-stays-title">مدیریت نگهداری و واگذاری</Link>}
    {volunteer && <Link href="/missions">مأموریت‌های داوطلبی</Link>}
    <Link href="/calendar">تقویم</Link>
    <Link href="/messages">پیام‌ها</Link>
    <Link href="/community">جامعه</Link>
    <Link href="/groups">گروه‌ها</Link>
    <Link href="/education">آموزش</Link>
    <Link href="/clinics">کلینیک‌ها</Link>
    <Link href="/counseling">درخواست مشاوره</Link>
    <Link href="/account/activity">سابقهٔ فعالیت</Link>
    {reviewer && <Link href="/operations">پنل عملیات</Link>}
  </nav>;
}
