import { allowPublic, tooMany } from "@/lib/guard";
import { getIndex } from "@/lib/server/census";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/census: the census index (days with root, snapshot block and file hash; per-token series; coverage). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "census", 60, 3000))) return tooMany();
  const idx = getIndex();
  if (!idx) return ok({ days: [], tokens: [], note: "No census day has been built yet." }, 60);
  return ok(idx, 60);
}
