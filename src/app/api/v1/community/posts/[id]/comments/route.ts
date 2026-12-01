import { communityHandlers } from "@/server/groups/community-posts";

export const GET = communityHandlers.readComments;
export const POST = communityHandlers.comment;
