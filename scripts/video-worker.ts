import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { createDb } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { getMediaStorage } from "@/server/media/storage";
import { cleanOrphanPrivateImages } from "@/server/media/private-image-cleanup";
import { cleanOrphanVideos } from "@/server/media/video-cleanup";
import { processNextVideo } from "@/server/media/video-worker";

const exec = promisify(execFile);
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  TEMP: process.env.TEMP,
  TMP: process.env.TMP,
  CATBUZZ_FFMPEG: process.env.CATBUZZ_FFMPEG || "ffmpeg",
  CATBUZZ_FFPROBE: process.env.CATBUZZ_FFPROBE || "ffprobe",
};
const options = { env, windowsHide: true, maxBuffer: 256 * 1024 };

async function prepare(source: Uint8Array) {
  const tempRoot = resolve(tmpdir());
  const directory = await mkdtemp(join(tempRoot, "catbuzz-video-"));
  if (dirname(resolve(directory)) !== tempRoot) throw new Error("Unexpected temporary directory");
  try {
    const input = join(directory, "input.mp4");
    const output = join(directory, "output");
    await writeFile(input, source, { mode: 0o600 });
    try {
      await exec(process.execPath, [resolve("scripts/prepare-community-video.mjs"), input, output], options);
    } catch (error) {
      if ((error as { code?: string | number }).code === 2) return null;
      throw error;
    }
    const [video, thumbnail] = await Promise.all([
      readFile(join(output, "video.mp4")), readFile(join(output, "thumbnail.jpg")),
    ]);
    return { video, thumbnail };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function main() {
  const [encoders] = await Promise.all([
    exec(env.CATBUZZ_FFMPEG, ["-hide_banner", "-encoders"], { ...options, timeout: 10_000 }),
    exec(env.CATBUZZ_FFPROBE, ["-version"], { ...options, timeout: 10_000 }),
  ]);
  if (!/\blibx264\b/.test(encoders.stdout) || !/\bmjpeg\b/.test(encoders.stdout) || !/\baac\b/.test(encoders.stdout)) {
    throw new Error("Missing required FFmpeg encoders");
  }

  const storage = getMediaStorage();
  const { db, sql } = createDb(serverEnv().DATABASE_URL, { max: 1 });
  const stop = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());
  try {
    console.log("CatBuzz video worker ready");
    let nextCleanup = 0;
    while (!stop.signal.aborted) {
      if (Date.now() >= nextCleanup) {
        nextCleanup = Date.now() + 15 * 60_000;
        try {
          await cleanOrphanVideos(db, storage, new Date());
        } catch {
          console.error("Video orphan cleanup failed; will retry");
        }
        try {
          await cleanOrphanPrivateImages(db, storage, new Date());
        } catch {
          console.error("Private image orphan cleanup failed; will retry");
        }
      }
      try {
        if (await processNextVideo(db, storage, prepare)) continue;
      } catch {
        console.error("Video job could not finish; will retry");
      }
      await delay(3_000, undefined, { signal: stop.signal }).catch((error: unknown) => {
        if (!stop.signal.aborted) throw error;
      });
    }
  } finally {
    await sql.end();
  }
}

void main().catch(() => {
  console.error("CatBuzz video worker could not start; check FFmpeg, FFprobe, and local configuration");
  process.exitCode = 1;
});
