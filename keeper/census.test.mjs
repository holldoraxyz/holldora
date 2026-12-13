import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX, ZERO, buildLeaves, buildTree, depthOf, leafHash, proofOf, replay, rootOf, tokenStats, verifyProof } from "./census.mjs";

const T0 = "0x000000000000000000000000000000000000aaaa";
const T1 = "0x000000000000000000000000000000000000bbbb";
const h = (n) => "0x" + n.toString(16).padStart(40, "0");

/** Shared vector: the same census is built in contracts/test/HolldoraLedger.t.sol (test_vector_jsRoot). */
export function vectorCensus() {
  return buildLeaves([
    { token: T1, balances: new Map([[h(0x1000), 3n * 10n ** 18n], [h(0x9000), 4n * 10n ** 18n]]) },
    { token: T0, balances: new Map([[h(0x3000), 1n], [h(0x1000), 5n * 10n ** 18n], [h(0x2000), 7n * 10n ** 18n]]) },
  ]);
}
export const VECTOR_ROOT = rootOf(buildTree(vectorCensus()));

test("vector census: layout, sentinels and root", () => {
  const leaves = vectorCensus();
  assert.equal(leaves.length, 11);
  assert.deepEqual(leaves[0], { token: ZERO, holder: ZERO, value: 0n });
  assert.deepEqual(leaves[1], { token: T0, holder: ZERO, value: 3n });
  assert.equal(leaves[2].holder, h(0x1000));
  assert.equal(leaves[5].holder, MAX);
  assert.equal(leaves[5].value, 12n * 10n ** 18n + 1n);
  assert.deepEqual(leaves[10], { token: MAX, holder: MAX, value: 0n });
  console.log("VECTOR_ROOT", VECTOR_ROOT, "leaf3", leafHash(leaves[3]));
});

test("every leaf proves; a changed leaf, index or short proof does not", () => {
  const leaves = vectorCensus();
  const layers = buildTree(leaves);
  const root = rootOf(layers);
  for (let i = 0; i < leaves.length; i++) assert.ok(verifyProof(root, leaves.length, leaves[i], i, proofOf(layers, i)));
  const p = proofOf(layers, 3);
  assert.ok(!verifyProof(root, leaves.length, { ...leaves[3], value: 1n }, 3, p));
  assert.ok(!verifyProof(root, leaves.length, leaves[3], 4, p));
  assert.ok(!verifyProof(root, leaves.length, leaves[3], 3, p.slice(1)));
  assert.ok(!verifyProof(root, leaves.length, leaves[3], 12, p));
  assert.equal(depthOf(11), 4);
});

test("replay: mint, burn, self transfer, repeats, cut-off block", () => {
  const A = h(1), B = h(2);
  const rows = [
    { block: 1, logIndex: 0, from: ZERO, to: A, value: "100" }, // mint
    { block: 2, logIndex: 0, from: A, to: A, value: "40" }, // to oneself
    { block: 3, logIndex: 0, from: A, to: B, value: "30" },
    { block: 3, logIndex: 0, from: A, to: B, value: "30" }, // repeated row (resumed scan)
    { block: 4, logIndex: 1, from: B, to: ZERO, value: "30" }, // burn: B leaves the list
    { block: 9, logIndex: 0, from: A, to: B, value: "1" },
  ];
  const r = replay(rows, 5);
  assert.equal(r.balances.get(A), 70n);
  assert.equal(r.balances.has(B), false);
  assert.equal(r.balances.has(ZERO), false);
  assert.equal(r.repeats, 1);
  assert.equal(r.negative, 0);
  const all = replay(rows);
  assert.equal(all.balances.get(B), 1n);
});

test("stats: holders, top 10 share and kinds in basis points", () => {
  const bal = new Map();
  for (let i = 1; i <= 20; i++) bal.set(h(i), BigInt(i));
  const kinds = new Map([[h(20), { kind: "pool", label: "Uniswap v4 PoolManager" }], [h(19), { kind: "lending", label: "Morpho Blue" }], [h(18), { kind: "contract" }]]);
  const s = tokenStats(bal, kinds);
  assert.equal(s.holders, 20);
  assert.equal(s.total, "210");
  assert.equal(s.top10Bps, Math.floor((155 * 10000) / 210)); // 11..20
  assert.equal(s.bps.pool, Math.floor((20 * 10000) / 210));
  assert.equal(s.counts.wallet, 17);
  assert.equal(s.top[0].label, "Uniswap v4 PoolManager");
});

test("rebase: a UI multiplier change moves no raw balance, so holders and shares stay the same", () => {
  // Stock tokens rebase by changing uiMultiplier(): no Transfer is emitted and balanceOf stays raw. The census replays raw
  // Transfer values, so a multiplier change between two days must not change the holder list or any share.
  const A = h(1), B = h(2), C = h(3);
  const rows = [
    { block: 1, logIndex: 0, from: ZERO, to: A, value: "600" },
    { block: 1, logIndex: 1, from: ZERO, to: B, value: "300" },
    { block: 2, logIndex: 0, from: B, to: C, value: "100" },
  ];
  const before = tokenStats(replay(rows, 2).balances);
  // a 3-for-1 split happens at block 3 (display only): the raw log list is unchanged, the replay at block 4 is the same
  const after = tokenStats(replay(rows, 4).balances);
  assert.deepEqual(after, before);
  // shares are scale-free: a token that rebases by minting the same factor to everyone keeps every share and count
  const scaled = new Map([...replay(rows).balances].map(([k, v]) => [k, v * 3n]));
  const s3 = tokenStats(scaled);
  assert.equal(s3.holders, before.holders);
  assert.equal(s3.top10Bps, before.top10Bps);
  assert.deepEqual(s3.bps, before.bps);
});
