import { z } from "zod";
import { getDb } from "@/server/db/client";
import { contactMessages } from "@/server/db/schema";
import { clientIp } from "@/server/auth/session-cookie";
import { serverEnv } from "@/server/env";
import { getRedis } from "@/server/redis";
import { ApiError } from "@/server/http/api-error";
import { ok, parseJson, withApi } from "@/server/http/respond";
import { enforceRate } from "@/server/rate-limit";

const ContactInput = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email()),
  message: z.string().trim().min(5).max(3000),
});

export const POST = withApi(async (request, ctx) => {
  const origin = request.headers.get("origin");
  if (origin !== process.env.APP_ORIGIN) throw new ApiError("FORBIDDEN");
  const input = await parseJson(request, ContactInput);
  await enforceRate(getRedis(serverEnv().REDIS_URL), { name: "site-contact", limit: 5, windowSec: 900 }, clientIp(request));
  await getDb().insert(contactMessages).values(input);
  return ok(ctx, { saved: true }, { status: 201 });
});
