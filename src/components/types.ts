import type { Showing } from "@/lib/showings";
import type { WeekView } from "@/lib/scoring";

export type ForecastResponse = { city: { slug: string; name: string }; updatedAt: string; stale: boolean; week: WeekView };
export type ShowingsResponse = { showings: Showing[]; forecastUnavailable: string[] };
export type ApiErrorBody = { error: { code: string; message: string; details?: { field: string; message: string }[] } };
export type CityOption = { slug: string; name: string };
export type BookingDraft = { date: string; slotStart: number };
