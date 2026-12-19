import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { VisitMediaMime, visitMediaPrefix, visitMediaTypes } from "@/shared/contracts/visit-attachments";
import { authHandlers } from "../auth/handlers";
import { getDb } from "../db/client";
import { media } from "../db/schema";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { ok, withApi } from "../http/respond";
import { sanitizeImage } from "../media/image";
import { getMediaStorage } from "../media/storage";
import { readUpload } from "../media/upload-handlers";
import { enforceRate } from "../rate-limit";
import { getRedis } from "../redis";

function validDocument(bytes: Buffer, mime: VisitMediaMime) {
  if (mime === "application/pdf") {
    return bytes.toString("ascii", 0, 5) === "%PDF-" && bytes.subarray(-4096).includes(Buffer.from("%%EOF"));
  }
  if (mime === "video/webm") {
    return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
      bytes.subarray(4, 256).includes(Buffer.from("webm"));
  }
  if (bytes.length < 16) return false;
  const atom = bytes.toString("ascii", 4, 8);
  return atom === "ftyp" || (mime === "video/quicktime" && ["moov", "mdat", "wide"].includes(atom));
}

export const visitUpload = withApi(async (request, ctx) => {
  const session = await authHandlers().requireSession(request);
  if (session.status !== "active" || request.headers.get("origin") !== serverEnv().APP_ORIGIN) {
    throw new ApiError("FORBIDDEN");
  }
  const mime = VisitMediaMime.safeParse(request.headers.get("content-type"));
  const size = Number(request.headers.get("x-upload-size"));
  if (!mime.success || !Number.isSafeInteger(size) || size < 1 || size > visitMediaTypes[mime.data].max) {
    throw new ApiError("VALIDATION_FAILED", { message: "نوع یا اندازهٔ پیوست معتبر نیست." });
  }
  await enforceRate(getRedis(serverEnv().REDIS_URL), { name: "visit-upload", limit: 16, windowSec: 600 }, session.userId);
  const type = visitMediaTypes[mime.data];
  const bytes = await readUpload(request, size, 120_000);
  if (type.kind !== "image" && !validDocument(bytes, mime.data)) {
    throw new ApiError("VALIDATION_FAILED", { message: "محتوای فایل با فرمت انتخابی مطابقت ندارد." });
  }
  const content = type.kind === "image" ? await sanitizeImage(bytes, mime.data) : bytes;
  const storedType = type.kind === "image" ? "image/jpeg" : mime.data;
  const id = randomUUID();
  const key = visitMediaPrefix + id + "." + visitMediaTypes[storedType].extension;
  const db = getDb();
  const storage = getMediaStorage();
  await db.insert(media).values({ id, ownerId: session.userId, storageKey: key, mime: storedType, sizeBytes: content.byteLength });
  await storage.write(key, content, storedType);
  await db.update(media).set({ status: "visit_ready" }).where(and(eq(media.id, id), eq(media.status, "quarantine")));
  return ok(ctx, { id }, { status: 201 });
});
