import { isAddress } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { getDay, latestDay, positionsOf, proveLeaf } from "@/lib/server/census";
import { bad, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/*
 * GET /api/holder?address=<0x…>[&day=<day>]: every stock token balance the census lists for one address that day, each with
 * its Merkle proof. An address that is not listed gets an empty list (a missing holder can be claimed on chain).
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "holder", 30, 1500))) return tooMany();
  const u = new URL(request.url);
  const a = (u.searchParams.get("address") ?? "").trim();
  if (!isAddress(a)) return bad("Paste a 0x address (40 hex characters).");
  const d = u.searchParams.get("day");
  if (d !== null && !/^\d{5}$/.test(d)) return bad("Day is the UTC day number.");
  const file = d ? getDay(Number(d)) : latestDay();
  if (!file) return bad("No census day has been built yet.");
  const positions = positionsOf(file, a).map((p) => ({ symbol: p.symbol, ...proveLeaf(file, p.index) }));
  return ok({ day: file.day, date: file.date, root: file.root, leafCount: file.leafCount, snapshotBlock: file.snapshotBlock, address: a.toLowerCase(), positions }, 60);
}
