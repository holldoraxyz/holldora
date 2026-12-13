import { test } from "node:test";
import assert from "node:assert/strict";
import { balanceAtSnapshot, holderFilters, parseLog, topicOf } from "./check";
import { TRANSFER_TOPIC } from "@/config/chainfacts";

const H = "0x1111111111111111111111111111111111111111";
const O = "0x2222222222222222222222222222222222222222";
const Z = "0x0000000000000000000000000000000000000000";
const log = (from: string, to: string, value: bigint, block: number, logIndex = 0) => ({ from, to, value, block, logIndex });

test("balance at the snapshot: now minus inflows plus outflows", () => {
  // after the snapshot: received 5, sent 2, so at the snapshot the holder had now - 5 + 2
  assert.equal(balanceAtSnapshot(10n, H, [log(O, H, 5n, 10), log(H, O, 2n, 11)]), 7n);
});

test("self-transfer, mint and burn", () => {
  assert.equal(balanceAtSnapshot(10n, H, [log(H, H, 4n, 10)]), 10n);
  assert.equal(balanceAtSnapshot(10n, H, [log(Z, H, 3n, 10)]), 7n); // minted after the snapshot
  assert.equal(balanceAtSnapshot(0n, H, [log(H, Z, 6n, 10)]), 6n); // burned everything after the snapshot
});

test("rebase without a Transfer event shows as a difference, never as a match", () => {
  // the census leaf says 100; a token that changed balances without emitting Transfer (a rebasing token) now reports 300
  const leaf = 100n;
  assert.notEqual(balanceAtSnapshot(300n, H, []), leaf);
  // official stock tokens keep balanceOf raw across a UI multiplier change, so the same holder still matches
  assert.equal(balanceAtSnapshot(100n, H, []), leaf);
});

test("a log returned by both queries counts once", () => {
  const l = log(H, H, 4n, 10, 3);
  assert.equal(balanceAtSnapshot(10n, H, [l, l]), 10n);
  const r = log(O, H, 5n, 12, 1);
  assert.equal(balanceAtSnapshot(10n, H, [r, r]), 5n);
});

test("filters name the holder once per query and stay inside the node's window", () => {
  const f = holderFilters("0xaaaa", H, 100, 25_000_099);
  assert.equal(f.length, 6);
  assert.deepEqual(f[0].topics, [TRANSFER_TOPIC, topicOf(H), null]);
  assert.deepEqual(f[1].topics, [TRANSFER_TOPIC, null, topicOf(H)]);
  for (const x of f) assert.ok(Number(BigInt(x.toBlock)) - Number(BigInt(x.fromBlock)) + 1 <= 10_000_000);
  assert.equal(f.at(-1)!.toBlock, "0x" + (25_000_099).toString(16));
});

test("log parsing", () => {
  const p = parseLog({ topics: [TRANSFER_TOPIC, topicOf(O), topicOf(H)], data: "0x05", blockNumber: "0x10", logIndex: "0x2" });
  assert.deepEqual(p, { from: O, to: H, value: 5n, block: 16, logIndex: 2 });
});
