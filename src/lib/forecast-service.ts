import type { City } from "./cities";
import { db } from "./db";
import { fetchForecast, WeatherUnavailableError, type Forecast } from "./openmeteo";

/** Open-Meteo's models update about hourly, so fetching more often than that buys nothing. */
export const FRESH_FOR_MS = 60 * 60 * 1000;
/** If the weather API is down, an older cached forecast is still useful, clearly labelled, for up to a day. */
export const USABLE_FOR_MS = 24 * 60 * 60 * 1000;

export type CachedForecast = { forecast: Forecast; fetchedAt: Date };

export type ForecastResult = CachedForecast & {
  /** true when this is older than an hour because the weather API couldn't be reached. */
  stale: boolean;
};

export type ForecastDeps = {
  readCache: (city: string) => Promise<CachedForecast | null>;
  writeCache: (city: string, forecast: Forecast, fetchedAt: Date) => Promise<void>;
  fetchLive: (city: City) => Promise<Forecast>;
  now: () => Date;
};

export const defaultDeps: ForecastDeps = {
  async readCache(city) {
    const [row] = await db()<{ payload: Forecast; fetched_at: Date }[]>`
      select payload, fetched_at from weather_cache where city = ${city}`;
    return row ? { forecast: row.payload, fetchedAt: row.fetched_at } : null;
  },
  async writeCache(city, forecast, fetchedAt) {
    await db()`
      insert into weather_cache (city, payload, fetched_at)
      values (${city}, ${db().json(forecast as never)}, ${fetchedAt})
      on conflict (city) do update set payload = excluded.payload, fetched_at = excluded.fetched_at`;
  },
  fetchLive: (city) => fetchForecast(city),
  now: () => new Date(),
};

/**
 * Cache-first: serve from Supabase if the forecast is under an hour old; otherwise
 * fetch from Open-Meteo and store it. If Open-Meteo fails, fall back to the last good
 * forecast (marked stale) rather than showing the agent nothing.
 */
export async function getForecast(city: City, deps: ForecastDeps = defaultDeps): Promise<ForecastResult> {
  const now = deps.now();

  let cached: CachedForecast | null = null;
  try {
    cached = await deps.readCache(city.slug);
  } catch (err) {
    // A cache problem shouldn't stop us showing live weather.
    console.error("weather cache read failed", err);
  }

  const age = cached ? now.getTime() - cached.fetchedAt.getTime() : Infinity;
  if (cached && age < FRESH_FOR_MS) return { ...cached, stale: false };

  try {
    const forecast = await deps.fetchLive(city);
    try {
      await deps.writeCache(city.slug, forecast, now);
    } catch (err) {
      console.error("weather cache write failed", err);
    }
    return { forecast, fetchedAt: now, stale: false };
  } catch (err) {
    console.error(`live forecast failed for ${city.slug}`, err);
    if (cached && age < USABLE_FOR_MS) return { ...cached, stale: true };
    throw err instanceof WeatherUnavailableError ? err : new WeatherUnavailableError(String(err));
  }
}
