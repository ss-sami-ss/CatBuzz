export class Failure extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function apiPage<T>(path: string, options?: RequestInit) {
  const response = await fetch("/api/v1/" + path, { cache: "no-store", ...options });
  const result = await response.json().catch(() => ({})) as { data: T; meta?: { nextCursor?: string | null }; error?: { message?: string } };
  if (!response.ok) throw new Failure(response.status, result.error?.message ?? "درخواست انجام نشد.");
  return result;
}

export async function api<T>(path: string, options?: RequestInit) {
  return (await apiPage<T>(path, options)).data;
}

export function write(method: "POST" | "PUT" | "PATCH", body: object, key?: string): RequestInit {
  return { method, headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) }, body: JSON.stringify(body) };
}

export const value = (form: FormData, name: string) => String(form.get(name) ?? "");
export const message = (error: unknown) => error instanceof Failure ? error.message : "ارتباط برقرار نشد. دوباره تلاش کنید.";
