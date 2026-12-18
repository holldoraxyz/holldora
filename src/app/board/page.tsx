import Link from "next/link";
import { board, getIndex } from "@/lib/server/census";
import { pageMeta } from "@/lib/seo";
import { PageHead } from "@/components/site/PageHead";
import { BoardTable } from "@/components/census/BoardTable";
import { NoCensus } from "@/components/census/Empty";
import { ledgerLive } from "@/config/contracts";

export const metadata = pageMeta({
  path: "/board",
  title: "Census board: holders of every Robinhood Chain stock token | HOLLDORA",
  description: "Holder count, daily and weekly change, top-10 share and the share held by pools and lending for the official stock tokens counted so far on Robinhood Chain, from the latest census day.",
});

export default function BoardPage() {
  const { day, rows } = board();
  const idx = getIndex();
  return (
    <>
      <PageHead kicker="Census board" title="Holders of the stock tokens counted so far">
        {day ? (
          <>
            Day {day.date} (UTC), counted at block {day.snapshotBlock.toLocaleString("en-US")}: {day.holderTotal.toLocaleString("en-US")} holder positions across {day.tokenCount} tokens.
          </>
        ) : (
          "The board fills from the first census day."
        )}
      </PageHead>
      <section className="hd-section">
        <div className="hd-wrap">
          {day ? (
            <>
              {idx && idx.tokensIncluded < idx.officialTokens ? (
                <p className="hd-alert mb-6" data-testid="coverage">
                  Coverage: {idx.tokensIncluded} of {idx.officialTokens} official stock tokens are in this census. The rest are still being read from the chain and
                  are left out rather than counted partly.
                </p>
              ) : null}
              <BoardTable rows={rows} />
              <div className="mt-6 grid gap-2 text-[13px] text-subtle">
                <p>
                  Root of this day <span className="hd-mono break-all text-soft">{day.root}</span> ·{" "}
                  {ledgerLive() ? (
                    <Link className="hd-link" href={`/day/${day.day}`}>
                      compare with the contract
                    </Link>
                  ) : (
                    "the contract is not deployed yet"
                  )}
                </p>
                <p>Holders are addresses, not people. Changes compare with the same token on earlier census days. Data, not advice.</p>
              </div>
            </>
          ) : (
            <NoCensus what="The board" />
          )}
        </div>
      </section>
    </>
  );
}
