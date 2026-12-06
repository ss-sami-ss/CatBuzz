import { createDb, getDb } from "@/server/db/client";
import { requireGroupRole } from "@/server/auth/access-policy";
import { authHandlers } from "@/server/auth/handlers";
import { serverEnv } from "@/server/env";
import { createGroupRealtimeServer } from "@/server/groups/realtime-server";
import { conversationRealtimeChannel, groupRealtimeChannel } from "@/server/groups/realtime-signal";
import { privateMessageHandlers } from "@/server/groups/private-messages";

async function main() {
  const env = serverEnv();
  const port = Number(process.env.CATBUZZ_REALTIME_PORT ?? "3001");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid CATBUZZ_REALTIME_PORT");
  const realtime = createGroupRealtimeServer(new URL(env.APP_ORIGIN).origin, async (request, groupId) => {
    const actor = await authHandlers().requireSession(request);
    if (actor.status !== "active") throw new Error("Inactive account");
    await requireGroupRole(getDb(), actor.userId, groupId, ["member", "moderator", "admin"]);
  }, privateMessageHandlers.authorizeRealtime);
  const { sql } = createDb(env.DATABASE_URL, { max: 1 });
  await sql.listen(groupRealtimeChannel, (id) => realtime.notify(id));
  await sql.listen(conversationRealtimeChannel, (id) => realtime.notify(id, "conversations"));
  realtime.server.listen(port, "127.0.0.1", () => console.log("CatBuzz WebSocket listening on 127.0.0.1:" + port));
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void Promise.all([realtime.close(), sql.end()]).then(() => process.exit(0), () => process.exit(1));
    });
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not start CatBuzz WebSocket");
  process.exit(1);
});
