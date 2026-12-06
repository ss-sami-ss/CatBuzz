import { privateMessageHandlers } from "@/server/groups/private-messages";

export const POST = privateMessageHandlers.start;
export const GET = privateMessageHandlers.inbox;
