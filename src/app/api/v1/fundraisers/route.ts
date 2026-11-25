import { fundingHandlers } from "@/server/funding/handlers";

export const dynamic = "force-dynamic";
export const GET = fundingHandlers.fundraisers;
export const POST = fundingHandlers.createFundraiser;
