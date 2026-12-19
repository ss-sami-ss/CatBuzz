import type { OnlineVisitKind } from "@/shared/contracts/visit-care";

export const visitStatus = {
  waiting: "در انتظار تأیید",
  offered: "در انتظار انتخاب پزشک",
  booked: "رزرو شده",
  in_progress: "در حال انجام",
  completed: "تمام شده",
};

export function visitLabel(row: { place?: string | null; onlineKind?: OnlineVisitKind | null }) {
  return row.place ? "ویزیت حضوری" : row.onlineKind === "owned" ? "آنلاین خصوصی · خانگی" : "آنلاین · خیابانی";
}
