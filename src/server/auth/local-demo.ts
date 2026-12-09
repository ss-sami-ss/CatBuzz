import { z } from "zod";
import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function localDemoConfig() {
  const origin = z.url().safeParse(process.env.APP_ORIGIN);
  const database = z.url().safeParse(process.env.DATABASE_URL);
  const userId = z.uuid().safeParse(process.env.CATBUZZ_LOCAL_DEMO_USER_ID);
  const passwordHash = process.env.CATBUZZ_LOCAL_DEMO_PASSWORD_HASH;
  if (!origin.success || !database.success || !userId.success || !passwordHash ||
      !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(passwordHash)) return null;
  const app = new URL(origin.data);
  const db = new URL(database.data);
  if (app.protocol !== "http:" || !localHosts.has(app.hostname) ||
      !localHosts.has(db.hostname) || db.pathname !== "/catbuzz") return null;
  return { origin: app.origin, userId: userId.data, passwordHash };
}

export async function localDemoPasswordMatches(userId: string, password: string) {
  const config = localDemoConfig();
  if (!config || config.userId !== userId) return false;
  const [salt, hash] = config.passwordHash.split(":");
  const given = await promisify(scrypt)(password, salt!, 32) as Buffer;
  return timingSafeEqual(given, Buffer.from(hash!, "hex"));
}
