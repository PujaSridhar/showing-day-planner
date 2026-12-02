import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getForecastRoute } from "@/app/api/forecast/route";
import { GET as listShowings, POST as createShowing } from "@/app/api/showings/route";
import { DELETE as deleteShowing } from "@/app/api/showings/[id]/route";
import { closeDb, db } from "@/lib/db";
import { makeForecast } from "../fixtures/forecast";
import { ageCache, ctx, fakeOpenMeteo, NOW, openMeteoDown, prepareDatabase, request, resetData, TEST_DB } from "./setup";

const calm = makeForecast("2026-12-02", 8);
const RAIN = { precipProb: 90, precipMm: 3, code: 63 };
const rainySat = makeForecast("2026-12-02", 8, { "2026-12-05T14:00": RAIN, "2026-12-05T15:00": RAIN });

const showing = { address: "12 Main St, Brampton", city: "brampton", date: "2026-12-05", slotStart: 14, agentName: "Priya" };

async function forecast(city = "toronto") {
  const res = await getForecastRoute(request(`/api/forecast?city=${city}`));
  return { res, json: await res.json() };
}
async function book(body: Record<string, unknown> = showing) {
  const res = await createShowing(request("/api/showings", { method: "POST", body }));
  return { res, json: await res.json() };
}
async function upcoming() {
  return (await listShowings()).json();
}

describe.skipIf(!TEST_DB)("Showing Day Planner API (against a real Postgres)", () => {
  beforeAll(prepareDatabase);
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    await resetData();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  afterAll(closeDb);

  describe("GET /api/forecast", () => {
    it("returns the week ahead in Toronto time, with past slots left out", async () => {
      fakeOpenMeteo(calm);
      const { res, json } = await forecast("toronto");
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(json.city).toEqual({ slug: "toronto", name: "Toronto" });
      expect(json.stale).toBe(false);
      expect(json.week.days).toHaveLength(7);
      expect(json.week.days[0].label).toBe("Today, Dec 2");
      // It's 10:00 AM, so the 10 AM slot has started; 12, 2 and 4 PM are left today.
      expect(json.week.days[0].slots.map((s: { start: number }) => s.start)).toEqual([12, 14, 16]);
      expect(json.week.bestSlots[0]).toHaveProperty("reason");
    });

    it("calls Open-Meteo at most once an hour per city", async () => {
      const om = fakeOpenMeteo(calm);
      await forecast("toronto");
      await forecast("toronto");
      await forecast("toronto");
      expect(om).toHaveBeenCalledTimes(1);

      await forecast("milton"); // each city has its own cache
      expect(om).toHaveBeenCalledTimes(2);

      await ageCache(61);
      await forecast("toronto");
      expect(om).toHaveBeenCalledTimes(3);
    });

    it("shows the last good forecast, marked stale, when Open-Meteo is down", async () => {
      fakeOpenMeteo(calm);
      await forecast("vaughan");
      await ageCache(90);
      openMeteoDown();
      vi.spyOn(console, "error").mockImplementation(() => {});

      const { res, json } = await forecast("vaughan");
      expect(res.status).toBe(200);
      expect(json.stale).toBe(true);
      expect(json.week.days).toHaveLength(7);
    });

    it("explains plainly when there's no weather to show", async () => {
      openMeteoDown();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { res, json } = await forecast("oakville");
      expect(res.status).toBe(503);
      expect(json.error.code).toBe("weather_unavailable");
      expect(json.error.message).not.toMatch(/fetch failed|TypeError/);
    });

    it("rejects an unknown city", async () => {
      fakeOpenMeteo(calm);
      const { res, json } = await forecast("ottawa");
      expect(res.status).toBe(400);
      expect(json.error.code).toBe("unknown_city");
    });
  });

  describe("saved showings", () => {
    it("saves a showing with its forecast at booking time and lists it", async () => {
      fakeOpenMeteo(calm);
      const { res, json } = await book();
      expect(res.status).toBe(201);
      expect(json.id).toBeGreaterThan(0);

      const [row] = await db()`select booked_rating, booked_score from showings where id = ${json.id}`;
      expect(row).toEqual({ booked_rating: "great", booked_score: 100 });

      const list = await upcoming();
      expect(list.forecastUnavailable).toEqual([]);
      expect(list.showings).toHaveLength(1);
      expect(list.showings[0]).toMatchObject({
        address: "12 Main St, Brampton",
        cityName: "Brampton",
        dateLabel: "Sat, Dec 5",
        slotLabel: "2–4 PM",
        agentName: "Priya",
        alert: { kind: "ok" },
      });
    });

    it("flags a showing whose forecast has turned bad since it was booked", async () => {
      let current = calm;
      fakeOpenMeteo(() => current);
      await book();

      current = rainySat;
      await ageCache(61); // the next look fetches the new forecast
      const [s] = (await upcoming()).showings;
      expect(s.alert.kind).toBe("turned_bad");
      expect(s.alert.message).toMatch(/^Forecast turned worse: was Great, now Fair\. Rain likely \(90%\)/);
      expect(s.current.rating).toBe("fair");
    });

    it("still saves a showing when the weather can't be checked, and says so in the list", async () => {
      openMeteoDown();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { res, json } = await book();
      expect(res.status).toBe(201);
      const [row] = await db()`select booked_rating from showings where id = ${json.id}`;
      expect(row.booked_rating).toBeNull();

      const list = await upcoming();
      expect(list.forecastUnavailable).toEqual(["Brampton"]);
      expect(list.showings[0].alert.kind).toBe("no_forecast");
    });

    it("lists showings soonest first and leaves out ones that are over", async () => {
      fakeOpenMeteo(calm);
      await book({ ...showing, date: "2026-12-07", slotStart: 10 });
      await book({ ...showing, address: "9 Queen St", city: "toronto", date: "2026-12-03", slotStart: 16 });
      await book({ ...showing, address: "4 Elm Ave", date: "2026-12-02", slotStart: 12 });
      // One that already happened, inserted directly since the API won't book the past.
      await db()`insert into showings (address, city, showing_date, slot_start, agent_name)
                 values ('1 Old Rd', 'toronto', '2026-12-01', 14, 'Sam')`;

      const list = await upcoming();
      expect(list.showings.map((s: { date: string; slotStart: number }) => `${s.date} ${s.slotStart}`)).toEqual([
        "2026-12-02 12",
        "2026-12-03 16",
        "2026-12-07 10",
      ]);
    });

    it("checks the weather once per city, however many showings there are", async () => {
      const om = fakeOpenMeteo(calm);
      await book({ ...showing, slotStart: 10 });
      await book({ ...showing, slotStart: 12 });
      await book({ ...showing, slotStart: 16 });
      await ageCache(61);
      om.mockClear();
      await upcoming();
      expect(om).toHaveBeenCalledTimes(1);
    });

    it("won't double-book the same property and time", async () => {
      fakeOpenMeteo(calm);
      await book();
      const { res, json } = await book({ ...showing, address: "12 MAIN ST,  brampton" });
      expect(res.status).toBe(409);
      expect(json.error.code).toBe("already_booked");
    });

    it("returns field-level errors for bad input", async () => {
      fakeOpenMeteo(calm);
      const { res, json } = await book({ ...showing, date: "2026-12-01", city: "ottawa" });
      expect(res.status).toBe(400);
      expect(json.error.code).toBe("validation_error");
      expect(json.error.details.map((d: { field: string }) => d.field).sort()).toEqual(["city", "date"]);

      const bad = await createShowing(request("/api/showings", { method: "POST", body: "{not json" }));
      expect(bad.status).toBe(400);
    });

    it("cancels a showing", async () => {
      fakeOpenMeteo(calm);
      const { json } = await book();
      expect((await deleteShowing(request(`/api/showings/${json.id}`, { method: "DELETE" }), ctx(json.id))).status).toBe(200);
      expect((await upcoming()).showings).toEqual([]);
      expect((await deleteShowing(request(`/api/showings/${json.id}`, { method: "DELETE" }), ctx(json.id))).status).toBe(404);
      expect((await deleteShowing(request("/api/showings/abc", { method: "DELETE" }), ctx("abc"))).status).toBe(404);
    });
  });
});
