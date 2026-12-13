import { allowPublic, tooMany } from "@/lib/guard";
import { getDay, proveLeaf } from "@/lib/server/census";
import { bad, ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/leaf?day=<day>&index=<i>[&count=2]: one leaf (or two neighbours) with Merkle proofs, the inputs of a challenge. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "leaf", 60, 3000))) return tooMany();
  const u = new URL(request.url);
  const d = u.searchParams.get("day") ?? "";
  const i = u.searchParams.get("index") ?? "";
  const count = u.searchParams.get("count") === "2" ? 2 : 1;
  if (!/^\d{5}$/.test(d) || !/^\d{1,9}$/.test(i)) return bad("day and index are required.");
  const file = getDay(Number(d));
  if (!file) return bad("No census for that day.");
  const index = Number(i);
  if (index + count > file.leaves.length) return bad("Index out of range.");
  const leaves = Array.from({ length: count }, (_, k) => proveLeaf(file, index + k));
  return ok({ day: file.day, root: file.root, leafCount: file.leafCount, snapshotBlock: file.snapshotBlock, leaves }, 300);
}
