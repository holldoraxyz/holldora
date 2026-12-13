"use client";

import { useEffect, useState } from "react";
import { ledgerLive } from "@/config/contracts";
import { readDay, type OnChainVersion } from "@/lib/ledger";

/* On-chain state of one day next to the site's file: same root, different root, not published, or no contract yet. */
export function DayChain({ day, root, compact = false }: { day: number; root: string; compact?: boolean }) {
  const [v, setV] = useState<OnChainVersion | null | undefined>(undefined);
  const [err, setErr] = useState(false);
  const live = ledgerLive();
  useEffect(() => {
    if (!live) return;
    readDay(day)
      .then(setV)
      .catch(() => setErr(true));
  }, [day, live]);
  if (!live) return <span className="hd-chip grey">contract not deployed yet</span>;
  if (err) return <span className="hd-chip amber">contract not readable now</span>;
  if (v === undefined) return <span className="hd-chip grey">reading…</span>;
  if (v === null) return <span className="hd-chip amber" data-testid="day-chain">not published</span>;
  const same = v.root.toLowerCase() === root.toLowerCase();
  return (
    <span className={`hd-chip ${same ? "mint" : "bad"}`} data-testid="day-chain" data-same={same}>
      {same ? `on chain, version ${v.version}` : `chain holds a different root (v${v.version})`}
      {!compact && same ? ` · published ${new Date(v.publishedAt * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}
    </span>
  );
}
