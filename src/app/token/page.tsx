import Link from "next/link";
import { BRAND, TOKEN, buyUrl, chartUrl } from "@/config/brand";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { CaPill } from "@/components/site/CaPill";

export const metadata = pageMeta({
  path: "/token",
  title: `${BRAND.symbol}, the HOLLDORA token | HOLLDORA`,
  description: `${BRAND.symbol}, the HOLLDORA token on Robinhood Chain: contract address, status, and the token features (concept). The census works without it.`,
});

export default function TokenPage() {
  const chart = TOKEN.isLive ? chartUrl(BRAND.ca) : null;
  return (
    <>
      <PageHead kicker="Token" title={`${BRAND.symbol}, the HOLLDORA token`}>
        {TOKEN.isLive ? "The only contract address is below." : "Not launched. Until the address is shown here, any token using this name is not ours."}
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap grid max-w-[900px] grid-cols-1 gap-8">
          <div className="max-w-[640px]">
            <CaPill testid="token-ca" />
          </div>
          {TOKEN.isLive ? (
            <div className="flex flex-wrap gap-3">
              <a className="hd-btn" href={buyUrl()} target="_blank" rel="noreferrer">
                Trade
              </a>
              {chart ? (
                <a className="hd-btn-out" href={chart} target="_blank" rel="noreferrer">
                  Chart
                </a>
              ) : null}
            </div>
          ) : null}
          <article className="hd-card">
            <span className="hd-chip grey">Concept</span>
            <h2 className="hd-h3 mt-3">Token features</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] text-soft">
              <li>Historical holder exports (every day, every token, as files) paid in {BRAND.symbol}.</li>
              <li>An API for the same data, paid in {BRAND.symbol}.</li>
              <li>The board, the stock pages, the day files and the checks stay free and need no token.</li>
            </ul>
            <p className="mt-3 text-[14px] text-subtle">None of this is built. No yield, no rewards, no promise about price.</p>
          </article>
          <p className="text-[14px] text-subtle">
            What works today without any token: <Link className="hd-link" href="/board">the board</Link>, <Link className="hd-link" href="/day">the day ledger</Link> and{" "}
            <Link className="hd-link" href="/#check">the holder check</Link>. We never send direct messages first.
          </p>
        </div>
      </section>
    </>
  );
}
