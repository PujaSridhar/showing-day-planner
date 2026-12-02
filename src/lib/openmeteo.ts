import type { City } from "./cities";
import { TZ } from "./time";

export type HourlyPoint = {
  time: string; // Toronto local, "2026-12-04T14:00"
  temp: number | null; // °C
  feelsLike: number | null; // °C, includes wind chill / humidex
  precipProb: number | null; // %
  precipMm: number | null; // rain + showers + snow water equivalent, mm in that hour
  snowCm: number | null; // cm in that hour
  code: number | null; // WMO weather code
  wind: number | null; // km/h
  gust: number | null; // km/h
};

export type DailyPoint = {
  date: string; // "2026-12-04"
  sunrise: string | null; // "2026-12-04T07:28"
  sunset: string | null; // "2026-12-04T16:42"
  high: number | null;
  low: number | null;
  precipProbMax: number | null;
  code: number | null;
};

export type Forecast = { hourly: HourlyPoint[]; daily: DailyPoint[] };

export class WeatherUnavailableError extends Error {}

const HOURLY = [
  "temperature_2m",
  "apparent_temperature",
  "precipitation_probability",
  "precipitation",
  "snowfall",
  "weather_code",
  "wind_speed_10m",
  "wind_gusts_10m",
];
const DAILY = ["sunrise", "sunset", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "weather_code"];

export function forecastUrl(city: City): string {
  const params = new URLSearchParams({
    latitude: String(city.lat),
    longitude: String(city.lon),
    hourly: HOURLY.join(","),
    daily: DAILY.join(","),
    timezone: TZ, // all times come back as Toronto wall-clock time
    forecast_days: "8", // today + 7, so a full week is left after today's past hours
    wind_speed_unit: "kmh",
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Turns Open-Meteo's column-oriented JSON into rows, checking the shape as it goes. */
export function parseForecast(body: unknown): Forecast {
  const b = body as Record<string, Record<string, unknown[]>> & { timezone?: string };
  const h = b?.hourly;
  const d = b?.daily;
  if (!h || !d || !Array.isArray(h.time) || !Array.isArray(d.time)) {
    throw new WeatherUnavailableError("Weather service returned an unexpected response");
  }
  if (b.timezone !== TZ) {
    // If times weren't Toronto-local, every slot would be shifted. Refuse rather than mislead.
    throw new WeatherUnavailableError(`Weather service returned times in ${b.timezone}, not ${TZ}`);
  }
  const col = (group: Record<string, unknown[]>, key: string, i: number) => (Array.isArray(group[key]) ? group[key][i] : null);

  return {
    hourly: h.time.map((t, i) => ({
      time: String(t),
      temp: num(col(h, "temperature_2m", i)),
      feelsLike: num(col(h, "apparent_temperature", i)),
      precipProb: num(col(h, "precipitation_probability", i)),
      precipMm: num(col(h, "precipitation", i)),
      snowCm: num(col(h, "snowfall", i)),
      code: num(col(h, "weather_code", i)),
      wind: num(col(h, "wind_speed_10m", i)),
      gust: num(col(h, "wind_gusts_10m", i)),
    })),
    daily: d.time.map((t, i) => ({
      date: String(t),
      sunrise: str(col(d, "sunrise", i)),
      sunset: str(col(d, "sunset", i)),
      high: num(col(d, "temperature_2m_max", i)),
      low: num(col(d, "temperature_2m_min", i)),
      precipProbMax: num(col(d, "precipitation_probability_max", i)),
      code: num(col(d, "weather_code", i)),
    })),
  };
}

export async function fetchForecast(city: City, fetchImpl: typeof fetch = fetch, timeoutMs = 8000): Promise<Forecast> {
  let res: Response;
  try {
    res = await fetchImpl(forecastUrl(city), { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  } catch (err) {
    throw new WeatherUnavailableError(`Weather service did not respond: ${(err as Error).message}`);
  }
  if (!res.ok) throw new WeatherUnavailableError(`Weather service returned HTTP ${res.status}`);
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new WeatherUnavailableError("Weather service returned invalid JSON");
  }
  return parseForecast(body);
}
