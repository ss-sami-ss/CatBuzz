// Restores disposable fixtures on the local Compose storage.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CreateBucketCommand, DeleteBucketCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client,
} from "@aws-sdk/client-s3";
import sharp from "sharp";

const endpoint = new URL(process.env.STORAGE_ENDPOINT ?? "http://127.0.0.1:58333");
assert(["localhost", "127.0.0.1"].includes(endpoint.hostname), "The media drill requires local storage.");
const client = new S3Client({
  endpoint: endpoint.href, region: process.env.STORAGE_REGION ?? "us-east-1", forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.STORAGE_ACCESS_KEY ?? "catbuzz-local",
    secretAccessKey: process.env.STORAGE_SECRET_KEY ?? "catbuzz-local-only-secret",
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});
const tag = randomUUID().slice(0, 12);
const fixtures = [
  { kind: "private", key: "original.jpg", width: 48, cacheControl: "private, no-store" },
  { kind: "public", key: "preview.jpg", width: 24, cacheControl: "public, max-age=600" },
];
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function send(command) {
  try {
    // A fresh Compose bucket may need to allocate several SeaweedFS volumes.
    return await client.send(command, { abortSignal: AbortSignal.timeout(45000) });
  } catch (error) {
    throw new Error(`${command.constructor.name} failed for ${command.input.Bucket}`, { cause: error });
  }
}
const archive = await mkdtemp(join(tmpdir(), "catbuzz-media-drill-"));
const files = [];
const buckets = [];

async function createBucket(Bucket, Key) {
  await send(new CreateBucketCommand({ Bucket }));
  buckets.push({ Bucket, Key });
}

async function archiveFixture({ kind, key, width, cacheControl }) {
  const Bucket = `catbuzz-drill-${tag}-${kind}-src`;
  await createBucket(Bucket, key);
  const Body = await sharp({ create: { width, height: width, channels: 3, background: "#5f8067" } }).jpeg().toBuffer();
  await send(new PutObjectCommand({ Bucket, Key: key, Body, ContentType: "image/jpeg", CacheControl: cacheControl }));
  const source = await send(new GetObjectCommand({ Bucket, Key: key }));
  const bytes = await source.Body.transformToByteArray();
  assert.equal(digest(bytes), digest(Body));
  assert.equal(source.ContentType, "image/jpeg");
  assert.equal(source.CacheControl, cacheControl);
  files.push(key);
  await writeFile(join(archive, key), bytes);
  return { kind, key, hash: digest(bytes), bytes: bytes.byteLength, contentType: source.ContentType, cacheControl: source.CacheControl };
}

async function restoreFixture({ kind, key, hash, contentType, cacheControl }) {
  const Bucket = `catbuzz-drill-${tag}-${kind}-dst`;
  await createBucket(Bucket, key);
  const Body = await readFile(join(archive, key));
  await send(new PutObjectCommand({ Bucket, Key: key, Body, ContentType: contentType, CacheControl: cacheControl }));
  const restored = await send(new GetObjectCommand({ Bucket, Key: key }));
  assert.equal(digest(await restored.Body.transformToByteArray()), hash);
  assert.equal(restored.ContentType, contentType);
  assert.equal(restored.CacheControl, cacheControl);
  if (kind === "private") {
    const unsigned = await fetch(new URL(`/${Bucket}/${key}`, endpoint), { signal: AbortSignal.timeout(10000) });
    await unsigned.body?.cancel();
    assert([401, 403].includes(unsigned.status), `Private restore allowed unsigned access or returned an unexpected status: ${unsigned.status}`);
  }
}

let database;
try {
  if (process.argv.includes("--with-db")) {
    const { startDatabaseDrill } = await import("./restore-drill-db.ts");
    database = await startDatabaseDrill(tag);
  }
  const entries = [];
  for (const fixture of fixtures) entries.push(await archiveFixture(fixture));
  files.push("manifest.json");
  await writeFile(join(archive, "manifest.json"), JSON.stringify(entries));
  await database?.archive(entries);
  const started = performance.now();
  const manifest = JSON.parse(await readFile(join(archive, "manifest.json"), "utf8"));
  for (const entry of manifest) await restoreFixture(entry);
  await database?.restore(manifest);
  console.log(`Restored and verified ${manifest.length} media objects in ${((performance.now() - started) / 1000).toFixed(2)}s.`);
  if (database) console.log("Verified restored PostgreSQL media references against the same object archive.");
} finally {
  try {
    const cleanup = await Promise.allSettled([...buckets.map(async ({ Bucket, Key }) => {
      await send(new DeleteObjectCommand({ Bucket, Key }));
      await send(new DeleteBucketCommand({ Bucket }));
    }), database?.cleanup()]);
    const failures = cleanup.filter((result) => result.status === "rejected").map((result) => result.reason);
    if (failures.length) throw new AggregateError(failures, "Disposable bucket cleanup failed");
  } finally {
    client.destroy();
    for (const file of files) await unlink(join(archive, file)).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    await rmdir(archive);
  }
}
