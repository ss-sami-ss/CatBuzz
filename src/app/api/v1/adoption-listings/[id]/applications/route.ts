import { adoptionHandlers } from "@/server/adoption/handlers";

export const dynamic = "force-dynamic";
export const GET = adoptionHandlers.applications;
export const POST = adoptionHandlers.apply;
