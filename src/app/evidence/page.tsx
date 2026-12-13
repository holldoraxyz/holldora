import Link from "next/link";
import { BRAND, explorerAddress, explorerTx } from "@/config/brand";
import { CONTRACTS, DEPLOYED, EVIDENCE_TXS, TEAM_WALLETS, ledgerLive } from "@/config/contracts";
import { BLOCKSCOUT, STOCK_FACTORY, STOCK_PROXY_CODEHASH } from "@/config/chainfacts";
import { STOCKS, STOCKS_READ_TO } from "@/config/stocks.generated";
import { CREATION_BYTES, CREATION_SHA256 } from "@/lib/contracts/meta";
import { getIndex } from "@/lib/server/census";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { EvidenceTxs } from "@/components/census/EvidenceTxs";

export const metadata = pageMeta({
  path: "/evidence",
  title: "Evidence: contract, roles, data sources and team transactions | HOLLDORA",
  description: "What HolldoraLedger is, who can do what with it, which chain reads the census rests on, and every team transaction with its receipt.",
});

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <div className="grid gap-1 border-b border-white/5 py-3 sm:grid-cols-[220px_1fr]">
    <span className="hd-label">{k}</span>
    <span className="min-w-0 text-[14px] [overflow-wrap:anywhere]">{children}</span>
  </div>
);

export default function EvidencePage() {
  const idx = getIndex();
  return (
    <>
      <PageHead kicker="Evidence" title="What you can check, and how">
        Everything the census rests on, with links to the chain. Nothing on this page is typed in by hand where the chain can answer.
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap grid grid-cols-1 gap-12">
          <div>
            <h2 className="hd-h2 !text-[28px]">HolldoraLedger</h2>
            <div className="mt-4">
              <Row k="Address">
                {ledgerLive() ? (
                  <a className="hd-mono hd-link" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
                    {CONTRACTS.ledger}
                  </a>
                ) : (
                  "Not deployed yet. The contract is written and tested; the owner deploys it from a local tool."
                )}
              </Row>
              {DEPLOYED.deployTx ? (
                <Row k="Deploy transaction">
                  <a className="hd-mono hd-link" href={explorerTx(DEPLOYED.deployTx)} target="_blank" rel="noreferrer">
                    {DEPLOYED.deployTx}
                  </a>{" "}
                  (block {DEPLOYED.deployBlock.toLocaleString("en-US")})
                </Row>
              ) : null}
              <Row k="Creation code">
                {CREATION_BYTES.toLocaleString("en-US")} bytes, sha256 <span className="hd-mono">{CREATION_SHA256}</span>. The script{" "}
                <span className="hd-mono">scripts/verify-deployment.mjs</span> compares the deploy transaction with this build.
              </Row>
              <Row k="Constructor">
                publisher {DEPLOYED.publisher ? <span className="hd-mono">{DEPLOYED.publisher}</span> : "(set at deploy)"}, factory <span className="hd-mono">{STOCK_FACTORY}</span>, proxy code hash{" "}
                <span className="hd-mono">{STOCK_PROXY_CODEHASH}</span>
              </Row>
            </div>
          </div>
          <div>
            <h2 className="hd-h2 !text-[28px]">Who can do what</h2>
            <div className="mt-4">
              <Row k="Publisher (team wallet)">
                Publishes one root per UTC day, in order, only after the day is over and only for a snapshot block already mined. Can revise a day for seven days
                after its first publication with the same snapshot block; every version stays readable. Must count at least every stock listed at the snapshot.
                Cannot delete anything, cannot list or unlist, cannot move funds (there are none), cannot be changed.
              </Row>
              <Row k="Anyone">
                Lists an official stock (the contract checks the proxy code hash and asks Robinhood&apos;s factory; a failed or starved check is never recorded).
                Proves a structure fault (judged on chain, marks the version faulty). Records a balance, missing-holder or missing-token claim with Merkle proofs
                (one record per distinct claim).
              </Row>
              <Row k="Nobody">No owner, no admin key, no pause, no upgrade, no fee, no token balance. The contract holds no ETH.</Row>
            </div>
          </div>
          <div>
            <h2 className="hd-h2 !text-[28px]">Data sources</h2>
            <div className="mt-4">
              <Row k="Chain">{BRAND.chainName} (chain id 4663), read through the official RPC.</Row>
              <Row k="Stock factory">
                <a className="hd-mono hd-link" href={explorerAddress(STOCK_FACTORY)} target="_blank" rel="noreferrer">
                  {STOCK_FACTORY}
                </a>{" "}
                — its deploy events list {STOCKS.length || "the"} official tokens{STOCKS_READ_TO ? ` (read to block ${STOCKS_READ_TO.toLocaleString("en-US")})` : ""}.
              </Row>
              <Row k="Balances">Every Transfer event of each official token since its first block, replayed in block and log order.</Row>
              <Row k="Holder kinds">Code size and a factory() read per holder at the time of the build, plus two addresses labelled by hand (the Uniswap v4 PoolManager and Morpho Blue).</Row>
              <Row k="Coverage">{idx ? `${idx.tokensIncluded} of ${idx.officialTokens} official tokens in the latest build (${idx.builtAt.slice(0, 16).replace("T", " ")} UTC).` : "No census built yet."}</Row>
              <Row k="Prices">None. The census counts tokens, not dollars.</Row>
              <Row k="Explorer">
                <a className="hd-link" href={BLOCKSCOUT} target="_blank" rel="noreferrer">
                  Blockscout
                </a>
              </Row>
            </div>
          </div>
          <div>
            <h2 className="hd-h2 !text-[28px]">Team transactions</h2>
            <div className="mt-4">
              <EvidenceTxs txs={EVIDENCE_TXS} />
            </div>
            {TEAM_WALLETS.length ? (
              <ul className="mt-4 text-[14px]">
                {TEAM_WALLETS.map((w) => (
                  <li key={w.address}>
                    <span className="hd-mono">{w.address}</span> — {w.note}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="text-[13px] text-subtle">
            The contract tests (unit, hostile, fuzz, invariant and a fork of the real chain) run with <span className="hd-mono">forge test</span> in the
            source; see <Link className="hd-link" href="/method">the method</Link> for what each one covers. A passing test suite is not a safety guarantee.
          </p>
        </div>
      </section>
    </>
  );
}
