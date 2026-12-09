import { authHandlers } from "@/server/auth/handlers";
import { getDb } from "@/server/db/client";
import { userPrivate } from "@/server/db/schema";
import { serverEnv } from "@/server/env";
import { ApiError } from "@/server/http/api-error";
import { noContent, withApi } from "@/server/http/respond";
import { sanitizeImage } from "@/server/media/image";
import { enforceRate } from "@/server/rate-limit";
import { getRedis } from "@/server/redis";

const MAX_BYTES = 1024 * 1024;

export const PUT = withApi(async (request, ctx) => {
  const session = await authHandlers().requireSession(request);
  if (session.status !== "active") throw new ApiError("FORBIDDEN");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("VALIDATION_FAILED");
  await enforceRate(getRedis(serverEnv().REDIS_URL), { name: "avatar", limit: 8, windowSec: 300 }, session.userId);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      size += chunk.value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new ApiError("VALIDATION_FAILED", { message: "عکس باید حداکثر یک مگابایت باشد." });
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const image = await sanitizeImage(Buffer.concat(chunks), request.headers.get("content-type") ?? "", 160);
  const avatarJpeg = image.toString("base64");
  await getDb().insert(userPrivate).values({ userId: session.userId, avatarJpeg })
    .onConflictDoUpdate({ target: userPrivate.userId, set: { avatarJpeg } });
  return noContent(ctx);
});
