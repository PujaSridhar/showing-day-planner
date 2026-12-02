import { ApiError, handle, json } from "@/lib/http";
import { deleteShowing } from "@/lib/showings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** DELETE /api/showings/:id — cancel a saved showing. */
export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const raw = (await ctx.params).id;
  if (!/^[1-9]\d{0,15}$/.test(raw) || !(await deleteShowing(Number(raw)))) {
    throw new ApiError(404, "not_found", "That showing no longer exists.");
  }
  return json({ ok: true });
});
