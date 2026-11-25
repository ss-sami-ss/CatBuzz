import type { z } from "zod";
import type { GroupMessage } from "@/shared/contracts/group-messages";
import type { GroupDetail, GroupDto, GroupMemberEntry, GroupMembershipDto } from "@/shared/contracts/groups";

export type Group = z.infer<typeof GroupDto>;
export type Detail = z.infer<typeof GroupDetail>;
export type Member = z.infer<typeof GroupMemberEntry>;
export type Membership = z.infer<typeof GroupMembershipDto>;
export type Message = z.infer<typeof GroupMessage>;

export class GroupFailure extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/v1/groups" + path, {
    method, signal, cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const envelope = await response.json() as { data: T; meta: { nextCursor?: string | null }; error?: { message: string } };
  if (!response.ok) throw new GroupFailure(response.status, envelope.error?.message ?? "درخواست انجام نشد.");
  return envelope;
}

export const groupApi = {
  list: (scope: string, signal: AbortSignal) => request<Group[]>(scope ? "?scope=" + encodeURIComponent(scope) : "", "GET", undefined, signal),
  create: (body: unknown) => request<Group>("", "POST", body),
  detail: (id: string, signal?: AbortSignal) => request<Detail>("/" + id, "GET", undefined, signal),
  join: (id: string) => request<Membership>("/" + id + "/membership-requests", "POST"),
  leave: (id: string) => request<Membership>("/" + id + "/membership", "DELETE"),
  members: (id: string, signal?: AbortSignal) => request<Member[]>("/" + id + "/membership-requests", "GET", undefined, signal),
  review: (id: string, membershipId: string, action: string) =>
    request<Membership>("/" + id + "/membership-requests/review", "POST", { membershipId, action }),
  messages: (id: string, cursor: string | null, signal: AbortSignal) => request<Message[]>(
    "/" + id + "/messages?limit=50" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), "GET", undefined, signal,
  ),
  send: (id: string, body: string, clientMessageId: string) =>
    request<Message>("/" + id + "/messages", "POST", { body, clientMessageId }),
};

export function failureMessage(error: unknown) {
  return error instanceof GroupFailure ? error.message : "ارتباط برقرار نشد. دوباره تلاش کنید.";
}
