import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { verifyProof } from "@/lib/merkle";

// A small day file in the format keeper/build.mjs writes: tokens 0xaa.. and 0xbb.., holders sorted, sentinels around each run.
const A = "0xaaaa000000000000000000000000000000000000";
const B = "0xbbbb000000000000000000000000000000000000";
const h = (n: number) => "0x" + n.toString(16).padStart(40, "0");
const Z = "0x0000000000000000000000000000000000000000";
const M = "0xffffffffffffffffffffffffffffffffffffffff";
const dir = mkdtempSync(join(tmpdir(), "census-"));
process.env.HOLLDORA_DATA_DIR = dir;

const leaves: [number, string, string][] = [
  [-1, Z, "0"],
  [0, Z, "2"],
  [0, h(0x1000), "5"],
  [0, h(0x3000), "7"],
  [0, M, "12"],
  [1, Z, "1"],
  [1, h(0x2000), "4"],
  [1, M, "4"],
  [-2, M, "0"],
];

test("loader: positions, proofs, brackets for missing holders and missing tokens", async () => {
  const { buildLayers } = await import("@/lib/merkle");
  const asLeaf = ([ti, holder, v]: [number, string, string]) => ({ token: ti === -1 ? Z : ti === -2 ? M : [A, B][ti], holder, value: BigInt(v) });
  const layers = buildLayers(leaves.map(asLeaf));
  const root = layers.at(-1)![0];
  const day = 20800;
  const stats = { holders: 0, total: "0", top10Bps: 0, bps: { wallet: 0, pool: 0, lending: 0, contract: 0 }, counts: { wallet: 0, pool: 0, lending: 0, contract: 0 }, top: [] };
  const file = {
    day,
    date: "2026-12-13",
    snapshotBlock: 100,
    snapshotTime: 0,
    root,
    leafCount: leaves.length,
    tokenCount: 2,
    holderTotal: 3,
    fileSha256: "0x00",
    tokens: [
      { token: A, symbol: "AAA", name: "A", startIndex: 1, negativeSteps: 0, ...stats, holders: 2, total: "12" },
      { token: B, symbol: "BBB", name: "B", startIndex: 5, negativeSteps: 0, ...stats, holders: 1, total: "4" },
    ],
    leaves,
  };
  writeFileSync(join(dir, `day-${day}.json.gz`), gzipSync(JSON.stringify(file)));
  writeFileSync(join(dir, "index.json"), JSON.stringify({ builtAt: "", scannedTo: 0, coveredBlock: 0, officialTokens: 2, tokensIncluded: 2, days: [{ day, root }], series: {}, tokens: [] }));
  const census = await import("./census");
  const f = census.getDay(day)!;
  assert.deepEqual(census.positionsOf(f, h(0x3000)).map((p) => [p.symbol, p.index]), [["AAA", 3]]);
  assert.deepEqual(census.positionsOf(f, h(0x2000)).map((p) => [p.symbol, p.index]), [["BBB", 6]]);
  assert.equal(census.positionsOf(f, h(0x9999)).length, 0);
  const p = census.proveLeaf(f, 3);
  assert.ok(verifyProof(root, f.leafCount, { ...p.leaf, value: BigInt(p.leaf.value) }, 3, p.proof));
  // a holder missing between 0x1000 and 0x3000 of token A: left leaf 2
  assert.equal(census.bracketOf(f, A, h(0x2000)), 2);
  // present holder: no bracket
  assert.equal(census.bracketOf(f, A, h(0x3000)), null);
  // a holder above every A holder: between 0x3000 (3) and the end sentinel (4)
  assert.equal(census.bracketOf(f, A, h(0x9000)), 3);
  // a missing token between A and B: left = A's end sentinel (4)
  assert.equal(census.bracketOf(f, "0xabcd000000000000000000000000000000000000", null), 4);
  // a token that has a run: no bracket
  assert.equal(census.bracketOf(f, B, null), null);
  assert.equal(census.isHolderIndex(f, 1), false);
  assert.equal(census.isHolderIndex(f, 2), true);
});
