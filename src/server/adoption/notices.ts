import {and,desc,eq,or,sql} from "drizzle-orm";
import {getDb} from "../db/client";
import {caregiverProfiles as profiles,adoptionReadiness as ready,lostFoundReports as reports,users} from "../db/schema";

export function publicGuardians(db=getDb()){
  const activeFoster=sql<boolean>`(${ready.foster} and ${ready.toDate} >= (now() at time zone 'Asia/Tehran')::date)`;
  return db.select({id:users.id,name:users.username,profile:ready.profile,permanent:ready.permanent,foster:activeFoster,from:ready.fromDate,to:ready.toDate})
    .from(ready).innerJoin(users,eq(users.id,ready.userId))
    .where(and(eq(users.status,"active"),or(eq(ready.permanent,true),activeFoster),
      sql`${ready.profile}->>'published' = 'true'`))
    .orderBy(users.username);
}
export function publicReports(db=getDb()){
  return db.select({id:reports.id,type:reports.type,notice:reports.notice,photo:reports.photo,
    description:reports.description,seen:reports.lastSeenAt,author:users.id})
    .from(reports).innerJoin(users,eq(users.id,reports.reporterId))
    .where(and(eq(users.status,"active"),eq(reports.status,"open"),sql`${reports.notice}->>'published' = 'true'`))
    .orderBy(desc(reports.createdAt));
}

export function publicFosters(db=getDb()){
  return db.select({id:users.id,name:users.username,profileId:profiles.id,area:profiles.publicAreaLabel,capacity:profiles.capacity})
    .from(profiles).innerJoin(users,eq(users.id,profiles.userId))
    .where(and(eq(profiles.status,"published"),eq(users.status,"active"))).orderBy(users.username);
}
