import { expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, type Db } from "@/server/db/client";
import { users, auditLogs } from "@/server/db/schema";
import { approvedLocations } from "@/server/clinics/directory";
import { clinicQueue, reviewClinic } from "@/server/clinics/review";
import { TEST_URL } from "./test-env";

test("only a reviewer with consent can publish a clinic, with audit and version checks", async () => {
  const { db, sql } = createDb(TEST_URL);
  const rollback = new Error("rollback fixture");
  try {
    await expect(db.transaction(async tx => {
      const testDb = tx as unknown as Db;
      const [user] = await tx.insert(users).values({ status: "active" }).returning();
      const actor = user!.id;
      vi.stubEnv("CLINIC_REVIEWER_IDS", "");
      await expect(clinicQueue(testDb, actor)).rejects.toThrow("FORBIDDEN");
      expect(await reviewClinic(testDb, actor, {})).toBe("forbidden");
      vi.stubEnv("CLINIC_REVIEWER_IDS", actor);
      const item = (await clinicQueue(testDb, actor)).find(row => row.version === -1)!;
      const submission = { ...item, name: "کلینیک آزمایشی", address: "نشانی آزمایشی", services: "معاینه، واکسیناسیون",
        checked: "on", decision: "verify" };
      expect(await reviewClinic(testDb, actor, submission)).toBe("invalid");
      const approved = { ...submission, consent: "on" };
      expect(await reviewClinic(testDb, actor, approved)).toBe("saved");
      expect(await reviewClinic(testDb, actor, approved)).toBe("conflict");
      expect((await approvedLocations(testDb)).find(v => v.id === item.id)).toMatchObject({
        name: approved.name, address: approved.address, lng: item.lng, lat: item.lat, services: ["معاینه", "واکسیناسیون"],
      });
      expect(await reviewClinic(testDb, actor, { ...submission, version: 0, decision: "reject" })).toBe("saved");
      expect((await approvedLocations(testDb)).some(v => v.id === item.id)).toBe(false);
      expect(await tx.select().from(auditLogs).where(eq(auditLogs.resourceId, item.id))).toHaveLength(2);
      throw rollback;
    })).rejects.toBe(rollback);
  } finally {
    vi.unstubAllEnvs();
    await sql.end();
  }
});
