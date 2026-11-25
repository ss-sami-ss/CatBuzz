import { counselingHandlers } from "@/server/counseling/handlers";

export const dynamic = "force-dynamic";
export const GET = counselingHandlers.list;
export const POST = counselingHandlers.create;
