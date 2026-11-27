import { authHandlers } from "@/server/auth/handlers";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return authHandlers().credentialEvidence(request, context);
}
