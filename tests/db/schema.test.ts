import { createPlacementContactHandlers } from "@/server/caregivers/contact";
import { createPlacementCareHandlers, publishDuePlacementReviews } from "@/server/caregivers/placement-care";
import { createCaregiverHandlers } from "@/server/caregivers/handlers";
import { createPlacementHandlers, expirePlacementRequests } from "@/server/caregivers/placements";
import { createAdoptionHandlers, listOwnCatApplications } from "@/server/adoption/handlers";
import { createInKindHandlers } from "@/server/in-kind/handlers";
import { createCounselingHandlers } from "@/server/counseling/handlers";
import { createNotificationHandlers } from "@/server/notifications/handlers";
import { deliverOutboxEvent, enqueueDueEvents } from "@/server/jobs/outbox";
import { createOutboxConsumer, createOutboxQueue, relayOutbox } from "@/server/jobs/queue";
import { createScheduleHandlers } from "@/server/scheduling/handlers";
import { createFundingHandlers } from "@/server/funding/handlers";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { createEducationHandlers } from "@/server/care/education-handlers";
import { createUploadHandlers } from "@/server/media/upload-handlers";
import { getMediaStorage } from "@/server/media/storage";
import { cleanOrphanVideos } from "@/server/media/video-cleanup";
import { cleanOrphanPrivateImages } from "@/server/media/private-image-cleanup";
import { processNextVideo } from "@/server/media/video-worker";
import { createDuplicateHandlers } from "@/server/cats/duplicate-handlers";
import { createNamePollHandlers } from "@/server/cats/name-polls";
import { getClinic, listClinics } from "@/server/clinics/directory";
import { createMissionHandlers } from "@/server/missions/handlers";
import { createGroupHandlers } from "@/server/groups/handlers";
import { createCommunityHandlers } from "@/server/groups/community-posts";
import { createGroupMessageHandlers } from "@/server/groups/message-handlers";
import { createPrivateMessageHandlers } from "@/server/groups/private-messages";
import { createGroupRealtimeServer } from "@/server/groups/realtime-server";
import { conversationRealtimeChannel, groupRealtimeChannel } from "@/server/groups/realtime-signal";
import { requireGroupRole } from "@/server/auth/access-policy";
import { createHelpHandlers } from "@/server/help/handlers";
import { createCareHandlers } from "@/server/care/handlers";
import { publicReports, publicGuardians } from "@/server/adoption/notices";
import {schedulePrescription,available,practiceHistory} from "@/server/care/visit-care";
import { createVeterinaryHandlers } from "@/server/care/veterinary-requests";
import { cleanVisitAttachments } from "@/server/care/visit-attachment-cleanup";
import { listPets, registerPet } from "@/server/cats/pets";
import { createCatHandlers } from "@/server/cats/handlers";
import { ApiError } from "@/server/http/api-error";
import { decodeCursor } from "@/server/http/cursor";
import { PublicMapItem } from "@/shared/contracts/map";
import { createMapHandler } from "@/server/geo/map-handler";
import { createDb } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { resetTestDb, TEST_REDIS_URL, TEST_URL } from "./test-env";
import * as s from "@/server/db/schema";
import { seed } from "@/server/db/seed";

const { sql: client, db } = createDb(TEST_URL, { max: 4 });

/** Postgres error with its constraint name, whatever wrapper the driver/ORM adds. */
async function violation(promise: Promise<unknown>): Promise<{ code?: string; constraint?: string; message: string }> {
  try {
    await promise;
  } catch (error) {
    const e = (error as { cause?: unknown }).cause ?? error;
    const pg = e as { code?: string; constraint_name?: string; message: string };
    return { code: pg.code, constraint: pg.constraint_name, message: pg.message };
  }
  throw new Error("expected the database to reject this write");
}

async function newUser(name: string) {
  const [row] = await db.insert(s.users).values({ username: name, normalizedUsername: name.toLowerCase(), status: "active" }).returning({ id: s.users.id });
  return row!.id;
}

beforeAll(async () => {
  // Empty database, then migrations from scratch (docs/06 "هر migration روی DB خالی").
  await resetTestDb();
});

afterAll(async () => {
  await client.end();
});

describe("migrations", () => {
  it("apply to an empty database and are idempotent", async () => {
    await expect(runMigrations(TEST_URL)).resolves.toBeUndefined();
    const [{ count }] = (await client`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'spatial_ref_sys'`) as unknown as [{ count: number }];
    expect(count).toBeGreaterThanOrEqual(55);
    const [{ v }] = (await client`SELECT postgis_lib_version() AS v`) as unknown as [{ v: string }];
    expect(v).toMatch(/^3\./);
  });
});

describe("sample seed", () => {
  it("loads labeled fictional data with the documented counts", async () => {
    const result = await seed(db);
    expect(result).toMatchObject({ users: 10, cats: 31, colonies: 5, groups: 4, clinics: 3 });
    const names = await db.select({ name: s.cats.currentName }).from(s.cats);
    expect(names.filter((n) => n.name).every((n) => n.name!.includes("نمونه"))).toBe(true);
    const [owned] = await db.select().from(s.cats).where(eq(s.cats.id, result.ownedCatId));
    expect(owned).toMatchObject({ custody: "owned", publicCellId: null });
  });
});

describe("critical constraints", () => {
  it("keeps normalized usernames unique", async () => {
    await newUser("dup_user");
    const err = await violation(db.insert(s.users).values({ username: "DUP_user", normalizedUsername: "dup_user" }));
    expect(err.constraint).toBe("users_normalized_username_key");
  });

  it("requires an owner exactly for owned cats", async () => {
    const creator = await newUser("cat_creator");
    const err = await violation(db.insert(s.cats).values({ custody: "owned", createdBy: creator }));
    expect(err.constraint).toBe("cats_owned_has_owner");
  });

  it("refuses a cat related to itself", async () => {
    const creator = await newUser("rel_creator");
    const [cat] = await db.insert(s.cats).values({ createdBy: creator }).returning({ id: s.cats.id });
    const err = await violation(db.insert(s.catRelationships).values({ fromCatId: cat!.id, toCatId: cat!.id, type: "mother_of", createdBy: creator }));
    expect(err.constraint).toBe("cat_relationship_not_self");
  });

  it("lets only one of two concurrent acceptances take the last mission slot (Q06)", async () => {
    const creator = await newUser("mission_creator");
    const [mission] = await db.insert(s.missions).values({ type: "transport", capacity: 2, acceptedCount: 1, createdBy: creator }).returning({ id: s.missions.id });
    const accept = () =>
      client`UPDATE missions SET accepted_count = accepted_count + 1 WHERE id = ${mission!.id} AND accepted_count < capacity RETURNING id`;
    const results = await Promise.all([accept(), accept(), accept()]);
    expect(results.filter((rows) => rows.length === 1)).toHaveLength(1);
    const err = await violation(client`UPDATE missions SET accepted_count = capacity + 1 WHERE id = ${mission!.id}`);
    expect(err.constraint).toBe("mission_accepted_within_capacity");
  });

  it("allows one active assignment per volunteer and mission", async () => {
    const creator = await newUser("assign_creator");
    const volunteer = await newUser("assign_volunteer");
    const [mission] = await db.insert(s.missions).values({ type: "feeding", capacity: 3, createdBy: creator }).returning({ id: s.missions.id });
    await db.insert(s.assignments).values({ missionId: mission!.id, userId: volunteer });
    const err = await violation(db.insert(s.assignments).values({ missionId: mission!.id, userId: volunteer }));
    expect(err.constraint).toBe("assignments_active_key");
    // A withdrawn assignment is history and does not block a new one.
    await db.update(s.assignments).set({ status: "withdrawn" }).where(eq(s.assignments.missionId, mission!.id));
    await expect(db.insert(s.assignments).values({ missionId: mission!.id, userId: volunteer })).resolves.toBeDefined();
  });

  it("never places one cat in two overlapping active placements (Q33)", async () => {
    const caregiver = await newUser("pl_caregiver");
    const requester = await newUser("pl_requester");
    const [cat] = await db.insert(s.cats).values({ createdBy: requester }).returning({ id: s.cats.id });
    const [profile] = await db.insert(s.caregiverProfiles).values({ userId: caregiver, serviceKinds: ["foster"], modes: ["host_home"] }).returning({ id: s.caregiverProfiles.id });
    const placement = async (from: string, to: string, key: string) => {
      const [request] = await db
        .insert(s.placementRequests)
        .values({ requesterId: requester, caregiverProfileId: profile!.id, kind: "foster", mode: "host_home", fromDate: from, toDate: to, idempotencyKey: key })
        .returning({ id: s.placementRequests.id });
      const [row] = await db.insert(s.placements).values({ kind: "foster", requestId: request!.id, caregiverId: caregiver, requesterId: requester, fromDate: from, toDate: to }).returning({ id: s.placements.id });
      return row!.id;
    };
    const first = await placement("2026-12-01", "2026-12-10", "k1");
    await db.insert(s.placementCats).values({ placementId: first, catId: cat!.id, period: "[2026-12-01,2026-12-10)" });

    const overlapping = await placement("2026-12-05", "2026-12-15", "k2");
    const err = await violation(db.insert(s.placementCats).values({ placementId: overlapping, catId: cat!.id, period: "[2026-12-05,2026-12-15)" }));
    expect(err.constraint).toBe("placement_cats_no_overlap");

    const after = await placement("2026-12-10", "2026-12-20", "k3");
    await expect(db.insert(s.placementCats).values({ placementId: after, catId: cat!.id, period: "[2026-12-10,2026-12-20)" })).resolves.toBeDefined();
    await expect(db.insert(s.placementCats).values({ placementId: overlapping, catId: cat!.id, period: "[2026-12-05,2026-12-15)", active: false })).resolves.toBeDefined();
  });

  it("requires exactly one placement origin and both handovers before in_care", async () => {
    const caregiver = await newUser("origin_caregiver");
    const requester = await newUser("origin_requester");
    let err = await violation(db.insert(s.placements).values({ kind: "foster", caregiverId: caregiver, requesterId: requester, fromDate: "2026-12-01" }));
    expect(err.constraint).toBe("placement_single_origin");
    const creator = requester;
    const [cat] = await db.insert(s.cats).values({ createdBy: creator }).returning({ id: s.cats.id });
    const [listing] = await db.insert(s.adoptionListings).values({ catId: cat!.id, kind: "foster", createdBy: creator }).returning({ id: s.adoptionListings.id });
    const [application] = await db.insert(s.adoptionApplications).values({ listingId: listing!.id, applicantId: caregiver }).returning({ id: s.adoptionApplications.id });
    err = await violation(
      db.insert(s.placements).values({ kind: "foster", applicationId: application!.id, caregiverId: caregiver, requesterId: requester, fromDate: "2026-12-01", status: "in_care" }),
    );
    expect(err.constraint).toBe("placement_in_care_after_handover");
  });

  it("keeps reviews to 1..5 stars, one per author and placement", async () => {
    const [row] = await db.select({ id: s.placements.id, caregiverId: s.placements.caregiverId, requesterId: s.placements.requesterId }).from(s.placements).limit(1);
    let err = await violation(db.insert(s.placementReviews).values({ placementId: row!.id, authorId: row!.requesterId, subjectUserId: row!.caregiverId, rating: 6 }));
    expect(err.constraint).toBe("placement_review_rating_range");
    await db.insert(s.placementReviews).values({ placementId: row!.id, authorId: row!.requesterId, subjectUserId: row!.caregiverId, rating: 5 });
    err = await violation(db.insert(s.placementReviews).values({ placementId: row!.id, authorId: row!.requesterId, subjectUserId: row!.caregiverId, rating: 4 }));
    expect(err.constraint).toBe("placement_reviews_author_key");
  });

  it("makes mission history and audit logs append-only", async () => {
    const actor = await newUser("history_actor");
    const [mission] = await db.insert(s.missions).values({ type: "other", createdBy: actor }).returning({ id: s.missions.id });
    await db.insert(s.missionUpdates).values({ missionId: mission!.id, actorId: actor, event: "created" });
    const err = await violation(db.update(s.missionUpdates).set({ event: "tampered" }).where(eq(s.missionUpdates.missionId, mission!.id)));
    expect(err.message).toContain("append-only");
    await db.insert(s.auditLogs).values({ actorId: actor, action: "mission.created", resourceKind: "mission", resourceId: mission!.id });
    expect((await violation(db.delete(s.auditLogs).where(eq(s.auditLogs.resourceId, mission!.id)))).message).toContain("append-only");
  });

  it("dedupes occurrences, notifications and chat messages", async () => {
    const owner = await newUser("dedupe_owner");
    const [schedule] = await db
      .insert(s.schedules)
      .values({ targetKind: "colony", targetId: owner, ownerId: owner, title: "غذای نمونه", recurrence: "FREQ=DAILY", localTime: "08:00", startsOn: new Date() })
      .returning({ id: s.schedules.id });
    const at = new Date("2026-12-01T04:30:00Z");
    await db.insert(s.occurrences).values({ scheduleId: schedule!.id, scheduledAt: at });
    expect((await violation(db.insert(s.occurrences).values({ scheduleId: schedule!.id, scheduledAt: at }))).constraint).toBe("occurrences_schedule_time_key");

    await db.insert(s.notifications).values({ recipientId: owner, eventType: "x", dedupeKey: "event-1" });
    expect((await violation(db.insert(s.notifications).values({ recipientId: owner, eventType: "x", dedupeKey: "event-1" }))).constraint).toBe("notifications_dedupe_key");

    const [conversation] = await db.insert(s.conversations).values({ kind: "private" }).returning({ id: s.conversations.id });
    await db.insert(s.messages).values({ conversationId: conversation!.id, authorId: owner, clientMessageId: "c-1", body: "سلام" });
    expect((await violation(db.insert(s.messages).values({ conversationId: conversation!.id, authorId: owner, clientMessageId: "c-1", body: "سلام" }))).constraint).toBe("messages_client_id_key");
  });

  it("keeps money positive and expense reviewers independent", async () => {
    const payer = await newUser("money_payer");
    let err = await violation(db.insert(s.fundraisers).values({ targetKind: "cat", targetId: payer, ownerId: payer, recipientDescription: "نمونه", title: "نمونه", goalMinor: 0, excessPolicy: "carry_over" }));
    expect(err.constraint).toBe("fundraiser_goal_positive");
    err = await violation(db.insert(s.expenses).values({ targetKind: "cat", targetId: payer, payerId: payer, amountMinor: 1000, category: "food", incurredAt: new Date(), reviewedBy: payer }));
    expect(err.constraint).toBe("expense_independent_reviewer");
  });
});

describe("public map (Q02)", () => {
  const handleMap = createMapHandler(() => db);
  function map(bbox: string, zoom = 15, needs?: string) {
    const query = new URLSearchParams({ bbox, zoom: String(zoom) });
    if (needs) query.set("needs", needs);
    return handleMap(new Request("http://localhost/api/v1/map?" + query));
  }

  it("filters by public cell center and never exposes observation coordinates, owner details or exact time", async () => {
    const author = await newUser("sample_map_author");
    await db.insert(s.userPrivate).values({ userId: author, firstName: "private-fixture-name" });
    const observedAt = new Date("2026-11-16T12:34:56Z");
    const [visible] = await db.insert(s.cats).values([
      { createdBy: author, currentName: "گربهٔ نمونهٔ نقشه", publicCellId: "g0.01:-401:100", needs: ["medical"], lastSeenAt: observedAt },
      { createdBy: author, currentName: "owned-map-fixture", publicCellId: "g0.01:-401:100", custody: "owned", ownerUserId: author, lastSeenAt: observedAt },
      { createdBy: author, currentName: "inactive-map-fixture", publicCellId: "g0.01:-401:100", lifecycle: "deceased", lastSeenAt: observedAt },
      { createdBy: author, currentName: "unlocated-map-fixture", lastSeenAt: observedAt },
    ]).returning({ id: s.cats.id });
    await db.insert(s.sightings).values({
      catId: visible!.id, observerId: author, observedAt, precision: "exact",
      location: { x: -4.00123, y: 1.00876 }, publicCellId: "g0.01:-401:100", note: "private-observation-note",
    });

    const containingPrivatePoint = await map("-4.002,1.008,-4.001,1.009");
    expect((await containingPrivatePoint.json()).data).toEqual([]);
    const publicResponse = await map("-4.006,1.004,-4.004,1.006", 15, "medical");
    expect(publicResponse.status).toBe(200);
    expect(publicResponse.headers.get("cache-control")).toBe("no-store");
    const body = await publicResponse.json();
    expect(body.data).toEqual([{
      kind: "cat", id: visible!.id, name: "گربهٔ نمونهٔ نقشه", center: [-4.005, 1.005],
      needs: ["medical"], lastSeenAt: "2026-11-16T00:00:00Z", thumbnailUrl: null,
    }]);
    expect(PublicMapItem.array().safeParse(body.data).success).toBe(true);
    const filtered = await map("-4.006,1.004,-4.004,1.006", 15, "adoption");
    expect((await filtered.json()).data).toEqual([]);
  });

  it("clusters lower zoom and shared cells, retaining deliberately coarse centers", async () => {
    const author = await newUser("sample_map_cluster");
    const lastSeenAt = new Date("2026-11-16T12:00:00Z");
    await db.insert(s.cats).values([
      { createdBy: author, publicCellId: "g0.01:200:300", lastSeenAt },
      { createdBy: author, publicCellId: "g0.01:201:301", lastSeenAt },
      { createdBy: author, publicCellId: "g0.01:201:301", lastSeenAt },
      { createdBy: author, publicCellId: "g0.1:20:30", lastSeenAt },
      { createdBy: author, publicCellId: "unknown-legacy-cell", lastSeenAt },
    ]);
    const low = await map("2,3,2.1,3.1", 9);
    expect((await low.json()).data).toEqual([{
      kind: "cluster", cellId: "g0.1:20:30", center: [2.05, 3.05], count: 4,
    }]);
    const middle = await map("2,3,2.1,3.1", 12);
    expect((await middle.json()).data).toEqual([
      { kind: "cluster", cellId: "g0.05:40:60", center: [2.025, 3.025], count: 3 },
      { kind: "cluster", cellId: "g0.1:20:30", center: [2.05, 3.05], count: 1 },
    ]);
    const high = await map("2.012,3.012,2.02,3.02", 15);
    expect((await high.json()).data).toEqual([{
      kind: "cluster", cellId: "g0.01:201:301", center: [2.015, 3.015], count: 2,
    }]);
    const coarse = await map("2.04,3.04,2.06,3.06", 18);
    expect((await coarse.json()).data).toEqual([expect.objectContaining({ kind: "cat", center: [2.05, 3.05] })]);
    expect((await map("2,3,5,6")).status).toBe(422);
    expect((await map(",0,1,1")).status).toBe(422);
    expect((await map("2,3,2.1,3.1", 21)).status).toBe(422);
  });
});

describe("public cat care summaries", () => {
  it("reports a caretaker only while a verified membership and active caretaker apply", async () => {
    const caretaker = await newUser("sample_list_caretaker");
    const [colony] = await db.insert(s.colonies).values({ name: "Sample colony", createdBy: caretaker }).returning({ id: s.colonies.id });
    const [cat] = await db.insert(s.cats).values({ createdBy: caretaker, publicCellId: "g0.01:120:120",
      lastSeenAt: new Date("2099-11-01T12:00:00Z"), currentName: "Sample cat with caretaker" }).returning({ id: s.cats.id });
    await db.insert(s.colonyCaretakers).values({ colonyId: colony!.id, userId: caretaker });
    const [membership] = await db.insert(s.colonyMemberships).values({
      colonyId: colony!.id, catId: cat!.id, createdBy: caretaker, status: "verified", validFrom: new Date("2020-01-01T00:00:00Z"),
    }).returning({ id: s.colonyMemberships.id });
    const handlers = createCatHandlers({ db: () => db, now: () => new Date(), secret: () => "sample-care-cursor",
      session: async () => ({ userId: caretaker, sessionId: caretaker, status: "active" }) });
    const list = async () => (await (await handlers.list(new Request("http://localhost/api/v1/cats?limit=100"))).json()).data
      .find((item: { id: string }) => item.id === cat!.id);
    expect(await list()).toMatchObject({ careStatus: "has_caretaker" });
    await db.update(s.users).set({ status: "suspended" }).where(eq(s.users.id, caretaker));
    expect(await list()).toMatchObject({ careStatus: "unknown" });
    await db.update(s.users).set({ status: "active" }).where(eq(s.users.id, caretaker));
    await db.update(s.colonyMemberships).set({ validTo: new Date("2020-02-01T00:00:00Z") })
      .where(eq(s.colonyMemberships.id, membership!.id));
    expect(await list()).toMatchObject({ careStatus: "unknown" });
  });
});

describe("cat and colony lifecycle", () => {
  const now = new Date("2026-11-19T12:00:00Z");
  const handle = createCatHandlers({
    db: () => db,
    now: () => now,
    secret: () => "test-only-cursor-secret",
    session: (request) => {
      const id = request.headers.get("x-test-actor");
      if (!id) throw new ApiError("UNAUTHENTICATED");
      return Promise.resolve({ sessionId: id, userId: id, status: "active" });
    },
  });
  const request = (method = "GET", body?: object, actor?: string) => new Request("http://localhost/api/v1/test", {
    method,
    ...(actor && { headers: { "x-test-actor": actor } }),
    ...(body && { body: JSON.stringify(body) }),
  });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const observation = (observedAt: string, lng: number) => ({ observedAt, location: { lng, lat: 9.0042 }, precision: "exact" });

  it("creates an unknown cat with multiple ready images, preserves observations and enforces write permissions", async () => {
    const creator = await newUser("sample_cat_creator");
    const visitor = await newUser("sample_cat_visitor");
    const files = await db.insert(s.media).values(["one", "two"].map((name) => ({
      ownerId: creator, storageKey: "test/cat/" + name, mime: "image/jpeg", sizeBytes: 45, status: "ready" as const,
    }))).returning({ id: s.media.id });
    const first = observation("2026-11-17T11:23:45Z", 8.0031);
    expect((await handle.create(request("POST", { observation: first }))).status).toBe(401);
    expect((await handle.create(request("POST", { observation: first, mediaIds: [files[0]!.id] }, visitor))).status).toBe(422);
    const created = await handle.create(request("POST", { observation: first, mediaIds: files.map(({ id }) => id) }, creator));
    expect(created.status).toBe(201);
    const { data } = await created.json();
    expect(data).toMatchObject({ sex: "unknown", ageEstimate: "unknown", version: 0, thumbnailUrl: null, lastSeenAt: "2026-11-17T00:00:00Z" });
    expect(JSON.stringify(data)).not.toContain("8.0031");
    const catId = data.id as string;
    expect(await db.select().from(s.catMedia).where(eq(s.catMedia.catId, catId))).toHaveLength(2);
    expect((await handle.update(request("PATCH", { version: 0, name: "نام نمونه" }, visitor), params(catId))).status).toBe(403);
    expect((await handle.update(request("PATCH", { version: 0, name: "نام نمونه" }, creator), params(catId))).status).toBe(200);
    expect((await handle.update(request("PATCH", { version: 0, name: "نام قدیمی" }, creator), params(catId))).status).toBe(409);

    const newObservation = observation("2026-11-18T12:34:56Z", 8.0274);
    const oldObservation = observation("2026-11-16T12:00:00Z", 8.04);
    const sightings = await Promise.all([newObservation, oldObservation].map((item) => handle.observe(request("POST", item, visitor), params(catId))));
    expect(sightings.map(({ status }) => status)).toEqual([201, 201]);
    const { data: latest } = await (await handle.get(request(), params(catId))).json();
    expect(latest).toMatchObject({ name: "نام نمونه", lastSeenAt: "2026-11-18T00:00:00Z", publicArea: { cellId: "g0.01:802:900" } });
    expect(await db.select().from(s.sightings).where(eq(s.sightings.catId, catId))).toHaveLength(3);

    const list = await handle.list(new Request("http://localhost/api/v1/cats?limit=1"));
    const { meta } = await list.json();
    if (meta.nextCursor) {
      expect(decodeCursor(meta.nextCursor, "test-only-cursor-secret").sortKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect((await handle.list(new Request("http://localhost/api/v1/cats?limit=1&cursor=" + meta.nextCursor))).status).toBe(200);
    }
    expect((await handle.archive(request("DELETE", { version: latest.version }, creator), params(catId))).status).toBe(204);
    expect((await handle.get(request(), params(catId))).status).toBe(404);
    expect((await handle.observe(request("POST", newObservation, visitor), params(catId))).status).toBe(404);
    const map = await createMapHandler(() => db)(new Request("http://localhost/api/v1/map?bbox=8,9,8.1,9.1&zoom=15"));
    expect((await map.json()).data).toEqual([]);
  });

  it("tracks past membership and logs removed caretakers without exposing either publicly", async () => {
    const owner = await newUser("sample_colony_owner");
    const caretaker = await newUser("sample_colony_caretaker");
    const colony = await handle.createColony(request("POST", { name: "کلونی نمونه", location: { lng: 8.0031, lat: 9.0042 } }, owner));
    expect(colony.status).toBe(201);
    const { data: created } = await colony.json();
    const colonyId = created.id as string;
    const [cat] = await db.insert(s.cats).values({ createdBy: owner, publicCellId: "g0.01:800:900", lastSeenAt: now }).returning({ id: s.cats.id });
    const assign = (action: "assign" | "remove", version: number, actor = owner) =>
      handle.changeCaretaker(request("POST", { userId: caretaker, action, version }, actor), params(colonyId));
    const membership = (action: "join" | "leave", at: string, version: number) =>
      handle.changeMembership(request("POST", { catId: cat!.id, action, at, version }, owner), params(colonyId));

    expect((await assign("assign", 0, caretaker)).status).toBe(403);
    expect((await assign("assign", 0)).status).toBe(200);
    expect((await membership("join", "2026-11-16T00:00:00Z", 1)).status).toBe(200);
    expect((await membership("join", "2026-11-17T00:00:00Z", 2)).status).toBe(409);
    expect((await membership("leave", "2026-11-18T00:00:00Z", 2)).status).toBe(200);
    expect((await membership("join", "2026-11-18T00:00:00Z", 3)).status).toBe(200);
    expect((await assign("remove", 4)).status).toBe(200);
    expect((await handle.updateColony(request("PATCH", { name: "نام تازه", version: 5 }, caretaker), params(colonyId))).status).toBe(403);
    const history = await db.select().from(s.colonyMemberships).where(eq(s.colonyMemberships.colonyId, colonyId));
    expect(history).toHaveLength(2);
    expect(history.some((row) => row.validTo?.toISOString() === "2026-11-18T00:00:00.000Z")).toBe(true);
    const audit = await db.select().from(s.auditLogs).where(eq(s.auditLogs.resourceId, colonyId));
    expect(audit).toHaveLength(3);
    expect(audit).toEqual(expect.arrayContaining([expect.objectContaining({ action: "colony.caretaker.remove", changes: { userId: caretaker, since: now.toISOString() } })]));
    const detail = await handle.getColony(request(), params(colonyId));
    expect(await detail.json()).toMatchObject({ data: { name: "کلونی نمونه", version: 5 } });
    expect(Object.keys(created).sort()).toEqual(["id", "name", "publicArea", "version"]);
    expect((await handle.archiveColony(request("DELETE", { version: 5 }, owner), params(colonyId))).status).toBe(204);
    expect((await handle.getColony(request(), params(colonyId))).status).toBe(404);
  });
});

describe("private image uploads (Q24)", () => {
  it("rejects false MIME, excess bytes and foreign accounts, and publishes sanitized bytes only", async () => {
    const owner = await newUser("sample_upload_owner");
    const stranger = await newUser("sample_upload_stranger");
    let now = new Date("2026-11-20T00:00:00Z");
    const storage = getMediaStorage();
    const handle = createUploadHandlers({
      db: () => db, storage: () => storage, secret: () => "upload-test-only", now: () => now,
      rateLimit: async () => {},
      session: async (request) => {
        const id = request.headers.get("x-test-actor");
        if (!id) throw new ApiError("UNAUTHENTICATED");
        return { userId: id, sessionId: id, status: "active" };
      },
    });
    const request = (method: string, path: string, actor: string, body?: BodyInit, type = "application/json") =>
      new Request("http://localhost" + path, { method, headers: { "x-test-actor": actor, "content-type": type }, body });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const begin = (size: number) => handle.intent(request("POST", "/intents", owner, JSON.stringify({ kind: "image", type: "image/jpeg", size })));
    expect((await begin(8 * 1024 * 1024 + 1)).status).toBe(422);

    const original = await sharp({ create: { width: 24, height: 16, channels: 3, background: "orange" } })
      .withExif({ IFD0: { Artist: "sample-private-metadata" } }).jpeg().toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const { data: valid } = await (await begin(original.length)).json();
    const { data: invalid } = await (await begin(4)).json();
    const beginVideo = (size: number) => handle.intent(request("POST", "/intents", owner,
      JSON.stringify({ kind: "video", type: "video/mp4", size })));
    expect((await beginVideo(24 * 1024 * 1024 + 1)).status).toBe(422);
    const { data: video } = await (await beginVideo(4)).json();
    try {
      expect((await handle.upload(request("PUT", valid.uploadUrl, stranger, new Uint8Array(original), "image/jpeg"), params(valid.id))).status).toBe(404);
      expect((await handle.complete(request("POST", "/complete", stranger), params(valid.id))).status).toBe(404);
      expect((await handle.upload(request("PUT", valid.uploadUrl, owner, new Uint8Array(original.length + 1), "image/jpeg"), params(valid.id))).status).toBe(422);
      expect((await handle.signRead(request("GET", "/access", owner), params(valid.id))).status).toBe(404);
      expect((await handle.upload(request("PUT", invalid.uploadUrl, owner, "fake", "image/jpeg"), params(invalid.id))).status).toBe(204);
      expect((await handle.complete(request("POST", "/complete", owner), params(invalid.id))).status).toBe(422);
      const [rejected] = await db.select({ status: s.media.status }).from(s.media).where(eq(s.media.id, invalid.id));
      expect(rejected?.status).toBe("rejected");
      expect(await storage.read("quarantine/images/" + invalid.id, 4)).toBeNull();
      expect((await handle.complete(request("POST", "/complete", owner), params(video.id))).status).toBe(409);
      expect((await handle.upload(request("PUT", video.uploadUrl, stranger, "test", "video/mp4"), params(video.id))).status).toBe(404);
      expect((await handle.upload(request("PUT", video.uploadUrl, owner, "test", "image/jpeg"), params(video.id))).status).toBe(422);
      expect((await handle.upload(request("PUT", video.uploadUrl, owner, "test", "video/mp4"), params(video.id))).status).toBe(204);
      const completedVideo = await Promise.all([1, 2].map(() => handle.complete(request("POST", "/complete", owner), params(video.id))));
      expect(completedVideo.map(({ status }) => status)).toEqual([200, 200]);
      expect((await completedVideo[0]!.json()).data).toMatchObject({ status: "processing", mime: "video/mp4" });
      expect((await handle.status(request("GET", "/status", stranger), params(video.id))).status).toBe(404);
      expect((await (await handle.status(request("GET", "/status", owner), params(video.id))).json()).data.status).toBe("processing");
      expect((await handle.signRead(request("GET", "/access", owner), params(video.id))).status).toBe(404);
      expect(await storage.read("quarantine/videos/" + video.id, 4)).toHaveLength(4);
      expect(await processNextVideo(db, storage, async () => null)).toBe(true);
      expect(await storage.read("quarantine/videos/" + video.id, 4)).toBeNull();
      const rejectedVideo = await handle.complete(request("POST", "/complete", owner), params(video.id));
      expect((await rejectedVideo.json()).data.status).toBe("rejected");

      expect((await handle.upload(request("PUT", valid.uploadUrl, owner, new Uint8Array(original), "image/jpeg"), params(valid.id))).status).toBe(204);
      const complete = () => handle.complete(request("POST", "/complete", owner), params(valid.id));
      const results = await Promise.all([complete(), complete()]);
      expect(results.map(({ status }) => status)).toEqual([200, 200]);
      expect((await results[0]!.json()).data).toMatchObject({ id: valid.id, mime: "image/jpeg", status: "ready" });
      expect(await storage.read("quarantine/images/" + valid.id, original.length)).toBeNull();
      expect((await handle.signRead(request("GET", "/access", stranger), params(valid.id))).status).toBe(404);
      const { data: access } = await (await handle.signRead(request("GET", "/access", owner), params(valid.id))).json();
      const download = await handle.read(request("GET", access.downloadUrl, owner), params(valid.id));
      expect(download.status).toBe(200);
      expect(download.headers.get("cache-control")).toBe("private, no-store");
      const sanitized = Buffer.from(await download.arrayBuffer());
      expect((await sharp(sanitized).metadata()).exif).toBeUndefined();
      expect(sanitized.includes("sample-private-metadata")).toBe(false);
      now = new Date(now.getTime() + 5 * 60_000);
      expect((await handle.read(request("GET", access.downloadUrl, owner), params(valid.id))).status).toBe(403);
    } finally {
      await Promise.all([
        storage.remove("ready/images/" + valid.id + ".jpg"),
        storage.remove("quarantine/images/" + valid.id),
        storage.remove("quarantine/images/" + invalid.id),
        storage.remove("quarantine/videos/" + video.id),
      ]);
    }
  });

  it("retries a failed video job and claims it only once across workers", async () => {
    const ownerId = await newUser("sample_video_worker");
    const storage = getMediaStorage();
    const id = crypto.randomUUID();
    const input = "quarantine/videos/" + id;
    const videoKey = "ready/videos/" + id + ".mp4";
    const thumbnailKey = "ready/video-thumbnails/" + id + ".jpg";
    const bytes = Buffer.from("test");
    try {
      await storage.write(input, bytes, "video/mp4");
      await db.insert(s.media).values({ id, ownerId, storageKey: input, mime: "video/mp4", sizeBytes: bytes.length, status: "processing" });
      await expect(processNextVideo(db, storage, async () => { throw new Error("temporary failure"); })).rejects.toThrow("temporary failure");
      let conversions = 0;
      const prepare = async (source: Uint8Array) => {
        expect(Buffer.from(source)).toEqual(bytes);
        conversions++;
        return { video: bytes, thumbnail: bytes };
      };
      const outcomes = await Promise.all([processNextVideo(db, storage, prepare), processNextVideo(db, storage, prepare)]);
      expect(outcomes.sort()).toEqual([false, true]);
      expect(conversions).toBe(1);
      const assets = await db.select().from(s.media).where(eq(s.media.ownerId, ownerId));
      expect(assets).toHaveLength(2);
      expect(assets).toEqual(expect.arrayContaining([
        expect.objectContaining({ id, storageKey: videoKey, status: "ready", visibility: "private" }),
        expect.objectContaining({ derivedFrom: id, storageKey: thumbnailKey, status: "ready", visibility: "private" }),
      ]));
      expect(await storage.read(input, bytes.length)).toBeNull();
      expect(await storage.read(videoKey, bytes.length)).toEqual(new Uint8Array(bytes));
      expect(await storage.read(thumbnailKey, bytes.length)).toEqual(new Uint8Array(bytes));
    } finally {
      await Promise.all([input, videoKey, thumbnailKey].map((key) => storage.remove(key)));
    }
  });

  it("sweeps expired video objects while preserving current uploads, conversions and ready references", async () => {
    const ownerId = await newUser("sample_video_cleanup");
    const expired = crypto.randomUUID();
    const active = crypto.randomUUID();
    const rejected = crypto.randomUUID();
    const ready = crypto.randomUUID();
    const orphan = crypto.randomUUID();
    const input = (id: string) => "quarantine/videos/" + id;
    const video = (id: string) => "ready/videos/" + id + ".mp4";
    const thumb = (id: string) => "ready/video-thumbnails/" + id + ".jpg";
    const removable = [input(expired), input(rejected), input(ready), video(orphan), thumb(orphan)];
    const protectedKeys = [input(active), video(active), thumb(active), video(ready), thumb(ready), input(orphan)];
    const keys = [...removable, ...protectedKeys];
    const storage = getMediaStorage();
    const now = new Date();
    const old = new Date(now.getTime() - 48 * 60 * 60_000);
    const base = { ownerId, sizeBytes: 4, mime: "video/mp4", createdAt: old };
    const bytes = Buffer.from("test");
    try {
      await db.insert(s.media).values([
        { ...base, id: expired, storageKey: input(expired), status: "quarantine" },
        { ...base, id: rejected, storageKey: input(rejected), status: "rejected" },
        { ...base, id: active, storageKey: input(active), status: "processing" },
        { ...base, id: ready, storageKey: video(ready), status: "ready" },
        { ...base, storageKey: thumb(ready), mime: "image/jpeg", status: "ready", derivedFrom: ready },
      ]);
      for (const key of keys) await storage.write(key, bytes, key.endsWith(".jpg") ? "image/jpeg" : "video/mp4");
      const scoped = {
        async *list(prefix: string) {
          for await (const entry of storage.list(prefix)) {
            if (keys.includes(entry.key)) yield { ...entry, modifiedAt: entry.key === input(orphan) ? now : old };
          }
        },
        remove: storage.remove,
      };
      await expect(cleanOrphanVideos(db, {
        ...scoped,
        remove: async (key) => {
          if (key === input(expired)) throw new Error("storage down");
          await storage.remove(key);
        },
      }, now)).rejects.toThrow("storage down");
      const status = async (id: string) => (await db.select({ status: s.media.status }).from(s.media).where(eq(s.media.id, id)))[0]?.status;
      expect(await status(expired)).toBe("deleted");
      expect(await storage.read(input(expired), 4)).toHaveLength(4);
      await cleanOrphanVideos(db, scoped, now);
      await cleanOrphanVideos(db, scoped, now);
      expect(await status(expired)).toBe("deleted");
      expect(await status(rejected)).toBe("rejected");
      for (const key of removable) expect(await storage.read(key, 4), key).toBeNull();
      for (const key of protectedKeys) expect(await storage.read(key, 4), key).toHaveLength(4);
    } finally {
      await Promise.all(keys.map((key) => storage.remove(key)));
    }
  }, 60_000);
});


describe("care and medical records (Q15)", () => {
  it("keeps reports private, enforces credential and assignment, and preserves amendments", async () => {
    const volunteer = await newUser("sample_health_volunteer");
    const vet = await newUser("sample_health_vet");
    const now = new Date("2026-11-21T13:12:11Z");
    const handle = createCareHandlers({
      db: () => db, now: () => now,
      session: async (request) => {
        const id = request.headers.get("x-test-actor");
        if (!id) throw new ApiError("UNAUTHENTICATED");
        return { userId: id, sessionId: id, status: "active" };
      },
    });
    const request = (actor?: string, body?: object) => new Request("http://localhost/api/v1/test", {
      method: body ? "POST" : "GET",
      ...(actor && { headers: { "x-test-actor": actor } }),
      ...(body && { body: JSON.stringify(body) }),
    });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const [cat] = await db.insert(s.cats).values({ createdBy: volunteer }).returning({ id: s.cats.id });
    const catId = cat!.id;
    const payload = { category: "vaccination", occurredAt: now.toISOString(), note: "private fixture note" };
    expect((await handle.report(request(vet, { ...payload, professional: true }), params(catId))).status).toBe(403);
    const created = await handle.report(request(volunteer, payload), params(catId));
    expect(created.status).toBe(201);
    const { data: first } = await created.json();
    expect(first.source).toBe("volunteer");
    expect((await handle.privateHealth(request(), params(catId))).status).toBe(401);
    expect((await (await handle.privateHealth(request(vet), params(catId))).json()).data).toEqual([]);
    expect((await (await handle.publicHealth(request(), params(catId))).json()).data).toEqual([]);

    await db.insert(s.professionalCredentials).values({
      userId: vet, profession: "veterinarian", status: "verified", verifiedBy: volunteer,
      verifiedAt: now, expiresAt: new Date(now.getTime() + 60_000),
    });
    expect((await handle.confirm(request(vet, { publish: true }), params(first.id))).status).toBe(403);
    const [help] = await db.insert(s.helpRequests).values({ catId, reporterId: volunteer, description: "درخواست نمونه", needType: "treatment" }).returning({ id: s.helpRequests.id });
    const [mission] = await db.insert(s.missions).values({ helpRequestId: help!.id, type: "vet_visit", createdBy: volunteer, status: "full" }).returning({ id: s.missions.id });
    const [assignment] = await db.insert(s.assignments).values({ missionId: mission!.id, userId: vet }).returning({ id: s.assignments.id });
    expect((await handle.confirm(request(vet, { publish: true }), params(first.id))).status).toBe(200);
    const publicResult = await handle.publicHealth(request(), params(catId));
    expect(publicResult.headers.get("cache-control")).toBe("no-store");
    expect((await publicResult.json()).data).toEqual([{ id: first.id, category: "vaccination", day: "2026-11-21", confirmed: true }]);
    const amended = await handle.report(request(vet, { ...payload, note: "private amendment", professional: true, amendsRecordId: first.id }), params(catId));
    expect(amended.status).toBe(201);
    const { data: second } = await amended.json();
    expect((await handle.confirm(request(vet, { publish: false }), params(second.id))).status).toBe(200);
    expect((await (await handle.publicHealth(request(), params(catId))).json()).data).toEqual([]);
    expect((await (await handle.privateHealth(request(vet), params(catId))).json()).data).toHaveLength(2);
    const caregiver = await newUser("sample_instruction_caregiver");
    const instruction = { ...payload, category: "care_instruction", note: "Sample private instruction" };
    expect((await handle.report(request(volunteer, instruction), params(catId))).status).toBe(403);
    const written = await handle.report(request(vet, { ...instruction, professional: true }), params(catId));
    expect(written.status).toBe(201);
    const { data: originalInstruction } = await written.json();
    expect((await handle.confirm(request(vet, { publish: true }), params(originalInstruction.id))).status).toBe(403);
    const revision = await handle.report(request(vet, {
      ...instruction, professional: true, amendsRecordId: originalInstruction.id, note: "Revised private instruction",
    }), params(catId));
    expect(revision.status).toBe(201);
    const { data: revisedInstruction } = await revision.json();
    const [listing] = await db.insert(s.adoptionListings).values({ catId, kind: "foster", createdBy: volunteer }).returning();
    const [application] = await db.insert(s.adoptionApplications).values({ listingId: listing!.id, applicantId: caregiver }).returning();
    const [stay] = await db.insert(s.placements).values({
      kind: "foster", applicationId: application!.id, caregiverId: caregiver, requesterId: volunteer,
      fromDate: "2026-11-21", toDate: "2026-11-23",
    }).returning();
    await db.insert(s.placementCats).values({ placementId: stay!.id, catId, period: "[2026-11-21,2026-11-23)" });
    const instructions = (userId: string, on = now) => createPlacementCareHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => on,
    ).instructions(request(userId), params(stay!.id));
    expect((await instructions(caregiver)).status).toBe(404);
    await db.update(s.placements).set({ status: "in_care", caregiverHandoverAt: now, requesterHandoverAt: now }).where(eq(s.placements.id, stay!.id));
    expect((await instructions(vet)).status).toBe(404);
    const result = await instructions(caregiver);
    expect(result.headers.get("cache-control")).toBe("no-store");
    const expected = [{ id: revisedInstruction.id, catId, occurredAt: now.toISOString(), note: "Revised private instruction" }];
    expect((await result.json()).data).toEqual(expected);
    expect((await (await instructions(volunteer)).json()).data).toEqual(expected);
    expect((await (await handle.privateHealth(request(caregiver), params(catId))).json()).data).toEqual([]);
    const medication = (userId: string, on = now) => createScheduleHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => on,
    );
    const options = (userId: string) => medication(userId).medicationOptions(request(userId));
    expect((await options(caregiver)).status).toBe(403);
    expect((await (await options(vet)).json()).data).toEqual([{
      placementId: stay!.id, instructionId: revisedInstruction.id, catName: null,
      note: "Revised private instruction", fromDate: "2026-11-21", toDate: "2026-11-23",
    }]);
    const medicationBody = { instructionId: revisedInstruction.id, localTime: "17:00", startDate: "2026-11-21", recurrence: "once" };
    const plan = (userId: string, key: string, body = medicationBody) => medication(userId).medicationCreate(
      new Request("http://localhost/medication", { method: "POST", headers: { "idempotency-key": key }, body: JSON.stringify(body) }), params(stay!.id),
    );
    expect((await plan(caregiver, "sample-vet-plan")).status).toBe(404);
    expect((await plan(vet, "sample-vet-plan", { ...medicationBody, startDate: "2026-11-23" })).status).toBe(422);
    const plans = await Promise.all([plan(vet, "sample-vet-plan"), plan(vet, "sample-vet-plan")]);
    expect(plans.map(({ status }) => status)).toEqual([201, 201]);
    const [firstPlan, secondPlan] = await Promise.all(plans.map((response) => response.json()));
    expect(firstPlan.data).toEqual(secondPlan.data);
    expect((await plan(vet, "sample-vet-duplicate")).status).toBe(409);
    const doseList = (userId: string) => medication(userId).medicationList(request(userId), params(stay!.id));
    const { data: doses } = await (await doseList(caregiver)).json();
    expect(doses).toMatchObject([{ instructionId: revisedInstruction.id, scheduledAt: "2026-11-21T13:30:00.000Z", status: "scheduled", version: 0 }]);
    expect((await doseList(vet)).status).toBe(404);
    const calendar = await medication(caregiver).occurrences(new Request("http://localhost/occurrences?from=2026-11-21T00:00:00Z&to=2026-11-22T00:00:00Z"));
    expect((await calendar.json()).data).toEqual([]);
    const completeDose = (userId: string, on = now) => medication(userId, on).medicationComplete(
      request(userId, { version: 0 }), { params: Promise.resolve({ id: stay!.id, occurrenceId: doses[0].id }) },
    );
    const later = new Date("2026-11-21T13:31:00Z");
    expect((await completeDose(volunteer, later)).status).toBe(404);
    expect((await completeDose(caregiver)).status).toBe(422);
    const completed = await Promise.all([completeDose(caregiver, later), completeDose(caregiver, later)]);
    expect(completed.map(({ status }) => status)).toEqual([200, 200]);
    expect((await (await doseList(volunteer)).json()).data).toMatchObject([{ status: "done", version: 1 }]);
    const invoiceId = crypto.randomUUID();
    const invoiceKey = `ready/images/${invoiceId}.jpg`;
    await db.insert(s.media).values({ id: invoiceId, ownerId: caregiver, mime: "image/jpeg", sizeBytes: 3,
      storageKey: invoiceKey, status: "ready" });
    const finance = (userId: string) => createFundingHandlers({
      db: () => db, session: async () => ({ userId, sessionId: userId, status: "active" }),
      reviewer: (id) => id === vet || id === caregiver,
      readImage: async (key) => key === invoiceKey ? Uint8Array.of(255, 216, 255) : null, now: () => now,
    });
    const cost = { targetKind: "placement", targetId: stay!.id, catId, originalInvoiceMediaId: invoiceId,
      incurredAt: now.toISOString(), amountMinor: 1000, currency: "IRR", category: "Sample expense" };
    const createCost = (userId: string, changes: object = {}) => finance(userId).createExpense(new Request("http://localhost/expenses", {
      method: "POST", headers: { "idempotency-key": "sample-placement-expense" }, body: JSON.stringify({ ...cost, ...changes }),
    }));
    expect((await createCost(vet)).status).toBe(404);
    expect((await createCost(caregiver, { catId: crypto.randomUUID() })).status).toBe(404);
    const costs = await Promise.all([createCost(caregiver), createCost(caregiver)]);
    expect(costs.map(({ status }) => status)).toEqual([201, 201]);
    const [saved, retried] = await Promise.all(costs.map((response) => response.json()));
    expect(saved.data).toEqual(retried.data);
    const listCosts = (userId: string) => finance(userId).placementExpenses(request(), params(stay!.id));
    expect((await listCosts(vet)).status).toBe(404);
    const { data: otherCosts } = await (await listCosts(volunteer)).json();
    expect(otherCosts).toMatchObject([{ id: saved.data.id, catId, originalUrl: null, invoiceUrl: null }]);
    const expense = params(saved.data.id);
    const reviewCost = (userId: string) => finance(userId).reviewExpense(request(userId, { decision: "approve", reason: "Sample independent review" }), expense);
    expect((await reviewCost(caregiver)).status).toBe(403);
    expect((await reviewCost(vet)).status).toBe(200);
    const original = new Request("http://localhost/expenses?original=true");
    expect((await finance(volunteer).invoice(original, expense)).status).toBe(403);
    expect((await finance(vet).invoice(original, expense)).headers.get("cache-control")).toBe("private, no-store");
    expect((await finance(volunteer).invoice(request(), expense)).status).toBe(404);
    expect((await instructions(caregiver, new Date("2026-11-22T21:00:00Z"))).status).toBe(404);
    await db.update(s.placements).set({ status: "ended", endOutcome: "returned", endedAt: now }).where(eq(s.placements.id, stay!.id));
    expect((await instructions(caregiver)).status).toBe(404);
    expect((await doseList(caregiver)).status).toBe(404);
    expect((await (await options(vet)).json()).data).toEqual([]);
    await db.update(s.assignments).set({ status: "removed", endedAt: now }).where(eq(s.assignments.id, assignment!.id));
    expect((await handle.report(request(vet, { ...payload, professional: true }), params(catId))).status).toBe(403);
    expect((await (await handle.privateHealth(request(vet), params(catId))).json()).data).toHaveLength(3);
    expect((await handle.care(request(volunteer, { category: "feeding", occurredAt: now.toISOString(), note: "private feeding note" }), params(catId))).status).toBe(201);
    expect((await (await handle.listCare(request(vet), params(catId))).json()).data).toEqual([]);
  });
});


describe("duplicate cat requests", () => {
  it("uses only public neighboring cells and deduplicates concurrent requests", async () => {
    const actor = await newUser("sample_duplicate_reporter");
    const handle = createDuplicateHandlers(() => db, async () => ({ userId: actor, sessionId: actor, status: "active" }));
    const [source, nearby, distant, owned] = await db.insert(s.cats).values([
      { createdBy: actor, publicCellId: "g0.01:101:102", currentName: "نمونهٔ اصلی" },
      { createdBy: actor, publicCellId: "g0.01:102:101", currentName: "نمونهٔ نزدیک" },
      { createdBy: actor, publicCellId: "g0.01:150:160", currentName: "نمونهٔ دور" },
      { createdBy: actor, publicCellId: "g0.01:101:101", custody: "owned", ownerUserId: actor },
    ]).returning({ id: s.cats.id });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const path = "http://localhost/api/v1/test";
    const response = await handle.similar(new Request(path), params(source!.id));
    expect((await response.json()).data).toEqual([{ id: nearby!.id, name: "نمونهٔ نزدیک", areaLabel: null }]);
    const post = (id: string, candidateId: string) => handle.request(new Request(path, { method: "POST",
      body: JSON.stringify({ candidateId, reason: "نشانهٔ ظاهری مشابه در دادهٔ نمونه" }),
    }), params(id));
    expect((await post(source!.id, owned!.id)).status).toBe(404);
    expect((await post(distant!.id, distant!.id)).status).toBe(422);
    const results = await Promise.all([post(source!.id, nearby!.id), post(nearby!.id, source!.id)]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    const saved = await db.select().from(s.moderationReports).where(eq(s.moderationReports.reporterId, actor));
    expect(saved).toHaveLength(1);
    const audit = await db.select().from(s.auditLogs).where(eq(s.auditLogs.resourceId, saved[0]!.id));
    expect(audit).toEqual([expect.objectContaining({ action: "cat.merge_requested" })]);
    expect((await db.select().from(s.cats).where(eq(s.cats.id, source!.id)))[0]!.lifecycle).toBe("active");
  });
});


describe("T51 private messages", () => {
  it("signals private messages and closes both subscriptions after a block", async () => {
    const first = await newUser("sample_realtime_first");
    const second = await newUser("sample_realtime_second");
    const other = await newUser("sample_realtime_other");
    const chat = createPrivateMessageHandlers(() => db, async (request) => {
      const userId = request.headers.get("cookie");
      if (!userId) throw new Error("Missing test session");
      return { userId, sessionId: userId, status: "active" };
    }, () => "sample-private-cursor-secret");
    const origin = "http://localhost";
    const write = (userId: string, body: object, method = "POST") => new Request(origin, {
      method, headers: { cookie: userId }, body: JSON.stringify(body),
    });
    const { data: { id } } = await (await chat.start(write(first, { recipientId: second }))).json();
    const route = { params: Promise.resolve({ id }) };
    const realtime = createGroupRealtimeServer(origin, async () => { throw new Error("No group access"); }, chat.authorizeRealtime);
    const listener = createDb(TEST_URL, { max: 1 }).sql;
    const sockets: WebSocket[] = [];
    try {
      await listener.listen(conversationRealtimeChannel, (id) => realtime.notify(id, "conversations"));
      realtime.server.listen(0, "127.0.0.1");
      await once(realtime.server, "listening");
      const port = (realtime.server.address() as AddressInfo).port;
      const connect = (userId: string) => {
        const socket = new WebSocket(`ws://127.0.0.1:${port}/realtime/conversations/${id}`, {
          origin, headers: { cookie: userId },
        });
        sockets.push(socket);
        return socket;
      };
      expect((await once(connect(other), "error"))[0]).toMatchObject({ message: "Unexpected server response: 403" });
      const participants = [connect(first), connect(second)];
      const messages = () => Promise.all(participants.map(async (socket) => String((await once(socket, "message"))[0])));
      expect(await messages()).toEqual(["sync", "sync"]);
      const sent = messages();
      expect((await chat.send(write(first, { clientMessageId: crypto.randomUUID(), body: "Private live sample" }), route)).status).toBe(201);
      expect(await sent).toEqual(["sync", "sync"]);
      const closed = Promise.all(participants.map(async (socket) => (await once(socket, "close"))[0]));
      expect((await chat.block(write(second, { blocked: true }, "PUT"), route)).status).toBe(200);
      expect(await closed).toEqual([1008, 1008]);
      expect((await once(connect(first), "error"))[0]).toMatchObject({ message: "Unexpected server response: 403" });
    } finally {
      for (const socket of sockets) socket.terminate();
      await Promise.all([listener.end(), realtime.close()]);
    }
  });

  it("deduplicates reciprocal starts and sends, and hides history after revocation", async () => {
    const first = await newUser("sample_direct_first");
    const second = await newUser("sample_direct_second");
    const other = await newUser("sample_direct_other");
    const objects = new Map<string, Uint8Array>();
    const chat = (userId: string) => createPrivateMessageHandlers(() => db,
      async () => ({ userId, sessionId: userId, status: "active" }), () => "sample-private-cursor-secret", () => ({
        read: async (key) => objects.get(key) ?? null,
        write: async (key, bytes) => { objects.set(key, bytes); },
      }), async () => {});
    const url = "http://localhost/api/v1/conversations";
    const post = (body: object) => new Request(url, { method: "POST", body: JSON.stringify(body) });
    const starts = await Promise.all([chat(first).start(post({ recipientId: second })), chat(second).start(post({ recipientId: first }))]);
    expect(starts.map(({ status }) => status).sort()).toEqual([200, 201]);
    const [left, right] = await Promise.all(starts.map((response) => response.json()));
    expect(left.data).toEqual(right.data);
    const id = left.data.id as string;
    const context = { params: Promise.resolve({ id }) };
    const body = { clientMessageId: crypto.randomUUID(), body: "Private sample message" };
    expect((await chat(other).send(post(body), context)).status).toBe(404);
    expect((await chat(other).list(new Request(url), context)).status).toBe(404);
    const sends = await Promise.all([chat(first).send(post(body), context), chat(first).send(post(body), context)]);
    expect(sends.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect((await chat(second).send(post(body), context)).status).toBe(409);
    const page = await (await chat(second).list(new Request(url), context)).json();
    expect(page.data).toMatchObject([{ authorId: first, body: body.body }]);
    expect(page.meta.nextCursor).toBeTruthy();
    const next = await (await chat(second).list(new Request(url + "?cursor=" + encodeURIComponent(page.meta.nextCursor)), context)).json();
    expect(next.data).toEqual([]);
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "orange" } }).png().toBuffer();
    const imageUrl = url + "?clientMessageId=" + crypto.randomUUID() + "&size=" + png.length;
    const upload = () => chat(first).sendImage(new Request(imageUrl, {
      method: "POST", headers: { "Content-Type": "image/png" }, body: new Uint8Array(png),
    }), context);
    const imageResponse = await upload();
    expect(imageResponse.status).toBe(201);
    const { data: image } = await imageResponse.json();
    const retry = await upload();
    expect(retry.status).toBe(200);
    expect((await retry.json()).data).toEqual(image);
    expect(objects.size).toBe(1);
    expect(image).toMatchObject({ body: "", hasImage: true });
    expect(image).not.toHaveProperty("privateImageKey");
    const download = (userId: string) => chat(userId).image(new Request(url),
      { params: Promise.resolve({ id, messageId: image.id }) });
    expect((await download(other)).status).toBe(404);
    const jpeg = await download(second);
    expect(jpeg.status).toBe(200);
    expect(jpeg.headers.get("cache-control")).toBe("private, no-store");
    expect((await sharp(Buffer.from(await jpeg.arrayBuffer())).metadata()).format).toBe("jpeg");
    const referenced = [...objects.keys()][0]!;
    const unattached = (conversation: string) => `private/conversations/${conversation}/${crypto.randomUUID()}-${"a".repeat(64)}.jpg`;
    const expired = unattached(id);
    const missingConversation = unattached(crypto.randomUUID());
    const fresh = unattached(id);
    const malformed = `private/conversations/${id}/unknown.jpg`;
    const now = new Date();
    const old = new Date(now.getTime() - 25 * 60 * 60_000);
    for (const key of [expired, missingConversation, fresh, malformed]) objects.set(key, png);
    const cleanupStorage = {
      async *list() {
        for (const key of objects.keys()) yield { key, modifiedAt: key === fresh ? now : old };
      },
      remove: async (key: string) => { objects.delete(key); },
    };
    await cleanOrphanPrivateImages(db, cleanupStorage, now);
    await cleanOrphanPrivateImages(db, cleanupStorage, now);
    expect([...objects.keys()]).toEqual([referenced, fresh, malformed]);
    const block = (userId: string, blocked: boolean) => chat(userId).block(
      new Request(url, { method: "PUT", body: JSON.stringify({ blocked }) }), context,
    );
    const report = (userId: string) => chat(userId).report(post({
      messageId: page.data[0].id, category: "abuse", description: "Sample report",
    }), context);
    expect((await block(other, true)).status).toBe(404);
    expect((await report(other)).status).toBe(404);
    expect((await report(first)).status).toBe(404);
    expect((await block(second, true)).status).toBe(200);
    expect((await block(second, true)).status).toBe(200);
    expect((await download(second)).status).toBe(404);
    expect((await download(first)).status).toBe(404);
    const inbox = (userId: string) => chat(userId).inbox(new Request(url)).then((res) => res.json());
    expect((await inbox(first)).data).toEqual([expect.objectContaining({ id, blocked: false })]);
    expect((await inbox(second)).data).toEqual([expect.objectContaining({ id, blocked: true })]);
    expect((await inbox(other)).data).toEqual([]);
    for (const [sender, recipient] of [[first, second], [second, first]] as const) {
      expect((await chat(sender).list(new Request(url), context)).status).toBe(404);
      expect((await chat(sender).send(post(body), context)).status).toBe(404);
      expect((await chat(sender).start(post({ recipientId: recipient }))).status).toBe(404);
    }
    const reports = await Promise.all([report(second), report(second)]);
    expect(reports.map(({ status }) => status).sort()).toEqual([200, 201]);
    const receipts = await Promise.all(reports.map((response) => response.json()));
    expect(receipts[0].data).toEqual(receipts[1].data);
    expect((await block(first, false)).status).toBe(200);
    expect((await chat(first).list(new Request(url), context)).status).toBe(404);
    expect((await block(second, false)).status).toBe(200);
    expect((await chat(first).list(new Request(url), context)).status).toBe(200);
    // A member of a different room cannot use its valid route to retrieve this message.
    const otherRoom = await chat(second).start(post({ recipientId: other }));
    expect(otherRoom.status).toBe(201);
    const { data: { id: otherId } } = await otherRoom.json();
    const wrongRoom = { params: Promise.resolve({ id: otherId, messageId: image.id }) };
    expect((await chat(second).image(new Request(url), wrongRoom)).status).toBe(404);
    await db.update(s.messages).set({ moderation: "hidden" }).where(eq(s.messages.id, image.id));
    expect((await download(second)).status).toBe(404);
    const visible = await (await chat(second).list(new Request(url), context)).json();
    expect(visible.data.map((row: { id: string }) => row.id)).not.toContain(image.id);
    await db.update(s.conversationParticipants).set({ leftAt: new Date() }).where(and(
      eq(s.conversationParticipants.conversationId, id), eq(s.conversationParticipants.userId, second),
    ));
    expect((await chat(first).list(new Request(url), context)).status).toBe(404);
    expect((await chat(second).send(post(body), context)).status).toBe(404);
    expect((await chat(first).start(post({ recipientId: second }))).status).toBe(404);
  });
});

describe("Q10 and Q11 group messages", () => {
  it("replays messages in order and closes the socket when membership is revoked", async () => {
    const admin = await newUser("sample_chat_admin");
    const member = await newUser("sample_chat_member");
    const session = (userId: string) => async () => ({ userId, sessionId: userId, status: "active" as const });
    const create = (id: string) => createGroupHandlers(() => db, session(id), () => new Date());
    const url = "http://localhost/api/v1/groups";
    const post = (body: unknown, method = "POST") => new Request(url, { method, body: JSON.stringify(body) });
    const { data: group } = await (await create(admin).create(post({ name: "Fictional QA group", scope: "public", visibility: "open" }))).json();
    const route = { params: Promise.resolve({ id: group.id }) };
    const { data: membership } = await (await create(member).join(new Request(url, { method: "POST" }), route)).json();
    const chat = createGroupMessageHandlers(() => db, session(member), () => "fictional-test-cursor-secret");

    const origin = "http://localhost";
    const realtime = createGroupRealtimeServer(origin, (request, groupId) => requireGroupRole(
      db, request.headers.get("cookie") ?? "", groupId, ["member", "moderator", "admin"],
    ));
    const listener = createDb(TEST_URL, { max: 1 }).sql;
    let socket: WebSocket | undefined;
    try {
      await listener.listen(groupRealtimeChannel, realtime.notify);
      realtime.server.listen(0, "127.0.0.1");
      await once(realtime.server, "listening");
      const port = (realtime.server.address() as AddressInfo).port;
      const address = "ws://127.0.0.1:" + port + "/realtime/groups/" + group.id;
      const unauthorized = new WebSocket(address, { origin: "http://other.invalid", headers: { cookie: member } });
      const [upgradeError] = await once(unauthorized, "error");
      expect(upgradeError).toMatchObject({ message: "Unexpected server response: 403" });

      socket = new WebSocket(address, { origin, headers: { cookie: member } });
      expect(String((await once(socket, "message"))[0])).toBe("sync");
      const event = once(socket, "message");
      const key = crypto.randomUUID();
      const send = (body: string, clientMessageId = key) => chat.send(post({ body, clientMessageId }), route);
      const responses = await Promise.all([send("first"), send("first")]);
      expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
      expect(String((await event)[0])).toBe("sync");
      expect((await send("changed")).status).toBe(409);
      const initial = await (await chat.list(new Request(url), route)).json();
      expect(initial.data.map((message: { body: string }) => message.body)).toEqual(["first"]);
      expect((await send("second", crypto.randomUUID())).status).toBe(201);
      expect((await send("third", crypto.randomUUID())).status).toBe(201);
      const catchup = new Request(url + "?cursor=" + encodeURIComponent(initial.meta.nextCursor));
      const { data: replay } = await (await chat.list(catchup, route)).json();
      expect(replay.map((message: { body: string }) => message.body)).toEqual(["second", "third"]);

      const revoked = once(socket, "close");
      expect((await create(admin).review(post({ membershipId: membership.id, action: "remove" }), route)).status).toBe(200);
      expect((await revoked)[0]).toBe(1008);
      expect((await chat.list(new Request(url), route)).status).toBe(403);
      expect((await send("after removal", crypto.randomUUID())).status).toBe(403);
    } finally {
      socket?.terminate();
      await realtime.close();
      await listener.end();
    }
  });
});

describe("Q23 duplicate merge", () => {
  it("requires an independent reviewer and preserves evidence and original health access", async () => {
    const actor = await newUser("sample_merge_author");
    const reviewer = await newUser("sample_merge_reviewer");
    const session = (userId: string) => async () => ({ userId, sessionId: userId, status: "active" as const });
    const now = new Date("2026-01-01T00:00:00Z");
    const [source, canonical] = await db.insert(s.cats).values([
      { createdBy: actor, publicCellId: "g0.01:101:102", lastSeenAt: now },
      { createdBy: actor, publicCellId: "g0.01:102:101", lastSeenAt: now },
    ]).returning();
    const [observation] = await db.insert(s.sightings).values({
      catId: source!.id, observerId: actor, observedAt: now, precision: "exact",
      location: { x: 1.01, y: 1.02 }, publicCellId: "g0.01:101:102",
    }).returning();
    const [expense] = await db.insert(s.expenses).values({
      targetKind: "cat", targetId: source!.id, payerId: actor, amountMinor: 1000, category: "food", incurredAt: now,
    }).returning();
    const [record] = await db.insert(s.healthRecords).values({
      catId: source!.id, authorId: actor, source: "volunteer", category: "treatment", occurredAt: now,
      visibility: "public_summary", vetConfirmedBy: reviewer, vetConfirmedAt: now,
    }).returning();

    const authorHandlers = createDuplicateHandlers(() => db, session(actor), () => true);
    const reviewerHandlers = createDuplicateHandlers(() => db, session(reviewer), (id) => id === reviewer);
    const url = "http://localhost/api/v1/cats/" + source!.id;
    const request = await authorHandlers.request(new Request(url, { method: "POST", body: JSON.stringify({
      candidateId: canonical!.id, reason: "Matching fictional records",
    }) }), { params: Promise.resolve({ id: source!.id }) });
    expect(request.status).toBe(201);
    const { data: { id: mergeId } } = await request.json();
    const queue = await reviewerHandlers.reviewQueue(new Request(url));
    expect((await queue.json()).data).toContainEqual(expect.objectContaining({
      id: mergeId, catId: source!.id, candidateId: canonical!.id,
    }));
    const noReview = createDuplicateHandlers(() => db, session(actor), () => false);
    expect((await noReview.reviewQueue(new Request(url))).status).toBe(403);
    const approve = () => new Request(url, { method: "PATCH", body: JSON.stringify({
      decision: "approve", canonicalId: canonical!.id, reason: "Evidence reviewed",
    }) });
    const route = { params: Promise.resolve({ id: source!.id, mergeId }) };
    expect((await authorHandlers.decide(approve(), route)).status).toBe(403);
    const results = await Promise.all([reviewerHandlers.decide(approve(), route), reviewerHandlers.decide(approve(), route)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);

    const cats = createCatHandlers({ db: () => db, session: session(actor), now: () => now, secret: () => "test-secret" });
    const redirect = await cats.get(new Request(url), route);
    expect(redirect.status).toBe(307);
    expect(redirect.headers.get("location")).toBe("/api/v1/cats/" + canonical!.id);
    expect(await db.select().from(s.sightings).where(eq(s.sightings.id, observation!.id)))
      .toMatchObject([{ catId: canonical!.id }]);
    expect(await db.select().from(s.expenses).where(eq(s.expenses.id, expense!.id)))
      .toMatchObject([{ targetId: canonical!.id, amountMinor: 1000 }]);
    expect(await db.select().from(s.healthRecords).where(eq(s.healthRecords.id, record!.id)))
      .toMatchObject([{ catId: source!.id, authorId: actor }]);
    const care = createCareHandlers({ db: () => db, session: session(actor), now: () => now });
    const health = await care.publicHealth(new Request(url), { params: Promise.resolve({ id: canonical!.id }) });
    expect((await health.json()).data).toEqual([{ id: record!.id, category: "treatment", day: "2026-01-01", confirmed: true }]);
    const audit = await db.select().from(s.auditLogs).where(eq(s.auditLogs.resourceId, mergeId));
    expect(audit).toContainEqual(expect.objectContaining({
      action: "cat.merge_approved", actorId: reviewer,
      changes: expect.objectContaining({ sourceId: source!.id, canonicalId: canonical!.id, expenses: [expense!.id] }),
    }));
  });
});

describe("public clinic directory", () => {
  it("publishes coordinates and contact only with explicit consent", async () => {
    const [hidden, publicRow] = await db.insert(s.clinics).values([
      { name: "کلینیک نمونهٔ بدون رضایت", publicAddress: "مکان خصوصی نمونه", location: { x: 3.001, y: 2.001 }, publicPhone: "0000" },
      { name: "کلینیک نمونهٔ عمومی", publicAddress: "نشانی نمونه", location: { x: 3.25, y: 2.25 },
        publicPhone: "0001", contactConsent: "granted", verifiedStatus: "verified",
        openingHours: [{ weekday: 6, opens: "08:15", closes: "13:00" }] },
    ]).returning({ id: s.clinics.id });
    expect(await getClinic(db, hidden!.id)).toMatchObject({ address: null, center: null, phone: null, openingHours: [], status: "unverified" });
    expect(await getClinic(db, publicRow!.id)).toMatchObject({
      address: "نشانی نمونه", center: [3.25, 2.25], phone: "0001", status: "verified",
      openingHours: [{ weekday: 6, opens: "08:15", closes: "13:00" }],
    });
    const page = await listClinics(db, { limit: 1 }, "clinic-test-key");
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeTruthy();
    expect((await listClinics(db, { limit: 1, cursor: page.nextCursor! }, "clinic-test-key")).items[0]!.id).not.toBe(page.items[0]!.id);
  });
});


describe("urgent report triage", () => {
  it("holds private evidence, enforces the triage owner, and requires an answer before resolution", async () => {
    const reporter = await newUser("sample_help_reporter");
    const reviewer = await newUser("sample_help_reviewer");
    const other = await newUser("sample_help_other");
    const now = new Date("2026-11-23T12:00:00Z");
    const allowed = new Set([reviewer]);
    const handlers = createHelpHandlers({
      db: () => db, now: () => now, reviewer: (id) => allowed.has(id), storage: getMediaStorage, rateLimit: async () => {},
      session: async (request) => {
        const id = request.headers.get("x-test-actor");
        if (!id) throw new ApiError("UNAUTHENTICATED");
        return { userId: id, sessionId: id, status: "active" };
      },
    });
    const request = (actor: string, body?: object) => new Request("http://localhost/api/v1/test", {
      method: body ? "POST" : "GET", headers: { "x-test-actor": actor }, ...(body && { body: JSON.stringify(body) }),
    });
    const [cat] = await db.insert(s.cats).values({ createdBy: reporter }).returning({ id: s.cats.id });
    const id = crypto.randomUUID();
    await db.insert(s.media).values({ id, ownerId: reporter, storageKey: "ready/images/" + id + ".jpg",
      mime: "image/jpeg", sizeBytes: 100, status: "ready" });
    const input = { target: { kind: "cat", id: cat!.id }, needType: "rescue", urgency: "critical", description: "sample report", evidenceIds: [id] };
    expect((await handlers.create(request(other, input))).status).toBe(422);
    const created = await handlers.create(request(reporter, input));
    expect(created.status).toBe(201);
    const report = (await created.json()).data;
    const ctx = { params: Promise.resolve({ id: report.id }) };
    const triage = { version: 0, urgency: "high", ownerId: reviewer, deadlineAt: "2026-11-24T12:00:00Z" };
    expect((await handlers.get(request(other), ctx)).status).toBe(404);
    expect((await handlers.triage(request(reporter, triage), ctx)).status).toBe(403);
    expect((await handlers.resolve(request(reviewer, { version: 0, response: "too early" }), ctx)).status).toBe(403);
    expect((await handlers.triage(request(reviewer, triage), ctx)).status).toBe(200);
    expect((await handlers.triage(request(reviewer, triage), ctx)).status).toBe(409);
    expect((await handlers.resolve(request(reviewer, { version: 1, response: "  " }), ctx)).status).toBe(422);
    expect((await handlers.resolve(request(reviewer, { version: 1, response: "sample outcome" }), ctx)).status).toBe(200);
    expect((await (await handlers.get(request(reporter), ctx)).json()).data).toMatchObject({ evidenceIds: [id], status: "resolved", response: "sample outcome", version: 2 });
    allowed.delete(reviewer);
    expect((await handlers.get(request(reviewer), ctx)).status).toBe(404);
    const events = await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.aggregateId, report.id));
    expect(events.map((event) => event.type)).toEqual(expect.arrayContaining(["help.reported", "help.triaged", "help.resolved"]));
    const catHandlers = createCatHandlers({ db: () => db, secret: () => "test-only", now: () => now,
      session: async () => ({ userId: reporter, sessionId: reporter, status: "active" }) });
    expect((await catHandlers.create(request(reporter, { mediaIds: [id], publishPhotos: true, observation: {
      occurredAt: now.toISOString(), observedAt: now.toISOString(), location: { lng: 4, lat: 3 }, precision: "exact",
    } }))).status).toBe(409);
  });
});


describe("mission acceptance (Q06–Q08)", () => {
  it("enforces skills, serializes the last spot, replays retries and protects the result lifecycle", async () => {
    const owner = await newUser("sample_mission_owner");
    const first = await newUser("sample_mission_first");
    const other = await newUser("sample_mission_other");
    const now = new Date("2026-11-21T12:00:00Z");
    const handle = createMissionHandlers({ db: () => db, now: () => now, reviewer: (actor) => actor === owner,
      session: async (request) => {
        const id = request.headers.get("x-test-actor")!;
        return { userId: id, sessionId: id, status: "active" };
      },
    });
    const req = (actor: string, input: object, key = "sample-mission-key") => new Request("http://localhost/api/v1/test", {
      method: "POST", headers: { "x-test-actor": actor, "idempotency-key": key }, body: JSON.stringify(input),
    });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const [cat] = await db.insert(s.cats).values({ createdBy: owner, custody: "street", publicCellId: "g0.01:100:100" })
      .returning({ id: s.cats.id });
    const [report] = await db.insert(s.helpRequests).values({
      catId: cat!.id, reporterId: owner, needType: "feeding", status: "triaged", triageOwnerId: owner,
    }).returning({ id: s.helpRequests.id });
    const input = { reportId: report!.id, type: "feeding", capacity: 1, requiredCapability: "feeding", dueAt: "2026-11-22T00:00:00Z" };
    expect((await handle.create(req(other, input))).status).toBe(403);
    const created = await handle.create(req(owner, input));
    expect(created.status).toBe(201);
    const { data: mission } = await created.json();
    const [saved] = await db.select({ cell: s.missions.areaCellId }).from(s.missions).where(eq(s.missions.id, mission.id));
    expect(saved?.cell).toBe("g0.01:100:100");
    const ctx = params(mission.id);
    const acceptance = { version: 0, role: "volunteer" };
    expect((await handle.accept(req(first, acceptance), ctx)).status).toBe(403);
    await db.insert(s.volunteerCapabilities).values([first, other].map((userId) => ({ userId, capability: "feeding" as const })));
    const concurrent = await Promise.all([first, other].map((actor) => handle.accept(req(actor, acceptance), ctx)));
    expect(concurrent.map(({ status }) => status).sort()).toEqual([201, 409]);
    const winner = concurrent[0]!.status === 201 ? first : other;
    const loser = winner === first ? other : first;
    const accepted = (await concurrent.find(({ status }) => status === 201)!.json()).data;
    const retry = await handle.accept(req(winner, acceptance), ctx);
    expect(retry.status).toBe(201);
    expect((await retry.json()).data).toEqual(accepted);
    const changed = await handle.accept(req(winner, { ...acceptance, version: 1 }), ctx);
    expect((await changed.json()).error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await db.select().from(s.assignments).where(eq(s.assignments.missionId, mission.id))).toHaveLength(1);
    expect((await handle.update(req(loser, { version: 1, event: "withdraw" }), ctx)).status).toBe(403);
    expect((await handle.update(req(owner, { version: 1, event: "complete" }), ctx)).status).toBe(409);
    expect((await handle.update(req(winner, { version: 1, event: "submit_result", note: "sample result" }), ctx)).status).toBe(200);
    expect((await (await handle.activity(req(winner, {}))).json()).data).toEqual([]);
    const finished = await handle.update(req(owner, { version: 2, event: "complete" }), ctx);
    expect(finished.status).toBe(200);
    expect((await finished.json()).data).toMatchObject({ status: "completed", acceptedCount: 0 });
    const events = await db.select().from(s.missionUpdates).where(eq(s.missionUpdates.missionId, mission.id));
    expect(events.map(({ event }) => event)).toEqual(expect.arrayContaining(["created", "accepted", "submit_result", "complete"]));
    expect(events).toHaveLength(4);
    expect((await (await handle.activity(req(winner, {}))).json()).data)
      .toEqual([{ type: "feeding", verifiedAt: now.toISOString(), source: "mission_review" }]);
    expect((await (await handle.activity(req(loser, {}))).json()).data).toEqual([]);
  });
});

describe("T55 education and environmental hazards", () => {
  it("versions reviewed articles and publishes only independently reviewed hazard summaries", async () => {
    const reviewer = await newUser("sample_education_reviewer");
    const reporter = await newUser("sample_hazard_reporter");
    const other = await newUser("sample_hazard_other");
    const now = new Date("2026-12-06T12:00:00Z");
    const handle = createEducationHandlers({ db: () => db, reviewer: (id) => [reviewer, reporter].includes(id),
      now: () => now, rateLimit: async () => {}, session: async (request) => {
        const id = request.headers.get("x-education-test");
        if (!id) throw new ApiError("UNAUTHENTICATED");
        return { userId: id, sessionId: id, status: "active" };
      },
    });
    const url = "http://localhost/api/v1/education";
    const request = (id: string, body?: object) => new Request(url, {
      method: body ? "POST" : "GET", headers: { "x-education-test": id }, ...(body && { body: JSON.stringify(body) }),
    });
    const article = { slug: "sample-feeding", version: 0, topic: "food", title: "Sample old title", body: "Sample old approved body" };
    expect((await handle.publishArticle(request(other, article))).status).toBe(403);
    expect((await handle.publishArticle(request(reviewer, article))).status).toBe(201);
    const next = { ...article, version: 1, title: "Sample revised title", body: "Sample revised approved body" };
    const competing = await Promise.all([handle.publishArticle(request(reviewer, next)), handle.publishArticle(request(reviewer, next))]);
    expect(competing.map(({ status }) => status).sort()).toEqual([201, 409]);
    const articles = await (await handle.articles(new Request(url + "?q=revised&topic=food"))).json();
    expect(articles.data).toEqual([{ slug: article.slug, version: 2, topic: "food", title: next.title, body: next.body,
      reviewerName: "sample_education_reviewer", reviewedAt: now.toISOString() }]);
    expect((await (await handle.articles(new Request(url + "?q=old"))).json()).data).toEqual([]);
    expect(await db.select().from(s.educationRevisions).where(eq(s.educationRevisions.slug, article.slug))).toHaveLength(2);

    const report = { category: "traffic", description: "Sample confidential report body", clientReportId: crypto.randomUUID() };
    const created = await handle.submitHazard(request(reporter, report));
    expect(created.status).toBe(201);
    const { data } = await created.json();
    expect((await handle.submitHazard(request(reporter, report))).status).toBe(200);
    expect((await handle.submitHazard(request(reporter, { ...report, description: "Sample changed body" }))).status).toBe(409);
    expect((await handle.hazardQueue(request(other))).status).toBe(403);
    expect((await (await handle.hazards(new Request(url))).json()).data).toEqual([]);
    const route = { params: Promise.resolve({ id: data.id }) };
    const publish = { action: "publish", version: 0, summary: "Sample public hazard summary", cellId: "g0.1:100:100" };
    expect((await handle.reviewHazard(request(reporter, publish), route)).status).toBe(403);
    expect((await handle.reviewHazard(request(reviewer, { ...publish, cellId: "g0.01:100:100" }), route)).status).toBe(422);
    const simultaneous = await Promise.all([
      handle.reviewHazard(request(reviewer, publish), route), handle.reviewHazard(request(reviewer, publish), route),
    ]);
    expect(simultaneous.map(({ status }) => status).sort()).toEqual([200, 409]);
    const published = await handle.hazardQueue(new Request(url + "?status=published", {
      headers: { "x-education-test": reviewer },
    }));
    expect((await published.json()).data).toEqual([expect.objectContaining({ id: data.id, version: 1,
      status: "published", summary: publish.summary })]);
    expect((await (await handle.hazards(new Request(url))).json()).data).toEqual([{
      id: data.id, summary: publish.summary, category: report.category, cellId: publish.cellId, reviewedAt: now.toISOString(),
    }]);
    expect((await handle.reviewHazard(request(reviewer, { action: "dismiss", version: 0 }), route)).status).toBe(409);
    expect((await handle.reviewHazard(request(reviewer, { action: "dismiss", version: 1 }), route)).status).toBe(200);
    expect((await (await handle.hazards(new Request(url))).json()).data).toEqual([]);
  });
});

describe("T53 mission metrics", () => {
  it("returns only aggregate coverage and actual first acceptance times to reviewers", async () => {
    const owner = await newUser("sample_metrics_reviewer");
    const volunteer = await newUser("sample_metrics_volunteer");
    const now = new Date("2099-06-01T12:00:00Z");
    const createdAt = new Date("2099-05-25T12:00:00Z");
    const base = { createdBy: owner, type: "feeding" as const, createdAt };
    const [completed] = await db.insert(s.missions).values([
      { ...base, status: "completed", areaCellId: "g0.01:100:100" },
      { ...base, status: "open", areaCellId: "g0.01:200:200" },
      { ...base, status: "cancelled", areaCellId: "g0.01:300:300" },
      { ...base, createdAt: new Date("2099-04-25T12:00:00Z") },
    ]).returning({ id: s.missions.id });
    await db.insert(s.assignments).values([
      { missionId: completed!.id, userId: volunteer, status: "withdrawn", acceptedAt: new Date(createdAt.getTime() + 120_000) },
      { missionId: completed!.id, userId: volunteer, status: "completed", acceptedAt: new Date(createdAt.getTime() + 300_000) },
    ]);
    const metrics = (actor: string, time: Date) => createMissionHandlers({
      db: () => db, now: () => time, reviewer: (id) => id === owner,
      session: async () => ({ userId: actor, sessionId: actor, status: "active" }),
    }).metrics(new Request("http://localhost/api/v1/missions/metrics"));
    expect((await metrics(volunteer, now)).status).toBe(403);
    const response = await metrics(owner, now);
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      windowStart: "2099-05-02T12:00:00.000Z", windowEnd: now.toISOString(),
      missions: 2, respondedMissions: 1, meanResponseSeconds: 120, completedMissions: 1,
      areasWithMissions: 2, areasWithCompletedMissions: 1,
    });
    const empty = await metrics(owner, new Date("2099-08-01T12:00:00Z"));
    expect((await empty.json()).data).toMatchObject({ missions: 0, meanResponseSeconds: null });
  });
});


describe("community membership", () => {
  it("scopes reviewers, keeps history and transfers administration without leaving an orphan group", async () => {
    const admin = await newUser("sample_group_admin");
    const member = await newUser("sample_group_member");
    const outsider = await newUser("sample_group_outsider");
    const handler = createGroupHandlers(() => db, async (request) => {
      const id = request.headers.get("x-test-actor");
      if (!id) throw new ApiError("UNAUTHENTICATED");
      return { userId: id, sessionId: id, status: "active" };
    }, () => new Date("2026-11-25T12:00:00Z"));
    const req = (actor?: string, body?: object, method = "POST") => new Request("http://localhost/api/v1/test", {
      method, ...(actor && { headers: { "x-test-actor": actor } }), ...(body && { body: JSON.stringify(body) }),
    });
    const create = (visibility: string) => handler.create(req(admin, {
      name: "گروه آزمایشی", scope: "local", visibility, areaCellId: "g0.01:805:901",
    }));
    const a = await create("request");
    expect(a.status).toBe(201);
    const { data: group } = await a.json();
    const hidden = (await (await create("hidden")).json()).data;
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    const listed = await handler.list(new Request("http://localhost/api/v1/groups?scope=local&areaCellId=g0.01:805:901"));
    expect((await listed.json()).data.map((item: { id: string }) => item.id)).toEqual([group.id]);
    expect((await handler.join(req(outsider), ctx(hidden.id))).status).toBe(404);
    const joins = await Promise.all([handler.join(req(member), ctx(group.id)), handler.join(req(member), ctx(group.id))]);
    const [first, second] = await Promise.all(joins.map((res) => res.json()));
    expect(first.data.status).toBe("requested");
    expect(second.data.id).toBe(first.data.id);
    const review = (actor: string, action: string) => handler.review(req(actor, { action, membershipId: first.data.id }), ctx(group.id));
    expect((await handler.requests(req(outsider, undefined, "GET"), ctx(group.id))).status).toBe(403);
    expect((await review(outsider, "approve")).status).toBe(403);
    expect((await review(admin, "approve")).status).toBe(200);
    expect((await review(admin, "promote")).status).toBe(200);
    expect((await handler.requests(req(member, undefined, "GET"), ctx(group.id))).status).toBe(200);
    expect((await handler.leave(req(admin, undefined, "DELETE"), ctx(group.id))).status).toBe(409);
    expect((await review(admin, "transfer_admin")).status).toBe(200);
    expect((await handler.leave(req(admin, undefined, "DELETE"), ctx(group.id))).status).toBe(200);
    expect((await handler.requests(req(admin, undefined, "GET"), ctx(group.id))).status).toBe(403);
    const rows = await db.select().from(s.groupMemberships).where(eq(s.groupMemberships.groupId, group.id));
    expect(rows).toEqual(expect.arrayContaining([expect.objectContaining({ userId: admin, status: "left" }), expect.objectContaining({ userId: member, role: "admin", status: "active" })]));
  });
});

describe("T23 finance and Q19 invoice access", () => {
  it("publishes funding only after independent review and never exposes checkout", async () => {
    const owner = await newUser("sample_fundraiser_owner");
    const reviewer = await newUser("sample_fundraiser_reviewer");
    const [cat] = await db.insert(s.cats).values({ createdBy: owner }).returning();
    const make = (userId: string) => createFundingHandlers({
      db: () => db, session: async () => ({ userId, sessionId: userId, status: "active" }),
      reviewer: () => true, readImage: async () => null, now: () => new Date(),
    });
    const url = "http://localhost/fundraisers";
    const target = { targetKind: "cat", targetId: cat!.id };
    const list = () => make(owner).fundraisers(new Request(url + "?" + new URLSearchParams(target)));
    const post = (body: object) => new Request(url, {
      method: "POST", headers: { "Idempotency-Key": "sample-fundraiser-1" }, body: JSON.stringify(body),
    });
    const submitted = await make(owner).createFundraiser(post({
      ...target, title: "Fictional fundraiser", goalMinor: 1000, currency: "IRR",
      recipientDescription: "Fictional recipient", excessPolicy: "No collection through CatBuzz",
    }));
    expect(submitted.status).toBe(201);
    const { data: receipt } = await submitted.json();
    expect(receipt).toMatchObject({ status: "pending_review", checkoutAvailable: false });
    expect((await (await list()).json()).data).toEqual([]);
    const route = { params: Promise.resolve({ id: receipt.id }) };
    const review = () => post({ decision: "approve", reason: "Fictional request reviewed" });
    expect((await make(owner).reviewFundraiser(review(), route)).status).toBe(403);
    const results = await Promise.all([make(reviewer).reviewFundraiser(review(), route), make(reviewer).reviewFundraiser(review(), route)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await (await list()).json()).data).toMatchObject([{ id: receipt.id, status: "published", checkoutAvailable: false }]);
  });
  it("deduplicates concurrent expenses and exposes only the independently approved redacted invoice", async () => {
    const payer = await newUser("sample_invoice_payer");
    const reviewer = await newUser("sample_invoice_reviewer");
    const other = await newUser("sample_invoice_other");
    const now = new Date("2026-02-01T00:00:00Z");
    const [cat] = await db.insert(s.cats).values({ createdBy: payer }).returning();
    const store = getMediaStorage();
    const prefix = "sample/invoice/" + crypto.randomUUID();
    const originalKey = prefix + "/original";
    const redactedKey = prefix + "/redacted";
    const originalJpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#151515" } }).jpeg().toBuffer();
    const redactedJpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#efefef" } }).jpeg().toBuffer();
    try {
      await Promise.all([store.write(originalKey, originalJpeg, "image/jpeg"), store.write(redactedKey, redactedJpeg, "image/jpeg")]);
      const [original, redacted] = await db.insert(s.media).values([
        { ownerId: payer, mime: "image/jpeg", sizeBytes: originalJpeg.length, storageKey: originalKey, status: "ready" },
        { ownerId: payer, mime: "image/jpeg", sizeBytes: redactedJpeg.length, storageKey: redactedKey, status: "ready" },
      ]).returning();
      const make = (userId: string) => createFundingHandlers({
        db: () => db,
        session: async () => ({ userId, sessionId: userId, status: "active" }),
        reviewer: (id) => id === reviewer || id === payer,
        readImage: (key, max) => store.read(key, max),
        now: () => now,
      });
      const url = "http://localhost/expenses";
      const target = { targetKind: "cat", targetId: cat!.id };
      const create = (amountMinor = 5000) => new Request(url, {
        method: "POST", headers: { "Idempotency-Key": "sample-expense-1" },
        body: JSON.stringify({ ...target, amountMinor, currency: "IRR", category: "food",
          incurredAt: now.toISOString(), originalInvoiceMediaId: original!.id, redactedInvoiceMediaId: redacted!.id }),
      });
      const responses = await Promise.all([make(payer).createExpense(create()), make(payer).createExpense(create())]);
      expect(responses.map((response) => response.status)).toEqual([201, 201]);
      const payloads = await Promise.all(responses.map((response) => response.json()));
      expect(payloads[0]!.data).toEqual(payloads[1]!.data);
      const id = payloads[0]!.data.id as string;
      expect((await make(payer).createExpense(create(6000))).status).toBe(409);
      const route = { params: Promise.resolve({ id }) };
      const originalRequest = new Request(url + "?original=true");
      const preview = new Request(url + "?preview=true");
      expect((await make(other).invoice(originalRequest, route)).status).toBe(403);
      expect((await make(other).invoice(preview, route)).status).toBe(403);
      expect((await make(other).invoice(new Request(url), route)).status).toBe(404);
      const review = () => new Request(url, { method: "POST", body: JSON.stringify({ decision: "approve", reason: "Redaction reviewed" }) });
      expect((await make(payer).reviewExpense(review(), route)).status).toBe(403);
      expect((await make(reviewer).reviewExpense(review(), route)).status).toBe(200);
      const publicInvoice = await make(other).invoice(new Request(url), route);
      expect(new Uint8Array(await publicInvoice.arrayBuffer())).toEqual(new Uint8Array(redactedJpeg));
      expect(new Uint8Array(await (await make(payer).invoice(originalRequest, route)).arrayBuffer())).toEqual(new Uint8Array(originalJpeg));
      const list = await make(other).expenses(new Request(url + "?" + new URLSearchParams(target)));
      const { data } = await list.json();
      expect(data).toMatchObject([{ invoiceUrl: "/api/v1/expenses/" + id + "/invoice", reviewStatus: "approved" }]);
      expect(JSON.stringify(data)).not.toContain(original!.id);
      expect(JSON.stringify(data)).not.toContain(payer);
    } finally {
      await Promise.all([store.remove(originalKey), store.remove(redactedKey)]);
    }
  });
});

describe("Q12 schedule recurrence and edits", () => {
  it("keeps local wall time across DST, rejects duplicate slots, and preserves completed history", async () => {
    const owner = await newUser("sample_schedule_owner");
    const stranger = await newUser("sample_schedule_stranger");
    const [cat] = await db.insert(s.cats).values({ createdBy: owner }).returning();
    let current = new Date("2026-03-06T00:00:00Z");
    const make = (userId: string) => createScheduleHandlers(() => db,
      async () => ({ userId, sessionId: userId, status: "active" }), () => current);
    const ownerApi = make(owner);
    const path = "http://localhost/api/v1/schedules";
    const request = (method: string, body: unknown) => new Request(path, {
      method, body: JSON.stringify(body), headers: { "Idempotency-Key": "sample-schedule-1" },
    });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const input = {
      title: "Sample care plan", timezone: "America/New_York", recurrence: "daily", localTime: "09:00",
      startDate: "2026-03-07", endDate: "2026-03-09",
    };
    const { data } = await (await ownerApi.create(request("POST", { ...input, targetKind: "cat", targetId: cat!.id }))).json();
    expect(data.occurrences.map((row: { scheduledAt: string }) => row.scheduledAt)).toEqual([
      "2026-03-07T14:00:00.000Z", "2026-03-08T13:00:00.000Z", "2026-03-09T13:00:00.000Z",
    ]);
    const replay = await ownerApi.create(request("POST", { ...input, targetKind: "cat", targetId: cat!.id }));
    expect((await replay.json()).data).toEqual(data);
    const [first, second, third] = data.occurrences;
    expect((await make(stranger).update(request("PATCH", { version: 0, status: "cancelled" }), params(first.id))).status).toBe(404);
    expect((await ownerApi.update(request("PATCH", { version: 0, scheduledAt: third.scheduledAt }), params(second.id))).status).toBe(409);
    current = new Date("2026-03-07T15:00:00Z");
    expect((await ownerApi.update(request("PATCH", { version: 0, status: "done" }), params(first.id))).status).toBe(200);
    const replace = () => ownerApi.replace(request("PATCH", {
      ...input, version: 0, from: second.scheduledAt, startDate: "2026-03-08", localTime: "10:00",
    }), params(data.schedule.id));
    const both = await Promise.all([replace(), replace()]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect((await ownerApi.replace(request("PATCH", {
      ...input, version: 1, from: current.toISOString(), startDate: "2026-03-08",
    }), params(data.schedule.id))).status).toBe(409);
    const old = await db.select().from(s.occurrences).where(eq(s.occurrences.scheduleId, data.schedule.id));
    expect(old).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.id, status: "done", completedAt: current }),
      expect.objectContaining({ id: second.id, status: "cancelled" }),
      expect.objectContaining({ id: third.id, status: "cancelled" }),
    ]));
    const range = "?from=2026-03-07T00:00:00Z&to=2026-03-10T00:00:00Z";
    const { data: listed } = await (await ownerApi.occurrences(new Request(path + range))).json();
    expect(listed.filter((row: { status: string }) => row.status === "scheduled").map((row: { scheduledAt: string }) => row.scheduledAt))
      .toEqual(["2026-03-08T14:00:00.000Z", "2026-03-09T14:00:00.000Z"]);
    expect((await (await make(stranger).occurrences(new Request(path + range))).json()).data).toEqual([]);
  });
});

describe("Q09 and Q13 persistent notification jobs", () => {
  it("recovers after consumer restart, deduplicates inbox delivery and retains exhausted jobs", async () => {
    const owner = await newUser("sample_job_owner");
    const now = new Date("2026-03-01T12:00:00Z");
    const policy = { reminderMinutes: 30, urgentEscalationMinutes: 30, escalationRecipients: [owner] };
    const [cat] = await db.insert(s.cats).values({ createdBy: owner }).returning();
    const [help] = await db.insert(s.helpRequests).values({
      catId: cat!.id, reporterId: owner, needType: "sample", urgency: "critical",
      createdAt: new Date("2026-03-01T10:00:00Z"),
    }).returning();
    const scheduledAt = new Date("2026-03-01T12:15:00Z");
    const [schedule] = await db.insert(s.schedules).values({
      targetKind: "cat", targetId: cat!.id, ownerId: owner, title: "Fictional reminder", recurrence: "once",
      localTime: "12:15:00", startsOn: scheduledAt,
    }).returning();
    const [occurrence] = await db.insert(s.occurrences).values({
      scheduleId: schedule!.id, scheduledAt, assigneeId: owner,
    }).returning();
    const [invalid] = await db.insert(s.outboxEvents).values({ type: "sample.unsupported", aggregateId: cat!.id }).returning();
    await Promise.all([enqueueDueEvents(db, now, policy), enqueueDueEvents(db, now, policy)]);
    const [reminder] = await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.aggregateId, occurrence!.id));
    const name = "catbuzz-qa-" + crypto.randomUUID();
    let queue = createOutboxQueue(TEST_REDIS_URL, name);
    let consumer: ReturnType<typeof createOutboxConsumer> | undefined;

    try {
      await queue.waitUntilReady();
      await relayOutbox(db, queue, 350);
      expect(await (await queue.getJob(reminder!.id))?.getState()).toBe("waiting");
      await queue.close();

      queue = createOutboxQueue(TEST_REDIS_URL, name);
      await queue.waitUntilReady();
      consumer = createOutboxConsumer(TEST_REDIS_URL, async (id, attempt) => {
        if (id === reminder!.id && attempt === 1) {
          await queue.pause();
          throw new Error("Fictional transient failure");
        }
        await deliverOutboxEvent(db, id, attempt, now, policy);
      }, name);
      consumer.on("error", () => undefined);
      await consumer.waitUntilReady();
      await expect.poll(async () => (await queue.getJob(reminder!.id))?.attemptsMade, { timeout: 12_000, interval: 50 }).toBe(1);
      await consumer.close();
      consumer = createOutboxConsumer(TEST_REDIS_URL, (id, attempt) => deliverOutboxEvent(db, id, attempt, now, policy), name);
      consumer.on("error", () => undefined);
      await consumer.waitUntilReady();
      await queue.resume();
      await expect.poll(async () => {
        const job = await queue.getJob(reminder!.id);
        const state = await job?.getState();
        return state === "failed" ? job?.failedReason : state;
      }, { timeout: 6000 }).toBe("completed");
      await expect.poll(async () => (await queue.getJob(invalid!.id))?.getState(), { timeout: 12_000 }).toBe("failed");
      await relayOutbox(db, queue);
      await deliverOutboxEvent(db, reminder!.id, 3, now, policy);
      await enqueueDueEvents(db, now, policy);
      const inbox = await db.select().from(s.notifications).where(eq(s.notifications.recipientId, owner));
      expect(inbox.filter((row) => row.eventType === "occurrence.reminder")).toHaveLength(1);
      expect(inbox.filter((row) => row.eventType === "help.escalated")).toHaveLength(1);
      expect(await db.select().from(s.helpRequests).where(eq(s.helpRequests.id, help!.id))).toMatchObject([{ status: "open" }]);
      expect(await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.id, reminder!.id))).toMatchObject([{ status: "published", attempts: 2 }]);
      expect(await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.id, invalid!.id))).toMatchObject([{ status: "failed", attempts: 4 }]);
    } finally {
      await consumer?.close();
      await queue.obliterate({ force: true });
      await queue.close();
    }
  }, 25_000);
});

describe("T27 notification inbox", () => {
  it("scopes the inbox and cursor, preserves the first read time, and applies quiet hours", async () => {
    const recipient = await newUser("sample_inbox_recipient");
    const other = await newUser("sample_inbox_other");
    const now = new Date("2026-03-04T12:00:00Z");
    const handlers = (userId: string) => createNotificationHandlers(() => db,
      async () => ({ userId, sessionId: userId, status: "active" }), () => "fictional-test-cursor-secret");
    const url = "http://localhost/notifications";
    const prefs = (quietStart: string | null, quietEnd: string | null) => handlers(recipient).savePreferences(new Request(url, {
      method: "PUT", body: JSON.stringify({ urgent: false, quietStart, quietEnd }),
    }));
    expect((await prefs("23:00", null)).status).toBe(422);
    expect((await prefs("14:00", "16:00")).status).toBe(200);
    expect((await (await handlers(recipient).preferences(new Request(url))).json()).data)
      .toEqual({ urgent: false, quietStart: "14:00", quietEnd: "16:00" });

    const [cat] = await db.insert(s.cats).values({ createdBy: recipient }).returning();
    const [schedule] = await db.insert(s.schedules).values({
      targetKind: "cat", targetId: cat!.id, ownerId: recipient, title: "Sample quiet hours", timezone: "Asia/Tehran",
      recurrence: "once", localTime: "15:45", startsOn: now,
    }).returning();
    const [row] = await db.insert(s.occurrences).values({
      scheduleId: schedule!.id, scheduledAt: new Date("2026-03-04T12:15:00Z"), assigneeId: recipient,
    }).returning();
    const [help] = await db.insert(s.helpRequests).values({ catId: cat!.id, reporterId: recipient, urgency: "critical",
      needType: "sample", createdAt: new Date("2026-03-04T09:00:00Z"),
    }).returning();
    const policy = { reminderMinutes: 30, urgentEscalationMinutes: 30, escalationRecipients: [recipient] };
    await enqueueDueEvents(db, now, policy);
    expect(await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.aggregateId, row!.id))).toEqual([]);
    const [escalation] = await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.aggregateId, help!.id));
    await deliverOutboxEvent(db, escalation!.id, 1, now, policy);
    expect(await db.select().from(s.notifications).where(eq(s.notifications.recipientId, recipient))).toEqual([]);
    await enqueueDueEvents(db, new Date("2026-03-04T12:30:00Z"), policy);
    expect(await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.aggregateId, row!.id))).toHaveLength(1);

    const [first] = await db.insert(s.notifications).values([
      { recipientId: recipient, eventType: "occurrence.reminder", dedupeKey: "sample-inbox-1", createdAt: now, payload: { hidden: "sensitive fixture" } },
      { recipientId: recipient, eventType: "mission.created", dedupeKey: "sample-inbox-2", createdAt: now },
    ]).returning();
    const page = await (await handlers(recipient).list(new Request(url + "?limit=1"))).json();
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).not.toHaveProperty("payload");
    const urlWithCursor = url + "?cursor=" + encodeURIComponent(page.meta.nextCursor);
    expect((await handlers(other).list(new Request(urlWithCursor))).status).toBe(422);
    expect((await (await handlers(recipient).list(new Request(urlWithCursor))).json()).data).toHaveLength(1);
    const params = { params: Promise.resolve({ id: first!.id }) };
    expect((await handlers(other).read(new Request(url, { method: "PATCH" }), params)).status).toBe(404);
    const read = () => handlers(recipient).read(new Request(url, { method: "PATCH" }), params);
    const [firstRead, secondRead] = await Promise.all([read(), read()]);
    expect((await firstRead.json()).data.readAt).toBe((await secondRead.json()).data.readAt);
  });
});

describe("Q14 counseling consent", () => {
  it("requires the subject, current policy and a qualified assignment and revokes access and pending work", async () => {
    const subject = await newUser("sample_counseling_subject");
    const reviewer = await newUser("sample_counseling_reviewer");
    const counselor = await newUser("sample_counseling_professional");
    const now = new Date("2026-05-01T12:00:00Z");
    await db.insert(s.userPrivate).values({ userId: subject, verifiedEmail: "counseling-fixture@example.test" });
    const handlersFor = (userId: string) => createCounselingHandlers({
      db: () => db, session: async () => ({ userId, sessionId: userId, status: "active" }),
      now: () => now, reviewer: (id) => id === reviewer,
    });
    const url = "http://localhost/counseling";
    const post = (value: object) => new Request(url, { method: "POST", body: JSON.stringify(value) });
    const response = await handlersFor(subject).create(post({ topic: "Fictional topic", description: "Private test note" }));
    expect(response.status).toBe(201);
    const { data: request } = await response.json();
    const ctx = { params: Promise.resolve({ id: request.id }) };
    const consent = { version: 0, purpose: "animal_behavior_counseling", policyVersion: "2026-11-25-v1", channel: "email", accepted: true };
    expect((await handlersFor(reviewer).consent(post(consent), ctx)).status).toBe(404);
    expect((await handlersFor(subject).consent(post({ ...consent, policyVersion: "old" }), ctx)).status).toBe(422);
    expect((await handlersFor(subject).consent(post(consent), ctx)).status).toBe(201);
    expect((await (await handlersFor(subject).list(new Request(url))).json()).data)
      .toContainEqual(expect.objectContaining({ id: request.id, hasConsent: true }));
    const queue = await (await handlersFor(reviewer).queue(new Request(url))).json();
    expect(queue.data).toContainEqual(expect.objectContaining({ id: request.id }));
    expect(JSON.stringify(queue)).not.toContain("Private test note");
    expect((await handlersFor(reviewer).get(new Request(url), ctx)).status).toBe(404);
    expect((await handlersFor(reviewer).assign(post({ counselorId: counselor, version: 1 }), ctx)).status).toBe(403);
    await db.insert(s.professionalCredentials).values({ userId: counselor, profession: "counselor",
      status: "verified", verifiedBy: reviewer, verifiedAt: now });
    expect((await handlersFor(reviewer).assign(post({ counselorId: counselor, version: 1 }), ctx)).status).toBe(201);
    expect((await (await handlersFor(counselor).get(new Request(url), ctx)).json()).data).toMatchObject({
      contact: { channel: "email", value: "counseling-fixture@example.test" },
    });
    await db.insert(s.outboxEvents).values({ type: "counseling.contact", aggregateId: request.id });
    expect((await handlersFor(reviewer).revoke(post({ version: 2 }), ctx)).status).toBe(404);
    expect((await handlersFor(subject).revoke(post({ version: 2 }), ctx)).status).toBe(200);
    expect((await handlersFor(subject).revoke(post({ version: 2 }), ctx)).status).toBe(200);
    expect((await handlersFor(counselor).get(new Request(url), ctx)).status).toBe(404);
    expect(await db.select().from(s.counselingAssignments).where(eq(s.counselingAssignments.requestId, request.id)))
      .toMatchObject([{ endedAt: now }]);
    expect(await db.select().from(s.outboxEvents).where(eq(s.outboxEvents.aggregateId, request.id))).toMatchObject([{ status: "failed" }]);
  });
});

describe("T31 non-cash support and mother-child records", () => {
  it("records exact units and an independent one-time receipt and disallows a self-relationship", async () => {
    const caretaker = await newUser("sample_in_kind_receiver");
    const donor = await newUser("sample_in_kind_donor");
    const [mother, child] = await db.insert(s.cats).values([{ createdBy: caretaker }, { createdBy: caretaker }]).returning();
    const handlersFor = (userId: string) => createInKindHandlers(() => db, async () => ({ userId, sessionId: userId, status: "active" }));
    const post = (body: object) => new Request("http://localhost/api", {
      method: "POST", headers: { "Idempotency-Key": "sample-pledge-001" }, body: JSON.stringify(body),
    });
    const pledge = { targetKind: "cat", targetId: mother!.id, item: "Fictional supplies", quantity: "1.250", unit: "kg" };
    const [created, repeated] = await Promise.all([handlersFor(donor).pledge(post(pledge)), handlersFor(donor).pledge(post(pledge))]);
    expect(created.status).toBe(201);
    expect(repeated.status).toBe(201);
    const { data } = await created.json();
    expect(data).toMatchObject({ quantity: "1.250", unit: "kg" });
    expect((await repeated.json()).data.id).toBe(data.id);
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    expect((await handlersFor(donor).deliver(post({}), params(data.id))).status).toBe(403);
    const receipts = await Promise.all([handlersFor(caretaker).deliver(post({}), params(data.id)), handlersFor(caretaker).deliver(post({}), params(data.id))]);
    expect(receipts.map(({ status }) => status)).toEqual([200, 200]);
    expect(await db.select().from(s.inKindDeliveries).where(eq(s.inKindDeliveries.pledgeId, data.id))).toHaveLength(1);
    expect((await handlersFor(caretaker).relationship(post({ childCatId: mother!.id }), params(mother!.id))).status).toBe(422);
    expect((await handlersFor(caretaker).relationship(post({ childCatId: child!.id }), params(mother!.id))).status).toBe(201);
    expect((await handlersFor(caretaker).relationship(post({ childCatId: mother!.id }), params(child!.id))).status).toBe(409);
  });
});

describe("T28 adoption and claims", () => {
  it("limits editing and removing missing cat reports to the author",async()=>{
    const owner=await newUser("notice_author");
    const other=await newUser("notice_other");
    const handlers=(userId:string)=>createAdoptionHandlers(()=>db,async()=>({userId,sessionId:userId,status:"active"}));
    const req=(body:object)=>new Request("http://localhost/lost",{method:"POST",body:JSON.stringify(body)});
    const input={type:"lost",description:"private test"};
    const {data}=await (await handlers(owner).lostFound(req(input))).json();
    const ctx={params:Promise.resolve({id:data.id})};
    expect((await publicReports(db)).some(r=>r.id===data.id)).toBe(false);
    const update={...input,version:0,lastSeenAt:"2024-05-01T10:00:00.000Z",description:"public test",
      notice:{name:"test",color:"white",district:"sample",city:"test",marks:"",sex:"unknown",age:"",published:true}};
    expect((await handlers(other).editLostFound(req(update),ctx)).status).toBe(404);
    expect((await handlers(other).deleteLostFound(req({}),ctx)).status).toBe(404);
    expect((await handlers(owner).editLostFound(req(update),ctx)).status).toBe(200);
    expect((await publicReports(db)).find(r=>r.id===data.id)?.description).toBe("public test");
    expect((await handlers(owner).editLostFound(req(update),ctx)).status).toBe(409);
    expect((await (await handlers(owner).ownLostFound(req({}))).json()).data[0]).toMatchObject({description:"public test",version:1});
    expect((await handlers(owner).deleteLostFound(req({}),ctx)).status).toBe(200);
    expect((await publicReports(db)).some(r=>r.id===data.id)).toBe(false);
    const profile={city:"test",district:"sample",experience:"test",conditions:"sample",capacity:1};
    for(const published of [false,true,false]){
      const ready={permanent:true,foster:false,fromDate:null,toDate:null,profile:{...profile,published}};
      expect((await handlers(owner).saveReadiness(req(ready))).status).toBe(200);
      expect((await publicGuardians(db)).some(r=>r.id===owner)).toBe(published);
    }
    expect((await (await handlers(owner).ownLostFound(req({}))).json()).data).toEqual([]);
  });
  it("persists and clears readiness independently for each active account", async () => {
    const first = await newUser("sample_readiness_first");
    const second = await newUser("sample_readiness_second");
    const handlers = (userId: string, status: "active" | "suspended" = "active") =>
      createAdoptionHandlers(() => db, async () => ({ userId, sessionId: userId, status }));
    const url = "http://localhost/api/v1/me/adoption-readiness";
    const read = () => new Request(url);
    const save = (permanent: boolean, foster: boolean, fromDate: string | null = null, toDate: string | null = null) => new Request(url, {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ permanent, foster, fromDate, toDate }),
    });
    expect(await (await handlers(first).readiness(read())).json()).toMatchObject({ data: { permanent: false, foster: false } });
    expect((await handlers(first).saveReadiness(save(true, false))).status).toBe(200);
    expect(await (await handlers(first).readiness(read())).json()).toMatchObject({ data: { permanent: true, foster: false } });
    expect(await (await handlers(second).readiness(read())).json()).toMatchObject({ data: { permanent: false, foster: false } });
    expect((await handlers(first, "suspended").saveReadiness(save(false, true))).status).toBe(403);
    expect((await handlers(first).saveReadiness(save(false, true))).status).toBe(422);
    expect((await handlers(first).saveReadiness(save(false, true, "2026-12-12", "2026-12-09"))).status).toBe(422);
    expect((await handlers(first).saveReadiness(save(false, true, "2026-12-09", "2026-12-12"))).status).toBe(200);
    expect(await (await handlers(first).readiness(read())).json()).toMatchObject({
      data: { permanent: false, foster: true, fromDate: "2026-12-09", toDate: "2026-12-12" },
    });
    expect((await handlers(first).saveReadiness(save(false, false))).status).toBe(200);
    expect(await (await handlers(first).readiness(read())).json()).toMatchObject({ data: { permanent: false, foster: false } });
  });

  it("keeps application and claim details private and blocks acceptance with an open ownership claim", async () => {
    const caretaker = await newUser("sample_adoption_creator");
    const applicant = await newUser("sample_adoption_applicant");
    const claimant = await newUser("sample_ownership_claimant");
    const [cat] = await db.insert(s.cats).values({ createdBy: caretaker, publicCellId: "g0.01:5100:3500" }).returning();
    const handlersFor = (userId: string) => createAdoptionHandlers(() => db, async () => ({ userId, sessionId: userId, status: "active" }), (id) => id === caretaker);
    const url = "http://localhost/adoption";
    const post = (body: object) => new Request(url, { method: "POST", body: JSON.stringify(body) });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    expect((await handlersFor(applicant).create(post({ catId: cat!.id, kind: "permanent" }))).status).toBe(403);
    const listing = await handlersFor(caretaker).create(post({ catId: cat!.id, kind: "permanent" }));
    expect(listing.status).toBe(201);
    const { data: { id: listingId } } = await listing.json();
    const submitted = await handlersFor(applicant).apply(post({ note: "Private sample application" }), params(listingId));
    expect(submitted.status).toBe(201);
    const { data: { id: applicationId } } = await submitted.json();
    expect((await (await handlersFor(claimant).applications(new Request(url), params(listingId))).json()).data).toEqual([]);
    expect((await (await handlersFor(applicant).applicationQueue(new Request(url))).json()).data).toEqual([]);
    expect((await (await handlersFor(caretaker).applicationQueue(new Request(url))).json()).data)
      .toContainEqual(expect.objectContaining({ id: applicationId, privateDetails: { note: "Private sample application" } }));
    const claim = await handlersFor(claimant).claim(post({ catId: cat!.id, note: "Private sample ownership claim" }));
    expect(claim.status).toBe(201);
    const { data: { id: claimId } } = await claim.json();
    const staffQueue = new Request(url + "?review=1");
    expect((await handlersFor(claimant).claims(staffQueue)).status).toBe(403);
    const { data: claimQueue } = await (await handlersFor(caretaker).claims(staffQueue)).json();
    expect(claimQueue).toContainEqual(expect.objectContaining({ id: claimId, status: "open", hasProof: false }));
    expect(JSON.stringify(claimQueue)).not.toContain("Private sample");
    const scopedClaims = new Request(url + "?catId=" + cat!.id);
    expect((await (await handlersFor(caretaker).claims(scopedClaims)).json()).data).toEqual([]);
    expect((await (await handlersFor(claimant).claims(scopedClaims)).json()).data)
      .toMatchObject([{ id: claimId, status: "open", version: 0 }]);
    expect((await handlersFor(caretaker).claims(new Request(scopedClaims.url + "&review=1"))).status).toBe(422);
    expect((await handlersFor(applicant).claimDetail(new Request(url), params(claimId))).status).toBe(404);
    expect((await handlersFor(caretaker).claimDetail(new Request(url), params(claimId))).status).toBe(200);
    const accept = () => handlersFor(caretaker).decision(post({ version: 0, decision: "accept", reason: "Sample review" }), params(applicationId));
    expect((await accept()).status).toBe(409);
    const publicList = await (await handlersFor(claimant).list(new Request(url))).json();
    expect(publicList.data).toContainEqual(expect.objectContaining({ id: listingId }));
    expect(JSON.stringify(publicList)).not.toContain("Private sample");
    expect((await handlersFor(applicant).decideClaim(post({ version: 0, decision: "reject" }), params(claimId))).status).toBe(404);
    expect((await handlersFor(caretaker).decideClaim(post({ version: 0, decision: "reject" }), params(claimId))).status).toBe(200);
    expect((await accept()).status).toBe(200);
    expect(await listOwnCatApplications(db, cat!.id, claimant)).toEqual([]);
    expect(await listOwnCatApplications(db, cat!.id, caretaker)).toEqual([]);
    expect(await listOwnCatApplications(db, cat!.id, applicant)).toMatchObject([{
      id: applicationId, listingId, status: "accepted", listingStatus: "closed", decisionReason: "Sample review",
    }]);
    const plan = (actor: string, fromDate = "2099-12-01", toDate?: string) =>
      handlersFor(actor).planPlacement(post({ fromDate, toDate }), params(applicationId));
    expect((await plan(applicant)).status).toBe(404);
    expect((await plan(caretaker, "2099-12-01", "2099-12-03")).status).toBe(422);
    const plans = await Promise.all([plan(caretaker), plan(caretaker)]);
    expect(plans.map(({ status }) => status).sort()).toEqual([200, 201]);
    const [firstPlan, secondPlan] = await Promise.all(plans.map((response) => response.json()));
    expect(firstPlan.data).toEqual(secondPlan.data);
    expect((await plan(caretaker, "2099-12-02")).status).toBe(409);
    expect(await listOwnCatApplications(db, cat!.id, applicant)).toMatchObject([{ placementId: firstPlan.data.id }]);
    const staysFor = (userId: string) => createPlacementHandlers(() => db,
      async () => ({ userId, sessionId: userId, status: "active" }), () => new Date()).ownStays(new Request(url));
    expect((await (await staysFor(claimant)).json()).data).toEqual([]);
    const { data: ownStays } = await (await staysFor(applicant)).json();
    expect(ownStays).toEqual([{ id: firstPlan.data.id, kind: "permanent", fromDate: "2099-12-01", toDate: null,
      status: "accepted", role: "caregiver", catNames: [] }]);
    const planned = params(firstPlan.data.id);
    const careAt = (userId: string, instant: string) => createPlacementCareHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => new Date(instant),
    );
    const before = careAt(caretaker, "2099-11-30T20:29:59Z");
    const due = careAt(caretaker, "2099-11-30T20:30:00Z");
    expect((await (await before.detail(new Request(url), planned)).json()).data.handoverWindow).toBe("early");
    expect((await before.handover(post({ version: 0 }), planned)).status).toBe(409);
    expect((await (await due.detail(new Request(url), planned)).json()).data.handoverWindow).toBe("open");
    expect((await due.handover(post({ version: 0 }), planned)).status).toBe(200);
    const receiver = careAt(applicant, "2099-11-30T20:32:00Z");
    expect((await receiver.handover(post({ version: 0 }), planned)).status).toBe(409);
    expect((await (await receiver.handover(post({ version: 1 }), planned)).json()).data.status).toBe("in_care");
    const date = "2099-12-02";
    expect((await receiver.proposeFollowup(post({ scheduledDate: date }), planned)).status).toBe(404);
    const proposals = await Promise.all([due.proposeFollowup(post({ scheduledDate: date }), planned),
      due.proposeFollowup(post({ scheduledDate: date }), planned)]);
    expect(proposals.map(({ status }) => status).sort()).toEqual([200, 201]);
    const [proposal, retry] = await Promise.all(proposals.map((response) => response.json()));
    expect(proposal.data.id).toBe(retry.data.id);
    const followup = { params: Promise.resolve({ id: firstPlan.data.id, followupId: proposal.data.id }) };
    const outcome = { action: "complete", version: 1, outcome: "stable", note: "Sample private follow-up" };
    expect((await receiver.updateFollowup(post({ ...outcome, version: 0 }), followup)).status).toBe(409);
    expect((await due.updateFollowup(post({ action: "agree", version: 0 }), followup)).status).toBe(403);
    expect((await receiver.updateFollowup(post({ action: "agree", version: 0 }), followup)).status).toBe(200);
    expect((await receiver.updateFollowup(post(outcome), followup)).status).toBe(422);
    const after = careAt(applicant, "2099-12-02T10:00:00Z");
    expect((await after.updateFollowup(post(outcome), followup)).status).toBe(200);
    expect((await (await due.followups(new Request(url), planned)).json()).data).toMatchObject([
      { id: proposal.data.id, status: "completed", note: "Sample private follow-up" },
    ]);
    expect((await careAt(claimant, "2099-12-02T10:00:00Z").followups(new Request(url), planned)).status).toBe(404);
    const second = await (await due.proposeFollowup(post({ scheduledDate: "2099-12-03" }), planned)).json();
    const nextFollowup = { params: Promise.resolve({ id: firstPlan.data.id, followupId: second.data.id }) };
    expect((await receiver.updateFollowup(post({ action: "agree", version: 0 }), nextFollowup)).status).toBe(200);
    expect((await due.updateFollowup(post({ action: "revoke", version: 1 }), nextFollowup)).status).toBe(200);
    expect((await careAt(applicant, "2099-12-03T10:00:00Z").updateFollowup(post({ ...outcome, version: 2 }), nextFollowup)).status).toBe(409);
  });
});

describe("T28 caregiver requests and capacity", () => {
  it("ends foster care only when both parties confirm the eligible destination", async () => {
    const requester = await newUser("sample_transfer_requester");
    const former = await newUser("sample_transfer_former");
    const next = await newUser("sample_transfer_next");
    const [cat] = await db.insert(s.cats).values({ createdBy: requester }).returning();
    const [listing] = await db.insert(s.adoptionListings).values({ catId: cat!.id, kind: "foster", createdBy: requester }).returning();
    const [first, second] = await db.insert(s.adoptionApplications).values([
      { listingId: listing!.id, applicantId: former }, { listingId: listing!.id, applicantId: next },
    ]).returning();
    const now = new Date("2026-12-06T10:00:00Z");
    const [source, destination] = await db.insert(s.placements).values([
      { kind: "foster", applicationId: first!.id, requesterId: requester, caregiverId: former, fromDate: "2026-12-01",
        toDate: "2026-12-07", status: "in_care", caregiverHandoverAt: now, requesterHandoverAt: now },
      { kind: "foster", applicationId: second!.id, requesterId: requester, caregiverId: next, fromDate: "2026-12-07", toDate: "2026-12-10" },
    ]).returning();
    await db.insert(s.placementCats).values([
      { placementId: source!.id, catId: cat!.id, period: "[2026-12-01,2026-12-07)" },
      { placementId: destination!.id, catId: cat!.id, period: "[2026-12-07,2026-12-10)" },
    ]);
    const care = (userId: string, at = now) => createPlacementCareHandlers(() => db,
      async () => ({ userId, sessionId: userId, status: "active" }), () => at);
    const url = "http://localhost/placements";
    const context = { params: Promise.resolve({ id: source!.id }) };
    const end = (actor: string, version: number, destinationId?: string) => care(actor).end(new Request(url, {
      method: "POST", body: JSON.stringify({ version, outcome: "transferred", destinationId }),
    }), context);
    const detail = async (actor: string) => (await care(actor).detail(new Request(url), context)).json();
    await db.insert(s.healthRecords).values({
      catId: cat!.id, authorId: requester, source: "vet", category: "care_instruction",
      occurredAt: now, details: { note: "Synthetic instruction for transfer access test" }, visibility: "private",
    });
    const destinationContext = { params: Promise.resolve({ id: destination!.id }) };
    const readInstructions = (actor: string, target = context) => care(actor).instructions(new Request(url), target);
    const initialInstructions = await readInstructions(former);
    expect((await initialInstructions.json()).data).toEqual([
      expect.objectContaining({ note: "Synthetic instruction for transfer access test" }),
    ]);
    expect((await readInstructions(next)).status).toBe(404);
    expect((await readInstructions(next, destinationContext)).status).toBe(404);
    expect((await detail(former)).data.transferDestinations).toEqual([{ id: destination!.id, fromDate: "2026-12-07", toDate: "2026-12-10" }]);
    expect((await end(former, 0)).status).toBe(422);
    expect((await end(former, 0, source!.id)).status).toBe(409);
    expect((await end(next, 0, destination!.id)).status).toBe(404);
    expect((await (await end(former, 0, destination!.id)).json()).data.status).toBe("in_care");
    expect((await readInstructions(former)).status).toBe(200);
    expect((await (await end(requester, 1, destination!.id)).json()).data.status).toBe("ended");
    expect((await readInstructions(former)).status).toBe(404);
    expect((await readInstructions(next, destinationContext)).status).toBe(404);
    expect((await detail(requester)).data.transferPlacementId).toBe(destination!.id);
    expect((await detail(former)).data.transferPlacementId).toBeNull();
    expect((await db.select().from(s.placements).where(eq(s.placements.id, destination!.id)))[0]?.status).toBe("accepted");
    const nextDay = new Date("2026-12-07T10:00:00Z");
    const handover = (actor: string, version: number) => care(actor, nextDay).handover(new Request(url, {
      method: "POST", body: JSON.stringify({ version }),
    }), destinationContext);
    expect((await handover(next, 0)).status).toBe(200);
    expect((await care(next, nextDay).instructions(new Request(url), destinationContext)).status).toBe(404);
    const activated = await handover(requester, 1);
    expect((await activated.json()).data.status).toBe("in_care");
    const transferred = await care(next, nextDay).instructions(new Request(url), destinationContext);
    expect((await transferred.json()).data).toEqual([
      expect.objectContaining({ note: "Synthetic instruction for transfer access test" }),
    ]);
  });

  it("lists reviewed caregiver content without private fields and serializes the final available place", async () => {
    const caregiver = await newUser("sample_placement_caregiver");
    const first = await newUser("sample_placement_first");
    const second = await newUser("sample_placement_second");
    const reviewer = await newUser("sample_placement_reviewer");
    const session = (userId: string) => async () => ({ userId, sessionId: userId, status: "active" as const });
    const handlersFor = (userId: string) => createCaregiverHandlers({ db: () => db, session: session(userId),
      reviewer: (id) => id === reviewer, secret: () => "fictional-cursor-secret" });
    const placement = (userId: string) => createPlacementHandlers(() => db, session(userId), () => new Date("2026-04-01T10:00:00Z"));
    const url = "http://localhost/caregiver";
    const post = (body: object, key = "sample-placement-key") => new Request(url, { method: "POST",
      headers: { "Idempotency-Key": key }, body: JSON.stringify(body) });
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const profileResponse = await handlersFor(caregiver).save(post({
      serviceKinds: ["foster"], modes: ["host_home"], publicCellId: "g0.01:5100:3500", publicAreaLabel: "Sample district",
      capacity: 1, pricing: { type: "free" }, home: { otherPets: false, children: false, postOpCare: false, medication: [] },
    }));
    expect(profileResponse.status).toBe(200);
    const { data: profile } = await profileResponse.json();
    expect((await handlersFor(caregiver).availability(post({ version: 0, weekdays: [1, 2, 3, 4, 5, 6, 7], windows: [{ from: "2026-04-07", to: "2026-04-08", closed: true }] }))).status).toBe(200);
    expect((await handlersFor(caregiver).submit(post({ version: 1 }))).status).toBe(200);
    expect((await handlersFor(reviewer).moderate(post({ version: 2, decision: "publish", reason: "Content reviewed" }), params(profile.id))).status).toBe(200);
    const published = await (await handlersFor(first).browse(new Request(url + "?kind=foster&from=2026-04-03&to=2026-04-06"))).json();
    const visible = published.data.find((row: { id: string }) => row.id === profile.id);
    expect(visible).toMatchObject({ trust: { platformVerified: false, reviewsCount: 0, averageRating: null } });
    expect(visible).not.toHaveProperty("userId");
    expect(visible).not.toHaveProperty("location");
    const browse = (query: string) => handlersFor(first).browse(new Request(url + "?" + query));
    const viewport = await (await browse("bbox=51,35,51.01,35.01&kind=foster&from=2026-04-03&to=2026-04-06")).json();
    expect(viewport.data).toContainEqual(expect.objectContaining({
      id: profile.id, publicArea: { cellId: "g0.01:5100:3500", label: "Sample district", approximate: true, center: [51.005, 35.005] },
    }));
    const elsewhere = await (await browse("bbox=51.02,35,51.03,35.01")).json();
    expect(elsewhere.data).not.toContainEqual(expect.objectContaining({ id: profile.id }));
    const unavailable = await (await browse("bbox=51,35,51.01,35.01&from=2026-04-07&to=2026-04-08")).json();
    expect(unavailable.data).not.toContainEqual(expect.objectContaining({ id: profile.id }));
    expect((await browse("bbox=51,35,55,36")).status).toBe(422);
    expect((await browse("bbox=51,35,51.01,35.01&area=g0.01:5100:3500")).status).toBe(422);
    const [catA, catB] = await db.insert(s.cats).values([{ createdBy: first }, { createdBy: second }]).returning();
    const ask = (userId: string, id: string, key: string) => placement(userId).request(post({
      caregiverId: profile.id, catIds: [id], kind: "foster", mode: "host_home", from: "2026-04-03", to: "2026-04-06",
    }, key));
    const [a, b] = await Promise.all([ask(first, catA!.id, "sample-placement-one"), ask(second, catB!.id, "sample-placement-two")]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const [aa, bb] = await Promise.all([a.json(), b.json()]);
    const decided = await Promise.all([aa.data.id, bb.data.id].map((id) =>
      placement(caregiver).decide(post({ decision: "accept", version: 0 }), params(id))));
    expect(decided.map(({ status }) => status).sort()).toEqual([200, 409]);
    const deniedList = await (await placement(reviewer).list(new Request(url))).json();
    expect(deniedList.data).toEqual([]);
    const caregiverList = await (await placement(caregiver).list(new Request(url))).json();
    expect(caregiverList.data).toHaveLength(2);
    expect(caregiverList.data.filter((row: { placementId: string | null }) => row.placementId)).toHaveLength(1);
    const saved = await db.select().from(s.placements).where(eq(s.placements.caregiverId, caregiver));
    expect(saved).toHaveLength(1);
    const stay = saved[0]!;
    const pendingId = [aa.data.id, bb.data.id].find((id) => id !== stay.requestId)!;
    const closedDay = await (await handlersFor(first).browse(new Request(url + "?kind=foster&from=2026-04-07&to=2026-04-08"))).json();
    expect(closedDay.data.some((row: { id: string }) => row.id === profile.id)).toBe(false);
    await expirePlacementRequests(db, new Date("2026-04-03T00:00:00Z"));
    expect(await db.select().from(s.placementRequests).where(eq(s.placementRequests.id, pendingId)))
      .toMatchObject([{ status: "expired", version: 1 }]);
    const contact = (userId: string) => createPlacementContactHandlers(() => db, session(userId), () => new Date("2026-04-04T10:00:00Z"));
    const contactCtx = params(stay.id);
    const readContact = (userId: string) => contact(userId).get(new Request(url), contactCtx);
    expect((await readContact(reviewer)).status).toBe(404);
    expect((await (await readContact(stay.requesterId)).json()).data).toEqual({ address: null, phone: null });
    expect((await contact(stay.requesterId).change(post({ scope: "address", allowed: true, address: "Fictional address" }), contactCtx)).status).toBe(403);
    await db.insert(s.userPrivate).values({ userId: caregiver, verifiedPhone: "+12025550123" });
    expect((await contact(caregiver).change(post({ scope: "phone", allowed: true }), contactCtx)).status).toBe(200);
    expect((await contact(caregiver).change(post({ scope: "address", allowed: true, address: "Fictional care address" }), contactCtx)).status).toBe(200);
    expect((await (await readContact(stay.requesterId)).json()).data).toEqual({ address: "Fictional care address", phone: "+12025550123" });
    expect((await contact(caregiver).change(post({ scope: "address", allowed: false }), contactCtx)).status).toBe(200);
    expect((await (await readContact(stay.requesterId)).json()).data.address).toBeNull();
    const care = (userId: string) => createPlacementCareHandlers(
      () => db, session(userId), () => new Date("2026-04-04T10:00:00Z"),
    );
    const context = params(stay.id);
    expect((await care(caregiver).handover(post({ version: 0 }), context)).status).toBe(200);
    const report = { note: "Fictional care note", checklist: { food: true, water: true, litter: true, medication: false } };
    expect((await care(caregiver).report(post(report), context)).status).toBe(409);
    const confirmed = await care(stay.requesterId).handover(post({ version: 1 }), context);
    expect((await confirmed.json()).data).toMatchObject({ status: "in_care", version: 2 });
    const [proof] = await db.insert(s.media).values({
      ownerId: caregiver, mime: "image/jpeg", sizeBytes: 1, storageKey: "sample/private-claim-proof", status: "ready",
    }).returning();
    const missingAdoption = await care(caregiver).end(post({ version: 2, outcome: "adopted" }), context);
    expect(missingAdoption.status).toBe(409);
    expect((await missingAdoption.json()).error.message).toContain("ابتدا درخواست سرپرستی دائم");
    const [placedCat] = await db.select().from(s.placementCats).where(eq(s.placementCats.placementId, stay.id));
    const [adoptionListing] = await db.insert(s.adoptionListings).values({
      catId: placedCat!.catId, kind: "permanent", status: "closed", createdBy: stay.requesterId,
    }).returning({ id: s.adoptionListings.id });
    await db.insert(s.adoptionApplications).values({
      listingId: adoptionListing!.id, applicantId: caregiver, status: "accepted", reviewedBy: stay.requesterId,
    });
    const proposal = await care(caregiver).end(post({ version: 2, outcome: "adopted" }), context);
    expect((await proposal.json()).data).toMatchObject({ status: "in_care", version: 3, awaitingOtherParty: true });
    await db.insert(s.ownershipClaims).values({ catId: placedCat!.catId, claimantId: caregiver, proofMediaId: proof!.id });
    const blocked = await care(stay.requesterId).end(post({ version: 3, outcome: "adopted" }), context);
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.message).toContain("تا تعیین تکلیف ادعای مالکیت");
    expect((await care(caregiver).end(post({ version: 3, outcome: "adopted" }), context)).status).toBe(409);
    expect(await db.select().from(s.placements).where(eq(s.placements.id, stay.id)))
      .toMatchObject([{ status: "in_care", version: 3, endedAt: null }]);
    expect(await db.select().from(s.placementCats).where(eq(s.placementCats.placementId, stay.id)))
      .toMatchObject([{ active: true }]);
    expect((await care(caregiver).report(post({ ...report, mediaIds: [proof!.id] }), context)).status).toBe(409);
    expect((await care(caregiver).report(post(report), context)).status).toBe(201);
    expect((await care(caregiver).report(post(report), context)).status).toBe(409);
    expect((await care(reviewer).reports(new Request(url), context)).status).toBe(404);
    expect((await care(caregiver).end(post({ version: 3, outcome: "terminated_early" }), context)).status).toBe(422);
    const agreed = await care(caregiver).end(post({ version: 3, outcome: "terminated_early", reason: "availability" }), context);
    expect((await agreed.json()).data).toMatchObject({ status: "in_care", awaitingOtherParty: true });
    const ended = await care(stay.requesterId).end(post({ version: 4, outcome: "terminated_early", reason: "mutual_agreement" }), context);
    expect((await ended.json()).data).toMatchObject({ status: "ended", awaitingOtherParty: false });
    expect(await db.select().from(s.placementCats).where(eq(s.placementCats.placementId, stay.id))).toMatchObject([{ active: false }]);
    const afterContactGrace = createPlacementContactHandlers(
      () => db, session(stay.requesterId), () => new Date("2026-04-11T10:00:00Z"),
    );
    expect((await afterContactGrace.get(new Request(url), contactCtx)).status).toBe(404);
    const requesterReview = await care(stay.requesterId).review(post({ rating: 5, body: "Fictional review" }), context);
    expect((await requesterReview.json()).data.status).toBe("pending");
    const whileBlind = await (await handlersFor(first).browse(new Request(url))).json();
    expect(whileBlind.data.find((row: { id: string }) => row.id === profile.id).trust.reviewsCount).toBe(0);
    expect((await care(stay.requesterId).review(post({ rating: 4 }), context)).status).toBe(409);
    const secondReview = await care(caregiver).review(post({ rating: 4 }), context);
    expect((await secondReview.json()).data.status).toBe("published");
    const updated = await (await handlersFor(first).browse(new Request(url))).json();
    expect(updated.data.find((row: { id: string }) => row.id === profile.id).trust)
      .toMatchObject({ reviewsCount: 1, averageRating: null, completedPlacements: 1, platformVerified: false });
    const endedAt = new Date("2026-04-04T10:00:00Z");
    const period = { fromDate: "2026-04-03", toDate: "2026-04-06" };
    const completedRequests = await db.insert(s.placementRequests).values([first, second].map((requesterId) => ({
      ...period, requesterId, caregiverProfileId: profile.id, kind: "foster" as const, mode: "host_home" as const,
      status: "accepted" as const, idempotencyKey: "fixture-completed-for-review",
    }))).returning();
    const completedStays = await db.insert(s.placements).values(completedRequests.map((request) => ({
      ...period, requestId: request.id, requesterId: request.requesterId, caregiverId: caregiver,
      kind: "foster" as const, mode: "host_home" as const, status: "ended" as const,
      endOutcome: "terminated_early" as const, endedAt, caregiverHandoverAt: endedAt, requesterHandoverAt: endedAt,
    }))).returning();
    const firstCompletedStay = completedStays.find((item) => item.requesterId === first)!;
    expect((await care(reviewer).review(post({ rating: 1 }), params(firstCompletedStay.id))).status).toBe(404);
    for (const completedStay of completedStays) {
      const response = await care(completedStay.requesterId).review(post({ rating: 2 }), params(completedStay.id));
      expect(response.status).toBe(201);
      expect((await response.json()).data.status).toBe("pending");
    }
    const publicReviews = () => handlersFor(first).reviews(new Request(url), params(profile.id)).then((response) => response.json());
    await publishDuePlacementReviews(db, new Date("2026-04-18T09:59:59.999Z"));
    expect((await publicReviews()).data).toHaveLength(1);
    const deadline = new Date("2026-04-18T10:00:00Z");
    await publishDuePlacementReviews(db, deadline);
    await publishDuePlacementReviews(db, new Date("2026-04-19T10:00:00Z"));
    const publishedReviews = (await publicReviews()).data;
    expect(publishedReviews).toHaveLength(3);
    expect(publishedReviews.filter((item: { rating: number }) => item.rating === 2)).toEqual([
      expect.objectContaining({ publishedAt: deadline.toISOString() }),
      expect.objectContaining({ publishedAt: deadline.toISOString() }),
    ]);
    const lateCare = createPlacementCareHandlers(() => db, session(caregiver), () => deadline);
    expect((await lateCare.review(post({ rating: 1 }), params(firstCompletedStay.id))).status).toBe(409);
    const trust = async () => (await (await handlersFor(first).browse(new Request(url))).json()).data
      .find((row: { id: string }) => row.id === profile.id).trust;
    expect(await trust()).toMatchObject({ reviewsCount: 3, averageRating: 3 });
    const hiddenReview = publishedReviews.find((item: { rating: number }) => item.rating === 2);
    await db.update(s.placementReviews).set({ status: "hidden" }).where(eq(s.placementReviews.id, hiddenReview.id));
    expect((await publicReviews()).data).not.toContainEqual(expect.objectContaining({ id: hiddenReview.id }));
    expect(await trust()).toMatchObject({ reviewsCount: 2, averageRating: null });
    const [newCat] = await db.insert(s.cats).values({ createdBy: first }).returning({ id: s.cats.id });
    const pending = await ask(first, newCat!.id, "sample-placement-after-end");
    expect(pending.status).toBe(201);
    const { data: nextRequest } = await pending.json();
    const accepted = await placement(caregiver).decide(post({ decision: "accept", version: 0 }, "sample-placement-suspension-accept"), params(nextRequest.id));
    expect(accepted.status).toBe(200);
    const [nextStay] = await db.select().from(s.placements).where(eq(s.placements.requestId, nextRequest.id));
    expect((await handlersFor(reviewer).moderate(post({ version: 3, decision: "suspend", reason: "Sample suspension" }), params(profile.id))).status).toBe(200);
    const hidden = await (await handlersFor(first).browse(new Request(url))).json();
    expect(hidden.data).not.toContainEqual(expect.objectContaining({ id: profile.id }));
    expect((await ask(second, catB!.id, "sample-while-suspended")).status).toBe(409);
    const flagged = new Request(url + "?suspended=1");
    expect((await handlersFor(first).reviewQueue(flagged)).status).toBe(403);
    const { data: watch } = await (await handlersFor(reviewer).reviewQueue(flagged)).json();
    expect(watch).toEqual([{ id: nextStay!.id, profileId: profile.id, status: "accepted", from: "2026-04-03", to: "2026-04-06" }]);
    const nextContext = params(nextStay!.id);
    expect((await care(caregiver).handover(post({ version: 0 }), nextContext)).status).toBe(200);
    expect((await care(first).handover(post({ version: 1 }), nextContext)).status).toBe(200);
    const [closedListing] = await db.insert(s.adoptionListings).values({
      catId: newCat!.id, kind: "permanent", status: "closed", createdBy: first,
    }).returning({ id: s.adoptionListings.id });
    await db.insert(s.adoptionApplications).values({
      listingId: closedListing!.id, applicantId: caregiver, status: "accepted", reviewedBy: first,
    });
    const firstConfirmation = await care(caregiver).end(post({ version: 2, outcome: "adopted" }), nextContext);
    expect((await firstConfirmation.json()).data).toMatchObject({ status: "in_care", version: 3, awaitingOtherParty: true });
    const finalConfirmation = await care(first).end(post({ version: 3, outcome: "adopted" }), nextContext);
    expect((await finalConfirmation.json()).data).toMatchObject({ status: "ended", version: 4, awaitingOtherParty: false });
    expect(await db.select().from(s.placements).where(eq(s.placements.id, nextStay!.id)))
      .toMatchObject([{ endOutcome: "adopted", status: "ended" }]);
    expect(await db.select().from(s.placementCats).where(eq(s.placementCats.placementId, nextStay!.id)))
      .toMatchObject([{ active: false }]);
    expect((await (await handlersFor(reviewer).reviewQueue(flagged)).json()).data).toEqual([]);
  });
});

describe("T39 veterinary offers", () => {
  it("uses separate online queues and checks the doctor's shift before accepting an offer", async () => {
    const owner = await newUser("queue_owner");
    const doctor = await newUser("queue_doctor");
    let timestamp = new Date("2026-12-18T07:30:00Z");
    await db.insert(s.professionalCredentials).values({
      userId: doctor, profession: "veterinarian", status: "verified", verifiedBy: owner, verifiedAt: timestamp,
    });
    await db.insert(s.visitHours).values({
      ownerId: doctor, doctorId: doctor, settings: {
        online: { from: "10:00", to: "12:00" }, onlineOwned: { from: "13:00", to: "15:00" },
        local: null, base: "", areas: [],
      },
    });
    const rows = await db.insert(s.veterinaryRequests).values([
      { requesterId: owner, subject: "Street sample", privateDescription: "Private", onlineKind: "street" },
      { requesterId: owner, subject: "Owned sample", privateDescription: "Private", onlineKind: "owned" },
    ]).returning();
    const street = rows.find(row=>row.onlineKind==="street")!;
    const owned = rows.find(row=>row.onlineKind==="owned")!;
    const handler = createVeterinaryHandlers(()=>db,async()=>({userId:doctor,sessionId:doctor,status:"active"}),()=>timestamp);
    const url = "http://localhost/veterinary?mode=online";
    const queue = async () => (await (await handler.queue(new Request(url))).json()).data.map((row: {id:string})=>row.id);
    const offer = (id: string) => handler.offer(new Request(url, { method: "POST", body: JSON.stringify({message:"Sample offer"}) }),
      {params:Promise.resolve({id})});
    expect(await queue()).toContain(street.id);
    expect(await queue()).not.toContain(owned.id);
    expect((await offer(owned.id)).status).toBe(403);
    timestamp = new Date("2026-12-18T10:30:00Z");
    expect(await queue()).not.toContain(street.id);
    expect(await queue()).toContain(owned.id);
    expect((await offer(owned.id)).status).toBe(201);
  });
  it("expires private visit files and lets only the selected doctor retain photos", async () => {
    const owner = await newUser("visit_files_owner");
    const doctor = await newUser("visit_files_doctor");
    let now = new Date();
    await db.insert(s.professionalCredentials).values({
      userId: doctor, profession: "veterinarian", status: "verified", verifiedBy: owner, verifiedAt: now,
    });
    const files = await db.insert(s.media).values(["image/jpeg", "application/pdf", "video/quicktime"].map((mime, index) => ({
      ownerId: owner, mime, storageKey: `private/visits/retention-test-${index}`, sizeBytes: 3, status: "visit_ready" as const,
    }))).returning();
    const as = (actor: string) => createVeterinaryHandlers(() => db,
      async () => ({ userId: actor, sessionId: actor, status: "active" }), () => now,
      () => ({ read: async () => Uint8Array.of(1, 2, 3) }));
    const request = new Request("http://localhost/veterinary");
    const response = await as(owner).create(new Request(request, { method: "POST", body: JSON.stringify({
      subject: "Retention test", description: "Private test files", mediaIds: files.map(file => file.id),
    }) }));
    expect(response.status).toBe(201);
    const { data: { id } } = await response.json();
    const context = { params: Promise.resolve({ id }) };
    expect((await as(owner).extendPhotos(request, context)).status).toBe(404);
    expect((await as(doctor).extendPhotos(request, context)).status).toBe(404);
    await db.update(s.veterinaryRequests).set({ acceptedVeterinarianId: doctor }).where(eq(s.veterinaryRequests.id, id));
    const detail = async () => (await (await as(doctor).detail(request, context)).json()).data;
    const original = await detail();
    expect(original.attachments).toHaveLength(3);
    expect(original.canExtendPhotos).toBe(true);
    expect((await as(doctor).extendPhotos(request, context)).status).toBe(200);
    const archived = await detail();
    const deadline = (kind: string, value: typeof archived) => value.attachments.find((file: {kind: string}) => file.kind === kind).expiresAt;
    expect(Date.parse(deadline("image", archived)) - Date.parse(deadline("image", original))).toBe(335 * 86400000);
    expect(deadline("document", archived)).toBe(deadline("document", original));
    expect(deadline("video", archived)).toBe(deadline("video", original));
    const video = files.find(file => file.mime === "video/quicktime")!;
    const imageContext = { params: Promise.resolve({ id, mediaId: video.id }) };
    const download = await as(doctor).image(request, imageContext);
    expect(download.headers.get("content-disposition")).toContain("attachment");
    now = new Date(deadline("video", original));
    expect((await as(owner).image(request, imageContext)).status).toBe(404);
    const removed: string[] = [];
    await cleanVisitAttachments(db, { remove: async key => { removed.push(key); } }, now);
    expect(removed).toEqual([video.storageKey]);
    expect((await detail()).attachments).toHaveLength(2);
  });
  it("keeps pet passports private and leaves paid online visits out of the free queue", async () => {
    const owner = await newUser("passport_owner");
    const other = await newUser("passport_other");
    const pet = await registerPet(db, owner, { name: "نمونه خانگی", age: "adult", sex: "female", markings: "" });
    expect(await listPets(db, owner)).toEqual([pet]);
    expect(await listPets(db, other)).toEqual([]);
    const asUser = (userId: string) => createVeterinaryHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => new Date(),
    );
    const post = (body: object) => new Request("http://localhost/veterinary", {
      method: "POST", body: JSON.stringify({ subject: "Sample visit", description: "Private details", ...body }),
    });
    expect((await asUser(owner).create(post({ onlineKind: "owned", catId: pet.id }))).status).toBe(503);
    expect((await asUser(owner).create(post({ catId: pet.id }))).status).toBe(503);
    expect((await asUser(owner).create(post({ onlineKind: "street", catId: pet.id }))).status).toBe(404);
    expect((await asUser(other).create(post({ catId: pet.id }))).status).toBe(404);
    expect((await asUser(owner).create(post({ onlineKind: "street" }))).status).toBe(201);
  });
  it.each(["home","neighborhood"])("shares a %s visit point only with the selected volunteer during a visit", async (place)=>{
    const requester = await newUser("ask_"+place);
    const vet = await newUser("vet_"+place);
    const now = new Date();
    await db.insert(s.professionalCredentials).values({userId:vet, profession:"veterinarian", status:"verified", verifiedBy:requester, verifiedAt:now});
    const asUser=(userId:string)=>createVeterinaryHandlers(()=>db,async()=>({userId,sessionId:userId,status:"active"}),()=>now);
    const get=()=>new Request("http://localhost/veterinary");
    const post=(body:object)=>new Request(get(),{method:"POST",body:JSON.stringify(body)});
    const visit={place,area:"Sample district",window:"Tomorrow afternoon",meetingPoint:"Private point 123"};
    const input={subject:"Visit",description:"Private detail",visit};
    expect((await asUser(requester).create(post({...input,visit:{...visit,meetingPoint:""}}))).status).toBe(422);
    const {data:row}=await (await asUser(requester).create(post(input))).json();
    const history=async(mode="in-person")=>(await (await asUser(requester).mine(new Request(get().url+"?mode="+mode))).json()).data;
    expect(await history("online")).toEqual([]);
    expect(await history()).toMatchObject([{id:row.id,status:"waiting",role:"requester",place}]);
    expect(JSON.stringify(await history())).not.toContain(visit.meetingPoint);
    const context={params:Promise.resolve({id:row.id})};
    const {data:queue}=await (await asUser(vet).queue(get())).json();
    expect(queue).toContainEqual(expect.objectContaining({id:row.id,place,area:visit.area,window:visit.window}));
    expect(JSON.stringify(queue)).not.toContain(visit.meetingPoint);
    expect((await asUser(vet).detail(get(),context)).status).toBe(404);
    const message="Available at 3pm";
    expect((await asUser(vet).offer(post({message}),context)).status).toBe(422);
    const {data:offer}=await (await asUser(vet).offer(post({message,volunteer:true}),context)).json();
    expect(await history()).toMatchObject([{status:"offered"}]);
    expect((await asUser(requester).accept(post({offerId:offer.id,version:0}),context)).status).toBe(200);
    expect(await history()).toMatchObject([{status:"in_progress"}]);
    const read=async()=> (await (await asUser(vet).detail(get(),context)).json()).data;
    expect(await read()).toMatchObject({meetingPoint:visit.meetingPoint,acceptedMessage:message});
    const prescription={medicines:[{name:"Demo",amount:"Test",interval:8,count:3}],revisit:new Date(now.getTime()+86400000).toISOString()};
    expect((await asUser(requester).recordResult(post({note:"Completed",version:1,prescription}),context)).status).toBe(404);
    expect((await asUser(vet).recordResult(post({note:"Completed",version:1,prescription}),context)).status).toBe(201);
    expect((await read()).result.prescription).toEqual(prescription);
    const follow=await db.select().from(s.visitReminders).where(eq(s.visitReminders.requestId,row.id));
    expect(follow).toMatchObject([{userId:requester,item:-1}]);
    const schedule={requestId:row.id,start:new Date(Date.now()+60000).toISOString()};
    await expect(schedulePrescription(db,vet,schedule)).rejects.toMatchObject({code:"NOT_FOUND"});
    await Promise.all([schedulePrescription(db,requester,schedule),schedulePrescription(db,requester,schedule)]);
    const events=await db.select().from(s.visitReminders).where(eq(s.visitReminders.requestId,row.id));
    expect(events).toHaveLength(4);
    expect(events.find(e=>e.sequence===2)?.dueAt.getTime()).toBe(Date.parse(schedule.start)+16*3600000);
    expect(await practiceHistory(db,vet)).toMatchObject([{clientId:requester,hasRx:true}]);
    await db.insert(s.visitHours).values({ownerId:vet,doctorId:vet,settings:{base:"ونک",areas:["ونک"],online:null,local:{from:"00:00",to:"23:59"}}});
    expect(await available(db,requester,"ونک",new Date("2026-12-01T10:00:00Z"))).toContainEqual(expect.objectContaining({doctor:vet,distance:0,available:true}));
    expect((await available(db,requester,"نارمک",now)).some(d=>d.doctor===vet)).toBe(false);
    expect((await read()).meetingPoint).toBeNull();
    expect(await history()).toMatchObject([{status:"completed"}]);
  });
  it("limits the queue to verified veterinarians and atomically accepts one offer", async () => {
    const requester = await newUser("sample_vet_requester");
    const first = await newUser("sample_vet_offer_first");
    const second = await newUser("sample_vet_offer_second");
    const now = new Date();
    await db.insert(s.professionalCredentials).values([first, second].map((userId) => ({
      userId, profession: "veterinarian" as const, status: "verified" as const, verifiedBy: requester, verifiedAt: now,
    })));
    await db.insert(s.visitHours).values([first, second].map(id => ({
      ownerId: id, doctorId: id, settings: { online: { from: "00:00", to: "23:59" }, local: null, base: "", areas: [] },
    })));
    const [attachment] = await db.insert(s.media).values({
      ownerId: requester, mime: "image/jpeg", sizeBytes: 3, storageKey: "sample/vet-private", status: "ready",
    }).returning();
    const handlers = (userId: string) => createVeterinaryHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => now,
      () => ({ read: async (key) => key === attachment!.storageKey ? Uint8Array.of(255, 216, 255) : null }),
    );
    const url = "http://localhost/veterinary";
    const post = (body: object) => new Request(url, { method: "POST", body: JSON.stringify(body) });
    const input = { subject: "Sample request", description: "Private sample description", mediaIds: [attachment!.id] };
    expect((await handlers(first).create(post(input))).status).toBe(403);
    const created = await handlers(requester).create(post(input));
    expect(created.status).toBe(201);
    expect((await handlers(requester).create(post(input))).status).toBe(409);
    const { data: row } = await created.json();
    const context = { params: Promise.resolve({ id: row.id }) };
    const imageContext = { params: Promise.resolve({ id: row.id, mediaId: attachment!.id }) };
    const readImage = (actor: string) => handlers(actor).image(new Request(url), imageContext);
    const mine = async (actor: string) => (await (await handlers(actor).mine(new Request(url))).json()).data;
    expect(await mine(requester)).toContainEqual({ id: row.id, subject: input.subject });
    expect(await mine(first)).not.toContainEqual(expect.objectContaining({ id: row.id }));
    expect((await readImage(first)).status).toBe(404);
    expect((await readImage(requester)).headers.get("cache-control")).toBe("private, no-store");
    expect((await handlers(requester).queue(new Request(url))).status).toBe(403);
    const queue = await (await handlers(first).queue(new Request(url))).json();
    expect(queue.data).toContainEqual(expect.objectContaining({ id: row.id, subject: "Sample request" }));
    expect(JSON.stringify(queue)).not.toContain("Private sample description");
    expect((await handlers(first).detail(new Request(url), context)).status).toBe(404);
    expect((await handlers(requester).offer(post({ message: "Sample" }), context)).status).toBe(403);
    const responses = await Promise.all([first, second].map((actor) => handlers(actor).offer(post({ message: "Sample offer" }), context)));
    expect(responses.map(({ status }) => status)).toEqual([201, 201]);
    const offers = await Promise.all(responses.map((response) => response.json()));
    const decisions = await Promise.all(offers.map(({ data }) =>
      handlers(requester).accept(post({ offerId: data.id, version: 0 }), context)));
    expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { data } = await decisions.find(({ status }) => status === 200)!.json();
    const winner = data.acceptedVeterinarianId as string;
    const loser = winner === first ? second : first;
    expect(await mine(winner)).toContainEqual({ id: row.id, subject: input.subject });
    expect((await readImage(loser)).status).toBe(404);
    const image = await readImage(winner);
    expect(image.status).toBe(200);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(Uint8Array.of(255, 216, 255));
    expect((await handlers(loser).detail(new Request(url), context)).status).toBe(404);
    expect((await (await handlers(winner).detail(new Request(url), context)).json()).data.description).toBe("Private sample description");
    const record = (userId: string, version: number) =>
      handlers(userId).recordResult(post({ version, note: "Private sample result" }), context);
    expect((await record(loser, 1)).status).toBe(404);
    expect((await record(requester, 1)).status).toBe(404);
    const writes = await Promise.all([record(winner, 1), record(winner, 1)]);
    expect(writes.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await record(winner, 2)).status).toBe(409);
    await db.update(s.professionalCredentials).set({ status: "revoked" }).where(eq(s.professionalCredentials.userId, winner));
    expect(await mine(winner)).not.toContainEqual(expect.objectContaining({ id: row.id }));
    expect((await handlers(winner).detail(new Request(url), context)).status).toBe(403);
    expect((await readImage(winner)).status).toBe(403);
    expect((await record(winner, 2)).status).toBe(403);
    const restored = await (await handlers(requester).detail(new Request(url), context)).json();
    expect(restored.data).toMatchObject({ version: 2, result: {
      note: "Private sample result", credentialVerifiedAtSubmission: true, createdAt: now.toISOString(),
    } });
  });
});

describe("T44 public community feed", () => {
  it("publishes only the author's ready video and revokes playback with the post", async () => {
    const author = await newUser("sample_video_author");
    const visitor = await newUser("sample_video_visitor");
    const id = crypto.randomUUID();
    const pending = crypto.randomUUID();
    const key = `ready/videos/${id}.mp4`;
    const poster = `ready/video-thumbnails/${id}.jpg`;
    const storage = getMediaStorage();
    const bytes = Uint8Array.of(10, 20, 30, 40);
    await db.insert(s.media).values([
      { id, ownerId: author, storageKey: key, mime: "video/mp4", sizeBytes: 4, status: "ready" },
      { ownerId: author, storageKey: poster, mime: "image/jpeg", sizeBytes: 4, status: "ready", derivedFrom: id },
      { id: pending, ownerId: author, storageKey: `quarantine/videos/${pending}`, mime: "video/mp4", sizeBytes: 4, status: "processing" },
    ]);
    try {
      await storage.write(key, bytes, "video/mp4");
      await storage.write(poster, bytes, "image/jpeg");
      const handlers = (userId: string) => createCommunityHandlers(
        () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => "sample-cursor-secret",
      );
      const url = "http://localhost/community";
      const create = (userId: string, mediaId: string) => handlers(userId).create(new Request(url, {
        method: "POST", body: JSON.stringify({ body: "Synthetic video fixture", mediaIds: [mediaId] }),
      }));
      expect((await create(visitor, id)).status).toBe(403);
      expect((await create(author, pending)).status).toBe(403);
      const created = await create(author, id);
      expect(created.status).toBe(201);
      const { data: post } = await created.json();
      expect((await create(author, id)).status).toBe(403);
      const context = { params: Promise.resolve({ id: post.id, mediaId: id }) };
      const videoUrl = `/api/v1/community/posts/${post.id}/videos/${id}`;
      const viewer = handlers(visitor);
      const feed = await (await viewer.feed(new Request(url))).json();
      expect(feed.data).toContainEqual(expect.objectContaining({
        id: post.id, photoUrls: [], videos: [{ url: videoUrl, posterUrl: videoUrl + "/thumbnail" }],
      }));
      const full = await viewer.video(new Request(url), context);
      expect(full.status).toBe(200);
      expect(full.headers.get("content-type")).toBe("video/mp4");
      expect(full.headers.get("cache-control")).toBe("no-store");
      expect(new Uint8Array(await full.arrayBuffer())).toEqual(bytes);
      const partial = await viewer.video(new Request(url, { headers: { Range: "bytes=-2" } }), context);
      expect(partial.status).toBe(206);
      expect(partial.headers.get("content-range")).toBe("bytes 2-3/4");
      expect(new Uint8Array(await partial.arrayBuffer())).toEqual(bytes.slice(2));
      const invalid = await viewer.video(new Request(url, { headers: { Range: "bytes=10-" } }), context);
      expect(invalid.status).toBe(416);
      expect(invalid.headers.get("content-range")).toBe("bytes */4");
      expect((await viewer.thumbnail(new Request(url), context)).headers.get("content-type")).toBe("image/jpeg");
      expect((await viewer.video(new Request(url), { params: Promise.resolve({ id: crypto.randomUUID(), mediaId: id }) })).status).toBe(404);
      expect((await viewer.image(new Request(url), context)).status).toBe(404);
      await db.update(s.posts).set({ moderation: "hidden" }).where(eq(s.posts.id, post.id));
      expect((await viewer.video(new Request(url), context)).status).toBe(404);
      expect((await viewer.thumbnail(new Request(url), context)).status).toBe(404);
    } finally {
      await Promise.all([storage.remove(key), storage.remove(poster)]);
    }
  });

  it("paginates tied timestamps, deduplicates reactions and excludes hidden posts", async () => {
    const author = await newUser("sample_community_author");
    const voter = await newUser("sample_community_voter");
    const reviewer = await newUser("sample_community_reviewer");
    const imageId = crypto.randomUUID();
    const imageKey = `ready/images/${imageId}.jpg`;
    await db.insert(s.media).values({ id: imageId, ownerId: author, storageKey: imageKey, mime: "image/jpeg", sizeBytes: 3, status: "ready" });
    const handlers = (userId: string) => createCommunityHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => "sample-cursor-secret", (id) => id === reviewer,
      () => ({ read: async (key) => key === imageKey ? Uint8Array.of(255, 216, 255) : null }),
    );
    const url = "http://localhost/community";
    const json = (body: object, method = "POST") => new Request(url, { method, body: JSON.stringify(body) });
    const body = { body: "Sample community post one", mediaIds: [imageId] };
    expect((await handlers(voter).create(json(body))).status).toBe(403);
    const first = await handlers(author).create(json(body));
    const second = await handlers(author).create(json({ body: "Sample community post two" }));
    expect([first.status, second.status]).toEqual([201, 201]);
    const [one, two] = await Promise.all([first.json(), second.json()]);
    const imageContext = { params: Promise.resolve({ id: one.data.id, mediaId: imageId }) };
    const image = await handlers(voter).image(new Request(url), imageContext);
    expect(image.status).toBe(200);
    expect(image.headers.get("cache-control")).toBe("no-store");
    expect((await handlers(voter).image(new Request(url), { params: Promise.resolve({ id: two.data.id, mediaId: imageId }) })).status).toBe(404);
    expect((await handlers(author).create(json(body))).status).toBe(403);
    const date = new Date();
    for (const id of [one.data.id, two.data.id]) {
      await db.update(s.posts).set({ createdAt: date }).where(eq(s.posts.id, id));
    }
    const context = { params: Promise.resolve({ id: one.data.id }) };
    const likes = await Promise.all([1, 2].map(() => handlers(voter).react(json({ liked: true }, "PUT"), context)));
    expect(likes.map(({ status }) => status)).toEqual([200, 200]);
    expect(await db.select().from(s.reactions).where(eq(s.reactions.postId, one.data.id))).toHaveLength(1);
    expect((await handlers(voter).comment(json({ body: "Sample comment" }), context)).status).toBe(201);
    const comments = await (await handlers(voter).readComments(new Request(url), context)).json();
    expect(comments.data).toContainEqual(expect.objectContaining({ body: "Sample comment" }));
    const page = await (await handlers(author).feed(new Request(url + "?limit=1"))).json();
    const next = await (await handlers(author).feed(new Request(url + "?limit=1&cursor=" + encodeURIComponent(page.meta.nextCursor)))).json();
    expect(new Set([page.data[0].id, next.data[0].id])).toEqual(new Set([one.data.id, two.data.id]));
    expect([page.data[0], next.data[0]].find((row) => row.id === one.data.id)).toMatchObject({
      likes: 1, photoUrls: [`/api/v1/community/posts/${one.data.id}/images/${imageId}`],
    });
    const report = () => json({ category: "privacy", description: "Private sample report" });
    expect((await handlers(author).report(report(), context)).status).toBe(403);
    const submitted = await Promise.all([handlers(voter).report(report(), context), handlers(voter).report(report(), context)]);
    expect(submitted.map(({ status }) => status)).toEqual([201, 201]);
    const [reportA, reportB] = await Promise.all(submitted.map((response) => response.json()));
    expect(reportA.data.id).toBe(reportB.data.id);
    expect((await handlers(voter).reports(new Request(url))).status).toBe(403);
    const queue = await (await handlers(reviewer).reports(new Request(url))).json();
    expect(queue.data).toContainEqual(expect.objectContaining({ id: reportA.data.id, description: "Private sample report" }));
    const decisionContext = { params: Promise.resolve({ id: reportA.data.id }) };
    const decision = () => json({ decision: "hide", reason: "Sample moderation" });
    expect((await handlers(voter).decideReport(decision(), decisionContext)).status).toBe(403);
    expect((await handlers(reviewer).decideReport(decision(), decisionContext)).status).toBe(200);
    expect((await handlers(reviewer).decideReport(decision(), decisionContext)).status).toBe(409);
    const afterHide = await (await handlers(author).feed(new Request(url))).json();
    expect(afterHide.data).not.toContainEqual(expect.objectContaining({ id: one.data.id }));
    expect((await handlers(voter).image(new Request(url), imageContext)).status).toBe(404);
    expect((await handlers(voter).readComments(new Request(url), context)).status).toBe(404);
    expect((await handlers(voter).react(json({ liked: true }, "PUT"), context)).status).toBe(404);
    const secondContext = { params: Promise.resolve({ id: two.data.id }) };
    const remove = (actor: string) => handlers(actor).remove(new Request(url, { method: "DELETE" }), secondContext);
    expect((await remove(voter)).status).toBe(404);
    expect((await remove(author)).status).toBe(204);
    expect((await remove(author)).status).toBe(204);
    expect(await db.select().from(s.posts).where(eq(s.posts.id, two.data.id))).toMatchObject([{ moderation: "removed" }]);
  });
});

describe("Q21 cat name poll", () => {
  it("keeps one vote per account, rejects late votes and applies only a tied leader", async () => {
    const owner = await newUser("sample_poll_owner");
    const voter = await newUser("sample_poll_voter");
    const [cat] = await db.insert(s.cats).values({ createdBy: owner, currentName: "Sample former name", publicCellId: "g0.01:5100:3500", lastSeenAt: new Date() }).returning();
    await db.insert(s.catNames).values({ catId: cat!.id, name: "Sample former name", chosenBy: owner });
    let now = new Date();
    const closeAt = new Date(now.getTime() + 60_000);
    const handlers = (userId: string) => createNamePollHandlers(
      () => db, async () => ({ userId, sessionId: userId, status: "active" }), () => now,
    );
    const params = (id: string) => ({ params: Promise.resolve({ id }) });
    const url = "http://localhost/name-polls";
    const json = (body: object, method = "POST") => new Request(url, { method, body: JSON.stringify(body) });
    const proposal = { names: ["Sample A", "Sample B", "Sample C"], closeAt: closeAt.toISOString() };
    expect((await handlers(voter).openNamePoll(json(proposal), params(cat!.id))).status).toBe(403);
    const created = await handlers(owner).openNamePoll(json(proposal), params(cat!.id));
    expect(created.status).toBe(201);
    const { data: poll } = await created.json();
    const [a, b, c] = poll.options;
    const context = params(poll.id);
    const vote = (actor: string, optionId: string) => handlers(actor).voteOnName(json({ optionId }, "PUT"), context);
    const responses = await Promise.all([vote(owner, a.id), vote(owner, b.id)]);
    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
    expect(await db.select().from(s.namePollVotes).where(eq(s.namePollVotes.pollId, poll.id))).toHaveLength(1);
    expect((await vote(owner, a.id)).status).toBe(200);
    expect((await vote(voter, b.id)).status).toBe(200);
    const finalize = (actor: string, tieOptionId?: string) =>
      handlers(actor).finalizeNamePoll(json({ version: 0, tieOptionId }), context);
    expect((await finalize(owner, a.id)).status).toBe(409);
    now = closeAt;
    expect((await vote(owner, c.id)).status).toBe(409);
    expect((await finalize(voter, a.id)).status).toBe(403);
    expect((await finalize(owner)).status).toBe(409);
    expect((await finalize(owner, c.id)).status).toBe(409);
    const result = await finalize(owner, b.id);
    expect(result.status).toBe(200);
    expect((await result.json()).data).toMatchObject({ name: b.name, version: 1 });
    expect((await finalize(owner, b.id)).status).toBe(409);
    const { data: publicPoll } = await (await handlers(voter).readNamePoll(new Request(url), params(cat!.id))).json();
    expect(publicPoll).toMatchObject({ closed: true, chosenOptionId: b.id });
    expect(publicPoll.options.map((option: { votes: number }) => option.votes)).toEqual([1, 1, 0]);
    expect(await db.select().from(s.catNames).where(eq(s.catNames.catId, cat!.id))).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Sample former name", validTo: now }),
      expect.objectContaining({ name: b.name, validTo: null }),
    ]));
  });
});
