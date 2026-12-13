import { decodeErrorResult } from "viem";
import { CHAIN } from "@/config/brand";
import { LEDGER_ABI } from "@/lib/ledger";
import { buildTxFees, gasShortfall, type TxFees } from "@/lib/txfees";

/** Plain words for each refusal of HolldoraLedger. */
export const ERROR_WORDS: Record<string, string> = {
  NotPublisher: "Only the publisher wallet fixed at deploy can publish a day.",
  DayNotOver: "That UTC day is not over yet.",
  BadSnapshot: "The snapshot block is not valid for this day (a revision must keep the same block).",
  DayOrder: "Days are published in order; this day is older than the latest one.",
  BadCounts: "The leaf count does not match 2 + 2 × tokens + holders.",
  TooFewTokens: "The census leaves out a stock that was listed at the snapshot block.",
  RevisionClosed: "The seven-day revision window for this day is over.",
  NotPublished: "This day is not published on chain.",
  StaleVersion: "The day has a newer version on chain; reload the page and use the latest one.",
  BadProof: "The Merkle proof does not match the root on chain.",
  NotAdjacent: "The two leaves are not neighbours in the list.",
  NotAFault: "These leaves are in order: there is no fault to prove.",
  AlreadyFaulty: "A fault is already proven for this version.",
  AlreadyClaimed: "Exactly this claim is already recorded.",
  SameValue: "The observed value equals the census value: nothing to claim.",
  NotOfficial: "The token is not an official stock token (code hash or factory answer differs).",
  AlreadyListed: "That stock is already listed.",
  StarvedCall: "The transaction had too little gas for the checks; send it again with the estimated gas.",
  NotListedAtSnapshot: "The token was not listed at the snapshot block of this day.",
  NotAHolderLeaf: "That leaf is a frame or token sentinel, not a holder.",
  NotBetween: "The address does not sit between the two leaves.",
};

// A local test chain (anvil) gets no mainnet fallback, so reads never mix two chains.
const LOCAL = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(CHAIN.rpc);
const ENDPOINTS = (LOCAL ? ["/api/rpc", CHAIN.rpc] : ["/api/rpc", CHAIN.rpc, CHAIN.fallbackRpc]).filter((u, i, all) => all.indexOf(u) === i);
let preferred = 0;

export class ChainError extends Error {
  constructor(
    message: string,
    readonly data: string | null = null,
    readonly final = false,
  ) {
    super(message);
  }
}

type RpcBody = { id?: number; result?: unknown; error?: { message?: string; data?: unknown; code?: number } | string };

function errorData(e: { data?: unknown }) {
  if (typeof e.data === "string") return e.data;
  const inner = e.data as { data?: unknown } | null;
  return inner && typeof inner.data === "string" ? inner.data : null;
}

/** The contract's refusal in plain words, when the revert data names one of its errors. */
export function explainRevert(data: string | null): string {
  if (data && /^0x[0-9a-fA-F]{8}/.test(data)) {
    try {
      const d = decodeErrorResult({ abi: LEDGER_ABI, data: data as `0x${string}` });
      return ERROR_WORDS[d.errorName] ?? `The contract refused it (${d.errorName}).`;
    } catch {
      // unknown selector
    }
  }
  return "The contract refused it.";
}

/** One JSON-RPC call with endpoint fallback. A revert is final (not retried elsewhere). */
export async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  let last: unknown = null;
  for (let n = 0; n < ENDPOINTS.length; n++) {
    const index = (preferred + n) % ENDPOINTS.length;
    try {
      const res = await fetch(ENDPOINTS[index], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store" });
      const body = (await res.json().catch(() => null)) as RpcBody | null;
      if (!body) throw new Error(`RPC ${res.status}`);
      if (typeof body.error === "string") throw new Error(body.error);
      if (body.error) {
        const final = body.error.code === 3 || /revert/i.test(body.error.message ?? "");
        const data = errorData(body.error);
        throw new ChainError(final ? explainRevert(data) : "The chain refused the request.", data, final);
      }
      preferred = index;
      return body.result as T;
    } catch (error) {
      if (error instanceof ChainError && error.final) throw error;
      last = error;
    }
  }
  throw last instanceof Error ? last : new Error("The chain could not be reached.");
}

/**
 * Gas and EIP-1559 fees for a write, from the site's own read path (relay first): eth_estimateGas from the sender, then the
 * latest base fee. A refusal by the contract (revert) or a sender holding less ETH than the gas can cost is thrown as a final
 * ChainError, so the wallet never opens; when no endpoint answers, nothing is sent either.
 */
export async function prepareTx(tx: { from: string; to?: string; data: string; value?: string }): Promise<TxFees> {
  const call = { from: tx.from, ...(tx.to ? { to: tx.to } : {}), data: tx.data, ...(tx.value ? { value: tx.value } : {}) };
  let estimate: string;
  let baseFee: string | undefined;
  try {
    estimate = await rpcCall<string>("eth_estimateGas", [call, "latest"]);
    const block = await rpcCall<{ baseFeePerGas?: string } | null>("eth_getBlockByNumber", ["latest", false]);
    baseFee = block?.baseFeePerGas ?? (await rpcCall<string>("eth_gasPrice", []));
  } catch (e) {
    if (e instanceof ChainError && e.final) throw e;
    if (e instanceof ChainError) throw new ChainError(`The chain refused the gas estimate, so nothing was sent.`, e.data, true);
    throw new Error("Could not estimate gas from the chain right now, so nothing was sent. Try again in a moment.");
  }
  const fees = buildTxFees(estimate, baseFee);
  const balance = await rpcCall<string>("eth_getBalance", [tx.from, "latest"]).catch(() => null);
  if (typeof balance === "string") {
    const short = gasShortfall(balance, fees, CHAIN.name);
    if (short) throw new ChainError(short, null, true);
  }
  return fees;
}
