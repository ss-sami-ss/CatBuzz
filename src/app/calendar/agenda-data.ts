import type { z } from "zod";
import type { NotificationPreferences } from "@/shared/contracts/notifications";

export type Preferences = z.infer<typeof NotificationPreferences>;
export type Entry = { id: string; title: string; scheduledAt: string; status: "scheduled" | "done" | "skipped" | "missed" | "cancelled"; version: number; canComplete: boolean };
export type Notice = { id: string; eventType: string; createdAt: string; readAt: string | null };

export class RequestFailure extends Error {
  constructor(public status: number) { super("Request failed"); }
}

export async function load<T>(path: string, options: RequestInit = {}) {
  const response = await fetch("/api/v1/" + path, { cache: "no-store", ...options });
  if (!response.ok) throw new RequestFailure(response.status);
  return response.json() as Promise<{ data: T; meta?: { nextCursor?: string | null } }>;
}

const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" });
const offset = new Intl.DateTimeFormat("en", { timeZone: "Asia/Tehran", timeZoneName: "longOffset" });
const day = 86_400_000;

export const today = () => date.format(new Date());
export function shift(value: string, days: number) {
  return new Date(Date.parse(value + "T00:00:00Z") + days * day).toISOString().slice(0, 10);
}

export function weekStart(value: string) {
  return shift(value, -((new Date(value + "T00:00:00Z").getUTCDay() + 1) % 7));
}

export function dayStart(value: string) {
  const midnight = Date.parse(value + "T00:00:00Z");
  const zone = offset.formatToParts(midnight).find((part) => part.type === "timeZoneName")?.value;
  const match = /^GMT([+-])(\d\d):(\d\d)$/.exec(zone ?? "");
  const minutes = match ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1) : 0;
  return new Date(midnight - minutes * 60_000).toISOString();
}
