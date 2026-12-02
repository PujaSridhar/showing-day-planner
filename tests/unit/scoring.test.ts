import { describe, expect, it } from "vitest";
import { buildWeek, compareWithBooking, ratingFor, scoreSlot, slotForecast } from "@/lib/scoring";
import type { HourlyPoint } from "@/lib/openmeteo";
import { calmHour, day, makeForecast } from "../fixtures/forecast";

const D = "2026-12-04";
const slot = (over: Partial<HourlyPoint> = {}, start: 10 | 12 | 14 | 16 = 12, dayOver = {}) =>
  scoreSlot(D, start, [calmHour(`${D}T${start}:00`, over), calmHour(`${D}T${start + 1}:00`, over)], day(D, dayOver))!;

describe("scoreSlot: what makes a slot good or bad", () => {
  it("rates dry, mild, calm daylight as Great with a plain reason", () => {
    const s = slot();
    expect(s.score).toBe(100);
    expect(s.rating).toBe("great");
    expect(s.reason).toBe("Dry and 16°C, light wind");
    expect(s.label).toBe("12–2 PM");
  });

  it("matches the brief's own example wording", () => {
    expect(slot({ temp: 12, feelsLike: 12 }).reason).toBe("Dry and 12°C, light wind");
  });

  it("drops a slot to Fair when rain is likely, even if it's otherwise perfect", () => {
    const s = slot({ precipProb: 80, precipMm: 1.2, code: 61 });
    expect(s.rating).toBe("fair");
    expect(s.reason).toMatch(/^Rain likely \(80%\)/);
  });

  it("orders rain chances sensibly: likelier rain always scores lower", () => {
    const scores = [0, 20, 35, 55, 75].map((p) => slot({ precipProb: p }).score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    expect(new Set(scores).size).toBe(scores.length);
  });

  it("treats heavy rain as bad even when the probability field is missing", () => {
    const s = slot({ precipProb: null, precipMm: 3 });
    expect(s.reason).toMatch(/^Rain likely/);
    expect(s.score).toBeLessThan(65);
  });

  it("penalises snow, freezing rain and thunderstorms heavily", () => {
    expect(slot({ snowCm: 0.75, code: 73 }).reason).toMatch(/^Snow, about 2 cm/);
    expect(slot({ snowCm: 0.2, code: 71 }).reason).toMatch(/^Light snow/);
    expect(slot({ code: 66 }).rating).not.toBe("great");
    expect(slot({ code: 66 }).reason).toMatch(/^Freezing rain/);
    expect(slot({ code: 95, precipProb: 60 }).reason).toMatch(/^Thunderstorms/);
    expect(slot({ code: 95 }).score).toBeLessThan(slot({ precipProb: 55 }).score);
  });

  it("uses feels-like temperature, so wind chill counts", () => {
    const s = slot({ temp: 2, feelsLike: -5 });
    expect(s.reason).toContain("2°C (feels -5°C)");
    expect(s.score).toBeLessThan(slot({ temp: 2, feelsLike: 2 }).score);
  });

  it("gets steadily worse as it gets colder, and also in strong heat", () => {
    const cold = [12, 5, 0, -10].map((t) => slot({ temp: t, feelsLike: t }).score);
    expect([...cold].sort((a, b) => b - a)).toEqual(cold);
    expect(slot({ temp: 33, feelsLike: 36 }).score).toBeLessThan(slot({ temp: 24, feelsLike: 24 }).score);
  });

  it("describes and penalises wind by gust strength", () => {
    expect(slot({ gust: 35 }).reason).toContain("breezy");
    expect(slot({ gust: 50 }).reason).toContain("windy, gusts to 50 km/h");
    expect(slot({ gust: 70 }).reason).toContain("strong gusts to 70 km/h");
    expect(slot({ gust: 70 }).score).toBeLessThan(slot({ gust: 50 }).score);
  });

  it("knows a December afternoon gets dark around 4:45 PM", () => {
    const late = slot({}, 16, { sunset: `${D}T16:43` });
    expect(late.reason).toContain("dark after 4:43 PM");
    expect(late.metrics.darkMinutes).toBe(77);
    expect(late.score).toBeLessThan(slot({}, 14, { sunset: `${D}T16:43` }).score);
    // A slot that's entirely after sunset says so plainly.
    expect(slot({}, 16, { sunset: `${D}T15:50` }).reason).toContain("after dark");
  });

  it("does not penalise a slot that ends before sunset", () => {
    expect(slot({}, 14, { sunset: `${D}T16:43` }).metrics.darkMinutes).toBe(0);
  });

  it("uses the worst hour in the slot for rain, not the average", () => {
    const s = scoreSlot(D, 12, [calmHour(`${D}T12:00`), calmHour(`${D}T13:00`, { precipProb: 80 })], day(D))!;
    expect(s.metrics.precipProb).toBe(80);
  });

  it("returns null when there's no usable data", () => {
    expect(scoreSlot(D, 12, [], day(D))).toBeNull();
    expect(scoreSlot(D, 12, [calmHour(`${D}T12:00`, { temp: null, precipProb: null })], day(D))).toBeNull();
  });

  it("keeps scores between 0 and 100 even in terrible weather", () => {
    const s = slot({ code: 95, temp: -25, feelsLike: -35, gust: 90 }, 16, { sunset: `${D}T16:00` });
    expect(s.score).toBe(0);
    expect(s.rating).toBe("poor");
  });
});

describe("ratingFor", () => {
  it("maps scores to ratings at the documented thresholds", () => {
    expect([100, 80, 79, 60, 59, 40, 39, 0].map(ratingFor)).toEqual([
      "great", "great", "good", "good", "fair", "fair", "poor", "poor",
    ]);
  });
});

describe("buildWeek", () => {
  const today = "2026-12-02";

  it("shows today plus the next 6 days, in Toronto dates", () => {
    const week = buildWeek(makeForecast(today), { date: today, hour: 8, minute: 0 });
    expect(week.days.map((d) => d.date)).toEqual([
      "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08",
    ]);
    expect(week.days[0].label).toBe("Today, Dec 2");
    expect(week.days[1].label).toBe("Thu, Dec 3");
    expect(week.days[0].slots.map((s) => s.label)).toEqual(["10 AM–12 PM", "12–2 PM", "2–4 PM", "4–6 PM"]);
  });

  it("leaves out slots that have already started today", () => {
    const week = buildWeek(makeForecast(today), { date: today, hour: 12, minute: 30 });
    expect(week.days[0].slots.map((s) => s.start)).toEqual([14, 16]);
    const evening = buildWeek(makeForecast(today), { date: today, hour: 17, minute: 0 });
    expect(evening.days[0].slots).toEqual([]);
    expect(evening.days[0].best).toBeNull();
    expect(evening.bestDays.map((d) => d.date)).not.toContain(today);
  });

  it("ranks days and slots from best to worst", () => {
    const forecast = makeForecast(
      today,
      8,
      {
        "2026-12-03T10:00": { precipProb: 90, precipMm: 3, code: 63 },
        "2026-12-03T12:00": { precipProb: 90, precipMm: 3, code: 63 },
        "2026-12-03T14:00": { precipProb: 90, precipMm: 3, code: 63 },
        "2026-12-03T16:00": { precipProb: 90, precipMm: 3, code: 63 },
        "2026-12-05T12:00": { temp: 20, feelsLike: 20 },
        "2026-12-05T13:00": { temp: 20, feelsLike: 20 },
        "2026-12-06T12:00": { temp: 4, feelsLike: 0 },
        "2026-12-06T13:00": { temp: 4, feelsLike: 0 },
      },
    );
    const week = buildWeek(forecast, { date: today, hour: 8, minute: 0 });
    // The all-day-rain day ranks last.
    expect(week.bestDays.at(-1)!.date).toBe("2026-12-03");
    // Slots across the week are sorted by score, ties broken by the earliest slot.
    const scores = week.bestSlots.map((s) => s.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    expect(week.bestSlots[0]).toMatchObject({ date: "2026-12-02", start: 10 });
    expect(week.bestSlots.at(-1)!.date).toBe("2026-12-03");
  });

  it("skips days the forecast doesn't cover instead of inventing them", () => {
    const week = buildWeek(makeForecast(today, 3), { date: today, hour: 8, minute: 0 });
    expect(week.days).toHaveLength(3);
  });
});

describe("compareWithBooking: flagging showings whose forecast turned bad", () => {
  const forecast = (over: Partial<HourlyPoint>) =>
    makeForecast("2026-12-02", 8, { "2026-12-05T14:00": over, "2026-12-05T15:00": over });

  it("stays quiet when the forecast is still good", () => {
    const current = slotForecast(forecast({}), "2026-12-05", 14);
    expect(compareWithBooking(100, "great", current).kind).toBe("ok");
  });

  it("flags a slot that was Great when booked and is now Poor", () => {
    const current = slotForecast(forecast({ precipProb: 90, precipMm: 4, code: 63, temp: 3, feelsLike: -1 }), "2026-12-05", 14);
    const alert = compareWithBooking(96, "great", current);
    expect(alert.kind).toBe("turned_bad");
    expect(alert.message).toMatch(/^Forecast turned worse: was Great, now Poor\. Rain likely/);
  });

  it("flags a big drop even when it's still technically Good", () => {
    const current = slotForecast(forecast({ precipProb: 55 }), "2026-12-05", 14)!;
    expect(current.rating).toBe("good");
    expect(compareWithBooking(100, "great", current).kind).toBe("turned_bad");
  });

  it("doesn't call it a change if it was already Poor when booked", () => {
    const current = slotForecast(forecast({ precipProb: 90, precipMm: 4, code: 63, temp: 3, feelsLike: -1 }), "2026-12-05", 14);
    expect(compareWithBooking(current!.score, "poor", current).kind).toBe("poor");
  });

  it("flags bad weather on a showing booked before any forecast existed", () => {
    const current = slotForecast(forecast({ precipProb: 90, precipMm: 4, code: 63 }), "2026-12-05", 14);
    const alert = compareWithBooking(null, null, current);
    expect(alert.kind).toBe("turned_bad");
    expect(alert.message).toContain("no forecast when booked");
  });

  it("says when there's no forecast yet for the date", () => {
    expect(compareWithBooking(90, "great", slotForecast(forecast({}), "2027-01-20", 14)).kind).toBe("no_forecast");
  });
});

describe("day header rain", () => {
  const D5 = "2026-12-05";
  it("reports the rain chance during showing hours, and flags wet weather that misses them", () => {
    const f = makeForecast(
      D5,
      1,
      { [`${D5}T02:00`]: { precipProb: 93 }, [`${D5}T03:00`]: { precipProb: 93 } },
      { [D5]: { code: 61, precipProbMax: 93 } },
    );
    const d = buildWeek(f, { date: D5, hour: 8, minute: 0 }).days[0];
    expect(d.showingRainMax).toBe(0);
    expect(d.summary).toBe("Rain outside showing hours");
  });

  it("keeps the plain summary when rain falls during showing hours", () => {
    const f = makeForecast(D5, 1, { [`${D5}T14:00`]: { precipProb: 80 } }, { [D5]: { code: 61, precipProbMax: 80 } });
    const d = buildWeek(f, { date: D5, hour: 8, minute: 0 }).days[0];
    expect(d.showingRainMax).toBe(80);
    expect(d.summary).toBe("Rain");
  });
});
