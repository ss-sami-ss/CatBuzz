import { adoptionHandlers } from "@/server/adoption/handlers";

export const dynamic = "force-dynamic";
export const GET = adoptionHandlers.readiness;
export const PUT = adoptionHandlers.saveReadiness;
