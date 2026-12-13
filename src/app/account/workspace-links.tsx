"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

function subscribeHash(update: () => void) {
  window.addEventListener("hashchange", update);
  return () => window.removeEventListener("hashchange", update);
}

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
  const pathname = usePathname();
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const section = pathname.startsWith("/cats/") || pathname === "/cats" ? "/discover" : pathname;
  const active = links.find(([href]) => href === section + hash)
    ?? links.find(([href]) => {
      const [path] = href.split("#");
      return section === path || section.startsWith(path + "/");
    });
  return <nav className={className} aria-label="فضای کار شما">
    {links.map(([href, label]) => {
      const current = active?.[0] === href ? "page" : undefined;
      // Native fragment navigation also emits hashchange on same-page jumps.
      return href.startsWith(pathname + "#") || (href === pathname && hash)
        ? <a key={href} href={href === pathname ? "#" : href} aria-current={current} onClick={onNavigate}>{label}</a>
        : <Link key={href} href={href} aria-current={current} onNavigate={onNavigate}>{label}</Link>;
    })}
  </nav>;
}
