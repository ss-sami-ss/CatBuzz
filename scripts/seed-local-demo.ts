import { eq } from "drizzle-orm";
import { createDb } from "../src/server/db/client";
import { adoptionReadiness, groupMemberships, groups, professionalCredentials, userPrivate, users, volunteerCapabilities } from "../src/server/db/schema";
import { Capability } from "../src/shared/contracts/users";

const userId = "00000000-0000-4000-8000-00000000a110";
const groupId = "00000000-0000-4000-8000-00000000a111";
const email = "ali@catbuzz.example";
const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/catbuzz") {
  throw new Error("The demo account requires the local CatBuzz database");
}

async function seed() {
  const { db, sql } = createDb(url.href);
  try {
    await db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: users.id, email: userPrivate.verifiedEmail })
        .from(users).leftJoin(userPrivate, eq(userPrivate.userId, users.id)).where(eq(users.normalizedUsername, "ali"));
      if (existing && (existing.id !== userId || existing.email !== email)) throw new Error("The username ali is already in use");
      if (!existing) {
        await tx.insert(users).values({ id: userId, username: "ali", normalizedUsername: "ali", status: "active" });
        await tx.insert(userPrivate).values({ userId, firstName: "علی", lastName: "حساب آزمایشی", verifiedEmail: email });
      }
      const credentials = await tx.select({ profession: professionalCredentials.profession }).from(professionalCredentials)
        .where(eq(professionalCredentials.userId, userId));
      for (const profession of ["veterinarian", "vet_technician", "counselor"] as const) {
        if (!credentials.some((row) => row.profession === profession)) {
          await tx.insert(professionalCredentials).values({ userId, profession, status: "verified", verifiedBy: userId, verifiedAt: new Date() });
        }
      }
      await tx.insert(volunteerCapabilities).values(Capability.options.map((capability) => ({ userId, capability }))).onConflictDoNothing();
      await tx.insert(adoptionReadiness).values({ userId, permanent: true, foster: false }).onConflictDoNothing();
      await tx.insert(groups).values({ id: groupId, name: "گروه آزمایشی CatBuzz", scope: "public", visibility: "open", createdBy: userId }).onConflictDoNothing();
      await tx.insert(groupMemberships).values({ groupId, userId, role: "admin", status: "active", joinedAt: new Date() }).onConflictDoNothing();
    });
    console.log(userId);
  } finally {
    await sql.end();
  }
}

void seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not seed local demo user");
  process.exitCode = 1;
});
