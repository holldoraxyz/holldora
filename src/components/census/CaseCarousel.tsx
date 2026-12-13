"use client";

import Link from "next/link";
import { useState } from "react";
import { BubbleMap, type Bubble } from "@/components/map/BubbleMap";
import { ArrowRight } from "@/components/site/Icons";

/* Real cases from the latest day: one token per slide, its concentration in one sentence, and its map to play with. */
export type Case = { symbol: string; name: string; holders: number; top10: string; pools: string; lending: string; bubbles: Bubble[]; date: string; block: number };

export function CaseCarousel({ cases }: { cases: Case[] }) {
  const [i, setI] = useState(0);
  const c = cases[i];
  if (!c) return null;
  const go = (d: number) => setI((x) => (x + d + cases.length) % cases.length);
  return (
    <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[5fr_7fr]" data-testid="cases">
      <div key={c.symbol} className="hd-tour-pane min-w-0">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-lime text-[13px] font-bold text-black">{c.symbol.slice(0, 4)}</span>
          <span className="text-[22px] font-semibold tracking-[0.12em] uppercase">{c.symbol}</span>
        </div>
        <p className="mt-5 text-[22px] leading-snug sm:text-[25px]">
          The ten largest addresses hold <b className="text-lime">{c.top10}</b> of {c.symbol}, spread over {c.holders.toLocaleString("en-US")} holders. Pools hold{" "}
          <b className="text-mint">{c.pools}</b>, lending <b className="text-mint">{c.lending}</b>.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href={`/stock/${c.symbol}`} className="hd-btn-out">
            Open {c.symbol}
          </Link>
          <Link href="/board" className="hd-btn-out">
            Full board
          </Link>
        </div>
        <p className="hd-label mt-8">Counted from</p>
        <p className="mt-2 text-[13px] text-subtle">
          Day {c.date}, snapshot block {c.block.toLocaleString("en-US")}. {c.name}.
        </p>
      </div>
      <div className="min-w-0">
        <div className="hd-frame">
          <div className="hd-frame-bar">
            <span className="hd-label">Try me! Hover a bubble</span>
            <span className="hd-label">{c.symbol} top {c.bubbles.length}</span>
          </div>
          <BubbleMap bubbles={c.bubbles} height={400} label={`Largest ${c.symbol} holders`} testid="case-map" />
        </div>
        <div className="mt-4 flex items-center justify-center gap-3">
          <button type="button" className="hd-round" aria-label="Previous case" onClick={() => go(-1)}>
            <span className="rotate-180">
              <ArrowRight size={16} />
            </span>
          </button>
          <span className="hd-label">
            {i + 1} / {cases.length}
          </span>
          <button type="button" className="hd-round" aria-label="Next case" onClick={() => go(1)} data-testid="case-next">
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
