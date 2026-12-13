import { randomInt } from "node:crypto";
import { allowPublic, tooMany } from "@/lib/guard";
import { getDay, isHolderIndex, latestDay, proveLeaf } from "@/lib/server/census";
import { bad, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/*
 * GET /api/pick[?day=<day>][&token=<address>]: five holder leaves picked at random by the server (crypto RNG), each with its
 * Merkle proof, plus the day's root. The browser checks the proofs itself and then checks each balance against the chain.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "sample", 20, 600))) return tooMany();
  const u = new URL(request.url);
  const d = u.searchParams.get("day");
  if (d !== null && !/^\d{5}$/.test(d)) return bad("Day is the UTC day number.");
  const file = d ? getDay(Number(d)) : latestDay();
  if (!file) return bad("No census day has been built yet.");
  const token = u.searchParams.get("token")?.toLowerCase();
  let lo = 1;
  let hi = file.leaves.length - 2;
  if (token) {
    const t = file.tokens.find((x) => x.token === token);
    if (!t) return bad("That token is not in this day's census.");
    lo = t.startIndex + 1;
    hi = t.startIndex + t.holders;
  }
  const pool = hi - lo + 1;
  if (pool < 1) return bad("No holders to pick from.");
  const picked = new Set<number>();
  let guard = 0;
  while (picked.size < Math.min(5, pool) && guard++ < 500) {
    const i = lo + randomInt(pool);
    if (isHolderIndex(file, i)) picked.add(i);
  }
  const symbolOf = new Map(file.tokens.map((t) => [t.token, t.symbol]));
  const leaves = [...picked].sort((a, b) => a - b).map((i) => {
    const p = proveLeaf(file, i);
    return { ...p, symbol: symbolOf.get(p.leaf.token) ?? null };
  });
  const res = ok({ day: file.day, date: file.date, root: file.root, leafCount: file.leafCount, snapshotBlock: file.snapshotBlock, leaves }, 0);
  res.headers.set("cache-control", "no-store");
  return res;
}
