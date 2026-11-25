import { adoptionHandlers } from "@/server/adoption/handlers";

export const dynamic = "force-dynamic";
export const POST = adoptionHandlers.claim;
export const GET = adoptionHandlers.claims;
