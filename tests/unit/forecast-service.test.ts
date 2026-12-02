import { describe, expect, it, vi } from "vitest";
import { findCity } from "@/lib/cities";
import { getForecast, type ForecastDeps } from "@/lib/forecast-service";
import { WeatherUnavailableError } from "@/lib/openmeteo";
import { makeForecast } from "../fixtures/forecast";

const city = findCity("brampton")!;
const NOW = new Date("2026-12-02T15:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);
const cachedF = makeForecast("2026-12-01", 8);
const liveF = makeForecast("2026-12-02", 8);

function deps(over: Partial<ForecastDeps> = {}): ForecastDeps {
  return {
    readCache: vi.fn().mockResolvedValue(null),
    writeCache: vi.fn().mockResolvedValue(undefined),
    fetchLive: vi.fn().mockResolvedValue(liveF),
    now: () => NOW,
    ...over,
  };
}

describe("getForecast caching", () => {
  it("serves a forecast under an hour old from the cache without calling Open-Meteo", async () => {
    const d = deps({ readCache: vi.fn().mockResolvedValue({ forecast: cachedF, fetchedAt: minutesAgo(59) }) });
    const r = await getForecast(city, d);
    expect(r).toMatchObject({ forecast: cachedF, stale: false });
    expect(d.fetchLive).not.toHaveBeenCalled();
    expect(d.readCache).toHaveBeenCalledWith("brampton");
  });

  it("fetches and stores a fresh forecast when the cache is an hour old", async () => {
    const d = deps({ readCache: vi.fn().mockResolvedValue({ forecast: cachedF, fetchedAt: minutesAgo(60) }) });
    const r = await getForecast(city, d);
    expect(r).toEqual({ forecast: liveF, fetchedAt: NOW, stale: false });
    expect(d.writeCache).toHaveBeenCalledWith("brampton", liveF, NOW);
  });

  it("fetches when nothing is cached", async () => {
    const d = deps();
    expect((await getForecast(city, d)).forecast).toBe(liveF);
    expect(d.fetchLive).toHaveBeenCalledWith(city);
  });

  it("falls back to an older forecast, marked stale, when Open-Meteo is down", async () => {
    const d = deps({
      readCache: vi.fn().mockResolvedValue({ forecast: cachedF, fetchedAt: minutesAgo(180) }),
      fetchLive: vi.fn().mockRejectedValue(new WeatherUnavailableError("down")),
    });
    const r = await getForecast(city, d);
    expect(r).toEqual({ forecast: cachedF, fetchedAt: minutesAgo(180), stale: true });
    expect(d.writeCache).not.toHaveBeenCalled();
  });

  it("won't show a forecast more than a day old, and fails clearly instead", async () => {
    const d = deps({
      readCache: vi.fn().mockResolvedValue({ forecast: cachedF, fetchedAt: minutesAgo(24 * 60 + 1) }),
      fetchLive: vi.fn().mockRejectedValue(new WeatherUnavailableError("down")),
    });
    await expect(getForecast(city, d)).rejects.toBeInstanceOf(WeatherUnavailableError);
  });

  it("fails clearly when Open-Meteo is down and nothing is cached", async () => {
    const d = deps({ fetchLive: vi.fn().mockRejectedValue(new Error("socket hang up")) });
    await expect(getForecast(city, d)).rejects.toBeInstanceOf(WeatherUnavailableError);
  });

  it("still shows live weather when the database cache is broken", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({
      readCache: vi.fn().mockRejectedValue(new Error("db down")),
      writeCache: vi.fn().mockRejectedValue(new Error("db down")),
    });
    expect((await getForecast(city, d)).forecast).toBe(liveF);
    quiet.mockRestore();
  });
});
