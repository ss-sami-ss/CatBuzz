import { expirePlacementRequests } from "@/server/caregivers/placements";
import { publishDuePlacementReviews } from "@/server/caregivers/placement-care";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { createDb } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { deliverOutboxEvent, enqueueDueEvents } from "@/server/jobs/outbox";
import { createOutboxConsumer, createOutboxQueue, relayOutbox } from "@/server/jobs/queue";
import { cleanVisitAttachments } from "@/server/care/visit-attachment-cleanup";
import { getMediaStorage } from "@/server/media/storage";

const configuration = z.object({
  CATBUZZ_REMINDER_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
  CATBUZZ_URGENT_ESCALATION_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
  CATBUZZ_ESCALATION_RECIPIENT_IDS: z.string().default("").transform((value) =>
    value.split(",").map((id) => id.trim().toLowerCase()).filter(Boolean),
  ).pipe(z.array(z.uuid())),
});

async function main() {
  const env = serverEnv();
  const config = configuration.parse(process.env);
  const policy = {
    reminderMinutes: config.CATBUZZ_REMINDER_MINUTES,
    urgentEscalationMinutes: config.CATBUZZ_URGENT_ESCALATION_MINUTES,
    escalationRecipients: config.CATBUZZ_ESCALATION_RECIPIENT_IDS.filter((id) => env.TRIAGE_REVIEWER_IDS.has(id)),
  };
  const { db, sql } = createDb(env.DATABASE_URL, { max: 4 });
  const queue = createOutboxQueue(env.REDIS_URL);
  const worker = createOutboxConsumer(env.REDIS_URL, (id, attempt) => deliverOutboxEvent(db, id, attempt, new Date(), policy));
  const stop = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());
  queue.on("error", () => console.error("Outbox queue connection error"));
  worker.on("error", () => console.error("Outbox worker connection error"));

  try {
    await Promise.all([queue.waitUntilReady(), worker.waitUntilReady()]);
    console.log("CatBuzz notification worker ready");
    let nextVisitCleanup = 0;
    while (!stop.signal.aborted) {
      if (Date.now() >= nextVisitCleanup) {
        nextVisitCleanup = Date.now() + 15 * 60_000;
        try {
          await cleanVisitAttachments(db, getMediaStorage(), new Date());
        } catch {
          console.error("Visit attachment cleanup failed; will retry");
        }
      }
      try {
        await expirePlacementRequests(db, new Date());
        await publishDuePlacementReviews(db, new Date());
        await enqueueDueEvents(db, new Date(), policy);
        await relayOutbox(db, queue);
      } catch {
        console.error("Outbox scan failed; will retry");
      }
      await delay(3_000, undefined, { signal: stop.signal }).catch((error: unknown) => {
        if (!stop.signal.aborted) throw error;
      });
    }
  } finally {
    await Promise.all([worker.close(), queue.close()]);
    await sql.end();
  }
}

void main().catch(() => {
  console.error("CatBuzz notification worker could not start");
  process.exitCode = 1;
});
