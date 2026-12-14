import {and,desc,eq,or,sql} from "drizzle-orm";
import {getDb} from "../db/client";
import {adoptionReadiness as ready,lostFoundReports as reports,users} from "../db/schema";

export function publicGuardians(db=getDb()){
  return db.select({id:users.id,name:users.username,profile:ready.profile,foster:ready.foster,from:ready.fromDate,to:ready.toDate})
    .from(ready).innerJoin(users,eq(users.id,ready.userId))
    .where(and(eq(users.status,"active"),or(eq(ready.permanent,true),eq(ready.foster,true)),
      sql`${ready.profile}->>'published' = 'true'`,
      sql`(not ${ready.foster} or ${ready.toDate} >= (now() at time zone 'Asia/Tehran')::date)`))
    .orderBy(users.username);
}
export function publicReports(db=getDb()){
  return db.select({id:reports.id,type:reports.type,notice:reports.notice,photo:reports.photo,
    description:reports.description,seen:reports.lastSeenAt,author:users.id})
    .from(reports).innerJoin(users,eq(users.id,reports.reporterId))
    .where(and(eq(users.status,"active"),eq(reports.status,"open"),sql`${reports.notice}->>'published' = 'true'`))
    .orderBy(desc(reports.createdAt));
}
