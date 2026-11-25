import { fundingHandlers } from "@/server/funding/handlers";

export const dynamic = "force-dynamic";
export const GET = fundingHandlers.expenses;
export const POST = fundingHandlers.createExpense;
