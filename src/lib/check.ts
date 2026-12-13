import { encodeFunctionData, decodeFunctionResult, parseAbi, type Hex } from "viem";
import { LOG_SPAN, TRANSFER_TOPIC } from "@/config/chainfacts";

/*
 * The browser-side holder check. The official RPC keeps old state for only ~6,000 blocks, so a balance at a past snapshot
 * block cannot be read directly. Instead: balanceOf(holder) at a recent block B, minus every Transfer into the holder after
 * the snapshot up to B, plus every Transfer out of it in the same range. A transfer to oneself appears in both lists and
 * cancels out; mints come from the zero address and burns go to it, which the same sums already cover.
 */
export type TransferLog = { from: string; to: string; value: bigint; block: number; logIndex: number };

export function balanceAtSnapshot(now: bigint, holder: string, logs: TransferLog[]): bigint {
  const h = holder.toLowerCase();
  const seen = new Set<string>();
  let b = now;
  for (const l of logs) {
    const id = `${l.block}:${l.logIndex}`;
    if (seen.has(id)) continue; // the same log may come back from both the "in" and the "out" query
    seen.add(id);
    if (l.to.toLowerCase() === h) b -= l.value;
    if (l.from.toLowerCase() === h) b += l.value;
  }
  return b;
}

export const topicOf = (a: string) => ("0x" + a.toLowerCase().replace(/^0x/, "").padStart(64, "0")) as Hex;
const addrOf = (topic: string) => ("0x" + topic.slice(-40)).toLowerCase();

export function parseLog(l: { topics: string[]; data: string; blockNumber: string; logIndex: string }): TransferLog {
  return { from: addrOf(l.topics[1]), to: addrOf(l.topics[2]), value: BigInt(l.data === "0x" ? 0 : l.data), block: Number(BigInt(l.blockNumber)), logIndex: Number(BigInt(l.logIndex)) };
}

/** The log filters for one holder between two blocks, cut into windows the node accepts. */
export function holderFilters(token: string, holder: string, from: number, to: number, span = LOG_SPAN) {
  const out: { address: string; topics: (string | null)[]; fromBlock: string; toBlock: string }[] = [];
  const t = topicOf(holder);
  for (let lo = from; lo <= to; lo += span) {
    const hi = Math.min(to, lo + span - 1);
    const r = { fromBlock: `0x${lo.toString(16)}`, toBlock: `0x${hi.toString(16)}` };
    out.push({ address: token, topics: [TRANSFER_TOPIC, t, null], ...r }, { address: token, topics: [TRANSFER_TOPIC, null, t], ...r });
  }
  return out;
}

const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
export const balanceOfData = (holder: string) => encodeFunctionData({ abi: erc20, functionName: "balanceOf", args: [holder as Hex] });
export const decodeBalance = (data: Hex) => decodeFunctionResult({ abi: erc20, functionName: "balanceOf", data }) as bigint;
