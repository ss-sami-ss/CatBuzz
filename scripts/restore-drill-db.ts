import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { runMigrations } from "../src/server/db/migrate";

type Entry = { kind: "private" | "public"; key: string; hash: string; contentType: string; bytes: number };

export async function startDatabaseDrill(tag: string) {
  assert(/^[0-9a-f-]{12}$/.test(tag), "Invalid drill tag");
  const url = new URL(process.env.DATABASE_URL_TEST ?? "");
  assert(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/catbuzz_test", "Expected local test database configuration");
  const sourceName = "catbuzz_drill_" + tag.replaceAll("-", "") + "_src";
  const targetName = sourceName.replace(/_src$/, "_dst");
  const archive = "/tmp/" + sourceName + ".dump";
  const docker = (...args: string[]) => execFileSync("docker", ["compose", "exec", "-T", "db", ...args], {
    stdio: ["ignore", "pipe", "pipe"], timeout: 60_000, windowsHide: true,
  });
  const connection = (name: string) => {
    const target = new URL(url);
    target.pathname = "/" + name;
    return postgres(target.toString(), { max: 1, onnotice: () => {} });
  };
  const admin = connection("postgres");
  const created: string[] = [];

  async function cleanup() {
    try {
      await Promise.all(created.map((name) => admin`drop database ${admin(name)}`));
    } finally {
      await admin.end();
      docker("rm", "-f", "--", archive);
    }
  }

  try {
    for (const name of [sourceName, targetName]) {
      await admin`create database ${admin(name)}`;
      created.push(name);
    }
    url.pathname = "/" + sourceName;
    await runMigrations(url.toString());
  } catch (error) {
    await cleanup();
    throw error;
  }

  return {
    cleanup,
    async archive(entries: Entry[]) {
      const source = connection(sourceName);
      try {
        await source.begin(async (tx) => {
          const [owner] = await tx`insert into users (status) values ('active') returning id`;
          for (const { key, kind, hash, contentType, bytes } of entries) {
            await tx`insert into media (owner_id, storage_key, mime, size_bytes, checksum_sha256, status, visibility)
              values (${owner!.id}, ${key}, ${contentType}, ${bytes}, ${hash}, 'ready', ${kind})`;
          }
        });
      } finally { await source.end(); }
      docker("pg_dump", "-U", "catbuzz", "-Fc", "--no-owner", "--no-privileges", "-f", archive, sourceName);
    },
    async restore(entries: Entry[]) {
      docker("pg_restore", "-U", "catbuzz", "--exit-on-error", "--no-owner", "--no-privileges", "-d", targetName, archive);
      const target = connection(targetName);
      try {
        const restored = await target`select storage_key as key, visibility as kind, checksum_sha256 as hash,
          mime as "contentType", size_bytes::int as bytes from media order by key`;
        const expected = [...entries].sort((a, b) => a.key.localeCompare(b.key))
          .map(({ key, kind, hash, contentType, bytes }) => ({ key, kind, hash, contentType, bytes }));
        assert.deepEqual([...restored], expected, "Restored database media references must match the object archive");
      } finally { await target.end(); }
    },
  };
}
