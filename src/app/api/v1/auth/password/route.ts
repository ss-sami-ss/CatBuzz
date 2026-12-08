import { authHandlers } from "@/server/auth/handlers";

export function POST(request: Request) {
  return authHandlers().passwordSignIn(request);
}
