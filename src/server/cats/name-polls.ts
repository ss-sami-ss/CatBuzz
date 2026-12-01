import { and, count, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { Uuid } from "@/shared/contracts/common";
import { authHandlers } from "../auth/handlers";
import type { SessionUser } from "../auth/auth-service";
import { getDb, type Db } from "../db/client";
import { auditLogs, catNames, cats, namePollOptions, namePolls, namePollVotes } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";
import { publicFilter } from "./cat-service";

const Proposal = z.strictObject({
  names: z.array(z.string().trim().min(1).max(60).transform((name) => name.normalize("NFC"))).min(2).max(10)
    .refine((names) => new Set(names).size === names.length),
  closeAt: z.iso.datetime({ offset: true }),
});
const Vote = z.strictObject({ optionId: Uuid });

export function createNamePollHandlers(database: () => Db, sessionFor: (request: Request) => Promise<SessionUser>, clock: () => Date) {
  async function activeActor(request: Request) {
    const session = await sessionFor(request);
    if (session.status !== "active") throw new ApiError("FORBIDDEN");
    return session.userId;
  }

  const readNamePoll = withApi<{ id: string }>(async (_request, ctx) => {
    const id = Uuid.safeParse(ctx.params.id);
    if (!id.success) throw new ApiError("NOT_FOUND");
    const db = database();
    const [poll] = await db.select({ id: namePolls.id, closeAt: namePolls.closeAt, chosenOptionId: namePolls.chosenOptionId })
      .from(namePolls).innerJoin(cats, eq(cats.id, namePolls.catId)).where(and(
        eq(cats.id, id.data), publicFilter,
      )).orderBy(desc(namePolls.createdAt), desc(namePolls.id)).limit(1);
    if (!poll) return ok(ctx, null);
    const closed = poll.closeAt <= clock();
    const options = await db.select({ id: namePollOptions.id, name: namePollOptions.name, votes: count(namePollVotes.optionId) })
      .from(namePollOptions).leftJoin(namePollVotes, and(
        eq(namePollOptions.id, namePollVotes.optionId), eq(namePollOptions.pollId, namePollVotes.pollId),
      )).where(eq(namePollOptions.pollId, poll.id)).groupBy(namePollOptions.id, namePollOptions.name).orderBy(namePollOptions.name);
    return ok(ctx, { ...poll, closed, options: options.map(({ id, name, votes }) => ({ id, name, ...(closed && { votes }) })) });
  });

  const openNamePoll = withApi<{ id: string }>(async (request, ctx) => {
    const actor = await activeActor(request);
    const id = Uuid.safeParse(ctx.params.id);
    if (!id.success) throw new ApiError("NOT_FOUND");
    const input = await parseJson(request, Proposal);
    const closeAt = new Date(input.closeAt);
    const result = await database().transaction(async (tx) => {
      const [cat] = await tx.select({ creator: cats.createdBy }).from(cats).where(and(
        eq(cats.id, id.data), publicFilter,
      )).for("update");
      if (!cat) throw new ApiError("NOT_FOUND");
      if (cat.creator !== actor) throw new ApiError("FORBIDDEN");
      const now = clock();
      if (closeAt <= now) throw new ApiError("VALIDATION_FAILED");
      const [existing] = await tx.select({ id: namePolls.id }).from(namePolls)
        .where(and(eq(namePolls.catId, id.data), gt(namePolls.closeAt, now))).limit(1);
      if (existing) throw new ApiError("CONFLICT");
      const [poll] = await tx.insert(namePolls).values({ catId: id.data, createdBy: actor, closeAt }).returning();
      const options = await tx.insert(namePollOptions).values(input.names.map((name) => ({ pollId: poll!.id, name })))
        .returning({ id: namePollOptions.id, name: namePollOptions.name });
      return { id: poll!.id, closeAt, options };
    });
    return ok(ctx, result, { status: 201 });
  });

  const voteOnName = withApi<{ id: string }>(async (request, ctx) => {
    const actor = await activeActor(request);
    const id = Uuid.safeParse(ctx.params.id);
    if (!id.success) throw new ApiError("NOT_FOUND");
    const { optionId } = await parseJson(request, Vote);
    const result = await database().transaction(async (tx) => {
      const [poll] = await tx.select({ closeAt: namePolls.closeAt, chosen: namePolls.chosenOptionId })
        .from(namePolls).innerJoin(cats, eq(cats.id, namePolls.catId)).where(and(
          eq(namePolls.id, id.data), publicFilter,
        )).for("update", { of: [namePolls, cats] });
      if (!poll) throw new ApiError("NOT_FOUND");
      if (poll.chosen || poll.closeAt <= clock()) throw new ApiError("CONFLICT");
      const [option] = await tx.select({ id: namePollOptions.id }).from(namePollOptions)
        .where(and(eq(namePollOptions.id, optionId), eq(namePollOptions.pollId, id.data)));
      if (!option) throw new ApiError("NOT_FOUND");
      await tx.insert(namePollVotes).values({ pollId: id.data, userId: actor, optionId }).onConflictDoUpdate({
        target: [namePollVotes.pollId, namePollVotes.userId], set: { optionId, votedAt: clock() },
      });
      return { optionId };
    });
    return ok(ctx, result);
  });

  const Finalize = z.strictObject({ version: z.number().int().nonnegative(), tieOptionId: Uuid.optional() });

  const finalizeNamePoll = withApi<{ id: string }>(async (request, ctx) => {
    const actor = await activeActor(request);
    const id = Uuid.safeParse(ctx.params.id);
    if (!id.success) throw new ApiError("NOT_FOUND");
    const input = await parseJson(request, Finalize);
    const result = await database().transaction(async (tx) => {
      const [row] = await tx.select({ poll: namePolls, cat: cats })
        .from(namePolls).innerJoin(cats, eq(cats.id, namePolls.catId)).where(and(
          eq(namePolls.id, id.data), publicFilter,
        )).for("update", { of: [namePolls, cats] });
      if (!row) throw new ApiError("NOT_FOUND");
      const { poll, cat } = row;
      if (cat.createdBy !== actor) throw new ApiError("FORBIDDEN");
      const now = clock();
      if (poll.chosenOptionId || poll.closeAt > now || cat.version !== input.version) throw new ApiError("CONFLICT");
      const [latest] = await tx.select({ id: namePolls.id }).from(namePolls).where(eq(namePolls.catId, cat.id))
        .orderBy(desc(namePolls.createdAt), desc(namePolls.id)).limit(1);
      if (latest?.id !== poll.id) throw new ApiError("CONFLICT");
      const totals = await tx.select({ id: namePollOptions.id, name: namePollOptions.name, votes: count(namePollVotes.optionId) })
        .from(namePollOptions).innerJoin(namePollVotes, and(
          eq(namePollOptions.id, namePollVotes.optionId), eq(namePollOptions.pollId, namePollVotes.pollId),
        )).where(eq(namePollOptions.pollId, poll.id)).groupBy(namePollOptions.id, namePollOptions.name)
        .orderBy(desc(count(namePollVotes.optionId)));
      if (!totals.length) throw new ApiError("CONFLICT", { message: "برای این نظرسنجی رأیی ثبت نشده است." });
      const leaders = totals.filter((option) => option.votes === totals[0]!.votes);
      const winner = leaders.length === 1 && !input.tieOptionId
        ? leaders[0] : leaders.find((option) => option.id === input.tieOptionId);
      if (!winner) throw new ApiError("CONFLICT", { message: "در صورت تساوی یکی از گزینه‌های پیشتاز را انتخاب کنید." });
      const version = cat.version + 1;
      await tx.update(namePolls).set({ chosenOptionId: winner.id }).where(eq(namePolls.id, poll.id));
      if (cat.currentName !== winner.name) {
        await tx.update(catNames).set({ validTo: now }).where(and(eq(catNames.catId, cat.id), isNull(catNames.validTo)));
        await tx.insert(catNames).values({ catId: cat.id, name: winner.name, chosenBy: actor, validFrom: now });
      }
      await tx.update(cats).set({ currentName: winner.name, version, updatedAt: now }).where(eq(cats.id, cat.id));
      await tx.insert(auditLogs).values({ actorId: actor, action: "cat.name_poll_applied", resourceKind: "cat",
        resourceId: cat.id, requestId: ctx.requestId, changes: { pollId: poll.id, optionId: winner.id } });
      return { id: poll.id, optionId: winner.id, name: winner.name, version };
    });
    return ok(ctx, result);
  });

  return { readNamePoll, openNamePoll, voteOnName, finalizeNamePoll };
}

export const { readNamePoll, openNamePoll, voteOnName, finalizeNamePoll } = createNamePollHandlers(
  getDb, (request) => authHandlers().requireSession(request), () => new Date(),
);
