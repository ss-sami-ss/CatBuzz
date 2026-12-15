import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { get } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { chromium, devices } from "@playwright/test";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { listCats } from "../src/server/cats/cat-service";
import { createDb } from "../src/server/db/client";
import { runMigrations } from "../src/server/db/migrate";

const clients = 100;
const rounds = 5;
const origin = "http://127.0.0.1:3126";
const database = "catbuzz_bench_" + randomBytes(6).toString("hex");
const targets = [
  { name: "cats", path: "/api/v1/cats?limit=20", limit: 20 },
  { name: "map-neighborhood", path: "/api/v1/map?bbox=51.30,35.55,51.44,35.70&zoom=14", limit: 500 },
  { name: "map-dense", path: "/api/v1/map?bbox=51.00,35.00,51.99,35.99&zoom=12", limit: 500 },
];

function percentile(values: number[], fraction: number) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered.length ? Math.round(ordered[Math.ceil(ordered.length * fraction) - 1]!) : null;
}

async function sample(target: typeof targets[number], headers?: HeadersInit) {
  const started = performance.now();
  try {
    const response = await fetch(origin + target.path, { headers, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return { ms: performance.now() - started, error: String(response.status) };
    const { data } = await response.json();
    return { ms: performance.now() - started,
      error: Array.isArray(data) && data.length > 0 && data.length <= target.limit ? null : "unexpected payload" };
  } catch {
    return { ms: performance.now() - started, error: "request failed" };
  }
}

async function benchmark(name: string, run: () => Promise<{ ms: number; error: string | null }>, warmupClients = 1) {
  await Promise.all(Array.from({ length: warmupClients }, async () => {
    const warmup = await run();
    if (warmup.error) throw new Error(`Warm-up failed for ${name}: ${warmup.error}`);
  }));
  const started = performance.now();
  const results = (await Promise.all(Array.from({ length: clients }, async () => {
    const batch = [];
    for (let i = 0; i < rounds; i++) batch.push(await run());
    return batch;
  }))).flat();
  const successful = results.filter((row) => !row.error).map((row) => row.ms);
  const errors = results.length - successful.length;
  console.log(JSON.stringify({ route: name, requests: results.length, errors,
    errorPercent: 100 * errors / results.length, p50Ms: percentile(successful, 0.5),
    p95Ms: percentile(successful, 0.95),
    elapsedMs: Math.round(performance.now() - started) }));
  if (errors) process.exitCode = 1;
}

async function wireSize(path: string, encoding: "gzip" | "identity") {
  return new Promise<{ requestedEncoding: string; encoding: string; bodyBytes: number }>((resolve, reject) => {
    const request = get(origin + path, { headers: { "accept-encoding": encoding }, signal: AbortSignal.timeout(5_000) }, (response) => {
      let bodyBytes = 0;
      response.on("data", (chunk: Buffer) => { bodyBytes += chunk.byteLength; });
      response.once("error", reject);
      response.once("end", () => {
        if (response.statusCode !== 200) { reject(new Error(`Wire sample failed: ${response.statusCode}`)); return; }
        resolve({ requestedEncoding: encoding, encoding: response.headers["content-encoding"] ?? "identity", bodyBytes });
      });
    });
    request.once("error", reject);
  });
}

async function profileList(url: string, poolSize = 10, label = "cats-direct") {
  const { db, sql } = createDb(url, { max: poolSize });
  try {
    await benchmark(label, async () => {
      const started = performance.now();
      try {
        const page = await listCats(db, { limit: 20, needs: [] }, "catbuzz-load-profile");
        return { ms: performance.now() - started, error: page.items.length === 20 && page.nextCursor ? null : "unexpected payload" };
      } catch {
        return { ms: performance.now() - started, error: "list service failed" };
      }
    }, poolSize);
  } finally { await sql.end(); }
}

async function profilePagination() {
  const pages: typeof targets = [];
  for (const { name, query } of [
    { name: "cats", query: new URLSearchParams({ limit: "20" }) },
    { name: "medical", query: new URLSearchParams({ limit: "20", needs: "medical" }) },
  ]) {
    const path = "/api/v1/cats?";
    const response = await fetch(origin + path + query, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`Could not fetch first ${name} page`);
    const first = await response.json() as { data: { id: string; needs: string[] }[]; meta: { nextCursor: string | null } };
    if (first.data.length !== 20 || !first.meta.nextCursor) throw new Error(`Missing ${name} page or cursor`);
    pages.push({ name: `${name}-first`, path: path + query, limit: 20 });
    query.set("cursor", first.meta.nextCursor);
    const next = await fetch(origin + path + query, { signal: AbortSignal.timeout(5_000) });
    if (!next.ok) throw new Error(`Could not fetch next ${name} page`);
    const second = await next.json() as typeof first;
    const priorIds = new Set(first.data.map(({ id }) => id));
    if (second.data.length !== 20 || second.data.some(({ id, needs }) =>
      priorIds.has(id) || (name === "medical" && !needs.includes("medical")))) {
      throw new Error(`Unexpected ${name} page overlap or filter result`);
    }
    pages.push({ name: `${name}-next`, path: path + query, limit: 20 });
  }
  for (const [index, order] of [pages, [...pages].reverse()].entries()) {
    for (const page of order) await benchmark(`${page.name}-${index + 1}`, () => sample(page), 10);
  }
}

async function browserTimings() {
  const browser = await chromium.launch();
  const lcp: number[] = [];
  const interactions: number[] = [];
  try {
    for (let i = 0; i < 7; i++) {
      const page = await browser.newPage({ ...devices["Pixel 5"], viewport: { width: 360, height: 740 } });
      try {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await page.addInitScript(() => {
          const timing = { lcp: 0, interaction: 0 };
          Object.assign(window, { catbuzzTiming: timing });
          new PerformanceObserver((entries) => {
            timing.lcp = entries.getEntries().at(-1)?.startTime ?? timing.lcp;
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((entries) => {
            for (const entry of entries.getEntries()) {
              if ((entry as PerformanceEventTiming).interactionId) timing.interaction = Math.max(timing.interaction, entry.duration);
            }
          }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
        });
        await page.goto(origin + "/discover", { waitUntil: "load" });
        await page.waitForFunction(() => Boolean((window as unknown as { catbuzzTiming: { lcp: number } }).catbuzzTiming.lcp));
        await page.getByRole("button",{name:"فیلتر",exact:true}).click();
        await page.getByRole("button", { name: "فقط فهرست", exact: true }).click();
        await page.getByRole("button",{name:"نمایش نتایج"}).click();
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const timing = await page.evaluate(() => (window as unknown as { catbuzzTiming: { lcp: number; interaction: number } }).catbuzzTiming);
        lcp.push(timing.lcp);
        if (timing.interaction) interactions.push(timing.interaction);
      } finally { await page.close(); }
    }
    console.log(JSON.stringify({ browser: "Chromium Pixel 5 emulation, CPU 4x, loopback", samples: lcp.length,
      lcpP75Ms: percentile(lcp, 0.75), observedInteractions: interactions.length,
      interactionP75Ms: interactions.length === lcp.length ? percentile(interactions, 0.75) : null }));
  } finally { await browser.close(); }
}

async function main() {
  const config = new URL(process.env.DATABASE_URL_TEST ?? "");
  if (!["localhost", "127.0.0.1"].includes(config.hostname) || config.pathname !== "/catbuzz_test") {
    throw new Error("DATABASE_URL_TEST must point at local catbuzz_test");
  }
  config.pathname = "/postgres";
  const admin = postgres(config.toString(), { max: 1, connect_timeout: 5 });
  let created = false;
  let app: ReturnType<typeof spawn> | undefined;
  try {
    await admin`create database ${admin(database)}`;
    created = true;
    if (process.argv.includes("--no-jit")) await admin`alter database ${admin(database)} set jit = off`;
    config.pathname = "/" + database;
    const url = config.toString();
    await runMigrations(url);
    const fixture = postgres(url, { max: 1 });
    try {
      await fixture`
        insert into users (username, normalized_username, status)
        select 'sample_load_' || i, 'sample_load_' || i, 'active' from generate_series(1, 100) i
      `;
      await fixture`
        insert into cats (current_name, public_cell_id, public_area_label, last_seen_at, created_by, needs)
        select 'Sample cat ' || i, 'g0.01:' || (5100 + ((i - 1) % 100)) || ':' || (3500 + ((i - 1) / 100)),
          'Sample area', now() - i * interval '1 second', u.id,
          case when i % 10 = 0 then array['medical']::cat_need[] else '{}'::cat_need[] end
        from generate_series(1, 10000) i join users u on u.username = 'sample_load_' || (((i - 1) % 100) + 1)
      `;
      await fixture`analyze cats`;
      if (process.argv.includes("--with-care")) {
        await fixture`insert into colonies (name, created_by) select 'Sample colony', id from users`;
        await fixture`insert into colony_caretakers (colony_id, user_id) select id, created_by from colonies`;
        await fixture`
          insert into colony_memberships (colony_id, cat_id, valid_from, status, created_by)
          select colony.id, cat.id, now() - interval '1 day', 'verified', cat.created_by
          from cats cat join colonies colony on colony.created_by = cat.created_by
        `;
        await fixture`analyze colony_memberships`;
        const [care] = await fixture`select count(*)::int as memberships from colony_memberships`;
        if (care?.memberships !== 10000) throw new Error("Unexpected membership fixture count");
        console.log(JSON.stringify(care));
      }
      const [counts] = await fixture`select (select count(*)::int from cats) cats, (select count(*)::int from users) users`;
      if (counts?.cats !== 10000 || counts.users !== 100) throw new Error("Unexpected fixture counts");
      console.log(JSON.stringify(counts));
      const plan = await fixture<{ "QUERY PLAN": string }[]>`
        explain select id from cats
        where custody = 'street' and lifecycle = 'active' and last_seen_at is not null
          and public_cell_id is not null and archived_at is null
        order by (last_seen_at at time zone 'UTC')::date desc, id desc limit 21
      `;
      console.log(JSON.stringify({ listPlanUsesDayIndex: plan.some((row) => row["QUERY PLAN"].includes("cats_public_day_page_idx")) }));
      if (process.argv.includes("--explain-list")) {
        const statements: { query: string; params: unknown[] }[] = [];
        const db = drizzle(fixture, {
          casing: "snake_case",
          logger: { logQuery: (query, params) => statements.push({ query, params }) },
        });
        const first = await listCats(db, { limit: 20, needs: [] }, "catbuzz-load-profile");
        if (!first.nextCursor) throw new Error("Missing cursor in list plan fixture");
        await listCats(db, { limit: 20, needs: [], cursor: first.nextCursor }, "catbuzz-load-profile");
        await listCats(db, { limit: 20, needs: ["medical"] }, "catbuzz-load-profile");
        for (const [index, { query, params }] of statements.entries()) {
          const rows = await fixture.unsafe<{ "QUERY PLAN": string }[]>(
            "explain (analyze, buffers) " + query,
            params as postgres.ParameterOrJSON<never>[],
          );
          console.log(["First page", "Next page", "Medical filter"][index]);
          console.log(rows.map((row) => row["QUERY PLAN"]).join("\n"));
        }
      }
    } finally { await fixture.end(); }

    if (process.argv.includes("--explain-list")) return;

    if (process.argv.includes("--profile-pool")) {
      for (const [round, size] of [10, 16, 24, 24, 16, 10].entries()) {
        await profileList(url, size, `cats-direct-pool-${size}-${round + 1}`);
      }
      return;
    }

    app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3126", "-H", "127.0.0.1"], {
      windowsHide: true, env: { ...process.env, DATABASE_URL: url, APP_ORIGIN: origin }, stdio: ["ignore", "inherit", "inherit"],
    });
    for (let i = 0; i < 60; i++) {
      if (app.exitCode !== null) throw new Error("Benchmark server exited");
      try {
        const response = await fetch(origin + "/api/v1/cats?limit=1", { signal: AbortSignal.timeout(1_000) });
        await response.body?.cancel();
        if (response.ok) break;
      } catch { /* allow startup */ }
      if (i === 59) throw new Error("Benchmark server unavailable");
      await wait(500);
    }
    if (process.argv.includes("--profile-pagination")) {
      await profilePagination();
    } else if (process.argv.includes("--profile-list")) {
      const target = targets[0]!;
      for (const encoding of ["gzip", "identity"] as const) {
        console.log(JSON.stringify({ route: "cats-response", ...await wireSize(target.path, encoding) }));
      }
      for (const [round, encoding] of (["gzip", "identity", "identity", "gzip"] as const).entries()) {
        await benchmark(`cats-http-${encoding}-${round + 1}`, () => sample(target, { "accept-encoding": encoding }), 10);
      }
      await profileList(url);
    } else for (const target of targets) await benchmark(target.name, () => sample(target));
    if (process.argv.includes("--browser")) await browserTimings();
  } finally {
    try {
      if (app?.pid && app.exitCode === null && app.signalCode === null) {
        const stopped = once(app, "exit");
        app.kill();
        await stopped;
      }
      if (created) await admin`drop database ${admin(database)}`;
    } finally { await admin.end(); }
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Benchmark failed");
  process.exitCode = 1;
});
