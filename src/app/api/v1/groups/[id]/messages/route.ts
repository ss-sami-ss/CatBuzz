import { groupMessageHandlers } from "@/server/groups/message-handlers";

export const dynamic = "force-dynamic";
export const GET = groupMessageHandlers.list;
export const POST = groupMessageHandlers.send;
