"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says TBA and copies nothing. In a narrow column (`stacked`) and on phones the
   address gets a row of its own, so it never breaks into single characters. */
export function CaPill({ testid = "ca-pill", stacked = false }: { testid?: string; stacked?: boolean }) {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  const row = !live ? "truncate" : stacked ? "order-last basis-full pb-1.5 pr-2.5 [overflow-wrap:anywhere]" : "[overflow-wrap:anywhere] max-sm:order-last max-sm:basis-full max-sm:pb-1.5 max-sm:pr-2.5";
  return (
    <div className={`flex min-w-0 items-center gap-2 ${live ? (stacked ? "flex-wrap" : "max-sm:flex-wrap") : ""} rounded-[6px] border border-line2 bg-black/50 py-1.5 pl-4 pr-1.5`} data-testid={testid}>
      <span className={`hd-label shrink-0 ${live ? (stacked ? "mr-auto" : "max-sm:mr-auto") : ""}`}>{BRAND.symbol} CA</span>
      <span className={`hd-mono min-w-0 flex-1 text-[12.5px] ${row}`}>{live ? BRAND.ca : "TBA — not launched yet"}</span>
      {live ? (
        <>
          <button
            type="button"
            className="hd-iconbtn"
            aria-label="Copy token address"
            onClick={() => {
              navigator.clipboard?.writeText(BRAND.ca).then(() => {
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              });
            }}
          >
            {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          </button>
          <a className="hd-label px-2 hover:text-ink" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </>
      ) : null}
    </div>
  );
}
