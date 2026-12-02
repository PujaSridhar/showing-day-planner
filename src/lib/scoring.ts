import type { DailyPoint, Forecast, HourlyPoint } from "./openmeteo";
import { SLOT_HOURS, SLOT_STARTS, slotLabel, type SlotStart } from "./slots";
import { addDays, formatClock, formatDay, minutesOfDay, type LocalNow } from "./time";
import { describeCode, isFog, isFreezing, isSnowy, isThunder } from "./weather-codes";

export type Rating = "great" | "good" | "fair" | "poor";

export type SlotScore = {
  date: string;
  start: SlotStart;
  label: string; // "2–4 PM"
  score: number; // 0–100, higher is better
  rating: Rating;
  reason: string; // "Dry and 12°C, light wind"
  metrics: {
    temp: number | null;
    feelsLike: number | null;
    precipProb: number;
    precipMm: number;
    snowCm: number;
    gust: number | null;
    darkMinutes: number;
  };
};

export type DayView = {
  date: string;
  label: string; // "Thu, Dec 4"
  summary: string; // "Partly cloudy"
  icon: string;
  high: number | null;
  low: number | null;
  precipProbMax: number | null; // whole day, overnight included
  showingRainMax: number | null; // highest hourly rain chance from 10 AM to 6 PM
  sunset: string | null; // "4:43 PM"
  slots: SlotScore[]; // in time order; past slots left out
  best: SlotScore | null;
};

export type WeekView = {
  days: DayView[]; // next 7 days, in date order
  bestDays: DayView[]; // days with any slot left, best first
  bestSlots: SlotScore[]; // every remaining slot this week, best first
};

/*
 * What makes a showing slot good or bad.
 *
 * Every slot starts at 100 and loses points for what actually hurts a showing:
 *  - Wet weather matters most: fewer people come, floors get muddy and listing photos look grey.
 *    Thunderstorms and freezing rain are the worst (also a safety issue on steps and driveways),
 *    then snow, then rain by how likely it is.
 *  - Cold matters, using "feels like" so wind chill counts: people wait at the door, tour the yard
 *    quickly and leave. Comfortable is roughly 12–24°C; strong heat also costs a little.
 *  - Strong gusts are unpleasant and make doors and signs a nuisance.
 *  - Darkness: after sunset buyers can't judge the outside, the street or natural light.
 *    In a Toronto December the sun sets around 4:45 PM, so the 4–6 PM slot is mostly dark.
 * The weights are judgment calls, tuned so that "dry, mild, calm, daylight" scores in the 90s
 * and "rain likely" alone drops a slot to Fair.
 */
export const RATING_THRESHOLDS: [Rating, number][] = [
  ["great", 80],
  ["good", 60],
  ["fair", 40],
  ["poor", 0],
];

export const ratingFor = (score: number): Rating => RATING_THRESHOLDS.find(([, min]) => score >= min)![0];

export const RATING_LABEL: Record<Rating, string> = { great: "Great", good: "Good", fair: "Fair", poor: "Poor" };
const RATING_RANK: Record<Rating, number> = { great: 3, good: 2, fair: 1, poor: 0 };

const round = (n: number) => Math.round(n);
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
const max = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.max(...v) : null;
};
const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, x) => a + x, 0) / v.length : null;
};

/** Scores one 2-hour slot from its hourly forecast. Returns null when there isn't enough data. */
export function scoreSlot(date: string, start: SlotStart, hours: HourlyPoint[], day: DailyPoint | undefined): SlotScore | null {
  if (hours.length === 0 || hours.every((h) => h.temp === null && h.precipProb === null)) return null;

  const codes = hours.map((h) => h.code).filter((c): c is number => c !== null);
  const precipProb = max(hours.map((h) => h.precipProb)) ?? 0;
  const precipMm = sum(hours.map((h) => h.precipMm));
  const snowCm = sum(hours.map((h) => h.snowCm));
  const temp = mean(hours.map((h) => h.temp));
  const feelsLike = mean(hours.map((h) => h.feelsLike)) ?? temp;
  const gust = max(hours.map((h) => h.gust));

  const slotStartMin = start * 60;
  const slotEndMin = (start + SLOT_HOURS) * 60;
  const sunsetMin = day?.sunset ? minutesOfDay(day.sunset) : null;
  const darkMinutes = sunsetMin === null ? 0 : Math.max(0, slotEndMin - Math.max(slotStartMin, sunsetMin));

  let penalty = 0;

  // 1. Precipitation: describe and penalise the worst thing that's likely.
  let wet = "Dry";
  if (codes.some(isThunder)) {
    penalty += 55;
    wet = "Thunderstorms";
  } else if (codes.some(isFreezing)) {
    penalty += 55;
    wet = "Freezing rain, icy";
  } else if (snowCm >= 1) {
    penalty += 45;
    wet = `Snow, about ${snowCm >= 1.5 ? round(snowCm) : 1} cm`;
  } else if (snowCm >= 0.2) {
    penalty += 25;
    wet = "Light snow";
  } else if (codes.some(isSnowy) && precipProb >= 40) {
    penalty += 12;
    wet = `Flurries possible (${round(precipProb)}%)`;
  } else if (precipProb >= 70 || precipMm >= 2) {
    penalty += 45;
    wet = `Rain likely (${round(precipProb)}%)`;
  } else if (precipProb >= 50 || precipMm >= 0.5) {
    penalty += 28;
    wet = `Rain possible (${round(precipProb)}%)`;
  } else if (precipProb >= 30) {
    penalty += 15;
    wet = `Chance of rain (${round(precipProb)}%)`;
  } else if (precipProb >= 15) {
    penalty += 5;
    wet = `Mostly dry (${round(precipProb)}% rain)`;
  } else if (codes.some(isFog)) {
    penalty += 5;
    wet = "Foggy";
  }

  // 2. Temperature, as it feels outside.
  if (feelsLike !== null) {
    if (feelsLike < 12) penalty += Math.min(35, (12 - feelsLike) * 1.5);
    else if (feelsLike > 27) penalty += Math.min(25, (feelsLike - 27) * 2.5);
  }
  let warmth = "";
  if (temp !== null) {
    warmth = `${round(temp)}°C`;
    if (feelsLike !== null && Math.abs(feelsLike - temp) >= 3) warmth += ` (feels ${round(feelsLike)}°C)`;
  }

  // 3. Wind.
  let windy = "light wind";
  if (gust !== null) {
    if (gust >= 60) {
      penalty += 25;
      windy = `strong gusts to ${round(gust)} km/h`;
    } else if (gust >= 45) {
      penalty += 12;
      windy = `windy, gusts to ${round(gust)} km/h`;
    } else if (gust >= 30) {
      penalty += 4;
      windy = "breezy";
    }
  }

  // 4. Daylight.
  penalty += 35 * (darkMinutes / (SLOT_HOURS * 60));

  const score = Math.max(0, Math.min(100, round(100 - penalty)));
  let reason = warmth ? `${wet} and ${warmth}, ${windy}` : `${wet}, ${windy}`;
  if (darkMinutes > 0 && day?.sunset) {
    reason += darkMinutes >= SLOT_HOURS * 60 ? "; after dark" : `; dark after ${formatClock(day.sunset.slice(11, 16))}`;
  }

  return {
    date,
    start,
    label: slotLabel(start),
    score,
    rating: ratingFor(score),
    reason,
    metrics: {
      temp: temp === null ? null : Math.round(temp * 10) / 10,
      feelsLike: feelsLike === null ? null : Math.round(feelsLike * 10) / 10,
      precipProb: round(precipProb),
      precipMm: Math.round(precipMm * 10) / 10,
      snowCm: Math.round(snowCm * 10) / 10,
      gust: gust === null ? null : round(gust),
      darkMinutes,
    },
  };
}

function hoursForSlot(forecast: Forecast, date: string, start: number): HourlyPoint[] {
  const wanted = new Set(Array.from({ length: SLOT_HOURS }, (_, i) => `${date}T${String(start + i).padStart(2, "0")}:00`));
  return forecast.hourly.filter((h) => wanted.has(h.time));
}

/** The current forecast for one slot (used for saved showings), or null if it's outside the forecast. */
export function slotForecast(forecast: Forecast, date: string, start: SlotStart): SlotScore | null {
  const day = forecast.daily.find((d) => d.date === date);
  if (!day) return null;
  return scoreSlot(date, start, hoursForSlot(forecast, date, start), day);
}

const bySlotQuality = (a: SlotScore, b: SlotScore) =>
  b.score - a.score || a.date.localeCompare(b.date) || a.start - b.start;

/**
 * Builds the week ahead: today plus the next 6 days, in Toronto time.
 * Slots that have already started today are left out, since they can't be booked.
 */
export function buildWeek(forecast: Forecast, now: LocalNow): WeekView {
  const days: DayView[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(now.date, i);
    const daily = forecast.daily.find((d) => d.date === date);
    if (!daily) continue;

    const slots = SLOT_STARTS.filter((start) => date > now.date || start > now.hour)
      .map((start) => scoreSlot(date, start, hoursForSlot(forecast, date, start), daily))
      .filter((s): s is SlotScore => s !== null);
    const { text, icon } = describeCode(daily.code);
    const showingHours = SLOT_STARTS.flatMap((start) => hoursForSlot(forecast, date, start));
    const showingProbs = showingHours.map((h) => h.precipProb).filter((p): p is number => p !== null);

    days.push({
      date,
      label: i === 0 ? `Today, ${formatDay(date).split(", ")[1]}` : formatDay(date),
      // The daily code covers all 24 hours. If the wet weather misses the showing hours, say so.
      summary:
        daily.code !== null && daily.code >= 51 && showingProbs.length && Math.max(...showingProbs) < 30
          ? `${text} outside showing hours`
          : text,
      icon,
      high: daily.high === null ? null : round(daily.high),
      low: daily.low === null ? null : round(daily.low),
      precipProbMax: daily.precipProbMax,
      showingRainMax: showingProbs.length ? round(Math.max(...showingProbs)) : null,
      sunset: daily.sunset ? formatClock(daily.sunset.slice(11, 16)) : null,
      slots,
      best: slots.length ? [...slots].sort(bySlotQuality)[0] : null,
    });
  }

  const bestDays = days.filter((d) => d.best).sort((a, b) => bySlotQuality(a.best!, b.best!));
  const bestSlots = days.flatMap((d) => d.slots).sort(bySlotQuality);
  return { days, bestDays, bestSlots };
}

export type ShowingAlert =
  | { kind: "ok"; message: string }
  | { kind: "turned_bad"; message: string }
  | { kind: "poor"; message: string }
  | { kind: "no_forecast"; message: string };

/**
 * Compares a saved showing's forecast now with what it was when it was booked.
 * "Turned bad" means it has dropped into Fair or Poor from something better (or from
 * no forecast at all, since the agent never saw the bad news), or lost 20+ points.
 */
export function compareWithBooking(
  bookedScore: number | null,
  bookedRating: Rating | null,
  current: SlotScore | null,
): ShowingAlert {
  if (!current) {
    return { kind: "no_forecast", message: "No forecast yet. It appears about 7 days ahead." };
  }
  const nowLabel = RATING_LABEL[current.rating];
  const droppedRating = bookedRating === null || RATING_RANK[current.rating] < RATING_RANK[bookedRating];
  const droppedScore = bookedScore !== null && bookedScore - current.score >= 20;
  const isBadNow = current.rating === "fair" || current.rating === "poor";

  if ((isBadNow && droppedRating) || droppedScore) {
    const was = bookedRating ? `was ${RATING_LABEL[bookedRating]}` : "no forecast when booked";
    return { kind: "turned_bad", message: `Forecast turned worse: ${was}, now ${nowLabel}. ${current.reason}.` };
  }
  if (current.rating === "poor") {
    return { kind: "poor", message: `Poor weather expected. ${current.reason}.` };
  }
  return { kind: "ok", message: `${nowLabel}: ${current.reason}.` };
}
