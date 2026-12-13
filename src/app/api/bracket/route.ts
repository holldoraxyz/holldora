import { isAddress } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { bracketOf, getDay, proveLeaf } from "@/lib/server/census";
import { bad, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/*
 * GET /api/bracket?day=<day>&token=<0x…>[&holder=<0x…>]: the two adjacent leaves (with proofs) that a missing-holder or
 * missing-token claim needs. 404-style error when the pair (or the token) is in fact in the list.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "bracket", 30, 1500))) return tooMany();
  const u = new URL(request.url);
  const d = u.searchParams.get("day") ?? "";
  const token = u.searchParams.get("token") ?? "";
  const holder = u.searchParams.get("holder");
  if (!/^\d{5}$/.test(d) || !isAddress(token) || (holder !== null && !isAddress(holder))) return bad("day, token (and holder) are required.");
  const file = getDay(Number(d));
  if (!file) return bad("No census for that day.");
  const i = bracketOf(file, token, holder);
  if (i === null) return bad(holder ? "That holder is in the list for this token." : "That token has a run in this day's list.");
  return ok({ day: file.day, root: file.root, leafCount: file.leafCount, snapshotBlock: file.snapshotBlock, left: proveLeaf(file, i), right: proveLeaf(file, i + 1) }, 300);
}
