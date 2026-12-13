import { allowPublic, tooMany } from "@/lib/guard";
import { getDay } from "@/lib/server/census";
import { bad, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/day/<day>: one day's summary and per-token statistics (no leaves; the full list is /api/day/<day>/file). */
export async function GET(request: Request, ctx: { params: Promise<{ d: string }> }) {
  if (!(await allowPublic(getStore(), request, "day", 60, 3000))) return tooMany();
  const { d } = await ctx.params;
  if (!/^\d{5}$/.test(d)) return bad("Day is the UTC day number (days since 1970-01-01).");
  const file = getDay(Number(d));
  if (!file) return bad("No census for that day.");
  const { leaves: _leaves, ...rest } = file;
  void _leaves;
  return ok(rest, 300);
}
