import {and,eq,gt,isNull,or,gte,lt,lte,asc,sql} from "drizzle-orm";
import {z} from "zod";
import {Hours,OnlineVisitKind,type Provider} from "@/shared/contracts/visit-care";
import locations from "@/shared/visit-areas.json";
import {authHandlers} from "../auth/handlers";
import {requireProfessionalCredential} from "../auth/access-policy";
import {getDb,type Db} from "../db/client";
import {clinicStaff,clinics,users,professionalCredentials as credentials,visitHours as hours,visitReminders as reminders,veterinaryResults as results,veterinaryRequests as visits} from "../db/schema";
import {ApiError} from "../http/api-error";
import {ok,parseJson,withApi} from "../http/respond";

type Reader=Pick<Db,"select"|"selectDistinct">;
async function actor(request:Request){
  const session=await authHandlers().requireSession(request);
  if(session.status!=="active")throw new ApiError("FORBIDDEN");
  return session.userId;
}
const valid=(now:Date)=>and(eq(credentials.status,"verified"),eq(credentials.profession,"veterinarian"),or(isNull(credentials.expiresAt),gt(credentials.expiresAt,now)),eq(users.status,"active"));
async function options(db:Reader,id:string){
  const centers=await db.select({id:clinics.id,name:clinics.name}).from(clinicStaff)
    .innerJoin(clinics,eq(clinics.id,clinicStaff.clinicId))
    .where(and(eq(clinicStaff.userId,id),eq(clinics.verifiedStatus,"verified"),eq(clinicStaff.role,"manager")));
  const doctors=await db.selectDistinct({id:users.id,name:users.username,clinic:clinicStaff.clinicId})
    .from(users).innerJoin(credentials,eq(credentials.userId,users.id))
    .leftJoin(clinicStaff,and(eq(clinicStaff.userId,users.id),sql`${clinicStaff.role} <> 'applicant'`))
    .where(and(valid(new Date()),or(eq(users.id,id),...centers.map(c=>eq(clinicStaff.clinicId,c.id)))));
  const choices=centers.flatMap(c=>doctors.filter(d=>d.clinic===c.id).map(d=>({id:d.id,clinic:c.id as string|null,name:c.name+" · "+(d.name||"دامپزشک")})));
  if(doctors.some(d=>d.id===id))choices.unshift({id,clinic:null,name:"مطب شخصی"});
  if(!centers.length&&!choices.length)throw new ApiError("FORBIDDEN");
  return choices;
}
export const settings=withApi(async(request,ctx)=>{
  const id=await actor(request),db=getDb();
  const choices=await options(db,id);
  if(request.method==="PUT"){
    const input=await parseJson(request,z.strictObject({doctorId:z.uuid(),clinicId:z.uuid().nullable(),settings:Hours}));
    if(!choices.some(c=>c.id===input.doctorId&&c.clinic===input.clinicId))throw new ApiError("FORBIDDEN");
    await db.insert(hours).values({...input,ownerId:id}).onConflictDoUpdate({target:hours.ownerId,set:input});
  }
  const [current]=await db.select().from(hours).where(eq(hours.ownerId,id));
  return ok(ctx,{choices,current:current??null});
});
function distance(a:string,b:string){
  const points:Record<string,number[]>=locations;
  const x=points[a],y=points[b];
  if(!Array.isArray(x)||!Array.isArray(y))return null;
  return Math.round(Math.hypot((x[0]!-y[0]!)*90,(x[1]!-y[1]!)*111)*10)/10;
}
export async function available(db:Reader,id:string|null,area:string|null,now:Date,kind:OnlineVisitKind="street",doctor?:string){
  const clock=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Tehran"}).format(now);
  const rows=await db.selectDistinct({id:hours.ownerId,doctor:hours.doctorId,name:users.username,settings:hours.settings,clinic:clinics.name,clinicId:hours.clinicId})
    .from(hours).innerJoin(users,eq(users.id,hours.doctorId)).innerJoin(credentials,eq(credentials.userId,users.id))
    .leftJoin(clinics,eq(clinics.id,hours.clinicId)).where(and(valid(now),doctor ? eq(hours.doctorId,doctor) : undefined,or(isNull(hours.clinicId),and(eq(clinics.verifiedStatus,"verified"),
      sql`exists(select 1 from clinic_staff s where s.clinic_id=${hours.clinicId} and s.user_id=${hours.ownerId} and s.role='manager')`,
      sql`exists(select 1 from clinic_staff s where s.clinic_id=${hours.clinicId} and s.user_id=${hours.doctorId} and s.role<>'applicant')`))));
  return rows.flatMap(r=>{
    const shift=area===null?(kind==="owned"?r.settings.onlineOwned:r.settings.online):r.settings.local;
    if(!shift||r.doctor===id||area!==null&&!r.settings.areas.includes(area))return [];
    const {from,to}=shift;
    const available=from<to?clock>=from&&clock<to:clock>=from||clock<to;
    return [{id:r.id,doctor:r.doctor,clinicId:r.clinicId,name:[r.clinic,r.name].filter(Boolean).join(" · ")||"دامپزشک",hours:shift,available,distance:area?distance(area,r.settings.base):null}];
  }).sort((a,b)=>Number(b.available)-Number(a.available)||(a.distance??Infinity)-(b.distance??Infinity));
}
export const providers=withApi(async(request,ctx)=>{
  const id=await actor(request);
  const params=new URL(request.url).searchParams;
  const kind=OnlineVisitKind.safeParse(params.get("kind") ?? "street");
  if(!kind.success)throw new ApiError("VALIDATION_FAILED");
  const list=await available(getDb(),id,params.get("area"),new Date(),kind.data);
  return ok(ctx,list.map(({id,name,hours,available,distance}):Provider=>({id,name,hours,available,distance})));
});

export async function onlineQueuesForDoctor(db:Reader,doctor:string,now:Date) {
  const queues = await Promise.all(OnlineVisitKind.options.map(async kind => ({
    kind, accepting: (await available(db,null,null,now,kind,doctor)).some(provider=>provider.available),
  })));
  return queues.filter(queue=>queue.accepting).map(queue=>queue.kind);
}
export const calendar=withApi(async(request,ctx)=>{
  const id=await actor(request),db=getDb();
  if(request.method==="POST"){
    const input=await parseJson(request,z.strictObject({requestId:z.uuid(),start:z.iso.datetime()}));
    return ok(ctx,{start:await schedulePrescription(db,id,input)});

  }
  if(request.method==="PATCH"){
    const input=await parseJson(request,z.strictObject({id:z.uuid()}));
    await db.update(reminders).set({acknowledgedAt:new Date()}).where(and(eq(reminders.id,input.id),eq(reminders.userId,id),lte(reminders.dueAt,new Date()),isNull(reminders.acknowledgedAt)));
    return ok(ctx,{saved:true});
  }
  const params=new URL(request.url).searchParams;
  const range=z.object({from:z.iso.datetime(),to:z.iso.datetime()}).safeParse(Object.fromEntries(params));
  const filter=range.success?and(gte(reminders.dueAt,new Date(range.data.from)),lt(reminders.dueAt,new Date(range.data.to))):
    and(isNull(reminders.acknowledgedAt),lte(reminders.dueAt,new Date(Date.now()+60000)));
  const rows=await db.select({id:reminders.id,dueAt:reminders.dueAt,title:reminders.title,item:reminders.item,acknowledgedAt:reminders.acknowledgedAt})
    .from(reminders).where(and(eq(reminders.userId,id),filter)).orderBy(asc(reminders.dueAt));
  return ok(ctx,rows);
});
export async function practiceHistory(db:Reader,id:string){
  await requireProfessionalCredential(db,id,"veterinarian",new Date());
  return db.select({id:visits.id,createdAt:visits.createdAt,clientId:users.id,client:users.username,subject:visits.subject,
    patient:visits.patient,place:visits.visitPlace,onlineKind:visits.onlineKind,clinic:clinics.name,hasRx:sql<boolean>`${results.prescription} is not null`,
    status:sql<string>`case when ${results.requestId} is null then 'in_progress' else 'completed' end`})
    .from(visits).innerJoin(users,eq(users.id,visits.requesterId)).leftJoin(results,eq(results.requestId,visits.id))
    .leftJoin(clinics,eq(visits.clinicId,clinics.id)).where(eq(visits.acceptedVeterinarianId,id)).orderBy(sql`${visits.createdAt} desc`);
}

export async function schedulePrescription(db:Db,id:string,input:{requestId:string;start:string}){
    const start=Date.parse(input.start);
    if(start<Date.now()-60000)throw new ApiError("VALIDATION_FAILED");
    return db.transaction(async tx=>{
      const [row]=await tx.select({rx:results.prescription}).from(results).innerJoin(visits,eq(visits.id,results.requestId))
        .where(and(eq(visits.id,input.requestId),eq(visits.requesterId,id))).for("update");
      if(!row?.rx?.medicines.length)throw new ApiError("NOT_FOUND");
      const events=row.rx.medicines.flatMap((m,item)=>Array.from({length:m.count},(_,sequence)=>({
        requestId:input.requestId,userId:id,item,sequence,title:m.name+" · "+m.amount,
        dueAt:new Date(start+sequence*m.interval*3600000),
      })));
      await tx.insert(reminders).values(events).onConflictDoNothing();
      const [first]=await tx.select({start:reminders.dueAt}).from(reminders).where(and(
        eq(reminders.requestId,input.requestId),eq(reminders.item,0),eq(reminders.sequence,0)));
      return first!.start.toISOString();
    });
}

export async function clinicLog(db:Reader,id:string){
  return db.select({id:visits.id,clinic:clinics.name,clientId:visits.requesterId,client:users.username,
    place:visits.visitPlace,onlineKind:visits.onlineKind,createdAt:visits.createdAt,hasRx:sql<boolean>`${results.prescription} is not null`,
    accepted:sql<boolean>`${visits.acceptedVeterinarianId} is not null`,
    complete:sql<boolean>`${results.requestId} is not null`})
    .from(visits).innerJoin(clinics,eq(visits.clinicId,clinics.id))
    .innerJoin(users,eq(users.id,visits.requesterId))
    .leftJoin(results,eq(results.requestId,visits.id))
    .where(and(eq(clinics.verifiedStatus,"verified"),
      sql`exists(select 1 from clinic_staff s where s.clinic_id=${clinics.id} and s.user_id=${id} and s.role='manager')`))
    .orderBy(sql`${visits.createdAt} desc`);
}
