import { scheduleHandlers } from "@/server/scheduling/handlers";

export const dynamic = "force-dynamic";
export const GET = scheduleHandlers.list;
export const POST = scheduleHandlers.create;
