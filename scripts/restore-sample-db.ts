import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runMigrations } from "../src/server/db/migrate";

async function restoreSample() {
  try { process.loadEnvFile(".env.local"); } catch { /* Environment may already be configured. */ }
  const url = new URL(process.env.DATABASE_URL ?? "");
  const name = url.pathname.slice(1);
  if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      !["catbuzz", "catbuzz_fixture_restore"].includes(name) || url.username !== "catbuzz") {
    throw new Error("Restore requires the local CatBuzz Compose database.");
  }
  // Apply migrations to the same Compose server that will receive the fixture.
  const port = execFileSync("docker", ["compose", "port", "db", "5432"], { encoding: "utf8" }).trim();
  if (Number(port.split(":").at(-1)) !== Number(url.port)) {
    throw new Error("DATABASE_URL must use the port published by the local Compose database.");
  }
  await runMigrations(url.href);
  const guard = Buffer.from(`
    LOCK TABLE public.users, public.cats IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM public.users) OR EXISTS (SELECT 1 FROM public.cats) THEN
        RAISE EXCEPTION 'The sample fixture requires an empty database';
      END IF;
    END $$;
  `);
  const fixture = readFileSync("infra/local/fixtures/catbuzz-sample.sql");
  execFileSync("docker", ["compose", "exec", "-T", "db", "psql", "-X", "-U", "catbuzz",
    "-d", name, "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", "-"], {
    input: Buffer.concat([guard, fixture]), stdio: ["pipe", "inherit", "inherit"],
  });
}

restoreSample().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
