import {z} from "zod";
import locations from "../visit-areas.json";

export const areas=Object.keys(locations).sort((a,b)=>a.localeCompare(b,"fa"));
const area=z.string().refine(v=>areas.includes(v));
const clock=z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const shift=z.object({from:clock,to:clock}).refine(s=>s.from!==s.to).nullable();
export const OnlineVisitKind = z.enum(["street", "owned"]);
export type OnlineVisitKind = z.infer<typeof OnlineVisitKind>;
export const Hours=z.strictObject({
  online:shift,onlineOwned:shift.optional(),local:shift,base:z.union([area,z.literal("")]),areas:z.array(area).max(465),
}).refine(v=>!v.local || !!v.base && v.areas.length>0);
export type Schedule=z.infer<typeof Hours>;
export const Patient=z.strictObject({
  name:z.string().trim().min(1).max(80),age:z.string().trim().max(50),
  sex:z.enum(["نر","ماده","نامشخص"]),marks:z.string().trim().max(200),
});
export type PatientInfo=z.infer<typeof Patient>;
export const Prescription=z.strictObject({
  medicines:z.array(z.strictObject({
    name:z.string().trim().min(1).max(100),amount:z.string().trim().min(1).max(120),
    interval:z.number().int().min(1).max(720),count:z.number().int().min(1).max(180),
  })).max(12),
  revisit:z.iso.datetime().nullable(),
}).refine(v=>v.medicines.length>0 || !!v.revisit);
export type Rx=z.infer<typeof Prescription> & {signedClinic?:string};
export type Provider={id:string;name:string;distance:number|null;hours:{from:string;to:string};available:boolean};
export type Card={id:string;patient:PatientInfo|null;subject:string;createdAt:string;place?:string|null;status:"waiting"|"offered"|"in_progress"|"completed";role:"requester"|"veterinarian";clientId?:string;client?:string;hasRx:boolean;clinic?:string|null};
export type Reminder={id:string;dueAt:string;title:string;item:number;acknowledgedAt:string|null};
