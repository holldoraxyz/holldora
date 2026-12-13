import Link from "next/link";
import { notFound } from "next/navigation";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { explorerAddress } from "@/config/brand";
import { pct } from "@/lib/census";
import { getDay, getIndex } from "@/lib/server/census";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { DayChain } from "@/components/census/DayChain";
import { CheckFive } from "@/components/census/CheckFive";
import { ChallengePanel } from "@/components/census/ChallengePanel";

type P = { params: Promise<{ d: string }> };

export function generateStaticParams() {
  const days = getIndex()?.days ?? [];
  return days.map((d) => ({ d: String(d.day) }));
}
export const dynamicParams = true;

export async function generateMetadata({ params }: P) {
  const { d } = await params;
  const file = /^\d{5}$/.test(d) ? getDay(Number(d)) : null;
  return pageMeta({
    path: `/day/${d}`,
    title: file ? `Census of ${file.date}: ${file.holderTotal.toLocaleString("en-US")} holder positions | HOLLDORA` : "Census day | HOLLDORA",
    description: file ? `Holders of ${file.tokenCount} Robinhood Chain stock tokens at block ${file.snapshotBlock}, Merkle root ${file.root.slice(0, 18)}…, with the full file and on-chain challenges.` : "A census day.",
    noindex: !file,
  });
}

export default async function DayPage({ params }: P) {
  const { d } = await params;
  if (!/^\d{5}$/.test(d)) notFound();
  const file = getDay(Number(d));
  if (!file) notFound();
  const tokens = [...file.tokens].sort((a, b) => b.holders - a.holders);
  return (
    <>
      <PageHead kicker={`Day ${file.day}`} title={`Census of ${file.date}`}>
        Counted at block {file.snapshotBlock.toLocaleString("en-US")} ({new Date(file.snapshotTime * 1000).toISOString().slice(11, 19)} UTC), the last block of the day.
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap grid grid-cols-1 gap-8">
          <div className="hd-card grid min-w-0 grid-cols-1 gap-3 text-[14px]" data-testid="day-facts">
            <div className="flex flex-wrap items-center gap-3">
              <span className="hd-label w-28">Root</span>
              <span className="hd-mono min-w-0 break-all text-lime">{file.root}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="hd-label w-28">File sha256</span>
              <span className="hd-mono min-w-0 break-all">{file.fileSha256}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="hd-label w-28">Leaves</span>
              <span>
                {file.leafCount.toLocaleString("en-US")} = 2 frame leaves + 2 × {file.tokenCount} token sentinels + {file.holderTotal.toLocaleString("en-US")} holders
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="hd-label w-28">On chain</span>
              <DayChain day={file.day} root={file.root} />
              {ledgerLive() ? (
                <a className="hd-link text-[13px]" href={explorerAddress(CONTRACTS.ledger)} target="_blank" rel="noreferrer">
                  HolldoraLedger
                </a>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-3">
              <a className="hd-btn-out" href={`/api/day/${file.day}/file`} download>
                Download the day file (CSV)
              </a>
              <a className="hd-btn-out" href={`/api/day/${file.day}`}>
                Summary JSON
              </a>
            </div>
            <p className="text-[12.5px] text-subtle">
              The CSV has one line &quot;token,holder,value&quot; per leaf in tree order; <span className="hd-mono">shasum -a 256</span> of it must equal the file hash above.
            </p>
          </div>

          <CheckFive day={file.day} />

          <div>
            <h2 className="hd-h2 !text-[28px]">Tokens this day</h2>
            <div className="mt-5 overflow-x-auto rounded-[10px] border border-line2">
              <table className="hd-table min-w-[720px]">
                <thead>
                  <tr>
                    <th>Stock</th>
                    <th className="text-right">Holders</th>
                    <th className="text-right">Top 10</th>
                    <th className="text-right">Pools</th>
                    <th className="text-right">Lending</th>
                    <th className="text-right">Leaves</th>
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((t) => (
                    <tr key={t.token}>
                      <td>
                        <Link className="font-semibold hover:text-lime" href={`/stock/${t.symbol}`}>
                          {t.symbol}
                        </Link>
                      </td>
                      <td className="hd-num text-right">{t.holders.toLocaleString("en-US")}</td>
                      <td className="hd-num text-right">{pct(t.top10Bps)}</td>
                      <td className="hd-num text-right">{pct(t.bps.pool)}</td>
                      <td className="hd-num text-right">{pct(t.bps.lending)}</td>
                      <td className="hd-num text-right text-subtle">
                        {t.startIndex}–{t.startIndex + t.holders + 1}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ChallengePanel day={file.day} root={file.root} snapshotBlock={file.snapshotBlock} tokens={[...file.tokens].sort((a, b) => a.symbol.localeCompare(b.symbol)).map((t) => ({ token: t.token, symbol: t.symbol }))} />

          <div className="hd-card text-[14px] text-subtle">
            <h3 className="hd-h3 !text-[20px] text-ink">Structure faults</h3>
            <p className="mt-2">
              Four mistakes are judged by the contract itself and mark the day faulty: two neighbouring leaves out of order, a holder leaf with balance zero, a token
              whose holder count does not match its run, and a first or last leaf that is not the frame. The open script{" "}
              <span className="hd-mono text-soft">node keeper/verify-day.mjs</span> checks a downloaded file for all four and prints the call that proves any it
              finds. <Link className="hd-link" href="/method#faults">More</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
