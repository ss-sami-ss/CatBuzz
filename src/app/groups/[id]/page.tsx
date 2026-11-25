import { notFound } from "next/navigation";
import { Uuid } from "@/shared/contracts/common";
import { GroupRoom } from "../group-room";

export const dynamic = "force-dynamic";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Uuid.safeParse((await params).id);
  if (!id.success) notFound();
  const localOrigin = process.env.APP_ORIGIN === "http://localhost:3000" ? "ws://localhost:3001" : null;
  return <GroupRoom key={id.data} groupId={id.data} realtimeUrl={process.env.CATBUZZ_REALTIME_URL || localOrigin} />;
}
