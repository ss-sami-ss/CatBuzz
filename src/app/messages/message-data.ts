import type { Message } from "../groups/group-data";

export type Conversation = { id: string; username: string | null; blocked: boolean };
export type PrivateMessage = Message & { hasImage: boolean };

class MessageFailure extends Error {
  constructor(readonly status: number) { super("Private message request failed"); }
}

export function accessDenied(error: unknown) {
  return error instanceof MessageFailure && [401, 403, 404].includes(error.status);
}

async function request<T>(path = "", signal?: AbortSignal, method = "GET", body?: object) {
  const response = await fetch("/api/v1/conversations" + path, {
    signal, method, cache: "no-store",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new MessageFailure(response.status);
  return await response.json() as { data: T; meta: { nextCursor?: string | null } };
}

export const messageApi = {
  inbox: (signal?: AbortSignal) => request<Conversation[]>("", signal),
  start: (recipientId: string) => request<{ id: string }>("", undefined, "POST", { recipientId }),
  list: (id: string, cursor: string | null, signal: AbortSignal) => request<PrivateMessage[]>(
    `/${id}/messages?limit=50${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`, signal,
  ),
  send: (id: string, body: string, clientMessageId: string) =>
    request<Message>(`/${id}/messages`, undefined, "POST", { body, clientMessageId }),
  async sendImage(id: string, file: File, clientMessageId: string) {
    const query = new URLSearchParams({ clientMessageId, size: String(file.size) });
    const response = await fetch(`/api/v1/conversations/${id}/images?${query}`, {
      method: "POST", headers: { "Content-Type": file.type }, body: file, cache: "no-store",
    });
    if (!response.ok) throw new MessageFailure(response.status);
  },
  imageUrl: (id: string, messageId: string) => `/api/v1/conversations/${id}/images/${messageId}`,
  block: (id: string, blocked: boolean) =>
    request<{ blocked: boolean }>(`/${id}/block`, undefined, "PUT", { blocked }),
  report: (id: string, messageId: string, category: string, description: string) =>
    request<{ id: string }>(`/${id}/reports`, undefined, "POST", { messageId, category, description }),
};
