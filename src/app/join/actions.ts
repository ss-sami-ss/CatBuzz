"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { activeId } from "@/server/account/workspaces";
import { getDb } from "@/server/db/client";
import { clinicStaff, clinics, media, professionalCredentials as credentials, users, volunteerCapabilities } from "@/server/db/schema";

const request = z.union([
  z.object({role:z.enum(["veterinarian","vet_technician","counselor"]),proof:z.uuid()}),
  z.object({role:z.literal("clinic"),name:z.string().trim().min(2).max(160),address:z.string().trim().min(5).max(500),
    lat:z.coerce.number().min(35.55).max(35.86),lng:z.coerce.number().min(51.1).max(51.65),
    services:z.string().trim().min(2).max(500),consent:z.literal("on")}),
  z.object({role:z.literal("rescuer"),skill:z.enum(["transport","trapping"])}),
  z.object({role:z.literal("volunteer"),skill:z.enum(["feeding","photography","foster","fundraising"])})
]);

export async function apply(fields: FormData) {
  const id=await activeId();
  if(!id) return "برای ثبت درخواست دوباره وارد حساب فعال شوید.";
  const parsed=request.safeParse(Object.fromEntries(fields));
  if(!parsed.success) return "اطلاعات فرم یا مختصات تهران را بررسی کنید.";
  const data=parsed.data;
  const message=await getDb().transaction(async tx=>{
    const [user]=await tx.select({status:users.status}).from(users).where(eq(users.id,id)).for("update");
    if(user?.status!=="active") return "حساب فعال لازم است.";
    if("skill" in data) {
      await tx.insert(volunteerCapabilities).values({userId:id,capability:data.skill}).onConflictDoNothing();
      return "توانمندی ثبت شد. فضای کاری از پروفایل در دسترس است.";
    }
    if(data.role==="clinic") {
      const [pending]=await tx.select({id:clinics.id}).from(clinicStaff).innerJoin(clinics,eq(clinics.id,clinicStaff.clinicId))
        .where(and(eq(clinicStaff.userId,id),eq(clinics.verifiedStatus,"pending")));
      if(pending) return "یک مرکز در انتظار بررسی دارید.";
      const [center]=await tx.insert(clinics).values({name:data.name,publicAddress:data.address,location:{x:data.lng,y:data.lat},
        services:data.services.split(/[,،]/).map(v=>v.trim()).filter(Boolean),contactConsent:"granted",verifiedStatus:"pending"}).returning({id:clinics.id});
      if (!center) throw new Error("Clinic insert failed");
      await tx.insert(clinicStaff).values({userId:id,clinicId:center.id,role:"applicant"});
      return "مرکز برای بررسی ارسال شد. انتشار مرکز به تأیید بازبین نیاز دارد.";
    }
    const [active]=await tx.select({id:credentials.id}).from(credentials).where(and(eq(credentials.userId,id),
      eq(credentials.profession,data.role),inArray(credentials.status,["pending","verified"])));
    if(active) return "این تخصص قبلاً ثبت شده است.";
    const [proof]=await tx.select({id:media.id}).from(media).where(and(eq(media.id,data.proof),eq(media.ownerId,id),
      eq(media.status,"ready"),eq(media.visibility,"private"),eq(media.mime,"image/jpeg")));
    if(!proof) return "مدرک خصوصی آماده نیست. تصویر JPEG را دوباره بررسی کنید.";
    await tx.insert(credentials).values({userId:id,profession:data.role,evidenceMediaId:proof.id,status:"pending"});
    return "مدرک برای بررسی ارسال شد.";
  });
  revalidatePath("/","layout");
  return message;
}
