import { PetPassport } from "@/shared/contracts/pets";
import { authHandlers } from "@/server/auth/handlers";
import { listPets, registerPet } from "@/server/cats/pets";
import { getDb } from "@/server/db/client";
import { ApiError } from "@/server/http/api-error";
import { ok, parseJson, withApi } from "@/server/http/respond";

async function activeOwner(request: Request) {
  const session = await authHandlers().requireSession(request);
  if (session.status !== "active") throw new ApiError("FORBIDDEN");
  return session.userId;
}

export const GET = withApi(async (request, ctx) =>
  ok(ctx, await listPets(getDb(), await activeOwner(request))));

export const POST = withApi(async (request, ctx) => {
  const owner = await activeOwner(request);
  return ok(ctx, await registerPet(getDb(), owner, await parseJson(request, PetPassport)), { status: 201 });
});
