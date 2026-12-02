import type { DailyPoint, Forecast, HourlyPoint } from "@/lib/openmeteo";
import { addDays } from "@/lib/time";

/** A calm, mild hour: the baseline every test tweaks. */
export const calmHour = (time: string, over: Partial<HourlyPoint> = {}): HourlyPoint => ({
  time,
  temp: 16,
  feelsLike: 16,
  precipProb: 0,
  precipMm: 0,
  snowCm: 0,
  code: 1,
  wind: 8,
  gust: 15,
  ...over,
});

export const day = (date: string, over: Partial<DailyPoint> = {}): DailyPoint => ({
  date,
  sunrise: `${date}T07:00`,
  sunset: `${date}T19:30`,
  high: 18,
  low: 8,
  precipProbMax: 0,
  code: 1,
  ...over,
});

/**
 * Builds a forecast of `days` days starting at `start`, every hour calm,
 * then applies per-hour overrides keyed by "YYYY-MM-DDTHH:00".
 */
export function makeForecast(
  start: string,
  days = 8,
  hourOverrides: Record<string, Partial<HourlyPoint>> = {},
  dayOverrides: Record<string, Partial<DailyPoint>> = {},
): Forecast {
  const hourly: HourlyPoint[] = [];
  const daily: DailyPoint[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(start, i);
    daily.push(day(date, dayOverrides[date]));
    for (let h = 0; h < 24; h++) {
      const time = `${date}T${String(h).padStart(2, "0")}:00`;
      hourly.push(calmHour(time, hourOverrides[time]));
    }
  }
  return { hourly, daily };
}

/** The same forecast in Open-Meteo's own column-oriented JSON shape. */
export function toOpenMeteoJson(f: Forecast, timezone = "America/Toronto") {
  return {
    latitude: 43.65,
    longitude: -79.38,
    utc_offset_seconds: -18000,
    timezone,
    timezone_abbreviation: "GMT-5",
    hourly: {
      time: f.hourly.map((h) => h.time),
      temperature_2m: f.hourly.map((h) => h.temp),
      apparent_temperature: f.hourly.map((h) => h.feelsLike),
      precipitation_probability: f.hourly.map((h) => h.precipProb),
      precipitation: f.hourly.map((h) => h.precipMm),
      snowfall: f.hourly.map((h) => h.snowCm),
      weather_code: f.hourly.map((h) => h.code),
      wind_speed_10m: f.hourly.map((h) => h.wind),
      wind_gusts_10m: f.hourly.map((h) => h.gust),
    },
    daily: {
      time: f.daily.map((d) => d.date),
      sunrise: f.daily.map((d) => d.sunrise),
      sunset: f.daily.map((d) => d.sunset),
      temperature_2m_max: f.daily.map((d) => d.high),
      temperature_2m_min: f.daily.map((d) => d.low),
      precipitation_probability_max: f.daily.map((d) => d.precipProbMax),
      weather_code: f.daily.map((d) => d.code),
    },
  };
}
