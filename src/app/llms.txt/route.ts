import { BRAND, hasGithub } from "@/config/brand";
import { CONTRACTS, ledgerLive, ledgerSentence } from "@/config/contracts";
import { STOCK_FACTORY } from "@/config/chainfacts";
import { getIndex } from "@/lib/server/census";

export const dynamic = "force-static";

export function GET() {
  const idx = getIndex();
  const last = idx?.days.at(-1);
  const body = `# ${BRAND.name}

> ${BRAND.description}

${ledgerSentence()}

## State
- Ledger: ${ledgerLive() ? CONTRACTS.ledger : "not deployed yet"}
- Census days shipped: ${idx?.days.length ?? 0}${last ? ` (latest ${last.date}, block ${last.snapshotBlock}, root ${last.root})` : ""}
- Coverage: ${idx ? `${idx.tokensIncluded} of ${idx.officialTokens} official stock tokens` : "no census built yet"}
- Token ${BRAND.symbol}: ${/^0x[0-9a-fA-F]{40}$/.test(BRAND.ca) ? BRAND.ca : "not launched"}; token features are a concept

## Pages
- ${BRAND.url}/board: holders, change, top-10 share, pool and lending share per stock token
- ${BRAND.url}/stock/TSLA: one token (bubble map, kinds, series, largest holders)
- ${BRAND.url}/day: every census day with root and file hash
- ${BRAND.url}/method: how the census is built, faults, claims, limits
- ${BRAND.url}/evidence: contract, roles, data sources, team transactions

## Data
- ${BRAND.url}/api/census: index (days, series, coverage)
- ${BRAND.url}/api/day/<day>: day summary; /api/day/<day>/file: full leaf list (CSV, sha256 = file hash)
- ${BRAND.url}/api/holder?address=0x…: balances of one address with Merkle proofs
- ${BRAND.url}/api/proof: project state as JSON

## Facts
- Official tokens: deployed by the stock factory ${STOCK_FACTORY} on Robinhood Chain (4663), recognised by proxy code hash and factory answer, never by ticker
- Holders are addresses with a balance above zero at the last block of the UTC day; one person can use many addresses
- Data, not advice${hasGithub ? `\n- Source: ${BRAND.github}` : ""}
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
