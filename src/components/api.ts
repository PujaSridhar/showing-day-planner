import type { ApiErrorBody } from "./types";

export class FriendlyError extends Error {
  constructor(message: string, public readonly fields: Record<string, string> = {}) {
    super(message);
  }
}

/**
 * fetch with a timeout and messages a non-technical user can act on. The server already
 * phrases its errors for people; this covers the cases where we never hear back at all.
 */
export async function request<T>(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if ((err as Error).name === "AbortError" && init.signal?.aborted) throw err;
    throw new FriendlyError(
      typeof navigator !== "undefined" && !navigator.onLine
        ? "You seem to be offline. Check your connection and try again."
        : "We couldn't reach the planner. Check your connection and try again.",
    );
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* handled below */
  }
  if (!res.ok || body === null) {
    const e = (body as ApiErrorBody | null)?.error;
    const fields = Object.fromEntries((e?.details ?? []).map((d) => [d.field, d.message]));
    throw new FriendlyError(e?.message ?? "Something went wrong. Please try again.", fields);
  }
  return body as T;
}
