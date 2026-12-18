import Link from "next/link";
import { BRAND, TOKEN } from "@/config/brand";
import { ledgerLive } from "@/config/contracts";
import { STOCKS } from "@/config/stocks.generated";
import { board, getIndex } from "@/lib/server/census";
import { bubblesOf, pct, shortName, type TokenDay } from "@/lib/census";
import { pageMeta, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";
import { BubbleMap } from "@/components/map/BubbleMap";
import { CheckFive } from "@/components/census/CheckFive";
import { HomeTour } from "@/components/census/HomeTour";
import { CaseCarousel } from "@/components/census/CaseCarousel";
import { AddressLookup } from "@/components/census/AddressLookup";
import { Faq } from "@/components/census/Faq";
import { NoCensus } from "@/components/census/Empty";
import { KINDS, type Kind } from "@/config/chainfacts";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

export default function Home() {
  const idx = getIndex();
  const { day, rows } = board();
  const byHolders = day ? [...day.tokens].sort((a, b) => b.holders - a.holders) : [];
  const lead: TokenDay | undefined = byHolders[0];
  const tickers = (day ? day.tokens.map((t) => t.symbol) : STOCKS.map((s) => s.symbol)).sort();
  const cases = day
    ? [...day.tokens]
        .filter((t) => t.holders > 0)
        .sort((a, b) => b.holders - a.holders)
        .slice(0, 5)
        .map((t) => ({ symbol: t.symbol, name: shortName(t.name), holders: t.holders, top10: pct(t.top10Bps), pools: pct(t.bps.pool), lending: pct(t.bps.lending), bubbles: bubblesOf(t, 80), date: day.date, block: day.snapshotBlock }))
    : [];
  const days = idx?.days ?? [];
  return (
    <>
      {/* 1 HERO */}
      <section className="hd-hero" data-testid="hero">
        <div className="hd-hero-glow" aria-hidden="true" />
        <div className="hd-wrap flex flex-1 flex-col items-center justify-center py-14 text-center">
          <p className="hd-chip mb-5 self-center">Holder census · {BRAND.chainName}</p>
          <h1 className="hd-h1 max-w-[900px]">Who holds the stock tokens on Robinhood Chain?</h1>
          <p className="hd-lead mt-5 max-w-[700px]">
            {BRAND.slogan} {BRAND.tagline}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/board" className="hd-btn" data-testid="hero-board">
              Open the board
            </Link>
            <a href="#check" className="hd-btn-out">
              Check 5 holders
            </a>
          </div>
          <div className="mt-10 w-full max-w-[980px]">
            {lead ? (
              <div className="hd-frame">
                <div className="hd-frame-bar">
                  <span className="hd-label">
                    {lead.symbol} · largest {Math.min(100, lead.top.length)} of {lead.holders.toLocaleString("en-US")} holders
                  </span>
                  <span className="hd-label">day {day!.date}</span>
                </div>
                <BubbleMap bubbles={bubblesOf(lead, 100)} height={420} label={`Bubble map of the largest ${lead.symbol} holders on ${day!.date}`} testid="hero-map" />
              </div>
            ) : (
              <NoCensus what="The holder map" />
            )}
          </div>
        </div>
      </section>

      {/* 2 STRIP */}
      <section className="hd-section !py-12 text-center" data-testid="strip">
        <div className="hd-wrap">
          <h2 className="text-[18.7px] font-bold">Official tokens only</h2>
          <p className="mt-2 text-[14px] text-subtle">
            {tickers.length
              ? `${day ? day.tokens.length : STOCKS.length} official stock tokens, recognised by Robinhood's factory and proxy code, never by ticker.`
              : "The official stock tokens appear here once the keeper has read Robinhood's factory."}
          </p>
          <div className="hd-marquee mt-6" aria-hidden={tickers.length > 0 ? undefined : true}>
            <div className="hd-marquee-row">
              {[...tickers, ...tickers].map((t, i) => (
                <span key={`${t}-${i}`} className="text-[22px] font-bold tracking-wide text-white/55" aria-hidden={i >= tickers.length ? true : undefined}>
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3 BAND A: four cards */}
      <section className="hd-band hd-section" data-testid="band-a">
        <div className="hd-wrap">
          <h2 className="hd-h2 hd-reveal text-center">One census, four ways in</h2>
          <div className="mx-auto mt-10 grid max-w-[1090px] grid-cols-1 gap-6 md:grid-cols-2">
            <article className="hd-card hd-reveal flex flex-col">
              <span className="hd-chip">Board</span>
              <h3 className="hd-h3 mt-4">Counted stock tokens, ranked</h3>
              <p className="hd-p mt-2 text-soft">Holder count, change since yesterday and last week, top-10 share, and how much sits in pools and lending.</p>
              <div className="mt-4 flex gap-3">
                <Link href="/board" className="hd-btn">
                  Open board
                </Link>
              </div>
              <div className="mt-6 grid gap-2">
                {rows.slice(0, 5).map((r) => (
                  <div key={r.token} className="grid grid-cols-[64px_1fr_auto] items-center gap-3 text-[13px]">
                    <span className="font-semibold">{r.symbol}</span>
                    <span className="hd-bar">
                      <i style={{ width: `${Math.max(4, (r.holders / Math.max(1, rows[0].holders)) * 100)}%` }} />
                    </span>
                    <span className="hd-num text-subtle">{r.holders.toLocaleString("en-US")}</span>
                  </div>
                ))}
                {!rows.length ? <p className="text-[13px] text-subtle">Filled from the first day file.</p> : null}
              </div>
            </article>
            <article className="hd-card hd-reveal flex flex-col">
              <span className="hd-chip mint">Stock page</span>
              <h3 className="hd-h3 mt-4">Who holds one token</h3>
              <p className="hd-p mt-2 text-soft">A bubble map of the largest holders, each marked wallet, pool, lending or other contract, with the day-by-day series.</p>
              <div className="mt-4 flex gap-3">
                <Link href={`/stock/${lead?.symbol ?? "TSLA"}`} className="hd-btn-out">
                  Open {lead?.symbol ?? "a stock"}
                </Link>
              </div>
              <div className="mt-auto pt-6">{lead ? <BubbleMap bubbles={bubblesOf(lead, 24)} height={200} label={`${lead.symbol} holders`} showRanks={false} testid="card-map" /> : null}</div>
            </article>
            <article className="hd-card hd-reveal flex flex-col">
              <span className="hd-chip teal">Day ledger</span>
              <h3 className="hd-h3 mt-4">One root per counted day</h3>
              <p className="hd-p mt-2 text-soft">
                Each counted day hashes to one Merkle root. HolldoraLedger takes that root with the snapshot block and the file hash, and keeps revisions instead of overwriting them.
              </p>
              <div className="mt-4 flex gap-3">
                <Link href="/day" className="hd-btn-out">
                  Day ledger
                </Link>
              </div>
              <ul className="mt-6 grid gap-1.5 text-[13px]">
                {days
                  .slice(-5)
                  .reverse()
                  .map((d) => (
                    <li key={d.day} className="flex justify-between gap-3">
                      <span>{d.date}</span>
                      <span className="hd-mono text-subtle">
                        {d.root.slice(0, 10)}…{d.root.slice(-6)}
                      </span>
                    </li>
                  ))}
                <li className="text-subtle">{ledgerLive() ? "Roots are read from the contract on each day page." : "Contract not deployed yet: roots are from the day files."}</li>
              </ul>
            </article>
            <article className="hd-card hd-reveal flex flex-col">
              <span className="hd-chip amber">Proofs and files</span>
              <h3 className="hd-h3 mt-4">Check it without us</h3>
              <p className="hd-p mt-2 text-soft">Download any day as one CSV, hash it, and compare with the file hash on chain. Or let your browser check five holders against the chain.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a href="#check" className="hd-btn">
                  Check 5 holders
                </a>
                <Link href="/method" className="hd-btn-out">
                  Method
                </Link>
              </div>
              {days.length ? (
                <p className="mt-6 text-[13px] text-subtle">
                  Latest file sha256 <span className="hd-mono break-all text-soft">{days.at(-1)!.fileSha256}</span>
                </p>
              ) : null}
            </article>
          </div>
        </div>
      </section>

      {/* 4 TOUR */}
      <section className="hd-section" data-testid="tour">
        <div className="hd-wrap">
          <h2 className="hd-h2 hd-reveal text-center">How a day is counted</h2>
          <p className="hd-p hd-reveal mx-auto mt-4 max-w-[780px] text-center text-soft">
            Five steps, run on data from the real chain, for the last block of a UTC day. The same steps are in the open keeper script, so anyone can rerun them and get
            the same root. <Link className="hd-link" href="/method">Read the method</Link>.
          </p>
          <div className="mt-10">
            {lead && day ? (
              <HomeTour
                data={{
                  symbol: lead.symbol,
                  name: shortName(lead.name),
                  tickers,
                  holders: lead.holders,
                  snapshotBlock: day.snapshotBlock,
                  date: day.date,
                  root: day.root,
                  leafCount: day.leafCount,
                  bubbles: bubblesOf(lead, 60),
                  bps: lead.bps,
                }}
              />
            ) : (
              <div className="mx-auto max-w-[800px]">
                <NoCensus what="The walk-through" />
              </div>
            )}
          </div>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <span key={k} className="hd-chip grey" title={KINDS[k].note}>
                {KINDS[k].label}
              </span>
            ))}
            <Link href="/method#kinds" className="hd-btn-out">
              How holders are classified
            </Link>
          </div>
        </div>
      </section>

      {/* 5 BAND B: the one-click check */}
      <section id="check" className="hd-band b2 hd-section scroll-mt-16" data-testid="band-b">
        <div className="hd-wrap">
          <h2 className="hd-h2 hd-reveal text-center">Don&apos;t trust the board. Check five holders.</h2>
          <p className="hd-p hd-reveal mx-auto mt-4 max-w-[760px] text-center text-soft">
            One click, no wallet. Five random holders from the latest day, checked in your browser against the day root and against the chain itself.
          </p>
          <div className="mx-auto mt-10 max-w-[860px]">{day ? <CheckFive /> : <NoCensus what="The holder check" />}</div>
        </div>
      </section>

      {/* 6 CASES */}
      <section className="hd-band b3 hd-section" data-testid="band-cases">
        <div className="hd-wrap">
          <h2 className="hd-h2 hd-reveal text-center">What the numbers say today</h2>
          <p className="hd-p hd-reveal mx-auto mt-4 max-w-[760px] text-center text-soft">
            The most held stock tokens of the latest day. A holder is an address: one person can use many, and one pool stands for many people.
          </p>
          <div className="mt-10">{cases.length ? <CaseCarousel cases={cases} /> : <NoCensus what="The cases" />}</div>
        </div>
      </section>

      {/* 7 FORM: address lookup */}
      <section className="hd-section" data-testid="lookup-section">
        <div className="hd-wrap">
          <div className="hd-reveal mx-auto grid max-w-[1000px] grid-cols-1 gap-6 rounded-[10px] bg-[linear-gradient(-30deg,rgb(22_26_22/0.5),#121a12)] p-6 md:grid-cols-2 md:p-8">
            <div>
              <h2 className="hd-h3">Find an address in the census</h2>
              <p className="mt-2 text-[14px] text-subtle">Every stock token balance the latest day lists for it, with the Merkle proof checked in your browser.</p>
            </div>
            {day ? <AddressLookup /> : <p className="text-[14px] text-subtle">Available once the first day file ships.</p>}
          </div>
        </div>
      </section>

      {/* 8 FAQ */}
      <section className="hd-section" data-testid="faq">
        <div className="hd-wrap mx-auto max-w-[860px]">
          <h2 className="hd-h2 hd-reveal mb-8 text-center">Questions</h2>
          <Faq
            items={[
              { q: "What counts as a holder?", a: "An address whose balance of an official stock token was above zero at the last block of the UTC day. Not a person: one person can control many addresses, and a pool or a custodian address can stand for many people." },
              { q: "Why can my explorer show a different number?", a: "Explorers count at the current block and may include addresses with dust or tokens that only look official. The census counts at a fixed block per day and only the tokens Robinhood's factory deployed (checked by proxy code and factory answer, never by ticker)." },
              { q: "Who publishes the roots?", a: `One publisher wallet run by the ${BRAND.name} team, fixed in the contract at deploy. It can publish a day and revise it for seven days; every version stays readable. It cannot change anything else, and the contract holds no funds.` },
              { q: "What if a number is wrong?", a: "Anyone can prove a broken tree on chain (wrong order, zero balance, wrong count, missing head or tail) and the day is marked faulty. A balance or a missing holder that disagrees with the chain is recorded on chain as a claim with your proof, and the publisher answers with a revision." },
              { q: "Is this advice?", a: "No. It is data about addresses and balances. Wide holding or a high pool share says nothing about the price, and a clean count is not a safety guarantee." },
              { q: `What is ${BRAND.symbol}?`, a: <p>{TOKEN.isLive ? `${BRAND.symbol} is the HOLLDORA token on Robinhood Chain.` : `The ${BRAND.symbol} token is not launched.`} Paid exports and an API in {BRAND.symbol} are a concept, described on <Link className="hd-link" href="/token">the token page</Link>. The board stays free.</p> },
            ]}
          />
        </div>
      </section>
    </>
  );
}
