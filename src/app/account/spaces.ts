export const spaces = {
  personal: ["کاربر عادی", "نقشه و پرونده‌ها", "سرپرستی", "خدمات", "جامعه", "کارهای من"],
  veterinarian: ["دامپزشک", "درخواست‌های درمان", "پرونده‌ها", "تقویم", "کلینیک‌ها"],
  rescuer: ["امدادگر", "گزارش‌های کمک", "مأموریت‌ها", "ثبت گزارش", "نقشه"],
  counselor: ["روان‌شناس و مشاور", "درخواست‌های ارجاعی", "جلسات", "پیام‌ها"],
  clinic: ["مدیر کلینیک", "مرکز من", "پذیرش", "پزشکان", "خدمات"],
  volunteer: ["داوطلب", "مأموریت‌ها", "ثبت گزارش", "تقویم"],
  foster: ["نگهدارنده", "نگهداری‌های من", "واگذاری", "تقویم"],
  vet_technician: ["تکنسین دامپزشکی", "برنامه کاری", "کلینیک‌ها", "پیام‌ها"],
  coordinator: ["مدیر مجموعه", "صف رسیدگی", "شاخص‌های مأموریت", "عملیات"],
  admin: ["ادمین کل", "عملیات", "بررسی مراکز", "بازبینی آموزش", "شاخص‌های مأموریت"],
} as const;
export type Space = keyof typeof spaces;
export const spaceIds = Object.keys(spaces) as Space[];
export const destinations: Record<Space, string[]> = {
  personal: ["/discover","/caregivers","/clinics","/community","/calendar"],
  veterinarian: ["/veterinary/online#veterinary-queue","/cats","/calendar","/clinics"],
  rescuer: ["/missions/reports","/missions","/missions/report","/discover"],
  counselor: ["","/calendar","/messages"],
  clinic: ["","","",""],
  volunteer: ["/missions","/missions/report","/calendar"],
  foster: ["/account/stays#own-stays-title","/account/care#adoption-readiness-title","/calendar"],
  vet_technician: ["/calendar","/clinics","/messages"],
  coordinator: ["/missions/review","/operations/mission-metrics","/operations"],
  admin: ["/operations","/operations/clinics","/operations/education","/operations/mission-metrics"],
};
