import { describe, expect, it } from "vitest";
import { addDays, formatClock, formatDay, formatHour, isIsoDate, minutesOfDay, torontoNow } from "@/lib/time";
import { isSlotStart, slotLabel, SLOT_STARTS } from "@/lib/slots";

describe("torontoNow", () => {
  it("gives Toronto's date and hour, not the server's or the browser's", () => {
    // 10:29 AM in India on Dec 4 is still Dec 3, 11:59 PM in Toronto.
    expect(torontoNow(new Date("2026-12-04T04:59:00Z"))).toEqual({ date: "2026-12-03", hour: 23, minute: 59 });
    expect(torontoNow(new Date("2026-12-04T05:00:00Z"))).toEqual({ date: "2026-12-04", hour: 0, minute: 0 });
  });

  it("follows daylight saving time", () => {
    expect(torontoNow(new Date("2026-07-01T16:00:00Z")).hour).toBe(12); // EDT, UTC-4
    expect(torontoNow(new Date("2026-12-01T17:00:00Z")).hour).toBe(12); // EST, UTC-5
  });
});

describe("date helpers", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-07", 1)).toBe("2027-03-08"); // DST weekend doesn't skip or repeat a day
    expect(addDays("2026-12-04", -4)).toBe("2026-11-30");
  });

  it("accepts only real YYYY-MM-DD dates", () => {
    expect(isIsoDate("2026-12-04")).toBe(true);
    for (const bad of ["2026-02-30", "2026-13-01", "12/04/2026", "2026-12-4", "", 20261204, null]) {
      expect(isIsoDate(bad)).toBe(false);
    }
  });

  it("formats days, hours and clock times for people", () => {
    expect(formatDay("2026-12-04")).toBe("Fri, Dec 4");
    expect([10, 12, 16, 0].map(formatHour)).toEqual(["10 AM", "12 PM", "4 PM", "12 AM"]);
    expect(formatClock("16:43")).toBe("4:43 PM");
    expect(formatClock("07:05")).toBe("7:05 AM");
    expect(minutesOfDay("2026-12-04T16:43")).toBe(1003);
  });
});

describe("slots", () => {
  it("are the four 2-hour daytime blocks from 10 AM to 6 PM", () => {
    expect(SLOT_STARTS.map(slotLabel)).toEqual(["10 AM–12 PM", "12–2 PM", "2–4 PM", "4–6 PM"]);
    expect([10, 12, 14, 16].every(isSlotStart)).toBe(true);
    expect([8, 11, 18, "14", null].some(isSlotStart)).toBe(false);
  });
});
