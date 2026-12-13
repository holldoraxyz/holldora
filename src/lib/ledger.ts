import { decodeFunctionResult, encodeFunctionData, type Abi, type Hex } from "viem";
import abiJson from "@/lib/contracts/ledger-abi.json";
import { CONTRACTS, ledgerLive } from "@/config/contracts";
import { rpc } from "@/lib/rpc";

export const LEDGER_ABI = abiJson as Abi;

export type OnChainVersion = { version: number; root: string; fileHash: string; snapshotBlock: number; leafCount: number; tokenCount: number; holderTotal: number; publishedAt: number };

/** The latest version of a day on chain, or null when the day is not published (or the ledger is not deployed). */
export async function readDay(day: number): Promise<OnChainVersion | null> {
  if (!ledgerLive()) return null;
  const data = encodeFunctionData({ abi: LEDGER_ABI, functionName: "dayInfo", args: [day] });
  const info = decodeFunctionResult({ abi: LEDGER_ABI, functionName: "dayInfo", data: await rpc<Hex>("eth_call", [{ to: CONTRACTS.ledger, data }, "latest"]) }) as readonly [number, bigint, number];
  if (Number(info[0]) === 0) return null;
  const d2 = encodeFunctionData({ abi: LEDGER_ABI, functionName: "latest", args: [day] });
  const [version, v] = decodeFunctionResult({ abi: LEDGER_ABI, functionName: "latest", data: await rpc<Hex>("eth_call", [{ to: CONTRACTS.ledger, data: d2 }, "latest"]) }) as unknown as [number, { root: string; fileHash: string; snapshotBlock: bigint; publishedAt: bigint; leafCount: number; tokenCount: number; holderTotal: bigint }];
  return { version: Number(version), root: v.root, fileHash: v.fileHash, snapshotBlock: Number(v.snapshotBlock), leafCount: Number(v.leafCount), tokenCount: Number(v.tokenCount), holderTotal: Number(v.holderTotal), publishedAt: Number(v.publishedAt) };
}
