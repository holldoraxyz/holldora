"use client";

import { useState } from "react";
import { encodeFunctionData, type Hex } from "viem";
import { CHAIN, explorerTx } from "@/config/brand";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { amount } from "@/lib/census";
import { balanceAtSnapshot, balanceOfData, decodeBalance, holderFilters, parseLog } from "@/lib/check";
import { LEDGER_ABI, readDay } from "@/lib/ledger";
import { rpc } from "@/lib/rpc";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/*
 * Challenge one holder of one day: the browser computes the balance at the snapshot from the chain, compares it with the
 * census leaf, and when they disagree prepares the on-chain claim (claimBalance or claimMissingHolder) with the proofs.
 * Claims are records, not verdicts: the contract checks the proofs, and the publisher answers with a revision or not.
 */
type Proved = { index: number; leaf: { token: string; holder: string; value: string }; proof: string[] };
type Verdict =
  | { kind: "agree"; census: bigint; chain: bigint }
  | { kind: "balance"; census: bigint; chain: bigint; p: Proved }
  | { kind: "missing"; chain: bigint; left: Proved; right: Proved }
  | { kind: "absent-ok" };

const toProved = (p: Proved) => ({ leaf: { token: p.leaf.token as Hex, holder: p.leaf.holder as Hex, value: BigInt(p.leaf.value) }, index: BigInt(p.index), proof: p.proof as Hex[] });

async function chainBalanceAt(token: string, holder: string, snapshot: number) {
  const head = Number(BigInt(await rpc<string>("eth_blockNumber")));
  const now = decodeBalance(await rpc<Hex>("eth_call", [{ to: token, data: balanceOfData(holder) }, `0x${head.toString(16)}`]));
  const logs = [];
  for (const f of holderFilters(token, holder, snapshot + 1, head)) logs.push(...(await rpc<{ topics: string[]; data: string; blockNumber: string; logIndex: string }[]>("eth_getLogs", [f])).map(parseLog));
  return balanceAtSnapshot(now, holder, logs);
}

export function ChallengePanel({ day, root, snapshotBlock, tokens }: { day: number; root: string; snapshotBlock: number; tokens: { token: string; symbol: string }[] }) {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [token, setToken] = useState(tokens[0]?.token ?? "");
  const [holder, setHolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tx, setTx] = useState<string | null>(null);
  const live = ledgerLive();

  const check = async () => {
    setErr(null);
    setVerdict(null);
    setTx(null);
    const h = holder.trim().toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(h)) return setErr("Paste the holder's 0x address.");
    setBusy(true);
    try {
      const chain = await chainBalanceAt(token, h, snapshotBlock);
      const r = await fetch(`/api/holder?address=${h}&day=${day}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "The census could not be read.");
      const pos = (j.positions as (Proved & { symbol: string })[]).find((p) => p.leaf.token === token);
      if (pos) {
        const census = BigInt(pos.leaf.value);
        setVerdict(census === chain ? { kind: "agree", census, chain } : { kind: "balance", census, chain, p: pos });
      } else if (chain === 0n) setVerdict({ kind: "absent-ok" });
      else {
        const b = await fetch(`/api/bracket?day=${day}&token=${token}&holder=${h}`);
        const bj = await b.json();
        if (!b.ok) throw new Error(bj.error ?? "The neighbouring leaves could not be read.");
        setVerdict({ kind: "missing", chain, left: bj.left, right: bj.right });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The check failed.");
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!verdict || (verdict.kind !== "balance" && verdict.kind !== "missing")) return;
    setErr(null);
    setBusy(true);
    try {
      const onChain = await readDay(day);
      if (!onChain) throw new Error("This day is not published on chain, so there is nothing to claim against yet.");
      if (onChain.root.toLowerCase() !== root.toLowerCase()) throw new Error("The contract holds a newer version of this day than this page; reload the page.");
      const data =
        verdict.kind === "balance"
          ? encodeFunctionData({ abi: LEDGER_ABI, functionName: "claimBalance", args: [day, onChain.version, toProved(verdict.p), verdict.chain] })
          : encodeFunctionData({ abi: LEDGER_ABI, functionName: "claimMissingHolder", args: [day, onChain.version, holder.trim().toLowerCase() as Hex, verdict.chain, toProved(verdict.left), toProved(verdict.right)] });
      const hash = await wallet.sendTransaction({ to: CONTRACTS.ledger, data });
      setTx(hash);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The claim was not sent.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hd-card" data-testid="challenge">
      <h3 className="hd-h3 !text-[22px]">Challenge one holder</h3>
      <p className="mt-2 text-[14px] text-subtle">
        Your browser reads the balance at the snapshot from the chain and compares it with this day&apos;s list. A difference can be recorded on chain with the
        Merkle proofs; the contract keeps one record per distinct claim, so a wrong claim never blocks the right one.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[160px_1fr_auto]">
        <select className="hd-input" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Stock token">
          {tokens.map((t) => (
            <option key={t.token} value={t.token}>
              {t.symbol}
            </option>
          ))}
        </select>
        <input className="hd-input hd-mono" placeholder="0x… holder address" value={holder} onChange={(e) => setHolder(e.target.value)} aria-label="Holder address" spellCheck={false} />
        <button type="button" className="hd-btn-out" onClick={check} disabled={busy}>
          {busy && !verdict ? "Reading…" : "Compare with the chain"}
        </button>
      </div>
      {err ? <p className="hd-alert bad mt-3">{err}</p> : null}
      {verdict ? (
        <div className="mt-4 text-[14px]" data-testid="challenge-verdict" data-kind={verdict.kind}>
          {verdict.kind === "agree" ? (
            <p className="hd-alert ok">The census and the chain agree: {amount(verdict.census)} at the snapshot. Nothing to claim.</p>
          ) : verdict.kind === "absent-ok" ? (
            <p className="hd-alert ok">Not in the list, and the chain says zero at the snapshot. Nothing to claim.</p>
          ) : (
            <div className="hd-alert">
              {verdict.kind === "balance" ? (
                <p>
                  The census says {amount(verdict.census)}, the chain says {amount(verdict.chain)} at block {snapshotBlock.toLocaleString("en-US")}.
                </p>
              ) : (
                <p>
                  The chain says this address held {amount(verdict.chain)} at the snapshot, but the list has no leaf for it (leaves {verdict.left.index} and {verdict.right.index} are
                  adjacent around it).
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {!live ? (
                  <button type="button" className="hd-btn" disabled title="HolldoraLedger is not deployed yet">
                    Record claim (contract not deployed yet)
                  </button>
                ) : !wallet.address ? (
                  <button type="button" className="hd-btn" onClick={() => open()}>
                    Connect a wallet to record the claim
                  </button>
                ) : (
                  <button type="button" className="hd-btn" onClick={send} disabled={busy} data-testid="challenge-send">
                    {busy ? "Waiting for the wallet…" : "Record claim on chain"}
                  </button>
                )}
                <span className="text-[12px] text-subtle">Costs gas on {CHAIN.name}; no fee to us.</span>
              </div>
            </div>
          )}
          {tx ? (
            <p className="mt-3" data-testid="challenge-tx">
              Sent:{" "}
              <a className="hd-link hd-mono" href={explorerTx(tx)} target="_blank" rel="noreferrer">
                {tx.slice(0, 12)}…
              </a>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
