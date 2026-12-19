import { and, asc, eq, like, lt, lte, ne, notExists } from "drizzle-orm";
import { daysInMs, visitMediaPrefix } from "@/shared/contracts/visit-attachments";
import type { Db } from "../db/client";
import { media, veterinaryAttachments } from "../db/schema";
import type { MediaStorage } from "../media/storage";

export async function cleanVisitAttachments(db: Db, storage: Pick<MediaStorage, "remove">, now: Date) {
  const expired = await db.select({ id: veterinaryAttachments.mediaId }).from(veterinaryAttachments)
    .innerJoin(media, eq(media.id, veterinaryAttachments.mediaId))
    .where(and(lte(veterinaryAttachments.expiresAt, now), ne(media.status, "deleted")))
    .orderBy(asc(veterinaryAttachments.expiresAt)).limit(50);
  const cutoff = new Date(now.getTime() - daysInMs(1));
  const abandoned = and(like(media.storageKey, visitMediaPrefix + "%"), lt(media.createdAt, cutoff), ne(media.status, "deleted"),
    notExists(db.select({ id: veterinaryAttachments.mediaId }).from(veterinaryAttachments).where(eq(veterinaryAttachments.mediaId, media.id))));
  const unattached = await db.select({ id: media.id }).from(media).where(abandoned).orderBy(asc(media.createdAt)).limit(50);
  let failures = 0;
  for (const { id } of [...expired, ...unattached]) {
    try {
      await db.transaction(async tx => {
        const [file] = await tx.select({ key: media.storageKey, status: media.status })
          .from(media).where(eq(media.id, id)).for("update");
        if (!file || file.status === "deleted") return;
        const [attachment] = await tx.select({ expiresAt: veterinaryAttachments.expiresAt })
          .from(veterinaryAttachments).where(eq(veterinaryAttachments.mediaId, id)).for("update");
        if (attachment && attachment.expiresAt > now) return;
        if (!attachment && !file.key.startsWith(visitMediaPrefix)) return;
        await storage.remove(file.key);
        await tx.update(media).set({ status: "deleted" }).where(eq(media.id, id));
      });
    } catch {
      failures++;
    }
  }
  if (failures) throw new Error(`Could not remove ${failures} expired or abandoned visit attachments`);
}
