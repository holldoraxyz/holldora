"use client";

import { useState } from "react";
import { encodeAbiParameters, type Hex } from "viem";
import bytecode from "@/lib/contracts/bytecode.json";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { STOCK_FACTORY, STOCK_PROXY_CODEHASH } from "@/config/chainfacts";
import { rpc } from "@/lib/rpc";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/* Owner tool (localhost only): deploys HolldoraLedger from the connected wallet with the publisher address the owner types. */
export function DeployPanel({ sha256, bytes }: { sha256: string; bytes: number }) {
  const wallet = useWallet();
  const { open } = useWalletModal();
  const [publisher, setPublisher] = useState("");
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState<string | null>(null);
  const [made, setMade] = useState<{ address: string; block: number; gas: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pub = publisher.trim();
  const ok = /^0x[0-9a-fA-F]{40}$/.test(pub);
  const deploy = async () => {
    setErr(null);
    setBusy(true);
    try {
      const args = encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "bytes32" }], [pub as Hex, STOCK_FACTORY, STOCK_PROXY_CODEHASH]);
      const data = (bytecode.HolldoraLedger + args.slice(2)) as Hex;
      const h = await wallet.sendTransaction({ data });
      setHash(h);
      for (let i = 0; i < 90; i++) {
        const r = await rpc<{ contractAddress: string; blockNumber: string; gasUsed: string; status: string } | null>("eth_getTransactionReceipt", [h]);
        if (r) {
          if (r.status !== "0x1") throw new Error("The deploy transaction reverted.");
          setMade({ address: r.contractAddress, block: Number(BigInt(r.blockNumber)), gas: Number(BigInt(r.gasUsed)) });
          break;
        }
        await new Promise((x) => setTimeout(x, 2000));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The deploy failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="hd-card grid min-w-0 grid-cols-1 gap-4 text-[14px] [overflow-wrap:anywhere]">
      <p>
        Creation code {bytes.toLocaleString("en-US")} bytes, sha256 <span className="hd-mono">{sha256}</span>
      </p>
      <p>
        Fixed arguments: factory <span className="hd-mono">{STOCK_FACTORY}</span>, proxy code hash <span className="hd-mono break-all">{STOCK_PROXY_CODEHASH}</span>
      </p>
      <label className="grid gap-2">
        <span className="hd-label">Publisher wallet (cannot be changed later)</span>
        <input className="hd-input hd-mono" value={publisher} onChange={(e) => setPublisher(e.target.value)} placeholder="0x… the keeper's publisher address" spellCheck={false} />
      </label>
      {!wallet.address ? (
        <button type="button" className="hd-btn w-fit" onClick={() => open()}>
          Connect the deployer wallet
        </button>
      ) : (
        <button type="button" className="hd-btn w-fit" disabled={!ok || busy} onClick={deploy} data-testid="deploy-send">
          {busy ? "Deploying…" : `Deploy HolldoraLedger on ${CHAIN.name}`}
        </button>
      )}
      {err ? <p className="hd-alert bad">{err}</p> : null}
      {hash ? (
        <p>
          Transaction{" "}
          <a className="hd-link hd-mono" href={explorerTx(hash)} target="_blank" rel="noreferrer">
            {hash}
          </a>
        </p>
      ) : null}
      {made ? (
        <div className="hd-alert ok" data-testid="deploy-done">
          <p>
            Deployed at{" "}
            <a className="hd-link hd-mono" href={explorerAddress(made.address)} target="_blank" rel="noreferrer">
              {made.address}
            </a>{" "}
            in block {made.block.toLocaleString("en-US")}, {made.gas.toLocaleString("en-US")} gas.
          </p>
          <pre className="hd-pre mt-3">{`// src/config/contracts.ts DEPLOYED
ledger: "${made.address.toLowerCase()}",
deployBlock: ${made.block},
deployTx: "${hash}",
publisher: "${pub.toLowerCase()}",`}</pre>
        </div>
      ) : null}
    </div>
  );
}
