"use client";

import { useEffect, useRef, useState } from "react";
import { BubbleMap, type Bubble } from "@/components/map/BubbleMap";
import { KIND_COLOR } from "@/config/chainfacts";
import { KINDS, type Kind } from "@/config/chainfacts";

/*
 * "How a day is counted": a framed box that walks through the five steps with one real token from the latest day file,
 * and a steps panel on the right (click to jump). Advances every 4.5 s while on screen; stops on hover, focus or click.
 */
export type TourData = {
  symbol: string;
  name: string;
  tickers: string[];
  holders: number;
  snapshotBlock: number;
  date: string;
  root: string;
  leafCount: number;
  bubbles: Bubble[];
  bps: Record<Kind, number>;
};

const STEPS = ["Find the official tokens", "Replay every transfer", "Rank the holders", "Mark pools and lending", "Seal the day root"];

export function HomeTour({ data }: { data: TourData }) {
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!auto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    if (box.current) io.observe(box.current);
    const t = setInterval(() => visible && document.visibilityState === "visible" && setStep((s) => (s + 1) % STEPS.length), 4500);
    return () => {
      clearInterval(t);
      io.disconnect();
    };
  }, [auto]);
  const plain = data.bubbles.map((b) => ({ ...b, kind: "wallet" as Kind, label: null }));
  return (
    <div ref={box} className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,800px)_258px] lg:justify-center" onMouseEnter={() => setAuto(false)} onFocus={() => setAuto(false)}>
      <div className="hd-frame min-h-[420px]" data-testid="tour-frame" data-step={step}>
        <div className="hd-frame-bar">
          <span className="hd-label">
            {data.symbol} · {data.date}
          </span>
          <span className="hd-label">
            step {step + 1} / {STEPS.length}
          </span>
        </div>
        <div key={step} className="hd-tour-pane p-5">
          {step === 0 ? (
            <div>
              <p className="hd-p text-subtle">Stock tokens are recognised by Robinhood&apos;s factory and their proxy code, never by their ticker. Tokens in this day&apos;s census:</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {data.tickers.slice(0, 48).map((t) => (
                  <span key={t} className={`hd-chip ${t === data.symbol ? "" : "grey"}`}>
                    {t}
                  </span>
                ))}
                {data.tickers.length > 48 ? <span className="hd-chip grey">+{data.tickers.length - 48} more</span> : null}
              </div>
            </div>
          ) : step === 1 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="hd-card">
                <p className="hd-label">Transfer events replayed to block</p>
                <p className="hd-num mt-2 text-[28px] font-bold text-lime">{data.snapshotBlock.toLocaleString("en-US")}</p>
              </div>
              <div className="hd-card">
                <p className="hd-label">Addresses holding {data.symbol} at that block</p>
                <p className="hd-num mt-2 text-[28px] font-bold text-lime">{data.holders.toLocaleString("en-US")}</p>
              </div>
              <p className="hd-p text-subtle sm:col-span-2">
                Every balance is the sum of the token&apos;s Transfer events from its first block: mints come from the zero address,
                burns go to it, a transfer to oneself changes nothing.
              </p>
            </div>
          ) : step === 2 ? (
            <BubbleMap bubbles={plain.slice(0, 40)} height={340} label={`Largest ${data.symbol} holders by share`} testid="tour-map" />
          ) : step === 3 ? (
            <div>
              <BubbleMap bubbles={data.bubbles.slice(0, 40)} height={300} label={`Largest ${data.symbol} holders by kind`} testid="tour-map-kinds" />
              <div className="mt-3 flex flex-wrap gap-3 text-[13px]">
                {(Object.keys(KINDS) as Kind[]).map((k) => (
                  <span key={k} className="inline-flex items-center gap-2">
                    <i className="inline-block size-3 rounded-full" style={{ background: KIND_COLOR[k] }} />
                    {KINDS[k].label} {(data.bps[k] / 100).toFixed(1)}%
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <p className="hd-p text-subtle">Every holder of every token becomes one sorted leaf (token, holder, balance). The day is one Merkle root:</p>
              <p className="hd-mono mt-4 break-all rounded-[8px] border border-line bg-black/40 p-4 text-[14px] text-lime">{data.root}</p>
              <p className="hd-p mt-3 text-subtle">{data.leafCount.toLocaleString("en-US")} leaves. Anyone can rebuild it from the same events and compare.</p>
            </div>
          )}
        </div>
      </div>
      <div className="hd-steps h-fit" role="list" aria-label="Steps">
        {STEPS.map((s, i) => (
          <button
            key={s}
            type="button"
            role="listitem"
            aria-pressed={i === step}
            onClick={() => {
              setAuto(false);
              setStep(i);
            }}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
