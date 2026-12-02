import { handle, json, readJson } from "@/lib/http";
import { createShowing, listUpcoming, validateShowing } from "@/lib/showings";
import { torontoNow } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/showings — upcoming saved showings with their current forecast and any alert. */
export const GET = handle(async () => json(await listUpcoming(torontoNow())));

/** POST /api/showings — { address, city, date: "YYYY-MM-DD", slotStart: 10|12|14|16, agentName } */
export const POST = handle(async (req: Request) => {
  const input = validateShowing(await readJson(req), torontoNow());
  const id = await createShowing(input);
  return json({ id }, 201);
});
