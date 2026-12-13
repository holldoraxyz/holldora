#!/usr/bin/env node
// Step 2 of the census: turns the scanned Transfer logs into day files.
//   node keeper/build.mjs [--days 14] [--out data/census]
// For each UTC day whose last block is covered by the scan, it replays every complete token's transfers up to that block,
// classifies holders (wallet / pool / lending / contract) with one read-only eth_call per batch (HolderKinds by state
// override), and writes data/census/day-<day>.json.gz plus data/census/index.json. Read-only: needs no key.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { hex, rpc } from "./rh.mjs";
import { CACHE_DIR, KNOWN, POOL_FACTORIES } from "./config.mjs";
import { MAX, ZERO, buildLeaves, buildTree, dayOf, dayStart, parseRow, rootOf, tokenStats } from "./census.mjs";

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const DAYS = Number(opt("--days", 14));
const OUT = opt("--out", fileURLToPath(new URL("../data/census/", import.meta.url))).replace(/\/?$/, "/");
mkdirSync(OUT, { recursive: true });

const officials = JSON.parse(readFileSync(`${CACHE_DIR}officials.json`, "utf8"));
const cursors = JSON.parse(readFileSync(`${CACHE_DIR}cursors.json`, "utf8"));
const all = officials.tokens.filter((t) => t.official);
// ---- day boundaries: last block with timestamp < start of the next UTC day (interpolation search, cached)
const blocksFile = `${CACHE_DIR}dayblocks.json`;
const dayBlocks = existsSync(blocksFile) ? JSON.parse(readFileSync(blocksFile, "utf8")) : {};
const tsCache = new Map();
async function ts(n) {
  if (!tsCache.has(n)) tsCache.set(n, parseInt((await rpc("eth_getBlockByNumber", [hex(n), false])).timestamp, 16));
  return tsCache.get(n);
}
/** Last block whose timestamp is < t. */
async function lastBefore(t, hiBlock) {
  let lo = 1;
  let hi = hiBlock;
  let tlo = await ts(lo);
  let thi = await ts(hi);
  if (thi < t) return hi;
  // invariant: ts(lo) < t <= ts(hi)
  while (hi - lo > 1) {
    let guess = lo + Math.floor(((t - tlo) / Math.max(1, thi - tlo)) * (hi - lo));
    guess = Math.min(hi - 1, Math.max(lo + 1, guess));
    // narrow quickly around the guess
    const g = await ts(guess);
    if (g < t) {
      lo = guess;
      tlo = g;
      const probe = Math.min(hi - 1, guess + 200);
      if (probe > lo && (await ts(probe)) >= t) {
        hi = probe;
        thi = await ts(probe);
      }
    } else {
      hi = guess;
      thi = g;
      const probe = Math.max(lo + 1, guess - 200);
      if (probe < hi && (await ts(probe)) < t) {
        lo = probe;
        tlo = await ts(probe);
      }
    }
  }
  return lo;
}
// The last UTC day that ended before the factory scan's head; a token counts as complete when its Transfer history was
// read past that day's snapshot block (a token still being read is left out of every day, never counted in part).
const headTs = await ts(officials.scannedTo);
const lastFullDay = dayOf(headTs) - 1;
const days = [];
for (let d = lastFullDay - DAYS + 1; d <= lastFullDay; d++) days.push(d);
for (const d of days) {
  if (!dayBlocks[d]) {
    dayBlocks[d] = await lastBefore(dayStart(d + 1), officials.scannedTo);
    writeFileSync(blocksFile, JSON.stringify(dayBlocks, null, 1));
  }
}
const covered = dayBlocks[lastFullDay];
const complete = all.filter((t) => (cursors[t.address] ?? 0) >= covered);
if (!complete.length) {
  console.log("no token is fully scanned yet; nothing to build");
  process.exit(0);
}
console.log(`${complete.length} of ${all.length} official tokens scanned past block ${covered}`);
console.log(`days ${days[0]}..${days.at(-1)} (snapshot blocks ${dayBlocks[days[0]]}..${dayBlocks[days.at(-1)]})`);

// ---- replay per token across the days (sorted rows, one sweep)
const perDay = new Map(days.map((d) => [d, []]));
const everyHolder = new Set();
for (const t of complete) {
  const file = `${CACHE_DIR}transfers/${t.address}.csv`;
  const rows = existsSync(file)
    ? readFileSync(file, "utf8").split("\n").filter(Boolean).map(parseRow).sort((a, b) => a.block - b.block || a.logIndex - b.logIndex)
    : [];
  const bal = new Map();
  const seen = new Set();
  let k = 0;
  let negative = 0;
  for (const d of days) {
    const until = dayBlocks[d];
    for (; k < rows.length && rows[k].block <= until; k++) {
      const r = rows[k];
      const id = `${r.block}:${r.logIndex}`;
      if (seen.has(id)) continue;
      seen.add(id);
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
    if (t.block > until) continue; // the token did not exist yet at this snapshot
    const snapshot = new Map([...bal].filter(([, v]) => v > 0n));
    for (const h of snapshot.keys()) everyHolder.add(h);
    perDay.get(d).push({ token: t.address, symbol: t.symbol, name: t.name, balances: snapshot, negative });
  }
}

// ---- classify every holder once (code size + factory()), known infrastructure by address
const kindsFile = `${CACHE_DIR}kinds.json`;
const kindsCache = existsSync(kindsFile) ? JSON.parse(readFileSync(kindsFile, "utf8")) : {};
const helper = JSON.parse(readFileSync(new URL("../src/lib/contracts/holderkinds.json", import.meta.url), "utf8"));
const VIRTUAL = "0x00000000000000000000000000000000000c0de5";
const todo = [...everyHolder].filter((h) => !kindsCache[h]);
// one request per 400 addresses (the official RPC refuses array bodies far more often than single requests)
for (let i = 0; i < todo.length; i += 400) {
  const part = todo.slice(i, i + 400);
  const ret = await rpc("eth_call", [{ to: VIRTUAL, data: encodeFunctionData({ abi: helper.abi, functionName: "kinds", args: [part] }), gas: hex(400_000_000) }, "latest", { [VIRTUAL]: { code: helper.deployedBytecode } }]);
  const [sizes, factories] = decodeFunctionResult({ abi: helper.abi, functionName: "kinds", data: ret });
  part.forEach((h, m) => {
    const f = factories[m].toLowerCase();
    kindsCache[h] = sizes[m] === 0n ? { kind: "wallet" } : POOL_FACTORIES[f] ? { kind: "pool", label: POOL_FACTORIES[f] } : { kind: "contract" };
  });
  writeFileSync(kindsFile, JSON.stringify(kindsCache));
  process.stderr.write(`  kinds ${Math.min(todo.length, i + 400)}/${todo.length}\n`);
}
const kinds = new Map(Object.entries(kindsCache));
for (const [a, k] of Object.entries(KNOWN)) kinds.set(a, k);

// ---- write the day files
const index = { builtAt: new Date().toISOString(), scannedTo: officials.scannedTo, coveredBlock: covered, officialTokens: all.length, tokensIncluded: complete.length, days: [] };
const series = {};
for (const d of days) {
  const toks = perDay.get(d);
  const leaves = buildLeaves(toks.map((t) => ({ token: t.token, balances: t.balances })));
  const layers = buildTree(leaves);
  const canonical = leaves.map((l) => `${l.token},${l.holder},${l.value}`).join("\n") + "\n";
  const fileSha256 = "0x" + createHash("sha256").update(canonical).digest("hex");
  let index0 = 1;
  const tokens = [...toks]
    .sort((a, b) => (a.token < b.token ? -1 : 1))
    .map((t) => {
      const s = tokenStats(t.balances, kinds);
      const startIndex = index0;
      index0 += s.holders + 2;
      (series[t.token] ??= []).push({ day: d, holders: s.holders, top10Bps: s.top10Bps, poolBps: s.bps.pool, lendingBps: s.bps.lending });
      return { token: t.token, symbol: t.symbol, name: t.name, startIndex, negativeSteps: t.negative, ...s };
    });
  const holderTotal = leaves.length - 2 - 2 * tokens.length;
  const file = {
    day: d,
    date: new Date(dayStart(d) * 1000).toISOString().slice(0, 10),
    snapshotBlock: dayBlocks[d],
    snapshotTime: await ts(dayBlocks[d]),
    root: rootOf(layers),
    leafCount: leaves.length,
    tokenCount: tokens.length,
    holderTotal,
    fileSha256,
    tokens,
    // compact leaves: [tokenIndexInTokensArray | -1 head/tail, holder, value]
    leaves: leaves.map((l) => [l.token === ZERO ? -1 : l.token === MAX ? -2 : tokens.findIndex((t) => t.token === l.token), l.holder, l.value.toString()]),
  };
  writeFileSync(`${OUT}day-${d}.json.gz`, gzipSync(JSON.stringify(file), { level: 9 }));
  index.days.push({ day: d, date: file.date, snapshotBlock: file.snapshotBlock, root: file.root, leafCount: file.leafCount, tokenCount: file.tokenCount, holderTotal, fileSha256 });
  console.log(`day ${d} (${file.date}): block ${file.snapshotBlock}, ${tokens.length} tokens, ${holderTotal} holders, root ${file.root.slice(0, 12)}…`);
}
index.series = series;
index.tokens = all.map((t) => ({ token: t.address, symbol: t.symbol, name: t.name, createdBlock: t.block, included: complete.includes(t) }));
writeFileSync(`${OUT}index.json`, JSON.stringify(index));
console.log(`wrote ${days.length} day files to ${OUT}`);
