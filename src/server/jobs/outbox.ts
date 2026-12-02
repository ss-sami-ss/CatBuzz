import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { assignments, helpRequests, missions, notificationDeliveries, notificationPreferences, notifications, occurrences, outboxEvents, schedules, users } from "../db/schema";

export type NotificationPolicy = {
  reminderMinutes: number;
  urgentEscalationMinutes: number;
  escalationRecipients: readonly string[];
};

export async function enqueueDueEvents(db: Db, now: Date, policy: NotificationPolicy) {
  const reminderUntil = new Date(now.getTime() + policy.reminderMinutes * 60_000);
  const reminderSince = new Date(now.getTime() - 24 * 60 * 60_000);
  const urgentSince = new Date(now.getTime() - policy.urgentEscalationMinutes * 60_000);
  await db.execute(sql`
    insert into outbox_events (id, type, aggregate_id, event_version)
    select candidate.id, 'occurrence.reminder', o.id, o.version
    from occurrences o
    join schedules s on s.id = o.schedule_id and s.target_kind <> 'placement_medication'
    left join notification_preferences p on p.user_id = o.assignee_id
    cross join lateral (select (${now.toISOString()}::timestamptz at time zone 'Asia/Tehran')::time as local_time) clock
    cross join lateral (select md5('occurrence.reminder:' || o.id::text || ':' || o.version::text)::uuid as id) candidate
    where o.status = 'scheduled' and o.assignee_id is not null
      and not coalesce(case when p.quiet_start < p.quiet_end
        then clock.local_time >= p.quiet_start and clock.local_time < p.quiet_end
        else clock.local_time >= p.quiet_start or clock.local_time < p.quiet_end end, false)
      and o.scheduled_at between ${reminderSince.toISOString()}::timestamptz and ${reminderUntil.toISOString()}::timestamptz
      and not exists (select 1 from outbox_events e where e.id = candidate.id)
    order by o.scheduled_at, o.id limit 100
    on conflict (id) do nothing
  `);
  if (!policy.escalationRecipients.length) return;
  await db.execute(sql`
    insert into outbox_events (id, type, aggregate_id, event_version)
    select candidate.id, 'help.escalated', h.id, h.version
    from help_requests h
    cross join lateral (select md5('help.escalated:' || h.id::text || ':' || h.version::text)::uuid as id) candidate
    where h.urgency in ('high', 'critical') and h.status in ('open', 'triaged', 'in_progress')
      and coalesce(h.deadline_at <= ${now.toISOString()}::timestamptz, h.created_at <= ${urgentSince.toISOString()}::timestamptz)
      and not exists (select 1 from outbox_events e where e.id = candidate.id)
    order by coalesce(h.deadline_at, h.created_at), h.id limit 100
    on conflict (id) do nothing
  `);
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Event = typeof outboxEvents.$inferSelect;

async function recipients(tx: Tx, event: Event, now: Date, policy: NotificationPolicy): Promise<string[]> {
  const id = event.aggregateId;
  if (event.type === "occurrence.reminder") {
    const [row] = await tx.select({ status: occurrences.status, version: occurrences.version, assigneeId: occurrences.assigneeId,
      scheduledAt: occurrences.scheduledAt }).from(occurrences).innerJoin(schedules, eq(schedules.id, occurrences.scheduleId))
      .where(and(eq(occurrences.id, id), sql`${schedules.targetKind} <> 'placement_medication'`)).for("share", { of: occurrences });
    return row?.status === "scheduled" && row.version === event.eventVersion && row.assigneeId &&
      row.scheduledAt.getTime() >= now.getTime() - 86_400_000 &&
      row.scheduledAt.getTime() <= now.getTime() + policy.reminderMinutes * 60_000 ? [row.assigneeId] : [];
  }
  if (event.type.startsWith("help.")) {
    const [row] = await tx.select().from(helpRequests).where(eq(helpRequests.id, id)).for("share");
    if (!row) return [];
    if (event.type === "help.escalated") {
      const due = row.deadlineAt?.getTime() ?? row.createdAt.getTime() + policy.urgentEscalationMinutes * 60_000;
      return row.version === event.eventVersion && due <= now.getTime() && ["high", "critical"].includes(row.urgency) &&
        ["open", "triaged", "in_progress"].includes(row.status) ? [...policy.escalationRecipients] : [];
    }
    if (event.type === "help.reported") {
      return ["high", "critical"].includes(row.urgency) && row.status === "open" ? [...policy.escalationRecipients] : [];
    }
    if (event.type === "help.triaged") return row.triageOwnerId ? [row.reporterId, row.triageOwnerId] : [row.reporterId];
    if (event.type === "help.resolved") return [row.reporterId];
  }
  if (event.type.startsWith("mission.")) {
    const [row] = await tx.select({ owner: missions.createdBy }).from(missions).where(eq(missions.id, id));
    if (!row) return [];
    const members = await tx.select({ id: assignments.userId }).from(assignments).where(and(
      eq(assignments.missionId, id), or(eq(assignments.status, "completed"), and(eq(assignments.status, "accepted"), isNull(assignments.endedAt))),
    ));
    return [row.owner, ...members.map(({ id }) => id)];
  }
  throw new Error("Unsupported notification event");
}

export async function deliverOutboxEvent(db: Db, id: string, attempt: number, now: Date, policy: NotificationPolicy) {
  await db.transaction(async (tx) => {
    const [event] = await tx.select().from(outboxEvents).where(eq(outboxEvents.id, id)).for("update");
    if (!event || event.status !== "pending") return;
    const candidates = [...new Set(await recipients(tx, event, now, policy))];
    if (candidates.length) {
      const eligible = await tx.select({ id: users.id }).from(users)
                .where(and(inArray(users.id, candidates), eq(users.status, "active"),
          event.type === "help.escalated" || event.type === "help.reported" ? sql`not exists (
            select 1 from ${notificationPreferences} where ${notificationPreferences.userId} = ${users.id}
            and not ${notificationPreferences.urgent}
          )` : undefined,
        )).for("share");
      const rows = eligible.map(({ id: recipientId }) => ({
        recipientId, eventType: event.type, dedupeKey: event.id + ":" + recipientId,
        payload: { resourceId: event.aggregateId }, createdAt: now,
      }));
      if (rows.length) {
        const inserted = await tx.insert(notifications).values(rows).onConflictDoNothing({ target: [notifications.recipientId, notifications.dedupeKey] })
          .returning({ id: notifications.id });
        if (inserted.length) await tx.insert(notificationDeliveries).values(inserted.map(({ id: notificationId }) => ({
          notificationId, channel: "in_app" as const, status: "sent" as const, attempts: 1, sentAt: now,
        })));
      }
    }
    await tx.update(outboxEvents).set({ status: "published", publishedAt: now, attempts: attempt }).where(eq(outboxEvents.id, id));
  });
}
