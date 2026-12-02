import { eq } from "drizzle-orm";
import { Uuid } from "@/shared/contracts/common";
import type { Db } from "../db/client";
import { media } from "../db/schema";
import type { MediaStorage } from "./storage";

const GRACE_MS = 24 * 60 * 60_000;
const namespaces = [
  { prefix: "quarantine/videos/", suffix: "" },
  { prefix: "ready/videos/", suffix: ".mp4" },
  { prefix: "ready/video-thumbnails/", suffix: ".jpg" },
] as const;

export async function cleanOrphanVideos(db: Db, storage: Pick<MediaStorage, "list" | "remove">, now: Date) {
  const cutoff = now.getTime() - GRACE_MS;
  for (const { prefix, suffix } of namespaces) {
    for await (const { key, modifiedAt } of storage.list(prefix)) {
      if (modifiedAt.getTime() >= cutoff || !key.startsWith(prefix) || !key.endsWith(suffix)) continue;
      const id = key.slice(prefix.length, key.length - suffix.length);
      if (!Uuid.safeParse(id).success) continue;

      const expired = await db.transaction(async (tx) => {
        // The parent ID is embedded in all three keys. Serialize deletion with PUT, completion and conversion.
        const [parent] = await tx.select().from(media).where(eq(media.id, id)).for("update");
        if (parent?.status === "processing") return;
        const [reference] = await tx.select().from(media).where(eq(media.storageKey, key));
        if (reference) {
          if (reference.status === "quarantine" && reference.id === id && suffix === "") {
            if (reference.createdAt.getTime() >= cutoff) return;
            await tx.update(media).set({ status: "deleted" }).where(eq(media.id, id));
            return true;
          } else if (reference.status !== "deleted" && reference.status !== "rejected") {
            return;
          }
        }
        await storage.remove(key);
      });
      // Commit expiry before deleting the bytes so a crash cannot leave a writable intent without its object.
      if (expired) await storage.remove(key);
    }
  }
}
