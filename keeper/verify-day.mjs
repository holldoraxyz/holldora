#!/usr/bin/env node
// Checks one census day file on its own, with no trust in this site:
//   node keeper/verify-day.mjs <holldora-day-<day>.csv> [--root 0x…] [--sha 0x…]
// The CSV is the download from /api/day/<day>/file ("token,holder,value" per leaf, tree order). Prints its sha256 and Merkle
// root (compare with the values in HolldoraLedger.getVersion / the day page) and looks for the four faults the contract
// judges: order, zero balance, count, frame. Exit code 1 when a fault is found or a given root/sha differs.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { MAX, ZERO, buildTree, rootOf } from "./census.mjs";

const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const path = args.find((a) => !a.startsWith("--") && a !== opt("--root") && a !== opt("--sha"));
if (!path) {
  console.log("usage: node keeper/verify-day.mjs <day.csv> [--root 0x…] [--sha 0x…]");
  process.exit(2);
}
const text = readFileSync(path, "utf8");
const sha = "0x" + createHash("sha256").update(text).digest("hex");
const leaves = text
  .split("\n")
  .filter(Boolean)
  .map((l) => {
    const [token, holder, value] = l.split(",");
    return { token: token.toLowerCase(), holder: holder.toLowerCase(), value: BigInt(value) };
  });
const root = rootOf(buildTree(leaves));
console.log(`leaves ${leaves.length}\nsha256 ${sha}\nroot   ${root}`);
const faults = [];
const less = (a, b) => a.token < b.token || (a.token === b.token && a.holder < b.holder);
const first = leaves[0];
const last = leaves.at(-1);
if (!(first.token === ZERO && first.holder === ZERO && first.value === 0n)) faults.push("frame: index 0 is not the head (0,0,0) -> proveFrameFault(index 0)");
if (!(last.token === MAX && last.holder === MAX && last.value === 0n)) faults.push(`frame: index ${leaves.length - 1} is not the tail -> proveFrameFault`);
for (let i = 0; i + 1 < leaves.length; i++) if (!less(leaves[i], leaves[i + 1])) faults.push(`order: leaves ${i} and ${i + 1} -> proveOrderFault`);
let start = -1;
for (let i = 0; i < leaves.length; i++) {
  const l = leaves[i];
  if (l.token === ZERO || l.token === MAX) continue;
  if (l.holder === ZERO) start = i;
  else if (l.holder === MAX) {
    if (start >= 0 && leaves[start].token === l.token && BigInt(i - start - 1) !== leaves[start].value) faults.push(`count: ${l.token} says ${leaves[start].value}, run has ${i - start - 1} -> proveCountFault(${start}, ${i})`);
    start = -1;
  } else if (l.value === 0n) faults.push(`zero balance: leaf ${i} -> proveZeroBalance`);
}
let bad = faults.length > 0;
if (opt("--root") && opt("--root").toLowerCase() !== root) {
  console.log(`root differs from --root ${opt("--root")}`);
  bad = true;
}
if (opt("--sha") && opt("--sha").toLowerCase() !== sha) {
  console.log(`sha256 differs from --sha ${opt("--sha")}`);
  bad = true;
}
console.log(faults.length ? faults.slice(0, 50).join("\n") : "no structure fault found");
process.exit(bad ? 1 : 0);
