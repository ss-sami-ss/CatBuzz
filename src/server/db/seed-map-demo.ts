import { eq } from "drizzle-orm";
import { simaCats } from "../../app/home/discovery";
import { publicCellId } from "../geo/public-cell";
import { createDb, type Db } from "./client";
import { cats, users } from "./schema";

export async function seedMapDemo(db: Db) {
  const [author] = await db.select({ id: users.id }).from(users)
    .where(eq(users.username, "sample_volunteer_1"));
  if (!author) throw new Error("Run the standard CatBuzz seed before the map seed.");
  await db.insert(cats).values(simaCats.map(cat => ({
    id: cat.id,
    currentName: cat.name,
    custody: "street" as const,
    createdBy: author.id,
    needs: cat.needs,
    publicCellId: publicCellId(...cat.center),
    publicAreaLabel: "محلهٔ نمونهٔ سیمای ایران",
    lastSeenAt: new Date(cat.lastSeenAt),
  }))).onConflictDoNothing();
}

if (process.argv[1]?.endsWith("seed-map-demo.ts")) {
  try { process.loadEnvFile(".env.local"); } catch { /* Environment may already be configured. */ }
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Map fixtures require a local development database.");
  }
  const { db, sql } = createDb(url.href, { max: 1 });
  seedMapDemo(db).finally(() => sql.end()).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
