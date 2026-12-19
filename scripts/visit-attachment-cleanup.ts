import { setTimeout as delay } from "node:timers/promises";
import { cleanVisitAttachments } from "@/server/care/visit-attachment-cleanup";
import { createDb } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { getMediaStorage } from "@/server/media/storage";

async function main() {
  const { db, sql } = createDb(serverEnv().DATABASE_URL, { max: 1 });
  const watch = process.argv.includes("--watch");
  const stop = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());
  try {
    do {
      try {
        await cleanVisitAttachments(db, getMediaStorage(), new Date());
      } catch (error) {
        if (!watch) throw error;
        console.error("Visit attachment cleanup failed; will retry");
      }
      if (watch) await delay(15 * 60_000, undefined, { signal: stop.signal }).catch((error: unknown) => {
        if (!stop.signal.aborted) throw error;
      });
    } while (watch && !stop.signal.aborted);
  } finally {
    await sql.end();
  }
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Visit attachment cleanup failed");
  process.exitCode = 1;
});
