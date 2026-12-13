"use client";

import { useState } from "react";
import Link from "next/link";
import { explorerAddress } from "@/config/brand";
import { ledgerLive } from "@/config/contracts";
import { verifyProof } from "@/lib/merkle";
import { rpc } from "@/lib/rpc";
import { amount } from "@/lib/census";
import { balanceAtSnapshot, balanceOfData, decodeBalance, holderFilters, parseLog, type TransferLog } from "@/lib/check";
import { readDay } from "@/lib/ledger";
import type { Hex } from "viem";

/*
 * One click, no wallet: five holder leaves picked by the server at random, each checked in this browser against
 * (1) the day's Merkle root (proof computed here), (2) the root on chain when the ledger is deployed, and (3) the chain itself:
 * balance now, minus Transfer logs since the snapshot. Every read goes through the site's relay or the public RPC.
 */
type SampleLeaf = { index: number; leaf: { token: string; holder: string; value: string }; proof: string[]; symbol: string | null };
type Sample = { day: number; date: string; root: string; leafCount: number; snapshotBlock: number; leaves: SampleLeaf[] };
type Row = SampleLeaf & { proofOk?: boolean; chain?: "match" | "differ" | "unread"; atSnapshot?: bigint; moves?: number; note?: string };
type RootState = { kind: "same"; version: number } | { kind: "differs" } | { kind: "unpublished" } | { kind: "no-ledger" } | { kind: "unread" };

async function logsFor(token: string, holder: string, from: number, to: number): Promise<TransferLog[]> {
  const out: TransferLog[] = [];
  const queue = holderFilters(token, holder, from, to);
  let splits = 0;
  while (queue.length) {
    const f = queue.shift()!;
    try {
      const logs = await rpc<{ topics: string[]; data: string; blockNumber: string; logIndex: string }[]>("eth_getLogs", [f]);
      out.push(...logs.map(parseLog));
    } catch (e) {
      // a busy address (a pool) can exceed the node's 10,000-log answer: split the window, a few times at most
      const lo = Number(BigInt(f.fromBlock));
      const hi = Number(BigInt(f.toBlock));
      if (hi > lo && splits++ < 8) {
        const mid = lo + Math.floor((hi - lo) / 2);
        queue.unshift({ ...f, toBlock: `0x${mid.toString(16)}` }, { ...f, fromBlock: `0x${(mid + 1).toString(16)}` });
        continue;
      }
      throw e;
    }
  }
  return out;
}

export function CheckFive({ compact = false, token, day }: { compact?: boolean; token?: string; day?: number }) {
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState<Sample | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [root, setRoot] = useState<RootState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [head, setHead] = useState<number | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setRoot(null);
    setRows([]);
    try {
      const q = new URLSearchParams();
      if (token) q.set("token", token);
      if (day) q.set("day", String(day));
      const r = await fetch(`/api/pick${q.size ? `?${q}` : ""}`, { cache: "no-store" });
      const s = (await r.json()) as Sample & { error?: string };
      if (!r.ok) throw new Error(s.error ?? "The five holders could not be loaded.");
      setSample(s);
      const first: Row[] = s.leaves.map((l) => ({ ...l, proofOk: verifyProof(s.root, s.leafCount, { ...l.leaf, value: BigInt(l.leaf.value) }, l.index, l.proof) }));
      setRows(first);
      // root on chain
      if (!ledgerLive()) setRoot({ kind: "no-ledger" });
      else {
        try {
          const v = await readDay(s.day);
          setRoot(!v ? { kind: "unpublished" } : v.root.toLowerCase() === s.root.toLowerCase() ? { kind: "same", version: v.version } : { kind: "differs" });
        } catch {
          setRoot({ kind: "unread" });
        }
      }
      // balances against the chain, one holder after the other (the RPC limits log queries)
      const b = Number(BigInt(await rpc<string>("eth_blockNumber")));
      setHead(b);
      const tag = `0x${b.toString(16)}`;
      for (let i = 0; i < first.length; i++) {
        const l = first[i];
        let next: Row;
        try {
          const now = decodeBalance(await rpc<Hex>("eth_call", [{ to: l.leaf.token, data: balanceOfData(l.leaf.holder) }, tag]));
          const logs = await logsFor(l.leaf.token, l.leaf.holder, s.snapshotBlock + 1, b);
          const at = balanceAtSnapshot(now, l.leaf.holder, logs);
          next = { ...l, chain: at === BigInt(l.leaf.value) ? "match" : "differ", atSnapshot: at, moves: new Set(logs.map((x) => `${x.block}:${x.logIndex}`)).size };
        } catch {
          next = { ...l, chain: "unread", note: "The RPC refused or timed out for this holder; run the check again in a minute." };
        }
        first[i] = next;
        setRows([...first]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The check could not run.");
    } finally {
      setBusy(false);
    }
  };

  const matched = rows.filter((r) => r.chain === "match").length;
  const done = !busy && rows.length > 0 && rows.every((r) => r.chain);
  return (
    <div className="hd-frame" data-testid="check-five">
      <div className="hd-frame-bar">
        <span className="hd-label">Check 5 random holders</span>
        <span className="hd-label">{sample ? `day ${sample.date} · snapshot block ${sample.snapshotBlock.toLocaleString("en-US")}` : "no wallet needed"}</span>
      </div>
      <div className={compact ? "p-4" : "p-5 sm:p-6"}>
        {!sample && !busy ? (
          <p className="hd-p max-w-[620px] text-subtle">
            The server picks five holders of {day ? "this" : "the latest"} census day at random. Your browser then checks each one: the Merkle proof
            against the day root, the root against the contract, and the balance against the chain (balance now minus every
            transfer since the snapshot). Nothing is signed.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className="hd-btn" onClick={run} disabled={busy} data-testid="check-five-run">
            {busy ? "Checking…" : sample ? "Pick 5 new holders" : "Check 5 random holders"}
          </button>
          {done ? (
            <span className={`hd-chip ${matched === rows.length ? "mint" : "amber"}`} data-testid="check-five-result">
              {matched} of {rows.length} balances match the chain
            </span>
          ) : null}
        </div>
        {error ? (
          <p className="hd-alert bad mt-4" role="alert">
            {error}
          </p>
        ) : null}
        {rows.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="hd-table min-w-[640px]" data-testid="check-five-rows">
              <thead>
                <tr>
                  <th>Stock</th>
                  <th>Holder</th>
                  <th className="text-right">Census balance</th>
                  <th>Proof</th>
                  <th>Chain</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.index}>
                    <td className="font-semibold">{r.symbol ?? r.leaf.token.slice(0, 8)}</td>
                    <td>
                      <a className="hd-mono hd-link" href={explorerAddress(r.leaf.holder)} target="_blank" rel="noreferrer">
                        {r.leaf.holder.slice(0, 8)}…{r.leaf.holder.slice(-6)}
                      </a>
                    </td>
                    <td className="hd-num text-right">{amount(r.leaf.value)}</td>
                    <td>{r.proofOk ? <span className="hd-chip mint">in the root</span> : <span className="hd-chip bad">proof fails</span>}</td>
                    <td>
                      {!r.chain ? (
                        <span className="hd-chip grey">reading…</span>
                      ) : r.chain === "match" ? (
                        <span className="hd-chip mint" title={`${r.moves} transfer(s) since the snapshot`}>
                          matches
                        </span>
                      ) : r.chain === "differ" ? (
                        <span className="hd-chip bad" title={`chain says ${r.atSnapshot?.toString()} at the snapshot`}>
                          differs: {amount(r.atSnapshot ?? 0n)}
                        </span>
                      ) : (
                        <span className="hd-chip amber" title={r.note}>
                          not read
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {sample ? (
          <ul className="mt-4 space-y-1 text-[13px] text-subtle" data-testid="check-five-notes">
            <li>
              Day root{" "}
              <span className="hd-mono text-soft">
                {sample.root.slice(0, 10)}…{sample.root.slice(-8)}
              </span>
              :{" "}
              {root === null
                ? "reading the contract…"
                : root.kind === "same"
                  ? `the same root is on chain (version ${root.version}).`
                  : root.kind === "differs"
                    ? "the contract holds a different root for this day: the site's file is not the published one."
                    : root.kind === "unpublished"
                      ? "this day is not published on chain yet."
                      : root.kind === "no-ledger"
                        ? "HolldoraLedger is not deployed yet, so the root is checked against the day file only."
                        : "the contract could not be read just now."}
            </li>
            {head ? <li>Balances read at block {head.toLocaleString("en-US")} and walked back to the snapshot with the token's Transfer logs.</li> : null}
            <li>
              A match means this file agrees with the chain for these five addresses, not that the whole census is right, and
              nothing about the token&apos;s value. A mismatch can be claimed on chain from the{" "}
              <Link className="hd-link" href={`/day/${sample.day}`}>
                day page
              </Link>
              .
            </li>
          </ul>
        ) : null}
      </div>
    </div>
  );
}
