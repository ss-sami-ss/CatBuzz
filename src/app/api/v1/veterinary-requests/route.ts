import { veterinaryHandlers } from "@/server/care/veterinary-requests";

export const GET = veterinaryHandlers.queue;
export const POST = veterinaryHandlers.create;
