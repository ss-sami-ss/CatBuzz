import { AuthChallengeRequest, AuthVerifyRequest, PasswordResetInput, PasswordSignInInput } from "@/shared/contracts/auth";
import { Uuid } from "@/shared/contracts/common";
import { CredentialReviewRequest, PutCapabilitiesRequest, UpdateMeRequest } from "@/shared/contracts/users";
import { getCapabilities, setCapabilities, updateMe } from "../account/account-service";
import { getDb } from "../db/client";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { auditLogs, media, professionalCredentials } from "../db/schema";
import { getMediaStorage } from "../media/storage";
import { createSmtpSender } from "../email/email-sender";
import { serverEnv } from "../env";
import { ApiError } from "../http/api-error";
import { noContent, ok, parseJson, withApi } from "../http/respond";
import { getRedis } from "../redis";
import { createChallenge, loadMe, resetPassword, resolveSession, revokeSessions, signInWithPassword, verifyChallenge, type AuthDeps, type SessionUser } from "./auth-service";
import { listOwnCredentials } from "./access-policy";
import { reviewCredential } from "./credential-review";
import { clearedSessionCookie, clientIp, readSessionToken, sessionCookie } from "./session-cookie";

export type AuthHandlerDeps = AuthDeps & { secureCookies: boolean; credentialReviewerIds?: ReadonlySet<string> };

/** Route handlers for /api/v1/auth/* and /me; deps are injected so tests use the test DB and a capturing mailer. */
export function createAuthHandlers(deps: AuthHandlerDeps) {
  async function requireSession(request: Request): Promise<SessionUser> {
    const session = await resolveSession(deps, readSessionToken(request));
    if (!session) throw new ApiError("UNAUTHENTICATED");
    return session;
  }

  async function requireCredentialReviewer(request: Request) {
    const session = await requireSession(request);
    if (session.status !== "active" || !deps.credentialReviewerIds?.has(session.userId)) {
      throw new ApiError("FORBIDDEN");
    }
    return session.userId;
  }

  const readyEvidence = and(eq(media.id, professionalCredentials.evidenceMediaId),
    eq(media.ownerId, professionalCredentials.userId), eq(media.status, "ready"),
    eq(media.visibility, "private"), inArray(media.mime, ["image/jpeg", "application/pdf"]));

  return {
    challenge: withApi(async (request, ctx) => {
      const input = await parseJson(request, AuthChallengeRequest);
      const result = await createChallenge(deps, input, clientIp(request));
      return ok(ctx, result, { status: 201 });
    }),

    verify: withApi(async (request, ctx) => {
      const input = await parseJson(request, AuthVerifyRequest);
      const { token, me } = await verifyChallenge(deps, input, { ip: clientIp(request), userAgent: request.headers.get("user-agent") });
      const response = ok(ctx, me);
      response.headers.append("Set-Cookie", sessionCookie(token, deps.secureCookies));
      return response;
    }),

    passwordSignIn: withApi(async (request, ctx) => {
      if (request.headers.get("origin") !== process.env.APP_ORIGIN) throw new ApiError("FORBIDDEN");
      const input = await parseJson(request, PasswordSignInInput);
      const { token, me } = await signInWithPassword(deps, input.identifier, input.password, {
        ip: clientIp(request), userAgent: request.headers.get("user-agent"),
      });
      const response = ok(ctx, me);
      response.headers.append("Set-Cookie", sessionCookie(token, deps.secureCookies));
      return response;
    }),

    resetPassword: withApi(async (request, ctx) => {
      if (request.headers.get("origin") !== process.env.APP_ORIGIN) throw new ApiError("FORBIDDEN");
      await resetPassword(deps, await parseJson(request, PasswordResetInput), clientIp(request));
      const response = noContent(ctx);
      response.headers.append("Set-Cookie", clearedSessionCookie(deps.secureCookies));
      return response;
    }),

    logout: withApi(async (request, ctx) => {
      const session = await resolveSession(deps, readSessionToken(request));
      if (session) await revokeSessions(deps, session, new URL(request.url).searchParams.get("all") === "1" ? "all" : "current");
      const response = noContent(ctx);
      response.headers.append("Set-Cookie", clearedSessionCookie(deps.secureCookies));
      return response;
    }),

    me: withApi(async (request, ctx) => {
      const session = await requireSession(request);
      const me = await loadMe(deps.db, session.userId);
      if (!me) throw new ApiError("UNAUTHENTICATED");
      return ok(ctx, me);
    }),

    getCredentials: withApi(async (request, ctx) => {
      const session = await requireSession(request);
      return ok(ctx, await listOwnCredentials(deps.db, session.userId, deps.now()));
    }),

    credentialQueue: withApi(async (request, ctx) => {
      const actor = await requireCredentialReviewer(request);
      const rows = await deps.db.select({
        id: professionalCredentials.id, profession: professionalCredentials.profession, subjectId: professionalCredentials.userId,
        evidenceId: media.id,
      }).from(professionalCredentials).leftJoin(media, readyEvidence)
        .where(and(eq(professionalCredentials.status, "pending"), ne(professionalCredentials.userId, actor)))
        .orderBy(asc(professionalCredentials.id)).limit(50);
      return ok(ctx, rows.map(({ evidenceId, ...row }) => ({ ...row, hasEvidence: Boolean(evidenceId) })));
    }),

    credentialEvidence: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await requireCredentialReviewer(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const [evidence] = await deps.db.select({ key: media.storageKey, mime: media.mime })
        .from(professionalCredentials).innerJoin(media, readyEvidence).where(and(
          eq(professionalCredentials.id, id.data), eq(professionalCredentials.status, "pending"),
          ne(professionalCredentials.userId, actor),
        ));
      if (!evidence) throw new ApiError("NOT_FOUND");
      const bytes = await getMediaStorage().read(evidence.key, 8 * 1024 * 1024);
      if (!bytes) throw new ApiError("NOT_FOUND");
      await deps.db.insert(auditLogs).values({ actorId: actor, action: "credential.evidence_accessed",
        resourceKind: "professional_credential", resourceId: id.data, requestId: ctx.requestId, changes: {} });
      return new Response(new Uint8Array(bytes), { headers: {
        "Content-Type": evidence.mime, "Cache-Control": "private, no-store",
        ...(evidence.mime === "application/pdf" && { "Content-Disposition": 'attachment; filename="credential.pdf"' }),
        "X-Content-Type-Options": "nosniff", "x-request-id": ctx.requestId,
      } });
    }),

    reviewCredential: withApi<{ id: string }>(async (request, ctx) => {
      const actor = await requireCredentialReviewer(request);
      const id = Uuid.safeParse(ctx.params.id);
      if (!id.success) throw new ApiError("NOT_FOUND");
      const input = await parseJson(request, CredentialReviewRequest);
      return ok(ctx, await reviewCredential(deps.db, actor, id.data, input, deps.now(), ctx.requestId));
    }),

    updateMe: withApi(async (request, ctx) => {
      const session = await requireSession(request);
      if (session.status !== "active") throw new ApiError("FORBIDDEN");
      const input = await parseJson(request, UpdateMeRequest);
      return ok(ctx, await updateMe(deps.db, session.userId, input));
    }),

    getCapabilities: withApi(async (request, ctx) => {
      const session = await requireSession(request);
      return ok(ctx, { capabilities: await getCapabilities(deps.db, session.userId) });
    }),

    putCapabilities: withApi(async (request, ctx) => {
      const session = await requireSession(request);
      if (session.status !== "active") throw new ApiError("FORBIDDEN");
      const input = await parseJson(request, PutCapabilitiesRequest);
      return ok(ctx, { capabilities: await setCapabilities(deps.db, session.userId, input.capabilities) });
    }),

    requireSession,
  };
}

let defaultHandlers: ReturnType<typeof createAuthHandlers> | undefined;

/** Production wiring from the validated environment. */
export function authHandlers() {
  if (!defaultHandlers) {
    const env = serverEnv();
    defaultHandlers = createAuthHandlers({
      db: getDb(),
      redis: getRedis(env.REDIS_URL),
      email: createSmtpSender(env.EMAIL_SMTP_URL, env.EMAIL_FROM),
      secret: env.AUTH_SECRET,
      now: () => new Date(),
      secureCookies: env.APP_ORIGIN.startsWith("https://"),
      credentialReviewerIds: env.CREDENTIAL_REVIEWER_IDS,
    });
  }
  return defaultHandlers;
}
