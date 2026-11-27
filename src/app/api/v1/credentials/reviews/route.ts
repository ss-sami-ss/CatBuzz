import { authHandlers } from "@/server/auth/handlers";

export async function GET(request: Request) {
  return authHandlers().credentialQueue(request);
}
