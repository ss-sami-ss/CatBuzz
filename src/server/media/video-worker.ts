import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, like } from "drizzle-orm";
import { MAX_VIDEO_BYTES } from "@/shared/contracts/uploads";
import type { Db } from "../db/client";
import { media } from "../db/schema";
import type { MediaStorage } from "./storage";

type VideoArtifacts = { video: Uint8Array; thumbnail: Uint8Array };

export async function processNextVideo(
  db: Db, storage: MediaStorage, prepare: (source: Uint8Array) => Promise<VideoArtifacts | null>,
) {
  const completed = await db.transaction(async (tx) => {
    // Keep ownership of the job until its terminal state commits. A crashed worker releases the row.
    const [row] = await tx.select().from(media).where(and(
      eq(media.status, "processing"), eq(media.visibility, "private"),
      eq(media.mime, "video/mp4"), like(media.storageKey, "quarantine/videos/%"),
    )).orderBy(asc(media.createdAt), asc(media.id)).limit(1).for("update", { skipLocked: true });
    if (!row) return null;

    const source = await storage.read(row.storageKey, MAX_VIDEO_BYTES);
    const result = source?.byteLength === row.sizeBytes ? await prepare(source) : null;
    if (!result) {
      await tx.update(media).set({ status: "rejected" }).where(eq(media.id, row.id));
      return row.storageKey;
    }

    const videoKey = "ready/videos/" + row.id + ".mp4";
    const thumbnailKey = "ready/video-thumbnails/" + row.id + ".jpg";
    await storage.write(videoKey, result.video, "video/mp4");
    await storage.write(thumbnailKey, result.thumbnail, "image/jpeg");
    await tx.update(media).set({
      storageKey: videoKey, sizeBytes: result.video.byteLength, status: "ready",
      checksumSha256: createHash("sha256").update(result.video).digest("hex"),
    }).where(eq(media.id, row.id));
    await tx.insert(media).values({
      id: randomUUID(), ownerId: row.ownerId, storageKey: thumbnailKey, mime: "image/jpeg",
      sizeBytes: result.thumbnail.byteLength, status: "ready", derivedFrom: row.id,
      checksumSha256: createHash("sha256").update(result.thumbnail).digest("hex"),
    });
    return row.storageKey;
  });
  if (!completed) return false;
  await storage.remove(completed).catch(() => console.error("Video quarantine cleanup failed"));
  return true;
}
