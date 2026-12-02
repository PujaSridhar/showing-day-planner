import { CITIES, findCity } from "./cities";
import { db } from "./db";
import { getForecast } from "./forecast-service";
import { ApiError, type FieldError } from "./http";
import { compareWithBooking, slotForecast, type Rating, type ShowingAlert, type SlotScore } from "./scoring";
import { isSlotStart, slotLabel, SLOT_HOURS, type SlotStart } from "./slots";
import { addDays, formatDay, isIsoDate, type LocalNow } from "./time";

export const MAX_DAYS_AHEAD = 60;

export type NewShowing = { address: string; city: string; date: string; slotStart: SlotStart; agentName: string };

export type Showing = {
  id: number;
  address: string;
  city: string;
  cityName: string;
  date: string;
  dateLabel: string;
  slotStart: SlotStart;
  slotLabel: string;
  agentName: string;
  booked: { score: number | null; rating: Rating | null; reason: string | null };
  current: SlotScore | null;
  alert: ShowingAlert;
};

type Row = {
  id: string;
  address: string;
  city: string;
  showing_date: string;
  slot_start: number;
  agent_name: string;
  booked_score: number | null;
  booked_rating: Rating | null;
  booked_reason: string | null;
};

export function validateShowing(body: Record<string, unknown>, now: LocalNow): NewShowing {
  const errors: FieldError[] = [];
  const text = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

  const address = text(body.address);
  if (address.length < 3) errors.push({ field: "address", message: "Enter the property address." });
  else if (address.length > 300) errors.push({ field: "address", message: "That address is too long." });

  const agentName = text(body.agentName);
  if (!agentName) errors.push({ field: "agentName", message: "Enter the agent's name." });
  else if (agentName.length > 100) errors.push({ field: "agentName", message: "That name is too long." });

  const city = typeof body.city === "string" ? body.city : "";
  if (!findCity(city)) errors.push({ field: "city", message: `Pick a city: ${CITIES.map((c) => c.name).join(", ")}.` });

  const slotStart = typeof body.slotStart === "string" ? Number(body.slotStart) : body.slotStart;
  if (!isSlotStart(slotStart)) errors.push({ field: "slotStart", message: "Pick a time slot." });

  const date = body.date;
  if (!isIsoDate(date)) {
    errors.push({ field: "date", message: "Pick a date." });
  } else if (date < now.date) {
    errors.push({ field: "date", message: "That date has already passed." });
  } else if (date > addDays(now.date, MAX_DAYS_AHEAD)) {
    errors.push({ field: "date", message: `Showings can be booked up to ${MAX_DAYS_AHEAD} days ahead.` });
  } else if (date === now.date && isSlotStart(slotStart) && slotStart <= now.hour) {
    errors.push({ field: "slotStart", message: "That time has already started today. Pick a later slot." });
  }

  if (errors.length) throw new ApiError(400, "validation_error", "Please fix the highlighted fields.", errors);
  return { address, city, date: date as string, slotStart: slotStart as SlotStart, agentName };
}

/** Saves a showing along with the forecast for its slot right now, to compare against later. */
export async function createShowing(input: NewShowing): Promise<number> {
  let booked: SlotScore | null = null;
  try {
    const { forecast } = await getForecast(findCity(input.city)!);
    booked = slotForecast(forecast, input.date, input.slotStart);
  } catch {
    // No forecast right now shouldn't stop an agent saving a showing; we'll compare once one exists.
  }

  try {
    const [row] = await db()<{ id: string }[]>`
      insert into showings (address, city, showing_date, slot_start, agent_name, booked_score, booked_rating, booked_reason)
      values (${input.address}, ${input.city}, ${input.date}, ${input.slotStart}, ${input.agentName},
              ${booked?.score ?? null}, ${booked?.rating ?? null}, ${booked?.reason ?? null})
      returning id`;
    return Number(row.id);
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new ApiError(409, "already_booked", "This property already has a showing booked for that time.", [
        { field: "slotStart", message: "Already booked. Pick another time." },
      ]);
    }
    throw err;
  }
}

/** Upcoming showings (not yet finished), soonest first, each with today's forecast for its slot. */
export async function listUpcoming(now: LocalNow): Promise<{ showings: Showing[]; forecastUnavailable: string[] }> {
  const rows = await db()<Row[]>`
    select id, address, city, to_char(showing_date, 'YYYY-MM-DD') as showing_date, slot_start, agent_name,
           booked_score, booked_rating, booked_reason
    from showings
    where showing_date > ${now.date}
       or (showing_date = ${now.date} and slot_start + ${SLOT_HOURS} > ${now.hour})
    order by showing_date, slot_start, id
    limit 100`;

  // One forecast lookup per city, not per showing.
  const forecasts = new Map<string, Awaited<ReturnType<typeof getForecast>> | null>();
  for (const city of new Set(rows.map((r) => r.city))) {
    try {
      forecasts.set(city, await getForecast(findCity(city)!));
    } catch {
      forecasts.set(city, null);
    }
  }

  const showings = rows.map((r): Showing => {
    const slotStart = r.slot_start as SlotStart;
    const f = forecasts.get(r.city);
    const current = f ? slotForecast(f.forecast, r.showing_date, slotStart) : null;
    const alert: ShowingAlert = f
      ? compareWithBooking(r.booked_score, r.booked_rating, current)
      : { kind: "no_forecast", message: "Couldn't check the latest forecast right now." };
    return {
      id: Number(r.id),
      address: r.address,
      city: r.city,
      cityName: findCity(r.city)?.name ?? r.city,
      date: r.showing_date,
      dateLabel: formatDay(r.showing_date),
      slotStart,
      slotLabel: slotLabel(slotStart),
      agentName: r.agent_name,
      booked: { score: r.booked_score, rating: r.booked_rating, reason: r.booked_reason },
      current,
      alert,
    };
  });

  const forecastUnavailable = [...forecasts].filter(([, f]) => f === null).map(([c]) => findCity(c)?.name ?? c);
  return { showings, forecastUnavailable };
}

export async function deleteShowing(id: number): Promise<boolean> {
  const rows = await db()`delete from showings where id = ${id} returning id`;
  return rows.length > 0;
}
