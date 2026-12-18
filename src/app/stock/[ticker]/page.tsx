import Link from "next/link";
import { notFound } from "next/navigation";
import { explorerAddress, explorerToken } from "@/config/brand";
import { KINDS, type Kind } from "@/config/chainfacts";
import { STOCKS } from "@/config/stocks.generated";
import { amount, bubblesOf, dateOf, pct, shortName } from "@/lib/census";
import { getIndex, latestDay } from "@/lib/server/census";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { BubbleMap } from "@/components/map/BubbleMap";
import { KIND_COLOR } from "@/config/chainfacts";
import { CheckFive } from "@/components/census/CheckFive";
import { Spark } from "@/components/census/Spark";

type P = { params: Promise<{ ticker: string }> };

function known(ticker: string) {
  const q = ticker.toLowerCase();
  const idx = getIndex();
  const fromIndex = idx?.tokens.find((t) => t.symbol.toLowerCase() === q || t.token === q);
  if (fromIndex) return { token: fromIndex.token, symbol: fromIndex.symbol, name: fromIndex.name };
  const s = STOCKS.find((t) => t.symbol.toLowerCase() === q || t.token === q);
  return s ? { token: s.token, symbol: s.symbol, name: s.name } : null;
}

export function generateStaticParams() {
  const idx = getIndex();
  const list = idx ? idx.tokens.map((t) => t.symbol) : STOCKS.map((s) => s.symbol);
  return [...new Set(list.length ? list : ["TSLA"])].map((ticker) => ({ ticker }));
}
export const dynamicParams = true;

export async function generateMetadata({ params }: P) {
  const { ticker } = await params;
  const k = known(ticker);
  const sym = k?.symbol ?? ticker.toUpperCase();
  return pageMeta({
    path: `/stock/${sym}`,
    title: `${sym} holders on Robinhood Chain | HOLLDORA`,
    description: `Who holds the ${sym} stock token on Robinhood Chain: holder count, the largest addresses, the share in pools, lending and other contracts, day by day, from Transfer events.`,
    noindex: !k,
  });
}

export default async function StockPage({ params }: P) {
  const { ticker } = await params;
  const k = known(ticker);
  if (!k) notFound();
  const day = latestDay();
  const t = day?.tokens.find((x) => x.token === k.token);
  const series = getIndex()?.series[k.token] ?? [];
  return (
    <>
      <PageHead kicker="Stock token" title={`${k.symbol} holders`}>
        {shortName(k.name)} ·{" "}
        <a className="hd-mono hd-link text-[15px]" href={explorerToken(k.token)} target="_blank" rel="noreferrer">
          {k.token}
        </a>
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap">
          {!t || !day ? (
            <div className="hd-card" data-testid="not-in-census">
              <p className="hd-h3 !text-[20px]">{k.symbol} is not in a census day yet</p>
              <p className="hd-p mt-2 text-subtle">It is an official stock token, but its Transfer history has not been read completely, so it is left out rather than counted partly.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-5" data-testid="stock-stats">
                {[
                  ["Holders", t.holders.toLocaleString("en-US")],
                  ["Top 10 share", pct(t.top10Bps)],
                  ["Pools", pct(t.bps.pool)],
                  ["Lending", pct(t.bps.lending)],
                  ["Other contracts", pct(t.bps.contract)],
                ].map(([l, v]) => (
                  <div key={l} className="hd-card">
                    <p className="hd-label">{l}</p>
                    <p className="hd-num mt-2 text-[26px] font-bold text-lime">{v}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[13px] text-subtle">
                Day {day.date} (UTC), block {day.snapshotBlock.toLocaleString("en-US")}. Counted supply {amount(t.total)} {k.symbol}.{" "}
                {t.negativeSteps > 0 ? `${t.negativeSteps} transfer(s) moved more than the sender's counted balance; see the method page.` : ""}
              </p>
              <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="hd-frame min-w-0">
                  <div className="hd-frame-bar">
                    <span className="hd-label">Largest {Math.min(100, t.top.length)} holders · area = share</span>
                  </div>
                  <BubbleMap bubbles={bubblesOf(t, 100)} height={460} label={`Bubble map of the largest ${k.symbol} holders`} testid="stock-map" />
                </div>
                <div className="min-w-0">
                  <h2 className="hd-h3 !text-[20px]">Where {k.symbol} sits</h2>
                  <div className="mt-4 grid gap-3">
                    {(Object.keys(KINDS) as Kind[]).map((kind) => (
                      <div key={kind}>
                        <div className="flex justify-between text-[13px]">
                          <span className="inline-flex items-center gap-2">
                            <i className="inline-block size-3 rounded-full" style={{ background: KIND_COLOR[kind] }} />
                            {KINDS[kind].label} ({t.counts[kind].toLocaleString("en-US")})
                          </span>
                          <span className="hd-num">{pct(t.bps[kind])}</span>
                        </div>
                        <span className="hd-bar mt-1.5">
                          <i style={{ width: `${t.bps[kind] / 100}%`, background: KIND_COLOR[kind] }} />
                        </span>
                      </div>
                    ))}
                  </div>
                  <h2 className="hd-h3 mt-8 !text-[20px]">Holders per day</h2>
                  <div className="mt-3">
                    <Spark points={series.map((p) => ({ x: dateOf(p.day), y: p.holders }))} label={`${k.symbol} holders per census day`} />
                  </div>
                </div>
              </div>
              <h2 className="hd-h2 mt-14 !text-[28px]">Largest holders</h2>
              <div className="mt-5 overflow-x-auto rounded-[10px] border border-line2">
                <table className="hd-table min-w-[640px]" data-testid="holder-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Address</th>
                      <th>Kind</th>
                      <th className="text-right">Balance</th>
                      <th className="text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.top.slice(0, 25).map((h, i) => (
                      <tr key={h.holder}>
                        <td className="text-faint">{i + 1}</td>
                        <td>
                          <a className="hd-mono hd-link" href={explorerAddress(h.holder)} target="_blank" rel="noreferrer">
                            {h.holder.slice(0, 10)}…{h.holder.slice(-8)}
                          </a>
                        </td>
                        <td>
                          <span className="hd-chip grey">{h.label ?? KINDS[h.kind].label}</span>
                        </td>
                        <td className="hd-num text-right">{amount(h.value)}</td>
                        <td className="hd-num text-right">{BigInt(t.total) > 0n ? ((Number((BigInt(h.value) * 1_000_000n) / BigInt(t.total)) / 10_000).toFixed(2) + "%") : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-14">
                <CheckFive token={k.token} />
              </div>
              <p className="mt-6 text-[13px] text-subtle">
                Holders are addresses. A pool address holds tokens for many people; one person can use many wallets. <Link className="hd-link" href="/method#limits">Limits</Link>. Data, not advice.
              </p>
            </>
          )}
        </div>
      </section>
    </>
  );
}
