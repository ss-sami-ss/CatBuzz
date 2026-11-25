import { adoptionHandlers } from "@/server/adoption/handlers";

export const dynamic = "force-dynamic";
export const GET = adoptionHandlers.ownLostFound;
export const POST = adoptionHandlers.lostFound;
