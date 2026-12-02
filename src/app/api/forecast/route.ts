import { findCity } from "@/lib/cities";
import { getForecast } from "@/lib/forecast-service";
import { ApiError, handle, json } from "@/lib/http";
import { buildWeek } from "@/lib/scoring";
import { torontoNow } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/forecast?city=toronto — the week ahead with ranked showing slots. */
export const GET = handle(async (req: Request) => {
  const city = findCity(new URL(req.url).searchParams.get("city"));
  if (!city) throw new ApiError(400, "unknown_city", "Pick a city from the list.");

  const { forecast, fetchedAt, stale } = await getForecast(city);
  return json({
    city: { slug: city.slug, name: city.name },
    updatedAt: fetchedAt.toISOString(),
    stale,
    week: buildWeek(forecast, torontoNow()),
  });
});
