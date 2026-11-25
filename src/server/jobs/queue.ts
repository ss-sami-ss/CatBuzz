import { Queue, Worker } from "bullmq";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { outboxEvents } from "../db/schema";

type JobData = { eventId: string };
const jobName = "deliver";
export const outboxQueueName = "catbuzz-outbox";

export function createOutboxQueue(redisUrl: string, name = outboxQueueName) {
  return new Queue<JobData>(name, {
    connection: { url: redisUrl, maxRetriesPerRequest: 1, enableOfflineQueue: false },
  });
}

export function createOutboxConsumer(
  redisUrl: string, deliver: (eventId: string, attempt: number) => Promise<void>, name = outboxQueueName,
) {
  return new Worker<JobData>(name, async (job) => {
    try {
      await deliver(job.data.eventId, job.attemptsMade + 1);
    } catch {
      // BullMQ stores failedReason in Redis. Keep SQL parameters out of that record.
      throw new Error("Notification delivery failed");
    }
  }, {
    connection: { url: redisUrl, maxRetriesPerRequest: null },
  });
}

export async function relayOutbox(db: Db, queue: ReturnType<typeof createOutboxQueue>, backoffMs = 5_000) {
  const rows = await db.select({ id: outboxEvents.id }).from(outboxEvents).where(eq(outboxEvents.status, "pending"))
    .orderBy(asc(outboxEvents.occurredAt), asc(outboxEvents.id)).limit(100);

  for (const row of rows) {
    const current = await queue.getJob(row.id);
    if (current) {
      if (await current.isFailed()) {
        // BullMQ retains terminal jobs for DLQ inspection. The DB mirror survives Redis loss.
        await db.update(outboxEvents).set({ status: "failed", attempts: current.attemptsMade })
          .where(and(eq(outboxEvents.id, row.id), eq(outboxEvents.status, "pending")));
      }
      continue;
    }
    await queue.add(jobName, { eventId: row.id }, {
      jobId: row.id,
      attempts: 4,
      backoff: { type: "exponential", delay: backoffMs, jitter: 0.25 },
      removeOnComplete: { age: 86_400, count: 10_000 },
      removeOnFail: false,
    });
  }
}
