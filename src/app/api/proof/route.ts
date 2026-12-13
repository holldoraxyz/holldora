import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { CONTRACTS, DEPLOYED, EVIDENCE_TXS, ledgerLive } from "@/config/contracts";
import { STOCK_FACTORY, STOCK_PROXY_CODEHASH } from "@/config/chainfacts";
import { CREATION_BYTES, CREATION_SHA256 } from "@/lib/contracts/meta";
import { allowPublic, tooMany } from "@/lib/guard";
import { getIndex } from "@/lib/server/census";
import { ok } from "@/lib/server/respond";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* GET /api/proof: the project's state in one JSON (contract, build, census coverage, team transactions, what is not live). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 30, 1500))) return tooMany();
  const idx = getIndex();
  return ok(
    {
      project: BRAND.name,
      chain: { name: CHAIN.name, id: CHAIN.id },
      ledger: {
        deployed: ledgerLive(),
        address: CONTRACTS.ledger || null,
        deployTx: DEPLOYED.deployTx || null,
        deployBlock: DEPLOYED.deployBlock || null,
        publisher: DEPLOYED.publisher || null,
        creationCode: { bytes: CREATION_BYTES, sha256: CREATION_SHA256 },
        constructor: { factory: STOCK_FACTORY, proxyCodehash: STOCK_PROXY_CODEHASH },
        powers: "publisher: publish/revise day roots only; anyone: list official stocks, prove faults, record claims; no owner, admin, pause, upgrade or fee",
      },
      census: idx
        ? { days: idx.days.length, latest: idx.days.at(-1) ?? null, officialTokens: idx.officialTokens, tokensIncluded: idx.tokensIncluded, builtAt: idx.builtAt }
        : { days: 0, note: "No census built yet." },
      teamTransactions: EVIDENCE_TXS,
      token: { symbol: BRAND.symbol, address: /^0x[0-9a-fA-F]{40}$/.test(BRAND.ca) ? BRAND.ca : null, features: "concept" },
      source: hasGithub ? BRAND.github : null,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.NEXT_PUBLIC_COMMIT || null,
      notLive: [...(ledgerLive() ? [] : ["HolldoraLedger is not deployed"]), "token features (exports and API paid in the token) are a concept"],
    },
    30,
  );
}
