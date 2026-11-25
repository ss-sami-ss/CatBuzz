import { adoptionHandlers } from "@/server/adoption/handlers";

export const dynamic = "force-dynamic";
export const GET = adoptionHandlers.list;
export const POST = adoptionHandlers.create;
