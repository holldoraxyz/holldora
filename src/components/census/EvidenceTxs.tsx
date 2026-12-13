"use client";

import { useEffect, useState } from "react";
import { explorerTx } from "@/config/brand";
import { rpcBatch } from "@/lib/rpc";

/* Team transactions with gas read from each receipt in the browser (never typed in). */
type Receipt = { status: string; gasUsed: string; blockNumber: string; effectiveGasPrice?: string } | null;

export function EvidenceTxs({ txs }: { txs: { hash: string; what: string }[] }) {
  const [rc, setRc] = useState<Receipt[] | null>(null);
  useEffect(() => {
    if (!txs.length) return;
    rpcBatch<Receipt>(txs.map((t) => ({ method: "eth_getTransactionReceipt", params: [t.hash] })))
      .then(setRc)
      .catch(() => setRc([]));
  }, [txs]);
  if (!txs.length) return <p className="text-[14px] text-subtle">No team transaction yet: the contract is not deployed. Deploy, listing, the first roots and a test challenge appear here with their receipts.</p>;
  return (
    <div className="overflow-x-auto rounded-[10px] border border-line2">
      <table className="hd-table min-w-[640px]">
        <thead>
          <tr>
            <th>What</th>
            <th>Transaction</th>
            <th className="text-right">Gas used</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {txs.map((t, i) => {
            const r = rc?.[i];
            return (
              <tr key={t.hash}>
                <td>{t.what}</td>
                <td>
                  <a className="hd-mono hd-link" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">
                    {t.hash.slice(0, 12)}…
                  </a>
                </td>
                <td className="hd-num text-right">{r ? Number(BigInt(r.gasUsed)).toLocaleString("en-US") : rc ? "—" : "…"}</td>
                <td>{r ? (r.status === "0x1" ? <span className="hd-chip mint">success</span> : <span className="hd-chip bad">reverted</span>) : null}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
