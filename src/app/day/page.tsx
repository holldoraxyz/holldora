import Link from "next/link";
import { getIndex } from "@/lib/server/census";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { DayChain } from "@/components/census/DayChain";
import { NoCensus } from "@/components/census/Empty";
import { ledgerSentence } from "@/config/contracts";

export const metadata = pageMeta({
  path: "/day",
  title: "Day ledger: one holder root per UTC day | HOLLDORA",
  description: "Every census day of Robinhood Chain stock token holders: snapshot block, Merkle root, file hash, token and holder counts, and the root on chain in HolldoraLedger.",
});

export default function DayIndex() {
  const days = [...(getIndex()?.days ?? [])].reverse();
  return (
    <>
      <PageHead kicker="Day ledger" title="One root per counted day">
        Each UTC day is counted at its last block. {ledgerSentence()}
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap">
          {days.length ? (
            <div className="overflow-x-auto rounded-[10px] border border-line2">
              <table className="hd-table min-w-[860px]" data-testid="day-table">
                <thead>
                  <tr>
                    <th>Day (UTC)</th>
                    <th className="text-right">Snapshot block</th>
                    <th className="text-right">Tokens</th>
                    <th className="text-right">Holder positions</th>
                    <th>Root</th>
                    <th>On chain</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d.day}>
                      <td>
                        <Link className="font-semibold hover:text-lime" href={`/day/${d.day}`}>
                          {d.date}
                        </Link>
                      </td>
                      <td className="hd-num text-right">{d.snapshotBlock.toLocaleString("en-US")}</td>
                      <td className="hd-num text-right">{d.tokenCount}</td>
                      <td className="hd-num text-right">{d.holderTotal.toLocaleString("en-US")}</td>
                      <td className="hd-mono text-[12.5px]">
                        {d.root.slice(0, 12)}…{d.root.slice(-8)}
                      </td>
                      <td>
                        <DayChain day={d.day} root={d.root} compact />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <NoCensus what="The day ledger" />
          )}
        </div>
      </section>
    </>
  );
}
