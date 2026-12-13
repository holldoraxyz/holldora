import { concat, encodeAbiParameters, keccak256, type Hex } from "viem";

/*
 * The census tree, same rules as HolldoraLedger (leafHash, depthOf, positional proof) and keeper/census.mjs.
 * Used by the browser to check a leaf against the day root it reads from the chain (or from the day file before deploy).
 */
export type Leaf = { token: string; holder: string; value: bigint };

export const ZERO_ADDR = "0x0000000000000000000000000000000000000000";
export const MAX_ADDR = "0xffffffffffffffffffffffffffffffffffffffff";

const TYPES = [{ type: "address" }, { type: "address" }, { type: "uint256" }] as const;

export function leafHash(l: Leaf): Hex {
  return keccak256(keccak256(encodeAbiParameters(TYPES, [l.token as Hex, l.holder as Hex, l.value])));
}

export function depthOf(n: number) {
  let d = 0;
  while (2 ** d < n) d++;
  return d;
}

const pair = (a: Hex, b: Hex) => keccak256(concat([a, b]));

export function verifyProof(root: string, leafCount: number, leaf: Leaf, index: number, proof: string[]): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= leafCount || proof.length !== depthOf(leafCount)) return false;
  let h = leafHash(leaf);
  let i = index;
  for (const p of proof) {
    h = (i & 1) === 0 ? pair(h, p as Hex) : pair(p as Hex, h);
    i >>= 1;
  }
  return h.toLowerCase() === root.toLowerCase();
}

/** Builds every layer (padding = zero words); server side, for proofs. */
export function buildLayers(leaves: Leaf[]): Hex[][] {
  const depth = depthOf(leaves.length);
  const width = 2 ** depth;
  let level: Hex[] = leaves.map(leafHash);
  const zero = ("0x" + "00".repeat(32)) as Hex;
  while (level.length < width) level.push(zero);
  const layers = [level];
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(pair(level[i], level[i + 1]));
    layers.push(next);
    level = next;
  }
  return layers;
}

export function proofOf(layers: Hex[][], index: number): Hex[] {
  const out: Hex[] = [];
  let i = index;
  for (let k = 0; k + 1 < layers.length; k++) {
    out.push(layers[k][i ^ 1]);
    i >>= 1;
  }
  return out;
}
