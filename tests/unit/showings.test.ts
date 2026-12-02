import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CITIES } from "@/lib/cities";
import { ApiError } from "@/lib/http";
import { validateShowing } from "@/lib/showings";

const now = { date: "2026-12-02", hour: 13, minute: 5 };
const good = { address: "  12  Main St, Brampton ", city: "brampton", date: "2026-12-05", slotStart: 14, agentName: "Priya" };

const fieldsOf = (body: Record<string, unknown>) => {
  try {
    validateShowing(body, now);
  } catch (err) {
    expect(err).toBeInstanceOf(ApiError);
    return ((err as ApiError).details as { field: string }[]).map((e) => e.field).sort();
  }
  return [];
};

describe("validateShowing", () => {
  it("accepts a valid showing and tidies whitespace", () => {
    expect(validateShowing(good, now)).toEqual({
      address: "12 Main St, Brampton",
      city: "brampton",
      date: "2026-12-05",
      slotStart: 14,
      agentName: "Priya",
    });
  });

  it("accepts the slot as a string, as a form sends it", () => {
    expect(validateShowing({ ...good, slotStart: "16" }, now).slotStart).toBe(16);
  });

  it("reports every bad field at once", () => {
    expect(fieldsOf({})).toEqual(["address", "agentName", "city", "date", "slotStart"]);
    expect(fieldsOf({ ...good, city: "ottawa", slotStart: 11 })).toEqual(["city", "slotStart"]);
  });

  it("rejects past dates, dates too far ahead and slots that have started today", () => {
    expect(fieldsOf({ ...good, date: "2026-12-01" })).toEqual(["date"]);
    expect(fieldsOf({ ...good, date: "2027-02-01" })).toEqual(["date"]);
    expect(fieldsOf({ ...good, date: "2026-12-02", slotStart: 12 })).toEqual(["slotStart"]);
    expect(validateShowing({ ...good, date: "2026-12-02", slotStart: 14 }, now).slotStart).toBe(14);
  });

  it("rejects over-long text", () => {
    expect(fieldsOf({ ...good, address: "x".repeat(301), agentName: "y".repeat(101) })).toEqual(["address", "agentName"]);
  });
});

describe("city list", () => {
  it("includes every city the brief requires", () => {
    const names = CITIES.map((c) => c.name);
    for (const required of ["Brampton", "Mississauga", "Toronto", "Vaughan", "Oakville", "Milton"]) {
      expect(names).toContain(required);
    }
  });

  it("matches the cities the database accepts", () => {
    const sql = readFileSync("supabase/migrations/20261202000000_create_planner.sql", "utf8");
    const list = sql.match(/check \(city in \(([^)]*)\)\)/)![1];
    const dbCities = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(dbCities).toEqual(CITIES.map((c) => c.slug).sort());
  });
});
