import { privateMessageHandlers } from "@/server/groups/private-messages";

export const GET = privateMessageHandlers.list;
export const POST = privateMessageHandlers.send;
