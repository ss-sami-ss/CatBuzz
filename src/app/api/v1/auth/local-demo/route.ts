import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { createUserSession, loadMe } from "@/server/auth/auth-service";
import { localDemoConfig } from "@/server/auth/local-demo";
import { sessionCookie } from "@/server/auth/session-cookie";
import { getDb } from "@/server/db/client";
import { serverEnv } from "@/server/env";
import { ApiError } from "@/server/http/api-error";
import { ok, parseJson, withApi } from "@/server/http/respond";
import { enforceRate } from "@/server/rate-limit";
import { getRedis } from "@/server/redis";

const derive = promisify(scrypt);
const inputSchema = z.strictObject({ username: z.string().trim().max(30), password: z.string().max(128) });

export const POST = withApi(async (request, ctx) => {
  const config = localDemoConfig();
  if (!config || new URL(request.url).origin !== config.origin || request.headers.get("origin") !== config.origin) {
    throw new ApiError("NOT_FOUND");
  }
  await enforceRate(getRedis(serverEnv().REDIS_URL), { name: "local-demo", limit: 10, windowSec: 300 }, config.userId);
  const input = await parseJson(request, inputSchema);
  const [salt, hash] = config.passwordHash.split(":");
  const given = await derive(input.password, salt!, 32) as Buffer;
  if (input.username !== "ali" || !timingSafeEqual(given, Buffer.from(hash!, "hex"))) {
    throw new ApiError("FORBIDDEN", { message: "نام کاربری یا رمز عبور آزمایشی درست نیست." });
  }
  const db = getDb();
  const account = await loadMe(db, config.userId);
  if (account?.username !== "ali" || account.status !== "active" || account.verifiedContact?.value !== "ali@catbuzz.example") {
    throw new ApiError("NOT_FOUND");
  }
  const { token, me } = await createUserSession(db, account.id, new Date(), request.headers.get("user-agent"));
  const response = ok(ctx, me);
  response.headers.append("Set-Cookie", sessionCookie(token, false));
  return response;
});
