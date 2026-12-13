// Pure census functions shared by the keeper scripts and their tests (no network, no files).
// The leaf, tree and stats rules here are mirrored byte for byte by contracts/src/HolldoraLedger.sol (leafHash, depthOf,
// positional proof) and src/lib/merkle.ts (browser check). Shared vectors: keeper/census.test.mjs.
import { encodeAbiParameters, keccak256, concat } from "viem";

export const ZERO = "0x0000000000000000000000000000000000000000";
export const MAX = "0xffffffffffffffffffffffffffffffffffffffff";

/**
 * Replays Transfer rows ({block, logIndex, from, to, value}) up to and including `untilBlock`.
 * Rows may arrive with repeats (a resumed scan can append a window twice): (block, logIndex) is the identity.
 * The zero address is the mint source and burn sink, never a holder. A transfer to oneself changes nothing.
 * Returns Map(holder -> bigint) with only positive balances, plus counts of what was seen.
 */
export function replay(rows, untilBlock = Infinity) {
  const bal = new Map();
  const seen = new Set();
  let applied = 0;
  let repeats = 0;
  let negative = 0;
  for (const r of rows) {
    if (r.block > untilBlock) continue;
    const id = `${r.block}:${r.logIndex}`;
    if (seen.has(id)) {
      repeats++;
      continue;
    }
    seen.add(id);
    applied++;
    const v = BigInt(r.value);
    if (r.from !== ZERO) {
      const left = (bal.get(r.from) ?? 0n) - v;
      if (left < 0n) negative++;
      if (left === 0n) bal.delete(r.from);
      else bal.set(r.from, left);
    }
    if (r.to !== ZERO) {
      const now = (bal.get(r.to) ?? 0n) + v;
      if (now === 0n) bal.delete(r.to);
      else bal.set(r.to, now);
    }
  }
  for (const [k, v] of bal) if (v <= 0n) bal.delete(k);
  return { balances: bal, applied, repeats, negative };
}

/** Parses one scanner CSV line "block,logIndex,from,to,value". */
export function parseRow(line) {
  const [b, li, from, to, value] = line.split(",");
  return { block: Number(b), logIndex: Number(li), from, to, value };
}

/**
 * The sorted leaf list of one day: head, then per token (ascending address) a start sentinel (token, 0, holderCount),
 * its holders ascending, an end sentinel (token, max, sum of balances); then the tail.
 * `tokens` = [{ token, balances: Map }]. Addresses must be lower-case.
 */
export function buildLeaves(tokens) {
  const leaves = [{ token: ZERO, holder: ZERO, value: 0n }];
  const sorted = [...tokens].sort((a, b) => (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
  for (const t of sorted) {
    const holders = [...t.balances.entries()].filter(([, v]) => v > 0n).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    let supply = 0n;
    for (const [, v] of holders) supply += v;
    leaves.push({ token: t.token, holder: ZERO, value: BigInt(holders.length) });
    for (const [h, v] of holders) leaves.push({ token: t.token, holder: h, value: v });
    leaves.push({ token: t.token, holder: MAX, value: supply });
  }
  leaves.push({ token: MAX, holder: MAX, value: 0n });
  return leaves;
}

const LEAF_TYPES = [{ type: "address" }, { type: "address" }, { type: "uint256" }];

/** keccak256(bytes.concat(keccak256(abi.encode(token, holder, value)))) — HolldoraLedger.leafHash. */
export function leafHash(l) {
  return keccak256(keccak256(encodeAbiParameters(LEAF_TYPES, [l.token, l.holder, BigInt(l.value)])));
}

export function depthOf(n) {
  let d = 0;
  while (2 ** d < n) d++;
  return d;
}

const ZERO32 = "0x" + "00".repeat(32);
export const pair = (a, b) => keccak256(concat([a, b]));

/** All layers of the padded positional tree (padding = zero words). layers[0] = leaf hashes. */
export function buildTree(leaves) {
  const depth = depthOf(leaves.length);
  const width = 2 ** depth;
  let level = leaves.map(leafHash);
  while (level.length < width) level.push(ZERO32);
  const layers = [level];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(pair(level[i], level[i + 1]));
    layers.push(next);
    level = next;
  }
  return layers;
}

export const rootOf = (layers) => layers[layers.length - 1][0];

export function proofOf(layers, index) {
  const out = [];
  let i = index;
  for (let k = 0; k + 1 < layers.length; k++) {
    out.push(layers[k][i ^ 1]);
    i >>= 1;
  }
  return out;
}

/** Same check as HolldoraLedger._check: full-length proof, index inside leafCount, positional hashing. */
export function verifyProof(root, leafCount, leaf, index, proof) {
  if (index < 0 || index >= leafCount || proof.length !== depthOf(leafCount)) return false;
  let h = leafHash(leaf);
  let i = index;
  for (const p of proof) {
    h = (i & 1) === 0 ? pair(h, p) : pair(p, h);
    i >>= 1;
  }
  return h === root;
}

/**
 * Stats for one token from its balances and the kind of each holder ({ kind } map: wallet | pool | lending | contract).
 * Shares are basis points of the sum of balances (integer, rounded down).
 */
export function tokenStats(balances, kinds = new Map()) {
  const rows = [...balances.entries()].filter(([, v]) => v > 0n).sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : a[0] < b[0] ? -1 : 1));
  let total = 0n;
  for (const [, v] of rows) total += v;
  const by = { wallet: 0n, pool: 0n, lending: 0n, contract: 0n };
  const countBy = { wallet: 0, pool: 0, lending: 0, contract: 0 };
  for (const [h, v] of rows) {
    const k = kinds.get(h)?.kind ?? "wallet";
    by[k] += v;
    countBy[k]++;
  }
  let top10 = 0n;
  for (const [, v] of rows.slice(0, 10)) top10 += v;
  const bps = (x) => (total === 0n ? 0 : Number((x * 10_000n) / total));
  return {
    holders: rows.length,
    total: total.toString(),
    top10Bps: bps(top10),
    bps: { wallet: bps(by.wallet), pool: bps(by.pool), lending: bps(by.lending), contract: bps(by.contract) },
    counts: countBy,
    top: rows.slice(0, 100).map(([h, v]) => ({ holder: h, value: v.toString(), kind: kinds.get(h)?.kind ?? "wallet", label: kinds.get(h)?.label ?? null })),
  };
}

/** UTC day number of a unix timestamp, and the first second of a day. */
export const dayOf = (ts) => Math.floor(ts / 86_400);
export const dayStart = (day) => day * 86_400;
