import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt, 64) as Buffer;
  return salt + ":" + hash.toString("hex");
}

export async function passwordMatches(password: string, stored: string | null) {
  const [salt, hash] = (stored ?? "").split(":");
  const valid = /^[a-f0-9]{32}$/.test(salt ?? "") && /^[a-f0-9]{128}$/.test(hash ?? "");
  const given = await derive(password, valid ? salt! : "00000000000000000000000000000000", 64) as Buffer;
  const expected = valid ? Buffer.from(hash!, "hex") : Buffer.alloc(64);
  return timingSafeEqual(given, expected) && valid;
}
