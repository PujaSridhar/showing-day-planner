import { describe, expect, it, vi } from "vitest";
import { findCity } from "@/lib/cities";
import { fetchForecast, forecastUrl, parseForecast, WeatherUnavailableError } from "@/lib/openmeteo";
import { makeForecast, toOpenMeteoJson } from "../fixtures/forecast";

const toronto = findCity("toronto")!;

describe("forecastUrl", () => {
  it("asks for Toronto local times, km/h and 8 days", () => {
    const url = new URL(forecastUrl(toronto));
    expect(url.origin + url.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(url.searchParams.get("timezone")).toBe("America/Toronto");
    expect(url.searchParams.get("wind_speed_unit")).toBe("kmh");
    expect(url.searchParams.get("forecast_days")).toBe("8");
    expect(url.searchParams.get("hourly")).toContain("apparent_temperature");
    expect(url.searchParams.get("daily")).toContain("sunset");
  });
});

describe("parseForecast", () => {
  it("turns Open-Meteo's columns into hourly and daily rows", () => {
    const original = makeForecast("2026-12-02", 2, { "2026-12-02T14:00": { precipProb: 40, gust: 52 } });
    const parsed = parseForecast(toOpenMeteoJson(original));
    expect(parsed).toEqual(original);
    expect(parsed.hourly).toHaveLength(48);
  });

  it("keeps missing values as null instead of 0", () => {
    const body = toOpenMeteoJson(makeForecast("2026-12-02", 1));
    body.hourly.precipitation_probability[5] = null as never;
    delete (body.hourly as Record<string, unknown>).wind_gusts_10m;
    const parsed = parseForecast(body);
    expect(parsed.hourly[5].precipProb).toBeNull();
    expect(parsed.hourly[0].gust).toBeNull();
  });

  it("refuses a response in another time zone, since every slot would be shifted", () => {
    expect(() => parseForecast(toOpenMeteoJson(makeForecast("2026-12-02", 1), "GMT"))).toThrow(WeatherUnavailableError);
  });

  it("refuses a response with the wrong shape", () => {
    for (const body of [null, {}, { hourly: {}, daily: {} }, { error: true, reason: "bad" }]) {
      expect(() => parseForecast(body)).toThrow(WeatherUnavailableError);
    }
  });
});

describe("fetchForecast", () => {
  const ok = (body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));

  it("returns the parsed forecast", async () => {
    const fetchImpl = ok(toOpenMeteoJson(makeForecast("2026-12-02", 1)));
    const f = await fetchForecast(toronto, fetchImpl as never);
    expect(f.daily[0].date).toBe("2026-12-02");
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("turns every kind of failure into WeatherUnavailableError", async () => {
    const failures = [
      vi.fn().mockRejectedValue(new TypeError("fetch failed")),
      vi.fn().mockResolvedValue(new Response("rate limited", { status: 429 })),
      vi.fn().mockResolvedValue(new Response("<html>", { status: 200 })),
    ];
    for (const fetchImpl of failures) {
      await expect(fetchForecast(toronto, fetchImpl as never)).rejects.toBeInstanceOf(WeatherUnavailableError);
    }
  });

  it("gives up on a slow response instead of hanging the page", async () => {
    const hang = vi.fn((_url: string, init: RequestInit) =>
      new Promise<Response>((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))));
    await expect(fetchForecast(toronto, hang as never, 20)).rejects.toBeInstanceOf(WeatherUnavailableError);
  });
});
