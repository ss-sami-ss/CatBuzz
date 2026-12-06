import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { Uuid } from "@/shared/contracts/common";
import { resolveSession } from "@/server/auth/auth-service";
import { getDb } from "@/server/db/client";
import { GroupRoom } from "../group-room";

export const dynamic = "force-dynamic";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const token = (await cookies()).get("catbuzz_session")?.value;
  const session = token ? await resolveSession({ db: getDb(), now: () => new Date() }, token) : null;
  const localOrigin = process.env.APP_ORIGIN === "http://localhost:3000" ? "ws://localhost:3001" : null;
  return <GroupRoom key={id.data} groupId={id.data} viewer={session?.userId} realtimeUrl={process.env.CATBUZZ_REALTIME_URL || localOrigin} />;
}
