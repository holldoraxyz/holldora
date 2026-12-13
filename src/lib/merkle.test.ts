import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_ADDR, ZERO_ADDR, buildLayers, leafHash, proofOf, verifyProof, type Leaf } from "./merkle";

const T0 = "0x000000000000000000000000000000000000aaaa";
const T1 = "0x000000000000000000000000000000000000bbbb";
const h = (n: number) => "0x" + n.toString(16).padStart(40, "0");
const E18 = 10n ** 18n;

// Same census as keeper/census.test.mjs and contracts/test/HolldoraLedger.t.sol test_vector_jsRoot.
const leaves: Leaf[] = [
  { token: ZERO_ADDR, holder: ZERO_ADDR, value: 0n },
  { token: T0, holder: ZERO_ADDR, value: 3n },
  { token: T0, holder: h(0x1000), value: 5n * E18 },
  { token: T0, holder: h(0x2000), value: 7n * E18 },
  { token: T0, holder: h(0x3000), value: 1n },
  { token: T0, holder: MAX_ADDR, value: 12n * E18 + 1n },
  { token: T1, holder: ZERO_ADDR, value: 2n },
  { token: T1, holder: h(0x1000), value: 3n * E18 },
  { token: T1, holder: h(0x9000), value: 4n * E18 },
  { token: T1, holder: MAX_ADDR, value: 7n * E18 },
  { token: MAX_ADDR, holder: MAX_ADDR, value: 0n },
];

test("browser tree matches the shared vector root and leaf hash", () => {
  const layers = buildLayers(leaves);
  assert.equal(layers.at(-1)![0], "0x0af4926d18e6adfc1364f6a5227972a5fa1217e0d019c6e6d21db43d6c93505a");
  assert.equal(leafHash(leaves[3]), "0xab51b87b4a128cf6dc848c2342c2266b4ec62c71a1780d3273dac9a2e61edfd7");
});

test("proofs verify; tampered leaf, index and short proofs fail", () => {
  const layers = buildLayers(leaves);
  const root = layers.at(-1)![0];
  for (let i = 0; i < leaves.length; i++) assert.ok(verifyProof(root, leaves.length, leaves[i], i, proofOf(layers, i)));
  const p = proofOf(layers, 3);
  assert.ok(!verifyProof(root, leaves.length, { ...leaves[3], value: 6n * E18 }, 3, p));
  assert.ok(!verifyProof(root, leaves.length, leaves[3], 2, p));
  assert.ok(!verifyProof(root, leaves.length, leaves[3], 3, p.slice(0, -1)));
  assert.ok(!verifyProof(root, leaves.length, leaves[3], 13, p));
});
