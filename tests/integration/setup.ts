import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { vi } from "vitest";
import { db } from "@/lib/db";
import type { Forecast } from "@/lib/openmeteo";
import { toOpenMeteoJson } from "../fixtures/forecast";

/**
 * Integration tests run the real route handlers against a real Postgres (never your
 * Supabase production DB), with Open-Meteo replaced by a fake fetch.
 * Set TEST_DATABASE_URL, e.g. postgres://postgres:postgres@localhost:5432/planner_test
 */
export const TEST_DB = process.env.TEST_DATABASE_URL;

/** 10:00 AM in Toronto on Wed, Dec 2, 2026. */
export const NOW = new Date("2026-12-02T15:00:00Z");

export async function prepareDatabase(): Promise<void> {
  process.env.DATABASE_URL = TEST_DB;
  const dir = path.join(__dirname, "../../supabase/migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db().unsafe(readFileSync(path.join(dir, file), "utf8"));
  }
}

export async function resetData(): Promise<void> {
  await db()`truncate showings, weather_cache restart identity`;
}

/** Fakes Open-Meteo. Returns the mock so tests can count calls or make it fail. */
export function fakeOpenMeteo(forecast: Forecast | (() => Forecast)) {
  const mock = vi.fn(async (url: string | URL) => {
    if (!String(url).startsWith("https://api.open-meteo.com/")) throw new Error(`unexpected fetch ${url}`);
    const f = typeof forecast === "function" ? forecast() : forecast;
    return new Response(JSON.stringify(toOpenMeteoJson(f)), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

export function openMeteoDown() {
  const mock = vi.fn(async () => {
    throw new TypeError("fetch failed");
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

/** Makes every cached forecast look older, as if time had passed. */
export async function ageCache(minutes: number): Promise<void> {
  await db()`update weather_cache set fetched_at = fetched_at - make_interval(mins => ${minutes})`;
}

export function request(url: string, init: { method?: string; body?: unknown } = {}): Request {
  const body = init.body === undefined ? undefined : typeof init.body === "string" ? init.body : JSON.stringify(init.body);
  return new Request(`http://localhost${url}`, {
    method: init.method ?? "GET",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body,
  });
}

export const ctx = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) });
