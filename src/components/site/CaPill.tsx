"use client";

import { useState } from "react";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CheckIcon, CopyIcon } from "@/components/site/Icons";

/* The token address, copyable. Before launch it says TBA and copies nothing. */
export function CaPill({ testid = "ca-pill" }: { testid?: string }) {
  const [done, setDone] = useState(false);
  const live = TOKEN.isLive;
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-[6px] border border-line2 bg-black/50 py-1.5 pl-4 pr-1.5" data-testid={testid}>
      <span className="hd-label shrink-0">{BRAND.symbol} CA</span>
      <span className={`hd-mono min-w-0 flex-1 text-[12.5px] ${live ? "[overflow-wrap:anywhere]" : "truncate"}`}>{live ? BRAND.ca : "TBA — not launched yet"}</span>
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
