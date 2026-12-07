import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { Redis } from "ioredis";
import postgres from "postgres";
import { serverEnv } from "../src/server/env";

const deadlineMs = 5_000;
const maxPendingAgeSeconds = 120;

async function check(name: string, probe: () => Promise<Record<string, number> | void>) {
  const started = performance.now();
  try {
    const metrics = await probe();
    console.log(JSON.stringify({ check: name, status: "ok", durationMs: Math.round(performance.now() - started), ...metrics }));
  } catch {
    console.error(JSON.stringify({ check: name, status: "failed", durationMs: Math.round(performance.now() - started) }));
    process.exitCode = 1;
  }
}

async function main() {
  const env = serverEnv();
  const sql = postgres(env.DATABASE_URL, { max: 1, connect_timeout: deadlineMs / 1000,
    connection: { statement_timeout: deadlineMs } });
  const redis = new Redis(env.REDIS_URL, { lazyConnect: true, connectTimeout: deadlineMs, commandTimeout: deadlineMs,
    retryStrategy: () => null, maxRetriesPerRequest: 0 });
  redis.on("error", () => {});
  try {
    await Promise.all([
      check("http", async () => {
        const response = await fetch(new URL("/api/v1/cats?limit=1", env.APP_ORIGIN), {
          signal: AbortSignal.timeout(deadlineMs), redirect: "error",
        });
        if (!response.ok) { await response.body?.cancel(); throw new Error("Unexpected HTTP status"); }
        const body = await response.json();
        if (!Array.isArray(body.data) || body.data.length > 1) throw new Error("Unexpected API response");
      }),
      check("postgres", async () => { await sql`select 1`; }),
      check("redis", async () => {
        await redis.connect();
        if (await redis.ping() !== "PONG") throw new Error("Unexpected Redis response");
      }),
      check("notification-outbox", async () => {
        const [row] = await sql<{ age_seconds: number; failed: number }[]>`
          select coalesce(greatest(0, extract(epoch from (now() - min(occurred_at)
              filter (where status = 'pending')))), 0)::float8 as age_seconds,
            count(*) filter (where status = 'failed')::int as failed
          from outbox_events where status in ('pending', 'failed')
        `;
        if (!row) throw new Error("Outbox result missing");
        if (row.failed || row.age_seconds > maxPendingAgeSeconds) {
          console.error(JSON.stringify({ check: "notification-outbox", oldestPendingSeconds: Math.round(row.age_seconds), failedEvents: row.failed }));
          throw new Error("Outbox needs attention");
        }
        return { oldestPendingSeconds: Math.round(row.age_seconds), failedEvents: row.failed };
      }),
      check("storage", async () => {
        const { STORAGE_ENDPOINT, STORAGE_REGION, STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY,
          STORAGE_BUCKET_PRIVATE, STORAGE_BUCKET_PUBLIC } = process.env;
        if (!STORAGE_ENDPOINT || !STORAGE_REGION || !STORAGE_ACCESS_KEY || !STORAGE_SECRET_KEY ||
            !STORAGE_BUCKET_PRIVATE || !STORAGE_BUCKET_PUBLIC) throw new Error("Storage environment incomplete");
        const storage = new S3Client({
          endpoint: STORAGE_ENDPOINT, region: STORAGE_REGION, forcePathStyle: true, maxAttempts: 1,
          credentials: { accessKeyId: STORAGE_ACCESS_KEY, secretAccessKey: STORAGE_SECRET_KEY },
        });
        try {
          await Promise.all([STORAGE_BUCKET_PRIVATE, STORAGE_BUCKET_PUBLIC].map((Bucket) =>
            storage.send(new HeadBucketCommand({ Bucket }), { abortSignal: AbortSignal.timeout(deadlineMs) })));
        } finally { storage.destroy(); }
      }),
    ]);
  } finally {
    redis.disconnect();
    await sql.end({ timeout: 2 });
  }
}

void main().catch(() => {
  console.error(JSON.stringify({ check: "configuration", status: "failed" }));
  process.exitCode = 1;
});
