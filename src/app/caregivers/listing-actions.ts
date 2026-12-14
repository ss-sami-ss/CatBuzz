"use server";

import {and,eq,inArray,ne} from "drizzle-orm";
import {z} from "zod";
import {activeId} from "@/server/account/workspaces";
import {publicCat} from "@/server/adoption/handlers";
import {getDb} from "@/server/db/client";
import {cats,adoptionListings as ads,adoptionApplications as applications} from "@/server/db/schema";

export async function ownListings(){
  const id=await activeId();
  if(!id) return null;
  const [choices,rows]=await Promise.all([
    getDb().select({id:cats.id,name:cats.currentName}).from(cats).where(and(publicCat,eq(cats.createdBy,id))),
    getDb().select({id:ads.id,catId:ads.catId,kind:ads.kind,description:ads.description,version:ads.version,name:cats.currentName})
      .from(ads).innerJoin(cats,eq(ads.catId,cats.id)).where(and(eq(ads.createdBy,id),eq(ads.status,"open")))
  ]);
  return {choices,rows};
}
const change=z.object({id:z.uuid(),version:z.number().int().nonnegative(),action:z.enum(["edit","remove"]),
  kind:z.enum(["foster","permanent"]),description:z.string().trim().max(600)});
export async function changeListing(input:z.infer<typeof change>){
  const id=await activeId();
  const parsed=change.safeParse(input);
  if(!id || !parsed.success) return "اطلاعات یا دسترسی معتبر نیست.";
  const item=parsed.data;
  return getDb().transaction(async tx=>{
    const [row]=await tx.select().from(ads).where(and(eq(ads.id,item.id),eq(ads.createdBy,id),eq(ads.status,"open"))).for("update");
    if(!row || row.version!==item.version) return "آگهی تغییر کرده است. پنل را دوباره باز کنید.";
    const [live]=await tx.select({id:applications.id}).from(applications).where(and(eq(applications.listingId,row.id),
      inArray(applications.status,["submitted","reviewing","accepted"]))).limit(1);
    if(live) return "برای این آگهی درخواست فعال دارید. ابتدا وضعیت درخواست را مشخص کنید.";
    if(item.action==="edit"){
      const [cat]=await tx.select({id:cats.id}).from(cats).where(and(publicCat,eq(cats.createdBy,id),eq(cats.id,row.catId))).for("update");
      if(!cat) return "پروندهٔ عمومی گربه در دسترس نیست.";
      const [duplicate]=await tx.select({id:ads.id}).from(ads).where(and(eq(ads.catId,row.catId),ne(ads.id,row.id),eq(ads.kind,item.kind),eq(ads.status,"open")));
      if(duplicate)return "این نوع آگهی قبلاً ثبت شده است.";
    }
    await tx.update(ads).set(item.action==="remove"?{status:"closed",version:row.version+1}:
      {description:item.description,kind:item.kind,version:row.version+1}).where(eq(ads.id,row.id));
    return "";
  });
}
