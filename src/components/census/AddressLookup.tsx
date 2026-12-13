"use client";

import Link from "next/link";
import { useState } from "react";
import { amount } from "@/lib/census";
import { verifyProof } from "@/lib/merkle";

/* "Find an address in the census": paste an address, see every stock balance the latest day lists for it, proof checked here. */
type Pos = { symbol: string; index: number; leaf: { token: string; holder: string; value: string }; proof: string[] };
type Answer = { day: number; date: string; root: string; leafCount: number; address: string; positions: Pos[] };

export function AddressLookup() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<Answer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setA(null);
    const v = q.trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(v)) {
      setErr("Paste a 0x address (40 hex characters).");
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`/api/holder?address=${v}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "The lookup failed.");
      setA(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The lookup failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row" data-testid="lookup">
        <label className="sr-only" htmlFor="lookup-address">
          Address
        </label>
        <input id="lookup-address" className="hd-input hd-mono" placeholder="0x… any Robinhood Chain address" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false} />
        <button className="hd-btn shrink-0" disabled={busy} type="submit">
          {busy ? "Looking…" : "Find"}
        </button>
      </form>
      {err ? <p className="hd-alert bad mt-3">{err}</p> : null}
      {a ? (
        <div className="mt-4 text-[14px]" data-testid="lookup-result">
          {a.positions.length === 0 ? (
            <p className="text-subtle">
              Not in the {a.date} census: this address held no official stock token at the snapshot (or the census missed it; a
              missing holder can be claimed on chain from the <Link className="hd-link" href={`/day/${a.day}`}>day page</Link>).
            </p>
          ) : (
            <ul className="space-y-1.5">
              {a.positions.map((p) => (
                <li key={p.index} className="flex flex-wrap items-center gap-2">
                  <Link className="font-semibold hover:text-lime" href={`/stock/${p.symbol}`}>
                    {p.symbol}
                  </Link>
                  <span className="hd-num">{amount(p.leaf.value)}</span>
                  {verifyProof(a.root, a.leafCount, { ...p.leaf, value: BigInt(p.leaf.value) }, p.index, p.proof) ? <span className="hd-chip mint">proof checks</span> : <span className="hd-chip bad">proof fails</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
