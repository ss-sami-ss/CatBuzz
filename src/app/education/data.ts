"use client";

import { useEffect, useReducer } from "react";
import { api, Failure } from "../caregivers/data";

export const topics = { food: "غذا", water: "آب", shelter: "پناهگاه", foster: "نگهداری موقت", aftercare: "مراقبت پس از عمل" };
export const categories = { traffic: "ترافیک", construction: "ساخت‌وساز", environment: "خطر محیطی", other: "سایر" };
export const date = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeZone: "Asia/Tehran" });
export const number = new Intl.NumberFormat("fa-IR");
export type Article = {
  slug: string; version: number; topic: keyof typeof topics; title: string; body: string;
  reviewerName: string | null; reviewedAt: string;
};
export type Hazard = { id: string; category: keyof typeof categories; summary: string; cellId: string; reviewedAt: string };
export type ReviewRow = {
  id: string; category: keyof typeof categories; description: string; version: number;
  status: "pending" | "published"; summary: string | null; cellId: string | null;
};
type State<T> = { path: string; attempt: number } & (
  { phase: "loading" | "error" | "denied" } | { phase: "ready"; rows: T[] }
);
type Intent<T> = State<T> | { phase: "refresh" };

function reduce<T>(state: State<T>, intent: Intent<T>): State<T> {
  return intent.phase === "refresh" ? { phase: "loading", path: state.path, attempt: state.attempt + 1 } : intent;
}

export function useList<T>(path: string) {
  const [state, dispatch] = useReducer(reduce<T>, { phase: "loading", path, attempt: 0 });
  const attempt = state.attempt;
  useEffect(() => {
    const controller = new AbortController();
    void api<T[]>(path, { signal: controller.signal }).then((rows) => {
      if (!controller.signal.aborted) dispatch({ phase: "ready", path, rows, attempt });
    }, (error: unknown) => {
      if (!controller.signal.aborted) dispatch({
        phase: error instanceof Failure && [401, 403].includes(error.status) ? "denied" : "error", path, attempt,
      });
    });
    return () => controller.abort();
  }, [path, attempt]);
  const current: State<T> = state.path === path ? state : { phase: "loading", path, attempt };
  return { state: current, refresh: () => dispatch({ phase: "refresh" }) };
}
