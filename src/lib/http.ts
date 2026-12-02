import { NotConfiguredError } from "./db";
import { WeatherUnavailableError } from "./openmeteo";

export type FieldError = { field: string; message: string };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: FieldError[],
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Every error message here is written for a realtor reading it on a phone, not a developer. */
export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status);
  }
  if (err instanceof WeatherUnavailableError) {
    return json(
      { error: { code: "weather_unavailable", message: "We can't reach the weather service right now. Please try again in a few minutes." } },
      503,
    );
  }
  if (err instanceof NotConfiguredError) {
    return json({ error: { code: "not_configured", message: "The app isn't fully set up yet." } }, 503);
  }
  console.error(err);
  return json({ error: { code: "internal_error", message: "Something went wrong on our side. Please try again." } }, 500);
}

export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 16 * 1024) throw new ApiError(413, "payload_too_large", "That's too much data.");
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    /* fall through */
  }
  throw new ApiError(400, "invalid_json", "The request couldn't be read.");
}
