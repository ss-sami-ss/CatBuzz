import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { Uuid } from "@/shared/contracts/common";
import { authHandlers } from "../auth/handlers";
import { getDb } from "../db/client";
import { cats, namePollOptions, namePolls, namePollVotes } from "../db/schema";
import { ApiError } from "../http/api-error";
import { ok, parseJson, withApi } from "../http/respond";

const Proposal = z.strictObject({
  names: z.array(z.string().trim().min(1).max(60).transform((name) => name.normalize("NFC"))).min(2).max(10)
    .refine((names) => new Set(names).size === names.length),
  closeAt: z.iso.datetime({ offset: true }),
});
const Vote = z.strictObject({ optionId: Uuid });

async function activeActor(request: Request) {
  const session = await authHandlers().requireSession(request);
  if (session.status !== "active") throw new ApiError("FORBIDDEN");
  return session.userId;
}

export const readNamePoll = withApi<{ id: string }>(async (_request, ctx) => {
  const id = Uuid.safeParse(ctx.params.id);
  if (!id.success) throw new ApiError("NOT_FOUND");
  const db = getDb();
  const [poll] = await db.select({ id: namePolls.id, closeAt: namePolls.closeAt })
    .from(namePolls).innerJoin(cats, eq(cats.id, namePolls.catId)).where(and(
      eq(cats.id, id.data), eq(cats.custody, "street"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt),
      gt(namePolls.closeAt, new Date()), isNull(namePolls.chosenOptionId),
    )).limit(1);
  if (!poll) return ok(ctx, null);
  const options = await db.select({ id: namePollOptions.id, name: namePollOptions.name }).from(namePollOptions)
    .where(eq(namePollOptions.pollId, poll.id)).orderBy(namePollOptions.name);
  return ok(ctx, { ...poll, options });
});

export const openNamePoll = withApi<{ id: string }>(async (request, ctx) => {
  const actor = await activeActor(request);
  const id = Uuid.safeParse(ctx.params.id);
  if (!id.success) throw new ApiError("NOT_FOUND");
  const input = await parseJson(request, Proposal);
  const closeAt = new Date(input.closeAt);
  const result = await getDb().transaction(async (tx) => {
    const [cat] = await tx.select({ creator: cats.createdBy }).from(cats).where(and(
      eq(cats.id, id.data), eq(cats.custody, "street"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt),
    )).for("update");
    if (!cat) throw new ApiError("NOT_FOUND");
    if (cat.creator !== actor) throw new ApiError("FORBIDDEN");
    const now = new Date();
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

export const voteOnName = withApi<{ id: string }>(async (request, ctx) => {
  const actor = await activeActor(request);
  const id = Uuid.safeParse(ctx.params.id);
  if (!id.success) throw new ApiError("NOT_FOUND");
  const { optionId } = await parseJson(request, Vote);
  const result = await getDb().transaction(async (tx) => {
    const [poll] = await tx.select({ closeAt: namePolls.closeAt, chosen: namePolls.chosenOptionId })
      .from(namePolls).innerJoin(cats, eq(cats.id, namePolls.catId)).where(and(
        eq(namePolls.id, id.data), eq(cats.custody, "street"), eq(cats.lifecycle, "active"), isNull(cats.archivedAt),
      )).for("update", { of: [namePolls, cats] });
    if (!poll) throw new ApiError("NOT_FOUND");
    if (poll.chosen || poll.closeAt <= new Date()) throw new ApiError("CONFLICT");
    const [option] = await tx.select({ id: namePollOptions.id }).from(namePollOptions)
      .where(and(eq(namePollOptions.id, optionId), eq(namePollOptions.pollId, id.data)));
    if (!option) throw new ApiError("NOT_FOUND");
    await tx.insert(namePollVotes).values({ pollId: id.data, userId: actor, optionId }).onConflictDoUpdate({
      target: [namePollVotes.pollId, namePollVotes.userId], set: { optionId, votedAt: new Date() },
    });
    return { optionId };
  });
  return ok(ctx, result);
});
