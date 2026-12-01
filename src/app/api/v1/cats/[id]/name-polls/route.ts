import { openNamePoll, readNamePoll } from "@/server/cats/name-polls";

export const GET = readNamePoll;
export const POST = openNamePoll;
