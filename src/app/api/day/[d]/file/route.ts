import { allowPublic, tooMany } from "@/lib/guard";
import { getDay, leafAt } from "@/lib/server/census";
import { bad } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/*
 * GET /api/day/<day>/file: the day's full leaf list in the canonical text form, one "token,holder,value" line per leaf in tree
 * order (sentinels included). Its sha256 is the fileHash the publisher puts on chain with the root.
 */
export async function GET(request: Request, ctx: { params: Promise<{ d: string }> }) {
  if (!(await allowPublic(getStore(), request, "dayfile", 6, 120))) return tooMany();
  const { d } = await ctx.params;
  if (!/^\d{5}$/.test(d)) return bad("Day is the UTC day number (days since 1970-01-01).");
  const file = getDay(Number(d));
  if (!file) return bad("No census for that day.");
  const lines: string[] = [];
  for (let i = 0; i < file.leaves.length; i++) {
    const l = leafAt(file, i);
    lines.push(`${l.token},${l.holder},${l.value}`);
  }
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="holldora-day-${file.day}.csv"`,
      "cache-control": "public, max-age=0, s-maxage=3600",
    },
  });
}
